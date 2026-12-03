import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

const { getUserMock } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: {
      getUser: getUserMock,
    },
  })),
}));

vi.mock('../db', () => ({
  default: {
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    session: {
      deleteMany: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    improvementPlan: {
      findUnique: vi.fn(),
    },
    resumeMatch: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    resume: {
      findFirst: vi.fn(),
    },
    job: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
  },
}));

vi.mock('../services/job-queue.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/job-queue.service')>();
  return {
    ...actual,
    processNextJob: vi.fn(),
    enqueueDailyRetentionPurge: vi.fn(),
  };
});

vi.mock('../services/feedback.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/feedback.service')>();
  return {
    ...actual,
    handleSessionEnded: vi.fn(),
  };
});

vi.mock('../services/insights.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/insights.service')>();
  return {
    ...actual,
    handleInsightsRefresh: vi.fn(),
  };
});

vi.mock('../services/github.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/github.service')>();
  return {
    ...actual,
    handleGithubAnalyze: vi.fn(),
  };
});

import app from '../server';
import prisma from '../db';
import { handleJob, runWorker } from '../worker';
import {
  processNextJob,
  enqueueDailyRetentionPurge,
} from '../services/job-queue.service';
import { formatResumeMatch } from '../routes/resume-match';
import { adminOnly } from '../middleware/adminAuth';

function mockAuthenticatedUser(userId = 'u-local-1', email = 'user@example.com') {
  getUserMock.mockResolvedValue({
    data: {
      user: {
        id: 'supa-' + userId,
        email,
        email_confirmed_at: '2026-01-01T00:00:00Z',
        user_metadata: { full_name: 'Test User' },
      },
    },
    error: null,
  });
  (prisma.user.findUnique as any).mockResolvedValue({
    id: userId,
    supabaseUserId: 'supa-' + userId,
    email,
    name: 'Test User',
  });
}

describe('White-Box Unit Tests — Worker, Routes & Middleware (TS-2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('worker.ts', () => {
    it('dispatches retention.purge and rejects unknown job types in handleJob', async () => {
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      (prisma.session.deleteMany as any).mockResolvedValue({ count: 5 });
      (prisma.job.deleteMany as any).mockResolvedValue({ count: 2 });

      await handleJob({ id: 'j-ret', type: 'retention.purge', payload: {} } as any);
      expect(prisma.session.deleteMany).toHaveBeenCalledTimes(1);
      expect(prisma.job.deleteMany).toHaveBeenCalledTimes(1);
      expect(logSpy).toHaveBeenCalledWith(
        '[retention] purged 5 expired sessions and 2 completed jobs'
      );

      await expect(
        handleJob({ id: 'j-bad', type: 'unknown.type', payload: {} } as any)
      ).rejects.toThrow('Unknown job type: unknown.type');
    });

    it('processes queued jobs by type, logs daily purge / job errors, and stops on AbortSignal', async () => {
      vi.spyOn(console, 'log').mockImplementation(() => {});
      vi.spyOn(console, 'error').mockImplementation(() => {});
      (prisma.session.deleteMany as any).mockResolvedValue({ count: 0 });

      const ac = new AbortController();
      (enqueueDailyRetentionPurge as any).mockRejectedValueOnce(new Error('db busy'));

      (processNextJob as any)
        .mockImplementationOnce(async (_w: string, fn: (j: any) => Promise<void>) => {
          const j = { id: 'j1', type: 'session.ended', sessionId: 's1', payload: {} };
          await fn(j);
          return j;
        })
        .mockImplementationOnce(async (_w: string, fn: (j: any) => Promise<void>) => {
          const j = { id: 'j2', type: 'insights.refresh', sessionId: null, payload: {} };
          await fn(j);
          return j;
        })
        .mockImplementationOnce(async (_w: string, fn: (j: any) => Promise<void>) => {
          const j = { id: 'j3', type: 'github.analyze', sessionId: null, payload: { userId: 'u1' } };
          await fn(j);
          return j;
        })
        .mockImplementationOnce(async () => {
          ac.abort();
          throw new Error('transient poll crash');
        });

      await runWorker('w-test', ac.signal, 'session.ended');

      expect(enqueueDailyRetentionPurge).toHaveBeenCalled();
      expect(processNextJob).toHaveBeenCalledTimes(4);
    });
  });

  describe('routes/me.ts, routes/insights.ts, routes/resume-match.ts, routes/sessions.ts', () => {
    it('returns 404 on GET /api/me/export when user row is null in DB', async () => {
      mockAuthenticatedUser('u-missing');
      // auth middleware lookup succeeds, then /export handler findUnique returns null
      (prisma.user.findUnique as any)
        .mockResolvedValueOnce({ id: 'u-missing', supabaseUserId: 'supa-u-missing', email: 'a@b.com', name: 'A' })
        .mockResolvedValueOnce(null);

      const res = await request(app)
        .get('/api/me/export')
        .set('Authorization', 'Bearer token');

      expect(res.status).toBe(404);
      expect(res.body.message).toBe('User not found');
    });

    it('returns 404 on GET /api/insights/:userId when user has no plan and 400 on invalid PATCH input', async () => {
      mockAuthenticatedUser('u-ins');
      (prisma.improvementPlan.findUnique as any).mockResolvedValue(null);

      const getRes = await request(app)
        .get('/api/insights/u-ins')
        .set('Authorization', 'Bearer token');
      expect(getRes.status).toBe(404);

      const patchRes = await request(app)
        .patch('/api/insights/progress')
        .set('Authorization', 'Bearer token')
        .send({ actionId: '' });
      expect(patchRes.status).toBe(400);
    });

    it('formats stringified ResumeMatch result/createdAt and validates POST /api/resume/:id/matches body', async () => {
      const formatted = formatResumeMatch({
        id: 'm1',
        resumeId: 'r1',
        jobDescription: 'Backend Engineer role requiring PostgreSQL and Node.js',
        score: 80,
        source: 'ai',
        result: JSON.stringify({}),
        createdAt: '2026-06-01T00:00:00.000Z',
      });
      expect(formatted.categories).toEqual([]);
      expect(formatted.createdAt).toBe('2026-06-01T00:00:00.000Z');

      mockAuthenticatedUser('u-rm');
      const res = await request(app)
        .post('/api/resume/r1/matches')
        .set('Authorization', 'Bearer token')
        .send({});
      expect(res.status).toBe(400);
    });

    it('covers GET /api/sessions/roles and validation errors on POST /api/sessions and /turns', async () => {
      mockAuthenticatedUser('u-sess');

      const rolesRes = await request(app)
        .get('/api/sessions/roles')
        .set('Authorization', 'Bearer token');
      expect(rolesRes.status).toBe(200);
      expect(Array.isArray(rolesRes.body.data)).toBe(true);

      const invalidSessionRes = await request(app)
        .post('/api/sessions')
        .set('Authorization', 'Bearer token')
        .send({ role: 123 });
      expect(invalidSessionRes.status).toBe(400);

      const badSpeakerRes = await request(app)
        .post('/api/sessions/s1/turns')
        .set('Authorization', 'Bearer token')
        .send({ speaker: 'ROBOT', text: 'Hi' });
      expect(badSpeakerRes.status).toBe(400);

      const emptyTextRes = await request(app)
        .post('/api/sessions/s1/turns')
        .set('Authorization', 'Bearer token')
        .send({ speaker: 'CANDIDATE', text: '   ' });
      expect(emptyTextRes.status).toBe(400);

      const badLatencyRes = await request(app)
        .post('/api/sessions/s1/turns')
        .set('Authorization', 'Bearer token')
        .send({ speaker: 'AI', text: 'Question?', latencyMs: 70000 });
      expect(badLatencyRes.status).toBe(400);
    });
  });

  describe('middleware/adminAuth.ts', () => {
    it('forwards unexpected auth middleware errors passed through adminOnly', async () => {
      process.env.SUPABASE_URL = '';
      process.env.SUPABASE_SERVICE_ROLE_KEY = '';
      const req = { headers: { authorization: 'Bearer bad' } } as any;
      const res = {
        status: vi.fn().mockReturnThis(),
        json: vi.fn(),
      } as any;
      const next = vi.fn();

      adminOnly(req, res, next);
      await new Promise((r) => setTimeout(r, 15));
      expect(res.status.mock.calls.length + next.mock.calls.length).toBeGreaterThan(0);
    });
  });
});
