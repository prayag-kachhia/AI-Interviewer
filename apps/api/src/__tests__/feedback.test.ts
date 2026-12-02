import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../server';
import prisma from '../db';
import {
  handleSessionEnded,
  saveFeedback,
  recordNextQuestionUsage,
  mergeNextQuestionUsage,
  mergeEvaluatorUsage,
} from '../services/feedback.service';
import { evaluateTranscript, NoCandidateAnswersError } from '../services/evaluator.service';
import { isTransientError, processNextJob } from '../services/job-queue.service';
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
    session: { findFirst: vi.fn(), findUniqueOrThrow: vi.fn() },
    turn: { update: vi.fn(), updateMany: vi.fn(), delete: vi.fn(), deleteMany: vi.fn() },
    feedback: { findUnique: vi.fn(), upsert: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
    job: { create: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock('../services/evaluator.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/evaluator.service')>();
  return {
    ...actual,
    evaluateTranscript: vi.fn(),
  };
});

import * as supabase from '@supabase/supabase-js';
const { __getUserMock } = supabase as any;

const USER = { id: 'user-1', supabaseUserId: 'supabase-user-1', email: 'shaurya@example.com', name: 'Shaurya' };
const SESSION = {
  id: 'sess-1',
  userId: USER.id,
  role: 'backend-developer',
  status: 'ENDED',
  startedAt: new Date(),
  endedAt: new Date(),
  createdAt: new Date(),
};
const TURNS = [
  { id: 't1', sessionId: 'sess-1', turnIndex: 1, speaker: 'AI', text: 'Tell me about an API.', timestampSec: 1, createdAt: new Date() },
  { id: 't2', sessionId: 'sess-1', turnIndex: 2, speaker: 'CANDIDATE', text: 'I built one.', timestampSec: 5, createdAt: new Date() },
];
const JOB = {
  id: 'job-1', type: 'session.ended', sessionId: 'sess-1', payload: {}, status: 'processing',
  attempts: 1, availableAt: new Date(), lockedBy: 'w', lockedAt: new Date(), lastError: null, createdAt: new Date(), updatedAt: new Date(),
};
const SCORES = [
  {
    category: 'Communication',
    score: 4,
    comment: 'Clear.',
    strengths: ['Concise and clear explanations.'],
    improvements: ['Could elaborate on architecture choices.'],
    quote: 'I built one.',
  },
  {
    category: 'Technical depth',
    score: 3,
    comment: 'Surface level.',
    strengths: ['Basic knowledge demonstrated.'],
    improvements: ['Include specific technical trade-offs.'],
    quote: 'I built one.',
  },
  {
    category: 'Structure',
    score: 4,
    comment: 'Organised.',
    strengths: ['Well-structured approach.'],
    improvements: ['Could structure with STAR.'],
    quote: 'I built one.',
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimiters();
  __getUserMock.mockResolvedValue({ data: { user: { id: USER.supabaseUserId, email: USER.email } }, error: null });
  (prisma.user.findUnique as any).mockResolvedValue({ ...USER, passwordHash: 'x' });
});

describe('FB3 — session.ended job handler', () => {
  it('given a session.ended job, then the evaluator writes ready feedback for that session', async () => {
    (prisma.session.findUniqueOrThrow as any).mockResolvedValueOnce({ ...SESSION, turns: TURNS });
    const PER_ANSWER = [
      {
        question: 'What is database normalization?',
        summary: 'Explained normalization and reducing data redundancy.',
        strengths: ['Accurately explained normalization'],
        improvements: ['Discuss trade-offs involving joins'],
      },
    ];

    vi.mocked(evaluateTranscript).mockResolvedValueOnce({
      summary: 'Solid.',
      scores: SCORES,
      perAnswer: PER_ANSWER,
    });

    await handleSessionEnded(JOB);

    expect(evaluateTranscript).toHaveBeenCalledWith(
      { roleId: 'backend-developer', turns: TURNS },
      {}
    );
    expect(prisma.feedback.upsert).toHaveBeenCalledWith({
      where: { sessionId: 'sess-1' },
      create: { sessionId: 'sess-1', status: 'ready', summary: 'Solid.', scores: { scores: SCORES, perAnswer: PER_ANSWER, }, error: null },
      update: { status: 'ready', summary: 'Solid.', scores: { scores: SCORES, perAnswer: PER_ANSWER, }, error: null },
    });
    expect(prisma.job.create).toHaveBeenCalledWith({
      data: {
        type: 'insights.refresh',
        sessionId: 'sess-1',
        payload: { userId: 'user-1' },
      },
    });
  });

  it('given a permanent evaluator failure, feedback is marked failed immediately and error rethrown (NFR-04)', async () => {
    (prisma.session.findUniqueOrThrow as any).mockResolvedValueOnce({ ...SESSION, turns: TURNS });
    vi.mocked(evaluateTranscript).mockRejectedValueOnce(new Error('GEMINI_API_KEY is not configured'));

    await expect(handleSessionEnded(JOB)).rejects.toThrow('GEMINI_API_KEY is not configured');

    expect(prisma.feedback.upsert).toHaveBeenCalledWith({
      where: { sessionId: 'sess-1' },
      create: {
        sessionId: 'sess-1',
        status: 'failed',
        summary: null,
        scores: [],
        error: 'GEMINI_API_KEY is not configured',
      },
      update: {
        status: 'failed',
        summary: null,
        scores: [],
        error: 'GEMINI_API_KEY is not configured',
      },
    });
    expect(prisma.turn.update).not.toHaveBeenCalled();
    expect(prisma.turn.updateMany).not.toHaveBeenCalled();
    expect(prisma.turn.delete).not.toHaveBeenCalled();
    expect(prisma.turn.deleteMany).not.toHaveBeenCalled();
  });

  it('given a transient error on attempt < MAX_ATTEMPTS, feedback is NOT marked failed so it remains pending for retry', async () => {
    (prisma.session.findUniqueOrThrow as any).mockResolvedValueOnce({ ...SESSION, turns: TURNS });
    vi.mocked(evaluateTranscript).mockRejectedValueOnce(new Error('Evaluation timed out after 12000 ms'));

    await expect(handleSessionEnded(JOB)).rejects.toThrow('timed out');

    // Feedback should NOT be marked failed on transient retry
    expect(prisma.feedback.upsert).not.toHaveBeenCalled();
    expect(prisma.job.create).not.toHaveBeenCalled();
  });

  it('given a transient error on attempt >= MAX_ATTEMPTS, feedback is marked failed on the final attempt', async () => {
    const finalJob = { ...JOB, attempts: 3 };
    (prisma.session.findUniqueOrThrow as any).mockResolvedValueOnce({ ...SESSION, turns: TURNS });
    vi.mocked(evaluateTranscript).mockRejectedValueOnce(new Error('Evaluation timed out after 12000 ms'));

    await expect(handleSessionEnded(finalJob)).rejects.toThrow('timed out');

    expect(prisma.job.create).not.toHaveBeenCalled();

    expect(prisma.feedback.upsert).toHaveBeenCalledWith({
      where: { sessionId: 'sess-1' },
      create: {
        sessionId: 'sess-1',
        status: 'failed',
        summary: null,
        scores: [],
        error: 'Evaluation timed out after 12000 ms',
      },
      update: {
        status: 'failed',
        summary: null,
        scores: [],
        error: 'Evaluation timed out after 12000 ms',
      },
    });
  });

  it('given a retried job that previously failed transiently, subsequent success writes ready feedback', async () => {
    const retriedJob = { ...JOB, attempts: 2 };
    (prisma.session.findUniqueOrThrow as any).mockResolvedValueOnce({ ...SESSION, turns: TURNS });
    vi.mocked(evaluateTranscript).mockResolvedValueOnce({ summary: 'Solid.', scores: SCORES });

    await handleSessionEnded(retriedJob);

    expect(prisma.feedback.upsert).toHaveBeenCalledWith({
      where: { sessionId: 'sess-1' },
      create: { sessionId: 'sess-1', status: 'ready', summary: 'Solid.', scores: SCORES, error: null },
      update: { status: 'ready', summary: 'Solid.', scores: SCORES, error: null },
    });
  });

  it.each([
    { level: 'entry', expectedDifficulty: 'basic' },
    { level: 'mid', expectedDifficulty: 'intermediate' },
    { level: 'senior', expectedDifficulty: 'advanced' },
  ])(
    'forwards session level "$level" as difficulty "$expectedDifficulty" to evaluateTranscript (FX-4)',
    async ({ level, expectedDifficulty }) => {
      (prisma.session.findUniqueOrThrow as any).mockResolvedValueOnce({
        ...SESSION,
        level,
        jobContext: 'Backend API role',
        turns: TURNS,
      });
      vi.mocked(evaluateTranscript).mockResolvedValueOnce({ summary: 'Solid.', scores: SCORES });

      await handleSessionEnded(JOB);

      expect(evaluateTranscript).toHaveBeenCalledWith(
        {
          roleId: 'backend-developer',
          turns: TURNS,
          difficulty: expectedDifficulty,
          jobContext: 'Backend API role',
        },
        {}
      );
    }
  );

  it.each([null, undefined, '', '   ', 'principal', 'constructor'])(
    'forwards difficulty: undefined when session level is missing or unsupported (%j) (FX-4)',
    async (level) => {
      (prisma.session.findUniqueOrThrow as any).mockResolvedValueOnce({
        ...SESSION,
        level,
        turns: TURNS,
      });
      vi.mocked(evaluateTranscript).mockResolvedValueOnce({ summary: 'Solid.', scores: SCORES });

      await handleSessionEnded(JOB);

      expect(evaluateTranscript).toHaveBeenCalledWith(
        {
          roleId: 'backend-developer',
          turns: TURNS,
          difficulty: undefined,
          jobContext: undefined,
        },
        {}
      );
    }
  );
  it('given a session with no candidate answers, saves error: "no_answers" without failing the job or calling the evaluator (FX-3)', async () => {
    const aiOnlyTurns = [
      { id: 't1', sessionId: 'sess-1', turnIndex: 1, speaker: 'AI', text: 'Tell me about an API.', timestampSec: 1, createdAt: new Date() },
    ];
    (prisma.session.findUniqueOrThrow as any).mockResolvedValueOnce({ ...SESSION, turns: aiOnlyTurns });

    await expect(handleSessionEnded(JOB)).resolves.toBeUndefined();

    expect(evaluateTranscript).not.toHaveBeenCalled();
    expect(prisma.job.create).not.toHaveBeenCalled();
    expect(prisma.feedback.upsert).toHaveBeenCalledWith({
      where: { sessionId: 'sess-1' },
      create: {
        sessionId: 'sess-1',
        status: 'failed',
        summary: null,
        scores: [],
        error: 'no_answers',
      },
      update: {
        status: 'failed',
        summary: null,
        scores: [],
        error: 'no_answers',
      },
    });
  });

  it('given evaluateTranscript throws NoCandidateAnswersError, saves error: "no_answers" without failing the job (FX-3)', async () => {
    (prisma.session.findUniqueOrThrow as any).mockResolvedValueOnce({ ...SESSION, turns: TURNS });
    vi.mocked(evaluateTranscript).mockRejectedValueOnce(new NoCandidateAnswersError());

    await expect(handleSessionEnded(JOB)).resolves.toBeUndefined();

    expect(prisma.job.create).not.toHaveBeenCalled();
    expect(prisma.feedback.upsert).toHaveBeenCalledWith({
      where: { sessionId: 'sess-1' },
      create: {
        sessionId: 'sess-1',
        status: 'failed',
        summary: null,
        scores: [],
        error: 'no_answers',
      },
      update: {
        status: 'failed',
        summary: null,
        scores: [],
        error: 'no_answers',
      },
    });
  });

  it('completes the job cleanly (no failed job) when session has no candidate answers via processNextJob (FX-3)', async () => {
    (prisma.$transaction as any).mockImplementationOnce(async (callback: any) => {
      return callback({
        $executeRaw: vi.fn(),
        $queryRaw: vi.fn().mockResolvedValueOnce([JOB]),
      });
    });
    (prisma.session.findUniqueOrThrow as any).mockResolvedValueOnce({ ...SESSION, turns: [] });
    (prisma.job.update as any).mockResolvedValueOnce({ ...JOB, status: 'completed' });

    const claimed = await processNextJob('worker-test', handleSessionEnded);

    expect(claimed).toEqual(JOB);
    expect(prisma.job.update).toHaveBeenCalledWith({
      where: { id: JOB.id },
      data: { status: 'completed', lockedBy: null, lockedAt: null },
    });
  });
});

describe('isTransientError classification (Issue #162)', () => {
  it('identifies HTTP 429 as transient', () => {
    expect(isTransientError({ status: 429, message: 'Too Many Requests' })).toBe(true);
    expect(isTransientError({ statusCode: 429 })).toBe(true);
    expect(isTransientError(new Error('429 Resource Exhausted'))).toBe(true);
  });

  it('identifies HTTP 5xx (500–599) as transient, but not arbitrary codes > 599', () => {
    expect(isTransientError({ status: 500 })).toBe(true);
    expect(isTransientError({ status: 501 })).toBe(true);
    expect(isTransientError({ status: 502 })).toBe(true);
    expect(isTransientError({ status: 503 })).toBe(true);
    expect(isTransientError({ status: 504 })).toBe(true);
    expect(isTransientError({ status: 599 })).toBe(true);
    expect(isTransientError({ status: 600 })).toBe(false);
    expect(isTransientError({ status: 999 })).toBe(false);
    expect(isTransientError(new Error('501 Not Implemented'))).toBe(true);
    expect(isTransientError(new Error('503 Service Unavailable'))).toBe(true);
    expect(isTransientError(new Error('504 Gateway Timeout'))).toBe(true);
    expect(isTransientError(new Error('599 Network Connect Timeout'))).toBe(true);
    expect(isTransientError(new Error('600 Unknown Error'))).toBe(false);
    expect(isTransientError(new Error('999 Custom Error'))).toBe(false);
    expect(isTransientError(new Error('Service is UNAVAILABLE'))).toBe(true);
  });

  it('identifies timeout and abort errors as transient', () => {
    expect(isTransientError(new Error('Evaluation timed out after 12000 ms'))).toBe(true);
    expect(isTransientError(new Error('The operation was aborted'))).toBe(true);
    expect(isTransientError(new Error('API request timeout'))).toBe(true);
  });

  it('identifies permanent client and auth errors as NOT transient', () => {
    expect(isTransientError({ status: 400 })).toBe(false);
    expect(isTransientError({ status: 401 })).toBe(false);
    expect(isTransientError({ status: 402, message: 'Your prepayment credits are depleted' })).toBe(false);
    expect(isTransientError({ status: 403 })).toBe(false);
    expect(isTransientError({ status: 404 })).toBe(false);
    expect(isTransientError({ status: 422 })).toBe(false);
    expect(isTransientError(new Error('GEMINI_API_KEY is not configured'))).toBe(false);
    expect(isTransientError(new Error('The transcript has no candidate answers to evaluate'))).toBe(false);
    expect(isTransientError(new Error('The evaluator did not return valid JSON'))).toBe(false);
  });
});

describe('processNextJob unit tests with mocked Prisma (Issue #162)', () => {
  it('requeues job to pending and returns null when handler throws transient error and attempts < MAX_ATTEMPTS', async () => {
    (prisma.$transaction as any).mockImplementationOnce(async (callback: any) => {
      return callback({
        $executeRaw: vi.fn(),
        $queryRaw: vi.fn().mockResolvedValueOnce([{ ...JOB, attempts: 1 }]),
      });
    });
    (prisma.job.update as any).mockResolvedValueOnce({ ...JOB, status: 'pending' });

    const result = await processNextJob('worker-test', async () => {
      throw new Error('Evaluation timed out after 12000 ms');
    });

    expect(result).toBeNull();
    expect(prisma.job.update).toHaveBeenCalledWith({
      where: { id: JOB.id },
      data: {
        status: 'pending',
        lastError: 'Evaluation timed out after 12000 ms',
        availableAt: expect.any(Date),
        lockedBy: null,
        lockedAt: null,
      },
    });
  });

  it('marks job failed and rethrows when handler throws permanent error on attempt 1', async () => {
    (prisma.$transaction as any).mockImplementationOnce(async (callback: any) => {
      return callback({
        $executeRaw: vi.fn(),
        $queryRaw: vi.fn().mockResolvedValueOnce([{ ...JOB, attempts: 1 }]),
      });
    });
    (prisma.job.update as any).mockResolvedValueOnce({ ...JOB, status: 'failed' });

    await expect(
      processNextJob('worker-test', async () => {
        throw new Error('GEMINI_API_KEY is not configured');
      })
    ).rejects.toThrow('GEMINI_API_KEY is not configured');

    expect(prisma.job.update).toHaveBeenCalledWith({
      where: { id: JOB.id },
      data: {
        status: 'failed',
        lastError: 'GEMINI_API_KEY is not configured',
        lockedBy: null,
        lockedAt: null,
      },
    });
  });

  it('marks job failed and rethrows on transient error when attempts >= MAX_ATTEMPTS', async () => {
    (prisma.$transaction as any).mockImplementationOnce(async (callback: any) => {
      return callback({
        $executeRaw: vi.fn(),
        $queryRaw: vi.fn().mockResolvedValueOnce([{ ...JOB, attempts: 3 }]),
      });
    });
    (prisma.job.update as any).mockResolvedValueOnce({ ...JOB, status: 'failed' });

    await expect(
      processNextJob('worker-test', async () => {
        throw new Error('Evaluation timed out after 12000 ms');
      })
    ).rejects.toThrow('Evaluation timed out after 12000 ms');

    expect(prisma.job.update).toHaveBeenCalledWith({
      where: { id: JOB.id },
      data: {
        status: 'failed',
        lastError: 'Evaluation timed out after 12000 ms',
        lockedBy: null,
        lockedAt: null,
      },
    });
  });
});

describe('FB3 — GET /api/sessions/:id/feedback', () => {
  const get = (id: string) =>
    request(app).get(`/api/sessions/${id}/feedback`).set('Authorization', 'Bearer valid-supabase-token');

  it("given the candidate's own session and no feedback yet, then it is pending", async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce(SESSION);
    (prisma.feedback.findUnique as any).mockResolvedValueOnce(null);

    const res = await get('sess-1');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ sessionId: 'sess-1', status: 'pending' });
  });

  it('given feedback has been written, then it is returned', async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce(SESSION);
    (prisma.feedback.findUnique as any).mockResolvedValueOnce({
      id: 'f1', sessionId: 'sess-1', status: 'ready', summary: 'Solid.', scores: SCORES,
      createdAt: new Date(), updatedAt: new Date(),
    });

    const res = await get('sess-1');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ sessionId: 'sess-1', status: 'ready', summary: 'Solid.', scores: SCORES });
  });

  it('given feedback has perAnswer data, then perAnswer is returned in the API response (PN-9, #174)', async () => {
    const PER_ANSWER = [
      {
        question: 'What is database normalization?',
        summary: 'Explained 1NF, 2NF, 3NF reducing data redundancy.',
        strengths: ['Accurate normalization definitions'],
        improvements: ['Mention performance overhead of multi-table joins'],
      },
    ];

    (prisma.session.findFirst as any).mockResolvedValueOnce(SESSION);
    (prisma.feedback.findUnique as any).mockResolvedValueOnce({
      id: 'f1',
      sessionId: 'sess-1',
      status: 'ready',
      summary: 'Solid.',
      scores: {
        scores: SCORES,
        perAnswer: PER_ANSWER,
      },
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await get('sess-1');

    expect(res.status).toBe(200);
    expect(res.body.data.sessionId).toBe('sess-1');
    expect(res.body.data.status).toBe('ready');
    expect(res.body.data.scores).toEqual(SCORES);
    expect(res.body.data.perAnswer).toEqual(PER_ANSWER);
  });

  it('handleSessionEnded saves perAnswer when returned by evaluator (PN-9, #174)', async () => {
    const PER_ANSWER = [
      {
        question: 'Describe REST idempotency.',
        summary: 'Defined idempotent HTTP methods correctly.',
        strengths: ['Accurate HTTP semantics'],
        improvements: ['Include example of idempotent retry logic'],
      },
    ];

    (prisma.session.findUniqueOrThrow as any).mockResolvedValueOnce({ ...SESSION, turns: TURNS });
    vi.mocked(evaluateTranscript).mockResolvedValueOnce({
      summary: 'Solid.',
      scores: SCORES,
      perAnswer: PER_ANSWER,
    });

    await handleSessionEnded(JOB);

    expect(prisma.feedback.upsert).toHaveBeenCalledWith({
      where: { sessionId: 'sess-1' },
      create: {
        sessionId: 'sess-1',
        status: 'ready',
        summary: 'Solid.',
        scores: {
          scores: SCORES,
          perAnswer: PER_ANSWER,
        },
        error: null,
      },
      update: {
        status: 'ready',
        summary: 'Solid.',
        scores: {
          scores: SCORES,
          perAnswer: PER_ANSWER,
        },
        error: null,
      },
    });
  });

  it('handleSessionEnded saves ready feedback without perAnswer when evaluator omits perAnswer (Issue #174 review fix)', async () => {
    (prisma.session.findUniqueOrThrow as any).mockResolvedValueOnce({ ...SESSION, turns: TURNS });
    vi.mocked(evaluateTranscript).mockResolvedValueOnce({
      summary: 'Solid performance overall.',
      scores: SCORES,
      perAnswer: undefined,
    });

    await handleSessionEnded(JOB);

    expect(evaluateTranscript).toHaveBeenCalledWith(
      { roleId: SESSION.role, turns: TURNS },
      {}
    );

    expect(prisma.feedback.upsert).toHaveBeenCalledWith({
      where: { sessionId: 'sess-1' },
      create: {
        sessionId: 'sess-1',
        status: 'ready',
        summary: 'Solid performance overall.',
        scores: SCORES,
        error: null,
      },
      update: {
        status: 'ready',
        summary: 'Solid performance overall.',
        scores: SCORES,
        error: null,
      },
    });
  });

  it('given feedback failed due to no candidate answers, returns error: "no_answers" (FX-3)', async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce(SESSION);
    (prisma.feedback.findUnique as any).mockResolvedValueOnce({
      id: 'f1',
      sessionId: 'sess-1',
      status: 'failed',
      summary: null,
      scores: [],
      error: 'no_answers',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await get('sess-1');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      sessionId: 'sess-1',
      status: 'failed',
      error: 'no_answers',
    });
  });

  it('given feedback failed for an internal error, omits raw internal error details (NFR-09)', async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce(SESSION);
    (prisma.feedback.findUnique as any).mockResolvedValueOnce({
      id: 'f1',
      sessionId: 'sess-1',
      status: 'failed',
      summary: null,
      scores: [],
      error: 'GEMINI_API_KEY is not configured',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await get('sess-1');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ sessionId: 'sess-1', status: 'failed' });
    expect(res.body.data.error).toBeUndefined();
  });

  it("given another candidate's session, then 404 (FR-27)", async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce(null);

    const res = await get('someone-elses');

    expect(res.status).toBe(404);
    expect(prisma.feedback.findUnique).not.toHaveBeenCalled();
  });

  // Test 4: Deleted session feedback
  it('TEST 4: given a deleted session, then retrieving feedback returns 404', async () => {
    // Once session is deleted, getOwnedSession returns null/NotFoundError
    (prisma.session.findFirst as any).mockResolvedValueOnce(null);

    const res = await get('deleted-sess-1');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Resource not found');
    expect(prisma.feedback.findUnique).not.toHaveBeenCalled();
  });

  it('given no token, then 401', async () => {
    const res = await request(app).get('/api/sessions/sess-1/feedback');
    expect(res.status).toBe(401);
  });
});

describe('Retry Feedback Evaluation (Issue #92)', () => {
  const retry = (id: string, token: string = 'Bearer valid-supabase-token') =>
    request(app).post(`/api/sessions/${id}/feedback/retry`).set('Authorization', token);

  it('TEST 1: owner can retry failed feedback, changing status to pending and enqueueing a session.ended job in one transaction', async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce({ ...SESSION, status: 'ENDED' });

    (prisma.$transaction as any).mockImplementationOnce(async (callback: any) => {
      const tx = {
        feedback: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        job: {
          create: vi.fn().mockResolvedValue({ id: 'job-retry-1', type: 'session.ended', sessionId: 'sess-1', status: 'pending' }),
        },
      };
      return callback(tx);
    });

    const res = await retry('sess-1');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ sessionId: 'sess-1', status: 'pending' });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it("TEST 2: another user's session cannot be retried, returning 404 (FR-27) without creating a job", async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce(null);

    const res = await retry('someone-elses');

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Resource not found');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('TEST 3: cannot retry ready feedback, returning 409 Conflict without creating a job', async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce({ ...SESSION, status: 'ENDED' });

    (prisma.$transaction as any).mockImplementationOnce(async (callback: any) => {
      const tx = {
        feedback: {
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        job: {
          create: vi.fn(),
        },
      };
      return callback(tx);
    });

    const res = await retry('sess-1');

    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Only failed feedback evaluations can be retried');
  });

  it('TEST 4: cannot retry pending feedback, returning 409 Conflict without creating duplicate jobs', async () => {
    (prisma.session.findFirst as any).mockResolvedValueOnce({ ...SESSION, status: 'ENDED' });

    (prisma.$transaction as any).mockImplementationOnce(async (callback: any) => {
      const tx = {
        feedback: {
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        job: {
          create: vi.fn(),
        },
      };
      return callback(tx);
    });

    const res = await retry('sess-1');

    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Only failed feedback evaluations can be retried');
  });

  it('TEST 5: concurrent retry requests: atomic updateMany allows exactly one retry to succeed while other receives 409', async () => {
    (prisma.session.findFirst as any).mockResolvedValue({ ...SESSION, status: 'ENDED' });

    let callCount = 0;
    (prisma.$transaction as any).mockImplementation(async (callback: any) => {
      callCount++;
      const count = callCount === 1 ? 1 : 0;
      const tx = {
        feedback: {
          updateMany: vi.fn().mockResolvedValue({ count }),
        },
        job: {
          create: vi.fn().mockResolvedValue({ id: 'job-1', type: 'session.ended', sessionId: 'sess-1', status: 'pending' }),
        },
      };
      return callback(tx);
    });

    const [res1, res2] = await Promise.all([retry('sess-1'), retry('sess-1')]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);
  });

  it('TEST 6: interview transcript remains unchanged: turns and candidate answers are read-only (NFR-04)', async () => {
    const originalTurns = structuredClone(TURNS);

    (prisma.session.findFirst as any).mockResolvedValueOnce({ ...SESSION, status: 'ENDED' });

    (prisma.$transaction as any).mockImplementationOnce(async (callback: any) => {
      const tx = {
        feedback: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        job: {
          create: vi.fn().mockResolvedValue({ id: 'job-retry-1', type: 'session.ended', sessionId: 'sess-1', status: 'pending' }),
        },
      };
      return callback(tx);
    });

    const res = await retry('sess-1');
    expect(res.status).toBe(200);

    expect(TURNS).toEqual(originalTurns);
    expect(prisma.turn.update).not.toHaveBeenCalled();
    expect(prisma.turn.updateMany).not.toHaveBeenCalled();
    expect(prisma.turn.delete).not.toHaveBeenCalled();
    expect(prisma.turn.deleteMany).not.toHaveBeenCalled();
  });
});

describe('Feedback Token Usage (S-8 / NFR-16)', () => {
  it('saveFeedback persists usage when supplied', async () => {
    const mockUsage = {
      promptTokens: 1000,
      outputTokens: 500,
      totalTokens: 1500,
      evaluator: { promptTokens: 1000, outputTokens: 500, totalTokens: 1500 },
    };
    (prisma.feedback.upsert as any).mockResolvedValueOnce({
      id: 'fb-1',
      sessionId: 'sess-1',
      status: 'ready',
      usage: mockUsage,
    });

    await saveFeedback({
      sessionId: 'sess-1',
      status: 'ready',
      summary: 'Great job',
      usage: mockUsage,
    });

    expect(prisma.feedback.upsert).toHaveBeenCalledWith({
      where: { sessionId: 'sess-1' },
      create: {
        sessionId: 'sess-1',
        status: 'ready',
        summary: 'Great job',
        scores: [],
        error: null,
        usage: mockUsage,
      },
      update: {
        status: 'ready',
        summary: 'Great job',
        scores: [],
        error: null,
        usage: mockUsage,
      },
    });
  });

  it('handleSessionEnded merges evaluator usageMetadata with existing nextQuestion usage', async () => {
    (prisma.session.findUniqueOrThrow as any).mockResolvedValueOnce({ ...SESSION, turns: TURNS });

    const existingNqUsage = {
      promptTokens: 800,
      outputTokens: 150,
      totalTokens: 950,
      nextQuestion: { promptTokens: 800, outputTokens: 150, totalTokens: 950, callCount: 2 },
    };

    (prisma.feedback.findUnique as any).mockResolvedValueOnce({
      usage: existingNqUsage,
    });

    vi.mocked(evaluateTranscript).mockResolvedValueOnce({
      summary: 'Solid evaluation',
      scores: [{ category: 'Problem Solving & Algorithms', score: 4, comment: 'Good approach', strengths: ['Clear explanation'], improvements: ['Could go deeper'], quote: 'I used binary search' }],
      usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 400, totalTokenCount: 1600 },
    });

    (prisma.feedback.upsert as any).mockResolvedValueOnce({});

    await handleSessionEnded({ id: 'job-1', type: 'session.ended', sessionId: 'sess-1', attempts: 1 } as any);

    expect(prisma.feedback.upsert).toHaveBeenCalledWith({
      where: { sessionId: 'sess-1' },
      create: expect.objectContaining({
        status: 'ready',
        usage: {
          promptTokens: 2000, // 1200 + 800
          outputTokens: 550, // 400 + 150
          totalTokens: 2550,
          evaluator: { promptTokens: 1200, outputTokens: 400, totalTokens: 1600 },
          nextQuestion: { promptTokens: 800, outputTokens: 150, totalTokens: 950, callCount: 2 },
        },
      }),
      update: expect.objectContaining({
        status: 'ready',
        usage: {
          promptTokens: 2000,
          outputTokens: 550,
          totalTokens: 2550,
          evaluator: { promptTokens: 1200, outputTokens: 400, totalTokens: 1600 },
          nextQuestion: { promptTokens: 800, outputTokens: 150, totalTokens: 950, callCount: 2 },
        },
      }),
    });
  });

  it('recordNextQuestionUsage updates usage for LIVE session when feedback already exists', async () => {
    const existingFeedback = {
      sessionId: 'sess-1',
      status: 'pending',
      usage: {
        promptTokens: 400,
        outputTokens: 80,
        totalTokens: 480,
        nextQuestion: { promptTokens: 400, outputTokens: 80, totalTokens: 480, callCount: 1 },
      },
    };

    const txMock = {
      session: { findUnique: vi.fn().mockResolvedValue({ status: 'LIVE' }) },
      feedback: {
        findUnique: vi.fn().mockResolvedValue(existingFeedback),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn(),
      },
    };
    (prisma.$transaction as any).mockImplementationOnce((fn: any) => fn(txMock));

    await recordNextQuestionUsage('sess-1', { promptTokenCount: 450, candidatesTokenCount: 90 });

    expect(txMock.feedback.updateMany).toHaveBeenCalledWith({
      where: { sessionId: 'sess-1', status: 'pending' },
      data: {
        usage: {
          promptTokens: 850,
          outputTokens: 170,
          totalTokens: 1020,
          nextQuestion: { promptTokens: 850, outputTokens: 170, totalTokens: 1020, callCount: 2 },
        },
      },
    });
    expect(txMock.feedback.create).not.toHaveBeenCalled();
  });

  it('recordNextQuestionUsage creates pending feedback record when none exists on LIVE session', async () => {
    const txMock = {
      session: { findUnique: vi.fn().mockResolvedValue({ status: 'LIVE' }) },
      feedback: {
        findUnique: vi.fn().mockResolvedValue(null),
        updateMany: vi.fn(),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    (prisma.$transaction as any).mockImplementationOnce((fn: any) => fn(txMock));

    await recordNextQuestionUsage('sess-1', { promptTokenCount: 500, candidatesTokenCount: 100 });

    expect(txMock.feedback.create).toHaveBeenCalledWith({
      data: {
        sessionId: 'sess-1',
        status: 'pending',
        usage: {
          promptTokens: 500,
          outputTokens: 100,
          totalTokens: 600,
          nextQuestion: { promptTokens: 500, outputTokens: 100, totalTokens: 600, callCount: 1 },
        },
      },
    });
    expect(txMock.feedback.updateMany).not.toHaveBeenCalled();
  });

  // Concurrency & race condition tests
  it('concurrency: recordNextQuestionUsage discards write if session has transitioned to ENDED', async () => {
    const txMock = {
      session: { findUnique: vi.fn().mockResolvedValue({ status: 'ENDED' }) },
      feedback: {
        findUnique: vi.fn(),
        updateMany: vi.fn(),
        create: vi.fn(),
      },
    };
    (prisma.$transaction as any).mockImplementationOnce((fn: any) => fn(txMock));

    await recordNextQuestionUsage('sess-ended', { promptTokenCount: 500, candidatesTokenCount: 100 });

    expect(txMock.feedback.findUnique).not.toHaveBeenCalled();
    expect(txMock.feedback.updateMany).not.toHaveBeenCalled();
    expect(txMock.feedback.create).not.toHaveBeenCalled();
  });

  it('concurrency: recordNextQuestionUsage discards write if feedback is already ready (evaluation complete)', async () => {
    const txMock = {
      session: { findUnique: vi.fn().mockResolvedValue({ status: 'LIVE' }) },
      feedback: {
        findUnique: vi.fn().mockResolvedValue({ status: 'ready', usage: {} }),
        updateMany: vi.fn(),
        create: vi.fn(),
      },
    };
    (prisma.$transaction as any).mockImplementationOnce((fn: any) => fn(txMock));

    await recordNextQuestionUsage('sess-ready', { promptTokenCount: 500, candidatesTokenCount: 100 });

    expect(txMock.feedback.updateMany).not.toHaveBeenCalled();
    expect(txMock.feedback.create).not.toHaveBeenCalled();
  });

  it('concurrency: simultaneous concurrent recordNextQuestionUsage calls serialize and preserve all increments (S-8 review)', async () => {
    // Stateful mock storage simulating database row state with mutex locking on session
    let feedbackRecord: any = null;
    let lockQueue = Promise.resolve();

    (prisma.$transaction as any).mockImplementation(async (callback: any) => {
      // Serialize transactions under the row lock
      const previousLock = lockQueue;
      let releaseLock: () => void;
      lockQueue = new Promise((resolve) => {
        releaseLock = resolve;
      });

      await previousLock;
      try {
        const tx = {
          $queryRaw: vi.fn().mockResolvedValue([{ id: 'sess-concurrent', status: 'LIVE' }]),
          session: {
            findUnique: vi.fn().mockResolvedValue({ status: 'LIVE' }),
          },
          feedback: {
            findUnique: vi.fn().mockImplementation(async () => {
              return feedbackRecord ? { ...feedbackRecord } : null;
            }),
            updateMany: vi.fn().mockImplementation(async ({ data }: any) => {
              if (feedbackRecord && feedbackRecord.status === 'pending') {
                feedbackRecord.usage = data.usage;
                return { count: 1 };
              }
              return { count: 0 };
            }),
            create: vi.fn().mockImplementation(async ({ data }: any) => {
              feedbackRecord = {
                sessionId: data.sessionId,
                status: data.status,
                usage: data.usage,
              };
              return feedbackRecord;
            }),
          },
        };
        return await callback(tx);
      } finally {
        releaseLock!();
      }
    });

    // Fire 3 simultaneous usage updates
    await Promise.all([
      recordNextQuestionUsage('sess-concurrent', { promptTokenCount: 100, candidatesTokenCount: 20 }),
      recordNextQuestionUsage('sess-concurrent', { promptTokenCount: 200, candidatesTokenCount: 40 }),
      recordNextQuestionUsage('sess-concurrent', { promptTokenCount: 300, candidatesTokenCount: 60 }),
    ]);

    expect(feedbackRecord).not.toBeNull();
    expect(feedbackRecord.status).toBe('pending');
    // Verify all 3 increments are accumulated without any lost updates
    expect(feedbackRecord.usage).toEqual({
      promptTokens: 600, // 100 + 200 + 300
      outputTokens: 120, // 20 + 40 + 60
      totalTokens: 720,
      nextQuestion: {
        promptTokens: 600,
        outputTokens: 120,
        totalTokens: 720,
        callCount: 3,
      },
    });
  });

  it('concurrency: race between endSession and in-flight usage write discards usage write (S-8 review)', async () => {
    let sessionStatus = 'LIVE';
    let lockQueue = Promise.resolve();

    (prisma.$transaction as any).mockImplementation(async (callback: any) => {
      const previousLock = lockQueue;
      let releaseLock: () => void;
      lockQueue = new Promise((resolve) => {
        releaseLock = resolve;
      });

      await previousLock;
      try {
        const tx = {
          $queryRaw: vi.fn().mockImplementation(async () => {
            return [{ id: 'sess-race', status: sessionStatus }];
          }),
          feedback: {
            findUnique: vi.fn(),
            updateMany: vi.fn(),
            create: vi.fn(),
          },
        };
        return await callback(tx);
      } finally {
        releaseLock!();
      }
    });

    // Simulate endSession running while a usage call is queued
    const writePromise = recordNextQuestionUsage('sess-race', { promptTokenCount: 500, candidatesTokenCount: 100 });

    // Session ends before lock is acquired by writePromise
    sessionStatus = 'ENDED';

    await writePromise;

    // Verify nothing was written since session was ENDED by the time lock was acquired
    expect(prisma.feedback.create).not.toHaveBeenCalled();
    expect(prisma.feedback.updateMany).not.toHaveBeenCalled();
  });

  describe('Gemini thinking tokens accounting (thoughtsTokenCount)', () => {
    it('mergeNextQuestionUsage correctly records thinking tokens and computes billable output tokens without double-counting', () => {
      const result = mergeNextQuestionUsage(null, {
        promptTokenCount: 500,
        candidatesTokenCount: 120,
        thoughtsTokenCount: 80,
        totalTokenCount: 700,
      });

      // Output tokens must be candidates + thoughts (120 + 80 = 200)
      expect(result.nextQuestion?.outputTokens).toBe(200);
      expect(result.nextQuestion?.candidatesTokens).toBe(120);
      expect(result.nextQuestion?.thoughtsTokens).toBe(80);
      expect(result.nextQuestion?.promptTokens).toBe(500);
      // Total tokens must equal prompt + output (500 + 200 = 700)
      expect(result.nextQuestion?.totalTokens).toBe(700);
      expect(result.nextQuestion?.callCount).toBe(1);

      // Top-level usage verification
      expect(result.promptTokens).toBe(500);
      expect(result.outputTokens).toBe(200);
      expect(result.totalTokens).toBe(700);
      expect(result.candidatesTokens).toBe(120);
      expect(result.thoughtsTokens).toBe(80);

      // Verify mathematical identity: total = prompt + candidates + thoughts
      expect(result.totalTokens).toBe(
        result.promptTokens + result.candidatesTokens! + result.thoughtsTokens!
      );
    });

    it('mergeNextQuestionUsage preserves backward-compatible structure when thoughtsTokenCount is absent', () => {
      const result = mergeNextQuestionUsage(null, {
        promptTokenCount: 500,
        candidatesTokenCount: 120,
        totalTokenCount: 620,
      });

      expect(result.nextQuestion?.outputTokens).toBe(120);
      expect(result.nextQuestion?.promptTokens).toBe(500);
      expect(result.nextQuestion?.totalTokens).toBe(620);
      expect(result.nextQuestion?.callCount).toBe(1);
      expect(result.nextQuestion?.thoughtsTokens).toBeUndefined();
      expect(result.nextQuestion?.candidatesTokens).toBeUndefined();

      expect(result.promptTokens).toBe(500);
      expect(result.outputTokens).toBe(120);
      expect(result.totalTokens).toBe(620);
      expect(result.thoughtsTokens).toBeUndefined();
      expect(result.candidatesTokens).toBeUndefined();
    });

    it('mergeNextQuestionUsage accumulates mixed calls (with and without thoughts) accurately', () => {
      // Call 1 with thoughts
      const usage1 = mergeNextQuestionUsage(null, {
        promptTokenCount: 500,
        candidatesTokenCount: 100,
        thoughtsTokenCount: 50,
      });

      // Call 2 without thoughts
      const usage2 = mergeNextQuestionUsage(usage1, {
        promptTokenCount: 400,
        candidatesTokenCount: 80,
      });

      expect(usage2.nextQuestion?.callCount).toBe(2);
      expect(usage2.nextQuestion?.promptTokens).toBe(900); // 500 + 400
      expect(usage2.nextQuestion?.candidatesTokens).toBe(180); // 100 + 80
      expect(usage2.nextQuestion?.thoughtsTokens).toBe(50); // 50 + 0
      expect(usage2.nextQuestion?.outputTokens).toBe(230); // 180 + 50
      expect(usage2.nextQuestion?.totalTokens).toBe(1130); // 900 + 230

      expect(usage2.promptTokens).toBe(900);
      expect(usage2.outputTokens).toBe(230);
      expect(usage2.totalTokens).toBe(1130);
      expect(usage2.candidatesTokens).toBe(180);
      expect(usage2.thoughtsTokens).toBe(50);
    });

    it('mergeEvaluatorUsage records thinking tokens alongside candidate tokens', () => {
      const result = mergeEvaluatorUsage(null, {
        promptTokenCount: 1400,
        candidatesTokenCount: 500,
        thoughtsTokenCount: 150,
        totalTokenCount: 2050,
      });

      expect(result.evaluator?.promptTokens).toBe(1400);
      expect(result.evaluator?.candidatesTokens).toBe(500);
      expect(result.evaluator?.thoughtsTokens).toBe(150);
      expect(result.evaluator?.outputTokens).toBe(650); // 500 + 150
      expect(result.evaluator?.totalTokens).toBe(2050); // 1400 + 650

      expect(result.promptTokens).toBe(1400);
      expect(result.outputTokens).toBe(650);
      expect(result.totalTokens).toBe(2050);
      expect(result.candidatesTokens).toBe(500);
      expect(result.thoughtsTokens).toBe(150);
    });

    it('mergeEvaluatorUsage seamlessly merges evaluator thoughts with legacy nextQuestion records', () => {
      const legacyNqUsage = {
        promptTokens: 800,
        outputTokens: 200,
        totalTokens: 1000,
        nextQuestion: { promptTokens: 800, outputTokens: 200, totalTokens: 1000, callCount: 2 },
      };

      const result = mergeEvaluatorUsage(legacyNqUsage, {
        promptTokenCount: 1200,
        candidatesTokenCount: 400,
        thoughtsTokenCount: 100,
        totalTokenCount: 1700,
      });

      expect(result.evaluator?.outputTokens).toBe(500); // 400 + 100
      expect(result.evaluator?.thoughtsTokens).toBe(100);
      expect(result.evaluator?.candidatesTokens).toBe(400);

      expect(result.promptTokens).toBe(2000); // 1200 + 800
      expect(result.candidatesTokens).toBe(600); // 400 + 200
      expect(result.thoughtsTokens).toBe(100); // 100 + 0
      expect(result.outputTokens).toBe(700); // 600 + 100
      expect(result.totalTokens).toBe(2700); // 2000 + 700

      // No double counting
      expect(result.totalTokens).toBe(result.promptTokens + result.outputTokens);
    });
  });
});
