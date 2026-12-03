import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';

vi.mock('@supabase/supabase-js', () => {
  const getUserMock = vi.fn();
  return {
    createClient: vi.fn(() => ({ auth: { getUser: getUserMock } })),
    __getUserMock: getUserMock,
  };
});

vi.mock('../db', () => ({
  default: {
    user: { findUnique: vi.fn(), create: vi.fn() },
    session: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    resume: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
    turn: { create: vi.fn(), findMany: vi.fn(), count: vi.fn() },
    feedback: { findUnique: vi.fn(), updateMany: vi.fn() },
    job: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock('../services/voice-provider.service', () => ({
  mintVoiceToken: vi.fn().mockResolvedValue('ephemeral-voice-token'),
}));

vi.mock('../services/briefing.service', () => ({
  briefingFor: vi.fn().mockResolvedValue('mock-briefing'),
}));

vi.mock('../services/interviewer.service', async (importOriginal: () => Promise<any>) => {
  const actual = await importOriginal();
  return {
    ...actual,
    generateNextQuestion: vi.fn().mockResolvedValue({
      id: 'turn-1',
      sessionId: 'sess-1',
      turnIndex: 1,
      speaker: 'AI',
      text: 'Tell me about a challenging bug.',
      timestampSec: 12,
    }),
  };
});


vi.mock('../services/pdf.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/pdf.service')>();
  return {
    ...actual,
    isPdfBuffer: vi.fn().mockReturnValue(true),
    extractTextFromPdfBuffer: vi.fn().mockResolvedValue('Resume text for Jane Doe'),
  };
});

vi.mock('../services/gemini.service', () => ({
  analyzeResumeWithAI: vi.fn().mockResolvedValue({
    source: 'ai',
    looksLikeResume: true,
    profile: {
      name: 'Jane Doe',
      email: 'jane@example.com',
      phone: '',
      summary: '',
      education: [],
      skills: ['TypeScript'],
      projects: [],
      experience: [],
      certifications: [],
      achievements: [],
      languages: [],
    },
  }),
}));

import app from '../server';
import prisma from '../db';
import * as supabase from '@supabase/supabase-js';
import { analyzeResumeWithAI } from '../services/gemini.service';
import {
  createUserRateLimiter,
  ONE_HOUR_MS,
  resetRateLimiters,
} from '../middleware/rate-limit';

const { __getUserMock } = supabase as any;

function mockAuthAs(userId: string) {
  __getUserMock.mockResolvedValue({
    data: { user: { id: `supa-${userId}`, email: `${userId}@example.com` } },
    error: null,
  });
  (prisma.user.findUnique as any).mockResolvedValue({
    id: userId,
    supabaseUserId: `supa-${userId}`,
    email: `${userId}@example.com`,
    name: userId,
  });
}

function makeMockRes() {
  const headers: Record<string, string> = {};
  const res: any = {
    statusCode: 200,
    body: undefined,
    setHeader: vi.fn((name: string, value: string) => {
      headers[name] = value;
    }),
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((payload: unknown) => {
      res.body = payload;
      return res;
    }),
    headers,
  };
  return res as Response & { statusCode: number; body: any; headers: Record<string, string> };
}

describe('Per-user Rate Limiter Middleware (S-9 / NFR-16)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimiters();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('createUserRateLimiter unit behavior', () => {
    it('allows requests within the limit, blocks after reaching it with 429 + Retry-After, and isolates users', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));

      const limiter = createUserRateLimiter({
        windowMs: ONE_HOUR_MS,
        max: 3,
        message: 'Rate limit exceeded',
      });

      const run = (userId: string) => {
        const req = { user: { id: userId } } as unknown as Request;
        const res = makeMockRes();
        const next = vi.fn() as unknown as NextFunction;
        limiter(req, res, next);
        return { res, next };
      };

      // User A: 3 requests succeed
      for (let i = 0; i < 3; i++) {
        const { res, next } = run('user-a');
        expect(next).toHaveBeenCalledTimes(1);
        expect(res.headers['X-RateLimit-Limit']).toBe('3');
        expect(res.headers['X-RateLimit-Remaining']).toBe(String(2 - i));
      }

      // User A: 4th request returns 429
      const blocked = run('user-a');
      expect(blocked.next).not.toHaveBeenCalled();
      expect(blocked.res.statusCode).toBe(429);
      expect(blocked.res.body).toEqual({ success: false, message: 'Rate limit exceeded' });
      expect(blocked.res.headers['Retry-After']).toBe('3600');
      expect(blocked.res.headers['X-RateLimit-Remaining']).toBe('0');

      // User B: independent bucket, still allowed
      const userB = run('user-b');
      expect(userB.next).toHaveBeenCalledTimes(1);
      expect(userB.res.headers['X-RateLimit-Remaining']).toBe('2');
    });

    it('resets the limit after the one-hour window elapses', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));

      const limiter = createUserRateLimiter({
        windowMs: ONE_HOUR_MS,
        max: 2,
        message: 'Too many requests',
      });

      const call = () => {
        const req = { user: { id: 'user-a' } } as unknown as Request;
        const res = makeMockRes();
        const next = vi.fn();
        limiter(req, res, next);
        return { res, next };
      };

      expect(call().next).toHaveBeenCalledTimes(1);
      expect(call().next).toHaveBeenCalledTimes(1);
      expect(call().res.statusCode).toBe(429);

      // 59 minutes later: still blocked
      vi.advanceTimersByTime(59 * 60 * 1000);
      const stillBlocked = call();
      expect(stillBlocked.next).not.toHaveBeenCalled();
      expect(stillBlocked.res.statusCode).toBe(429);
      expect(stillBlocked.res.headers['Retry-After']).toBe('60');

      // Past the 1-hour mark: allowed again
      vi.advanceTimersByTime(60 * 1000 + 1);
      const allowedAgain = call();
      expect(allowedAgain.next).toHaveBeenCalledTimes(1);
    });
  });

  describe('Endpoint enforcement (route integration)', () => {
    it('POST /api/sessions/:id/voice-token enforces 5 requests/hour per user', async () => {
      mockAuthAs('user-vt-1');
      (prisma.session.findFirst as any).mockResolvedValue({
        id: 'sess-1',
        userId: 'user-vt-1',
        role: 'software-engineer',
        status: 'LIVE',
      });

      for (let i = 0; i < 5; i++) {
        const res = await request(app)
          .post('/api/sessions/sess-1/voice-token')
          .set('Authorization', 'Bearer token');
        expect(res.status).toBe(200);
      }

      const blocked = await request(app)
        .post('/api/sessions/sess-1/voice-token')
        .set('Authorization', 'Bearer token');
      expect(blocked.status).toBe(429);
      expect(blocked.headers['retry-after']).toBeDefined();
      expect(blocked.body).toEqual({
        success: false,
        message: 'Too many voice session requests. Please wait before starting another interview.',
      });

      // Another user is unaffected
      mockAuthAs('user-vt-2');
      (prisma.session.findFirst as any).mockResolvedValue({
        id: 'sess-2',
        userId: 'user-vt-2',
        role: 'software-engineer',
        status: 'LIVE',
      });
      const otherUser = await request(app)
        .post('/api/sessions/sess-2/voice-token')
        .set('Authorization', 'Bearer token');
      expect(otherUser.status).toBe(200);
    });

    it('POST /api/sessions/:id/next-question enforces 60 requests/hour per user', async () => {
      mockAuthAs('user-nq-1');

      for (let i = 0; i < 60; i++) {
        const res = await request(app)
          .post('/api/sessions/sess-1/next-question')
          .set('Authorization', 'Bearer token')
          .send({});
        expect(res.status).toBe(200);
      }

      const blocked = await request(app)
        .post('/api/sessions/sess-1/next-question')
        .set('Authorization', 'Bearer token')
        .send({});
      expect(blocked.status).toBe(429);
      expect(blocked.headers['retry-after']).toBeDefined();
      expect(blocked.body).toEqual({
        success: false,
        message: 'Too many interview question requests. Please wait a while before continuing.',
      });
    });

    it('POST /api/resume/analyze enforces 5 requests/hour per user before file/Gemini processing', async () => {
      mockAuthAs('user-res-1');
      (prisma.resume.create as any).mockResolvedValue({
        id: 'res-1',
        fileName: 'cv.pdf',
        createdAt: new Date(),
      });

      for (let i = 0; i < 5; i++) {
        const res = await request(app)
          .post('/api/resume/analyze')
          .set('Authorization', 'Bearer token')
          .attach('resume', Buffer.from('%PDF-1.4 mock'), 'cv.pdf');
        expect(res.status).toBe(200);
      }

      expect(analyzeResumeWithAI).toHaveBeenCalledTimes(5);

      const blocked = await request(app)
        .post('/api/resume/analyze')
        .set('Authorization', 'Bearer token')
        .attach('resume', Buffer.from('%PDF-1.4 mock'), 'cv.pdf');
      expect(blocked.status).toBe(429);
      expect(blocked.headers['retry-after']).toBeDefined();
      expect(blocked.body).toEqual({
        success: false,
        message: 'Too many resume analysis requests. Please wait before uploading another resume.',
      });
      // Middleware ran before multer + Gemini
      expect(analyzeResumeWithAI).toHaveBeenCalledTimes(5);
    });

    it('POST /api/sessions/:id/feedback/retry enforces 5 requests/hour per user', async () => {
      mockAuthAs('user-fb-1');
      (prisma.session.findFirst as any).mockResolvedValue({
        id: 'sess-1',
        userId: 'user-fb-1',
        status: 'ENDED',
      });
      (prisma.$transaction as any).mockImplementation(async (cb: any) =>
        cb({
          feedback: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
          job: { create: vi.fn().mockResolvedValue({ id: 'job-1' }) },
        })
      );

      for (let i = 0; i < 5; i++) {
        const res = await request(app)
          .post('/api/sessions/sess-1/feedback/retry')
          .set('Authorization', 'Bearer token');
        expect(res.status).toBe(200);
      }

      const blocked = await request(app)
        .post('/api/sessions/sess-1/feedback/retry')
        .set('Authorization', 'Bearer token');
      expect(blocked.status).toBe(429);
      expect(blocked.headers['retry-after']).toBeDefined();
      expect(blocked.body).toEqual({
        success: false,
        message: 'Too many feedback retry requests. Please wait before trying again.',
      });
    });
  });
});
