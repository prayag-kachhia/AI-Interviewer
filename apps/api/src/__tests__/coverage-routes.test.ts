import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

// The routes trust `authenticate` to attach req.user. This pass-through stand-in lets each
// test choose that user (or none) to exercise the routes' own guards.
const auth = vi.hoisted(() => ({ user: undefined as Record<string, unknown> | undefined }));

vi.mock('../middleware/auth', () => {
  const passThrough = (req: any, _res: unknown, next: () => void) => {
    if (auth.user) req.user = { ...auth.user };
    next();
  };
  return { authenticate: passThrough, createAuthMiddleware: () => passThrough };
});

vi.mock('../db', () => ({
  default: {
    user: { findUnique: vi.fn() },
    resume: { findFirst: vi.fn(), create: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock('../services/github.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/github.service')>()),
  maybeEnqueueGithubAnalysis: vi.fn(),
  triggerGithubAnalysisIfLinked: vi.fn(),
  getCandidateGithubSummary: vi.fn(),
}));
vi.mock('../services/admin.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/admin.service')>()),
  getPlatformStats: vi.fn(),
}));
vi.mock('../services/pdf.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/pdf.service')>()),
  isPdfBuffer: vi.fn(),
  extractTextFromPdfBuffer: vi.fn(),
}));
vi.mock('../services/gemini.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/gemini.service')>()),
  analyzeResumeWithAI: vi.fn(),
}));
vi.mock('../services/session.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/session.service')>()),
  createSession: vi.fn(),
  getOwnedSession: vi.fn(),
  assertSessionActive: vi.fn(),
  addTurn: vi.fn(),
  updateSessionKeep: vi.fn(),
}));
vi.mock('../services/briefing.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/briefing.service')>()),
  briefingFor: vi.fn(),
}));
vi.mock('../services/voice-provider.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/voice-provider.service')>()),
  mintVoiceToken: vi.fn(),
}));
vi.mock('../services/interviewer.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/interviewer.service')>()),
  generateNextQuestion: vi.fn(),
}));

import app from '../server';
import prisma from '../db';
import { resetRateLimiters } from '../middleware/rate-limit';
import {
  getCandidateGithubSummary,
  maybeEnqueueGithubAnalysis,
  triggerGithubAnalysisIfLinked,
} from '../services/github.service';
import { getPlatformStats } from '../services/admin.service';
import { extractTextFromPdfBuffer, isPdfBuffer } from '../services/pdf.service';
import { analyzeResumeWithAI } from '../services/gemini.service';
import { createSession, getOwnedSession, addTurn, updateSessionKeep } from '../services/session.service';
import { briefingFor } from '../services/briefing.service';
import { mintVoiceToken } from '../services/voice-provider.service';
import { generateNextQuestion } from '../services/interviewer.service';

const db = prisma as unknown as {
  user: { findUnique: ReturnType<typeof vi.fn> };
  resume: { findFirst: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  $transaction: ReturnType<typeof vi.fn>;
};

const localUser = {
  id: 'u-1',
  supabaseUserId: 'sb-1',
  name: 'Nia',
  email: 'nia@example.com',
};

let warnSpy: ReturnType<typeof vi.spyOn>;
let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimiters();
  auth.user = { id: 'u-1', supabaseUserId: 'sb-1', email: 'nia@example.com' };
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  warnSpy.mockRestore();
  errorSpy.mockRestore();
  vi.unstubAllEnvs();
});

describe('auth routes', () => {
  it('GET /api/auth/me answers 401 when no user is attached', async () => {
    auth.user = undefined;

    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ success: false, message: 'Unauthorized' });
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });

  it('GET /api/auth/me answers 404 when the local user row is gone', async () => {
    db.user.findUnique.mockResolvedValue(null);

    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, message: 'User not found' });
  });

  it('GET /api/auth/me still answers when queueing the GitHub analysis fails', async () => {
    auth.user = { ...auth.user, githubUsername: 'octo' };
    db.user.findUnique.mockResolvedValue(localUser);
    const failure = new Error('queue down');
    vi.mocked(maybeEnqueueGithubAnalysis).mockRejectedValue(failure);

    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: 'u-1', githubUsername: 'octo' });
    expect(maybeEnqueueGithubAnalysis).toHaveBeenCalledWith('u-1', 'octo');
    await vi.waitFor(() =>
      expect(warnSpy).toHaveBeenCalledWith(
        '[auth/me] Failed to enqueue github analysis for user u-1:',
        failure
      )
    );
  });

  it('GET /api/auth/me still answers when verifying a GitHub sign-in fails', async () => {
    auth.user = { ...auth.user, isGitHubUser: true };
    db.user.findUnique.mockResolvedValue(localUser);
    const failure = new Error('supabase admin down');
    vi.mocked(triggerGithubAnalysisIfLinked).mockRejectedValue(failure);

    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(200);
    expect(res.body.data.githubUsername).toBeNull();
    expect(triggerGithubAnalysisIfLinked).toHaveBeenCalledWith('u-1', 'sb-1');
    await vi.waitFor(() =>
      expect(warnSpy).toHaveBeenCalledWith(
        '[auth/me] Failed to verify github identity for user u-1:',
        failure
      )
    );
  });

  it('DELETE /api/auth/account answers 401 without a Supabase identity and deletes nothing', async () => {
    auth.user = { id: 'u-1' };

    const res = await request(app).delete('/api/auth/account');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ success: false, message: 'Unauthorized' });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe('me routes', () => {
  it.each(['/api/me/github', '/api/me/export'])('GET %s answers 401 when no user is attached', async (path) => {
    auth.user = undefined;

    const res = await request(app).get(path);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ success: false, message: 'Unauthorized' });
    expect(getCandidateGithubSummary).not.toHaveBeenCalled();
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });

  it('GET /api/me/github passes null identity hints when the user has none', async () => {
    auth.user = { id: 'u-1' };
    const summary = { status: 'unlinked', contributions: [] };
    vi.mocked(getCandidateGithubSummary).mockResolvedValue(summary as never);

    const res = await request(app).get('/api/me/github');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: summary });
    expect(getCandidateGithubSummary).toHaveBeenCalledWith('u-1', {
      verifiedGitHubLogin: null,
      isGitHubUser: undefined,
      supabaseUserId: null,
    });
  });
});

describe('admin routes', () => {
  it('GET /api/admin/stats turns a stats failure into a generic 500', async () => {
    vi.stubEnv('ADMIN_EMAILS', 'nia@example.com');
    auth.user = { ...auth.user, isEmailConfirmed: true };
    vi.mocked(getPlatformStats).mockRejectedValue(new Error('db timeout'));

    const res = await request(app).get('/api/admin/stats');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, message: 'Internal server error' });
  });
});

describe('resume routes', () => {
  it('POST /api/resume/analyze answers 400 when no file is uploaded', async () => {
    const res = await request(app).post('/api/resume/analyze');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: 'No resume PDF uploaded' });
  });

  it('POST /api/resume/analyze answers 400 when the PDF has no selectable text', async () => {
    vi.mocked(isPdfBuffer).mockReturnValue(true);
    vi.mocked(extractTextFromPdfBuffer).mockResolvedValue('   \n ');

    const res = await request(app)
      .post('/api/resume/analyze')
      .attach('resume', Buffer.from('%PDF-1.4 scanned'), 'scan.pdf');

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/^Could not extract text from this PDF/);
    expect(analyzeResumeWithAI).not.toHaveBeenCalled();
    expect(db.resume.create).not.toHaveBeenCalled();
  });

  it('GET /api/resume/latest falls back to an empty heuristic profile for unreadable JSON', async () => {
    db.resume.findFirst.mockResolvedValue({
      id: 'r-1',
      fileName: 'cv.pdf',
      createdAt: new Date('2026-12-01T00:00:00Z'),
      parsedProfile: '{not json',
    });

    const res = await request(app).get('/api/resume/latest');

    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe('heuristic');
    expect(res.body.data.profile).toEqual({
      name: '',
      email: '',
      phone: '',
      summary: '',
      education: [],
      skills: [],
      projects: [],
      experience: [],
      certifications: [],
      achievements: [],
      languages: [],
    });
  });

  it('GET /api/resume/:id unwraps a stored { profile, source } record with every list filled', async () => {
    const profile = {
      name: 'Nia',
      email: 'nia@example.com',
      phone: '555',
      summary: 'Engineer',
      education: ['B.Tech'],
      skills: ['TypeScript'],
      projects: ['Compiler'],
      experience: ['Intern at Acme'],
      certifications: ['AWS'],
      achievements: ['Hackathon win'],
      languages: ['English'],
    };
    db.resume.findFirst.mockResolvedValue({
      id: 'r-2',
      fileName: 'cv.pdf',
      createdAt: new Date('2026-12-01T00:00:00Z'),
      parsedProfile: JSON.stringify({ profile, source: 'ai' }),
    });

    const res = await request(app).get('/api/resume/r-2');

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ resumeId: 'r-2', source: 'ai', profile });
    expect(db.resume.findFirst).toHaveBeenCalledWith({ where: { id: 'r-2', userId: 'u-1' } });
  });
});

describe('session routes', () => {
  it('POST /api/sessions answers 400 naming the missing field when there is no body', async () => {
    const res = await request(app).post('/api/sessions');

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/^roleId: /);
    expect(createSession).not.toHaveBeenCalled();
  });

  it('POST /api/sessions answers 400 about the input itself when the body is not an object', async () => {
    const res = await request(app).post('/api/sessions').send([]);

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/^input: /);
  });

  it('POST /api/sessions/:id/turns answers 400 when there is no body', async () => {
    const res = await request(app).post('/api/sessions/s-1/turns');

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('speaker must be "AI" or "CANDIDATE"');
    expect(addTurn).not.toHaveBeenCalled();
  });

  it('PATCH /api/sessions/:id/keep answers 400 when there is no body', async () => {
    const res = await request(app).patch('/api/sessions/s-1/keep');

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('keep must be a boolean');
    expect(updateSessionKeep).not.toHaveBeenCalled();
  });

  it.each([
    ['with', 'sb-1', 'sb-1'],
    ['without', undefined, null],
  ])(
    'POST /api/sessions/:id/voice-token briefs a GitHub-only user %s a Supabase id',
    async (_label, supabaseUserId, expectedSupabaseUserId) => {
      auth.user = { id: 'u-1', supabaseUserId, isGitHubUser: true };
      const session = { id: 's-1', userId: 'u-1', status: 'LIVE' };
      vi.mocked(getOwnedSession).mockResolvedValue(session as never);
      vi.mocked(briefingFor).mockResolvedValue('brief' as never);
      vi.mocked(mintVoiceToken).mockResolvedValue('voice-token');

      const res = await request(app).post('/api/sessions/s-1/voice-token');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true, data: { token: 'voice-token' } });
      expect(briefingFor).toHaveBeenCalledWith(session, {
        verifiedGitHubLogin: null,
        isGitHubUser: true,
        supabaseUserId: expectedSupabaseUserId,
      });
      expect(mintVoiceToken).toHaveBeenCalledWith({ briefing: 'brief' });
    }
  );

  it.each([
    ['with', 'sb-1', 'sb-1'],
    ['without', undefined, null],
  ])(
    'POST /api/sessions/:id/next-question passes GitHub-only hints %s a Supabase id',
    async (_label, supabaseUserId, expectedSupabaseUserId) => {
      auth.user = { id: 'u-1', supabaseUserId, isGitHubUser: true };
      const turn = { id: 't-1', speaker: 'AI', text: 'Tell me about a project.' };
      vi.mocked(generateNextQuestion).mockResolvedValue(turn as never);

      const res = await request(app).post('/api/sessions/s-1/next-question');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true, data: turn });
      expect(generateNextQuestion).toHaveBeenCalledWith('s-1', 'u-1', {
        verifiedGitHubLogin: null,
        isGitHubUser: true,
        supabaseUserId: expectedSupabaseUserId,
      });
    }
  );
});

describe('input errors on insights and resume-match routes', () => {
  it('PATCH /api/insights/progress answers 400 naming actionId when there is no body', async () => {
    const res = await request(app).patch('/api/insights/progress');

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/^actionId: /);
  });

  it('PATCH /api/insights/progress answers 400 about the input when the body is not an object', async () => {
    const res = await request(app).patch('/api/insights/progress').send([]);

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/^input: /);
  });

  it('POST /api/resume/:id/matches names jobDescription when the body is not an object', async () => {
    const res = await request(app).post('/api/resume/r-1/matches').send([]);

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/^jobDescription: /);
    expect(db.resume.findFirst).not.toHaveBeenCalled();
  });
});
