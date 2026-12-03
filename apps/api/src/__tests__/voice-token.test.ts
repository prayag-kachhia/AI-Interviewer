import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../server';
import prisma from '../db';
import { mintVoiceToken, VoiceProviderTimeoutError } from '../services/voice-provider.service';
import { resetRateLimiters } from '../middleware/rate-limit';

vi.mock('@supabase/supabase-js', () => {
  const getUserMock = vi.fn();
  return {
    createClient: vi.fn(() => ({ auth: { getUser: getUserMock } })),
    __getUserMock: getUserMock,
  };
});

vi.mock('../db', () => ({
  default: {
    user: { findUnique: vi.fn() },
    session: { findFirst: vi.fn(), findMany: vi.fn() },
    resume: { findUnique: vi.fn() },
    turn: { findMany: vi.fn() },
    githubProfile: { findUnique: vi.fn() },
  },
}));

// Route tests never reach the provider; the real function is tested below.
vi.mock('../services/voice-provider.service', async (importOriginal: () => Promise<any>) => {
  const actual = await importOriginal();
  return { ...actual, mintVoiceToken: vi.fn() };
});

import * as supabase from '@supabase/supabase-js';
const { __getUserMock } = supabase as any;

const AUTH_USER = {
  id: 'user-1',
  supabaseUserId: 'supabase-user-1',
  email: 'vishwa@example.com',
  name: 'Vishwa',
};

const OWN_LIVE_SESSION = {
  id: 'sess-1',
  userId: AUTH_USER.id,
  role: 'software-engineer',
  status: 'LIVE',
  startedAt: new Date(),
  endedAt: null,
  createdAt: new Date(),
};

describe('LS3 — POST /api/sessions/:id/voice-token', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimiters();
    __getUserMock.mockResolvedValue({
      data: { user: { id: AUTH_USER.supabaseUserId, email: AUTH_USER.email } },
      error: null,
    });
    (prisma.user.findUnique as any).mockResolvedValue({ ...AUTH_USER, passwordHash: 'x' });
    (prisma.session.findMany as any).mockResolvedValue([]);
    (prisma.turn.findMany as any).mockResolvedValue([]);
    (prisma.githubProfile.findUnique as any).mockReset().mockResolvedValue(null);
  });

  it("given the candidate's own session, when a token is requested, then a short-lived token comes back with role briefing", async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce(OWN_LIVE_SESSION);
    vi.mocked(mintVoiceToken).mockResolvedValueOnce('auth_tokens/ephemeral-123');

    const res = await request(app)
      .post('/api/sessions/sess-1/voice-token')
      .set('Authorization', 'Bearer valid-supabase-token');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { token: 'auth_tokens/ephemeral-123' } });
    expect(prisma.session.findFirst).toHaveBeenCalledWith({
      where: { id: 'sess-1', userId: AUTH_USER.id },
    });
    expect(mintVoiceToken).toHaveBeenCalledWith(
      expect.objectContaining({
        briefing: expect.stringContaining('Software Engineer'),
      })
    );
  });

  it('given a session with attached resumeId, retrieves the associated resume, summarizes it, and passes it into briefing (FR-08, FR-09)', async () => {
    const sessionWithResume = {
      ...OWN_LIVE_SESSION,
      id: 'sess-with-resume',
      resumeId: 'resume-123',
    };
    (prisma.session.findFirst as any).mockResolvedValueOnce(sessionWithResume);
    (prisma.resume.findUnique as any).mockResolvedValueOnce({
      parsedProfile: JSON.stringify({
        name: 'Vishwa Trivedi',
        skills: ['TypeScript', 'Node.js', 'PostgreSQL'],
        projects: ['Cloud Gateway: Built resilient microservice gateway'],
        experience: ['Backend Engineer at Nexus Labs'],
      }),
    });
    vi.mocked(mintVoiceToken).mockResolvedValueOnce('auth_tokens/ephemeral-structured');

    const res = await request(app)
      .post('/api/sessions/sess-with-resume/voice-token')
      .set('Authorization', 'Bearer valid-supabase-token');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { token: 'auth_tokens/ephemeral-structured' } });
    expect(prisma.resume.findUnique).toHaveBeenCalledWith({
      where: { id: 'resume-123' },
      select: { parsedProfile: true },
    });
    expect(mintVoiceToken).toHaveBeenCalledWith(
      expect.objectContaining({
        briefing: expect.stringContaining('Vishwa Trivedi'),
      })
    );
    expect(mintVoiceToken).toHaveBeenCalledWith(
      expect.objectContaining({
        briefing: expect.stringContaining('Cloud Gateway'),
      })
    );
  });

  it("incorporates past questions from candidate's previous ended sessions into the voice token briefing (FR-16)", async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce(OWN_LIVE_SESSION);
    (prisma.session.findMany as any).mockResolvedValueOnce([
      { id: 'past-sess-1' },
      { id: 'past-sess-2' },
    ]);
    (prisma.turn.findMany as any).mockResolvedValueOnce([
      { text: 'Explain how indexing improves database performance.' },
      { text: 'What are database ACID properties?' },
    ]);
    vi.mocked(mintVoiceToken).mockResolvedValueOnce('auth_tokens/ephemeral-past-q');

    const res = await request(app)
      .post('/api/sessions/sess-1/voice-token')
      .set('Authorization', 'Bearer valid-supabase-token');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { token: 'auth_tokens/ephemeral-past-q' } });
    expect(mintVoiceToken).toHaveBeenCalledWith(
      expect.objectContaining({
        briefing: expect.stringContaining('PREVIOUSLY ASKED QUESTIONS (DO NOT REPEAT):'),
      })
    );
    expect(mintVoiceToken).toHaveBeenCalledWith(
      expect.objectContaining({
        briefing: expect.stringContaining('- Explain how indexing improves database performance.'),
      })
    );
  });

  it("given another candidate's session, then the API returns 404 (FR-27) and mints nothing", async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce(null);

    const res = await request(app)
      .post('/api/sessions/someone-elses/voice-token')
      .set('Authorization', 'Bearer valid-supabase-token');

    expect(res.status).toBe(404);
    expect(mintVoiceToken).not.toHaveBeenCalled();
  });

  it('given an ended session, then the API returns 409 and mints nothing', async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce({ ...OWN_LIVE_SESSION, status: 'ENDED' });

    const res = await request(app)
      .post('/api/sessions/sess-1/voice-token')
      .set('Authorization', 'Bearer valid-supabase-token');

    expect(res.status).toBe(409);
    expect(mintVoiceToken).not.toHaveBeenCalled();
  });

  it('given an expired LIVE session, then the API returns 409 and mints nothing (NFR-11)', async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce({
      ...OWN_LIVE_SESSION,
      status: 'LIVE',
      startedAt: new Date(Date.now() - 25 * 60 * 1000),
    });

    const res = await request(app)
      .post('/api/sessions/sess-1/voice-token')
      .set('Authorization', 'Bearer valid-supabase-token');

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(mintVoiceToken).not.toHaveBeenCalled();
  });

  it('given no token, then 401', async () => {
    const res = await request(app).post('/api/sessions/sess-1/voice-token');
    expect(res.status).toBe(401);
  });

  it('given the provider fails, then the response carries no provider details (NFR-09)', async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce(OWN_LIVE_SESSION);
    vi.mocked(mintVoiceToken).mockRejectedValueOnce(
      new Error('Voice provider token request failed with status 403: API key AIzaSECRET invalid')
    );
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(app)
      .post('/api/sessions/sess-1/voice-token')
      .set('Authorization', 'Bearer valid-supabase-token');

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('AIzaSECRET');
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('given the provider times out, then the API answers 503 with a retry message', async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce(OWN_LIVE_SESSION);
    vi.mocked(mintVoiceToken).mockRejectedValueOnce(new VoiceProviderTimeoutError());

    const res = await request(app)
      .post('/api/sessions/sess-1/voice-token')
      .set('Authorization', 'Bearer valid-supabase-token');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      success: false,
      message: 'Voice service unavailable, try again',
    });
  });

  it('includes top 3 verified GitHub highlights in voice token briefing for GitHub-linked candidate (FR-10, VM-13)', async () => {
    __getUserMock.mockResolvedValueOnce({
      data: {
        user: {
          id: AUTH_USER.supabaseUserId,
          email: AUTH_USER.email,
          app_metadata: { provider: 'github', providers: ['github'] },
          identities: [
            {
              provider: 'github',
              identity_data: { user_name: 'vishwa-gh' },
            },
          ],
        },
      },
      error: null,
    });
    (prisma.session.findFirst as any).mockResolvedValueOnce(OWN_LIVE_SESSION);
    (prisma.githubProfile.findUnique as any).mockResolvedValueOnce({
      login: 'vishwa-gh',
      contributions: [
        {
          repoName: 'org/alpha',
          repoUrl: 'https://github.com/org/alpha',
          repoStars: 500,
          title: 'Add streaming audio buffer',
          prNumber: 12,
          prUrl: 'https://github.com/org/alpha/pull/12',
          merged: true,
          additions: 120,
          deletions: 30,
          filesChanged: 3,
          isMeaningful: true,
          summary: 'Implemented jitter-free streaming audio ring buffer.',
        },
        {
          repoName: 'org/readme-only',
          repoUrl: 'https://github.com/org/readme-only',
          repoStars: 9999,
          title: 'Fix typo',
          prNumber: 1,
          prUrl: 'https://github.com/org/readme-only/pull/1',
          merged: true,
          additions: 2,
          deletions: 2,
          filesChanged: 1,
          isMeaningful: false,
        },
      ],
    });
    vi.mocked(mintVoiceToken).mockResolvedValueOnce('auth_tokens/ephemeral-github');

    const res = await request(app)
      .post('/api/sessions/sess-1/voice-token')
      .set('Authorization', 'Bearer valid-supabase-token');

    expect(res.status).toBe(200);
    expect(mintVoiceToken).toHaveBeenCalledWith(
      expect.objectContaining({
        briefing: expect.stringContaining('CANDIDATE OPEN-SOURCE GITHUB HIGHLIGHTS'),
      })
    );
    expect(mintVoiceToken).toHaveBeenCalledWith(
      expect.objectContaining({
        briefing: expect.stringContaining('Implemented jitter-free streaming audio ring buffer.'),
      })
    );
    expect(mintVoiceToken).toHaveBeenCalledWith(
      expect.objectContaining({
        briefing: expect.not.stringContaining('org/readme-only'),
      })
    );
  });

  it('never exposes stale GithubProfile contributions in voice token briefing when user is not GitHub-linked', async () => {
    __getUserMock.mockResolvedValueOnce({
      data: {
        user: {
          id: AUTH_USER.supabaseUserId,
          email: AUTH_USER.email,
          app_metadata: { provider: 'google', providers: ['google'] },
          identities: [{ provider: 'google', identity_data: { email: AUTH_USER.email } }],
        },
      },
      error: null,
    });
    (prisma.session.findFirst as any).mockResolvedValueOnce(OWN_LIVE_SESSION);
    (prisma.githubProfile.findUnique as any).mockResolvedValue({
      login: 'stale-gh-user',
      contributions: [
        {
          repoName: 'org/stale-repo',
          repoUrl: 'https://github.com/org/stale-repo',
          repoStars: 800,
          title: 'Stale PR',
          prNumber: 9,
          prUrl: 'https://github.com/org/stale-repo/pull/9',
          merged: true,
          additions: 100,
          deletions: 20,
          filesChanged: 2,
          isMeaningful: true,
          summary: 'Stale summary that must never leak.',
        },
      ],
    });
    vi.mocked(mintVoiceToken).mockResolvedValueOnce('auth_tokens/ephemeral-no-gh');

    const res = await request(app)
      .post('/api/sessions/sess-1/voice-token')
      .set('Authorization', 'Bearer valid-supabase-token');

    expect(res.status).toBe(200);
    expect(prisma.githubProfile.findUnique).not.toHaveBeenCalled();
    expect(mintVoiceToken).toHaveBeenCalledWith(
      expect.objectContaining({
        briefing: expect.not.stringContaining('CANDIDATE OPEN-SOURCE GITHUB HIGHLIGHTS'),
      })
    );
  });

  it('continues minting voice token cleanly if githubProfile lookup fails or profile is missing', async () => {
    __getUserMock.mockResolvedValueOnce({
      data: {
        user: {
          id: AUTH_USER.supabaseUserId,
          email: AUTH_USER.email,
          identities: [{ provider: 'github', identity_data: { user_name: 'vishwa-gh' } }],
        },
      },
      error: null,
    });
    (prisma.session.findFirst as any).mockResolvedValueOnce(OWN_LIVE_SESSION);
    (prisma.githubProfile.findUnique as any).mockRejectedValueOnce(new Error('DB transient failure'));
    vi.mocked(mintVoiceToken).mockResolvedValueOnce('auth_tokens/ephemeral-resilient');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const res = await request(app)
      .post('/api/sessions/sess-1/voice-token')
      .set('Authorization', 'Bearer valid-supabase-token');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { token: 'auth_tokens/ephemeral-resilient' } });
    expect(mintVoiceToken).toHaveBeenCalledWith(
      expect.objectContaining({
        briefing: expect.not.stringContaining('CANDIDATE OPEN-SOURCE GITHUB HIGHLIGHTS'),
      })
    );
    warnSpy.mockRestore();
  });
});

describe('LS3 — mintVoiceToken (voice provider client)', () => {
  it('sends the key only in the request header and returns the ephemeral token name', async () => {
    const { mintVoiceToken: realMint } = await vi.importActual<
      typeof import('../services/voice-provider.service')
    >('../services/voice-provider.service');
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ name: 'auth_tokens/abc' })));

    const token = await realMint({ apiKey: 'test-key', fetchFn: fetchFn as unknown as typeof fetch });

    expect(token).toBe('auth_tokens/abc');
    expect(token).not.toContain('test-key');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/auth_tokens');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
    expect(JSON.parse(init.body as string).uses).toBe(1);
  });

  it('mints with bidiGenerateContentSetup locking model, briefing, and sliding window compression (DR-02, NFR-09)', async () => {
    const { mintVoiceToken: realMint } = await vi.importActual<
      typeof import('../services/voice-provider.service')
    >('../services/voice-provider.service');
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ name: 'auth_tokens/locked-123' })));

    const testBriefing = 'You are a Software Engineer interviewer.';
    const token = await realMint({
      apiKey: 'test-key',
      briefing: testBriefing,
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    expect(token).toBe('auth_tokens/locked-123');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/auth_tokens');

    const parsedBody = JSON.parse(init.body as string);
    expect(parsedBody.bidiGenerateContentSetup).toBeDefined();
    expect(parsedBody.bidiGenerateContentSetup.model).toBe('models/gemini-3.8-live');
    expect(parsedBody.bidiGenerateContentSetup.generationConfig.responseModalities).toEqual(['AUDIO']);
    expect(parsedBody.bidiGenerateContentSetup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Puck');
    expect(parsedBody.bidiGenerateContentSetup.systemInstruction.parts[0].text).toBe(testBriefing);
    expect(parsedBody.bidiGenerateContentSetup.contextWindowCompression).toEqual({
      slidingWindow: {},
    });
    expect(parsedBody.bidiGenerateContentSetup.sessionResumption).toEqual({});
    expect(parsedBody.fieldMask).toContain('model');
  });

  it('throws when no API key is configured', async () => {
    const { mintVoiceToken: realMint } = await vi.importActual<
      typeof import('../services/voice-provider.service')
    >('../services/voice-provider.service');
    const saved = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    await expect(realMint({ fetchFn: vi.fn() as unknown as typeof fetch })).rejects.toThrow(
      'GEMINI_API_KEY is not configured'
    );
    if (saved !== undefined) process.env.GEMINI_API_KEY = saved;
  });

  it('aborts and throws VoiceProviderTimeoutError when fetch times out', async () => {
    const { mintVoiceToken: realMint, VoiceProviderTimeoutError: RealTimeoutError } =
      await vi.importActual<typeof import('../services/voice-provider.service')>(
        '../services/voice-provider.service'
      );

    const hangingFetch = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        if (init?.signal) {
          init.signal.addEventListener('abort', () => {
            const err = new Error('The operation was aborted due to timeout');
            err.name = 'TimeoutError';
            reject(err);
          });
        }
      });
    });

    await expect(
      realMint({
        apiKey: 'test-key',
        fetchFn: hangingFetch as unknown as typeof fetch,
        timeoutMs: 10,
      })
    ).rejects.toThrow(RealTimeoutError);
  });

  it('passes AbortSignal to the fetch call and uses the v1beta endpoint', async () => {
    const { mintVoiceToken: realMint } = await vi.importActual<
      typeof import('../services/voice-provider.service')
    >('../services/voice-provider.service');
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ name: 'auth_tokens/abc' })));

    await realMint({ apiKey: 'test-key', fetchFn: fetchFn as unknown as typeof fetch });

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/auth_tokens');
    expect(init.signal).toBeDefined();
  });

  it('sets expireTime to 20 minutes and newSessionExpireTime to 2 minutes (NFR-11)', async () => {
    const { mintVoiceToken: realMint, VOICE_TOKEN_TTL_MINUTES } = await vi.importActual<
      typeof import('../services/voice-provider.service')
    >('../services/voice-provider.service');
    expect(VOICE_TOKEN_TTL_MINUTES).toBe(20);

    const fixedNow = new Date('2026-12-03T10:00:00.000Z');
    const dateNowSpy = vi.spyOn(Date, 'now').mockReturnValue(fixedNow.getTime());
    try {
      const fetchFn = vi.fn(async () => new Response(JSON.stringify({ name: 'auth_tokens/ttl-20' })));

      await realMint({ apiKey: 'test-key', fetchFn: fetchFn as unknown as typeof fetch });

      const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
      const body = JSON.parse(init.body as string);
      expect(body.expireTime).toBe(new Date(fixedNow.getTime() + 20 * 60 * 1000).toISOString());
      expect(body.newSessionExpireTime).toBe(new Date(fixedNow.getTime() + 2 * 60 * 1000).toISOString());
    } finally {
      dateNowSpy.mockRestore();
    }
  });
});
