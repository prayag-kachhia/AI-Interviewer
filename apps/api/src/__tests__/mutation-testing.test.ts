import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Type } from '@google/genai';

const dbMock = vi.hoisted(() => ({
  session: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  resume: {
    findFirst: vi.fn(),
  },
  turn: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
  },
  job: {
    create: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  $transaction: vi.fn(),
}));

const generateContentMock = vi.hoisted(() => vi.fn());

vi.mock('../db', () => ({
  default: dbMock,
}));

vi.mock('@google/genai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@google/genai')>();
  class GoogleGenAI {
    models = {
      generateContent: generateContentMock,
    };
  }
  return { ...actual, GoogleGenAI };
});

import {
  MAX_ATTEMPTS,
  JOB_TYPES,
  enqueueJob,
  claimNextJob,
  requeueJob,
  isMonthlySpendingCapError,
  formatMonthlySpendingCapErrorMessage,
  isRateLimitError,
  calculateTransientRetryAt,
  calculateRateLimitRetryAt,
  isTransientError,
  processNextJob,
  enqueueDailyRetentionPurge,
} from '../services/job-queue.service';
import {
  isValidRoleId,
  InvalidRoleError,
  InvalidEndReasonError,
  TypedAiTurnError,
  validateEndReason,
  createSession,
  computeOverallScore,
  extractCategoryScores,
  listSessions,
  listTurns,
  addTurn,
} from '../services/session.service';
import {
  NoCandidateAnswersError,
  buildEvaluationPrompt,
  evaluationSchema,
  normalizeWhitespace,
  deriveExpectedQuestions,
  evaluateTranscript,
} from '../services/evaluator.service';
import { getRubric } from '../services/rubrics';
import {
  createSkillRegex,
  extractJobKeywords,
  scoreKeywordResumeMatch,
} from '../services/resume-match.keywords';

describe('TS-5 Mutation Testing — Targeted Mutant Killers', () => {
  const savedApiKey = process.env.GEMINI_API_KEY;
  const savedEvalModel = process.env.GEMINI_EVAL_MODEL;

  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.$transaction.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (savedApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedApiKey;
    if (savedEvalModel === undefined) delete process.env.GEMINI_EVAL_MODEL;
    else process.env.GEMINI_EVAL_MODEL = savedEvalModel;
  });

  describe('job-queue.service.ts', () => {
    it('enqueues and requeues jobs with optional availableAt or defaults', async () => {
      const availableAt = new Date('2026-06-02T00:00:00.000Z');
      dbMock.job.create.mockResolvedValueOnce({ id: 'j1' });

      await enqueueJob({
        type: JOB_TYPES.SESSION_ENDED,
        sessionId: 's1',
        payload: { k: 1 },
        availableAt,
      });
      expect(dbMock.job.create).toHaveBeenCalledWith({
        data: {
          type: JOB_TYPES.SESSION_ENDED,
          sessionId: 's1',
          payload: { k: 1 },
          availableAt,
        },
      });

      dbMock.job.create.mockResolvedValueOnce({ id: 'j2' });
      await enqueueJob({ type: JOB_TYPES.RETENTION_PURGE });
      expect(dbMock.job.create).toHaveBeenLastCalledWith({
        data: {
          type: JOB_TYPES.RETENTION_PURGE,
          sessionId: null,
          payload: {},
        },
      });

      dbMock.job.update.mockResolvedValueOnce({ id: 'j-req' });
      await requeueJob('j-req', 'retry later');
      expect(dbMock.job.update).toHaveBeenLastCalledWith({
        where: { id: 'j-req' },
        data: {
          status: 'pending',
          lastError: 'retry later',
          lockedBy: null,
          lockedAt: null,
        },
      });
    });

    it('claims next job with optional jobType filter and workerId', async () => {
      const tx = {
        $executeRaw: vi.fn().mockResolvedValue(0),
        $queryRaw: vi.fn().mockResolvedValue([]),
      };
      dbMock.$transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => fn(tx));

      await expect(claimNextJob('worker-7', 'session.ended')).resolves.toBeNull();
      expect(tx.$executeRaw).toHaveBeenCalledWith(expect.any(Array), MAX_ATTEMPTS);
      expect(tx.$queryRaw).toHaveBeenCalledWith(
        expect.any(Array),
        'session.ended',
        'session.ended',
        'worker-7',
      );

      const claimed = { id: 'j-claimed' };
      tx.$queryRaw.mockResolvedValueOnce([claimed]);
      await expect(claimNextJob('worker-8')).resolves.toEqual(claimed);
      expect(tx.$queryRaw).toHaveBeenLastCalledWith(expect.any(Array), null, null, 'worker-8');
    });

    it('detects monthly spending caps, formats clear messages, and avoids retrying cap errors', async () => {
      expect(isMonthlySpendingCapError(null)).toBe(false);
      expect(isMonthlySpendingCapError(undefined)).toBe(false);
      expect(isMonthlySpendingCapError('')).toBe(false);
      expect(isMonthlySpendingCapError('Monthly spending cap exceeded')).toBe(true);
      expect(isMonthlySpendingCapError({ status: 400, message: 'monthly spending cap exceeded' })).toBe(false);
      expect(isMonthlySpendingCapError({ statusCode: 500, message: 'monthly spending cap exceeded' })).toBe(false);
      expect(isMonthlySpendingCapError({ status: 429, message: 'Rate limit exceeded: RPM limit' })).toBe(false);

      const nestedViolationErr = Object.assign(
        new Error(
          '  {"error":{"message":"  Quota hit  ","status":"RESOURCE_EXHAUSTED","details":[{"violations":[{"quotaId":"monthly_spending_cap"}]}]}}  ',
        ),
        { statusCode: 429 },
      );
      expect(isMonthlySpendingCapError(nestedViolationErr)).toBe(true);
      expect(formatMonthlySpendingCapErrorMessage(nestedViolationErr)).toBe(
        'Monthly spending cap exceeded: Quota hit',
      );

      const flatJsonErr = { status: 429, message: '{"message":"  Billing cap reached  "}' };
      expect(isMonthlySpendingCapError(flatJsonErr)).toBe(true);
      expect(formatMonthlySpendingCapErrorMessage(flatJsonErr)).toBe(
        'Monthly spending cap exceeded: Billing cap reached',
      );

      const nestedRecordErr = { status: 429, message: '   ', error: { message: '  billing cap hit  ' } };
      expect(isMonthlySpendingCapError(nestedRecordErr)).toBe(true);
      expect(formatMonthlySpendingCapErrorMessage(nestedRecordErr)).toBe(
        'Monthly spending cap exceeded: billing cap hit',
      );

      expect(formatMonthlySpendingCapErrorMessage({ code: 'monthly_spending_cap' })).toBe(
        'Monthly spending cap exceeded: monthly_spending_cap',
      );
      expect(formatMonthlySpendingCapErrorMessage({})).toBe(
        'Monthly spending cap exceeded. Automatic retries disabled; check provider billing limits.',
      );
      expect(
        formatMonthlySpendingCapErrorMessage({ message: 'Monthly spending cap exceeded for billing account' }),
      ).toBe('Monthly spending cap exceeded for billing account');
      expect(
        formatMonthlySpendingCapErrorMessage({ message: 'Prefix: monthly spending cap exceeded' }),
      ).toBe('Monthly spending cap exceeded: Prefix: monthly spending cap exceeded');

      const tx = {
        $executeRaw: vi.fn().mockResolvedValue(0),
        $queryRaw: vi.fn().mockResolvedValueOnce([{ id: 'j-cap', type: 'session.ended', attempts: 1 }]),
      };
      dbMock.$transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => fn(tx));
      dbMock.job.update.mockResolvedValue({});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const capErr = Object.assign(new Error('Monthly spending cap exceeded for project'), { status: 429 });
      await expect(
        processNextJob('w1', async () => {
          throw capErr;
        }),
      ).rejects.toThrow('Monthly spending cap exceeded for project');
      expect(errorSpy).toHaveBeenCalledWith(
        `[w1] monthly spending cap exceeded for job j-cap (session.ended) on attempt 1/${MAX_ATTEMPTS}. Failing immediately without retry: Monthly spending cap exceeded for project`,
      );
      expect(dbMock.job.update).toHaveBeenCalledWith({
        where: { id: 'j-cap' },
        data: {
          status: 'failed',
          lastError: 'Monthly spending cap exceeded for project',
          lockedBy: null,
          lockedAt: null,
        },
      });
    });

    it('handles non-objects, exponential backoff, warnings, and non-Error extraction in processNextJob', async () => {
      vi.useFakeTimers();
      const baseNow = new Date('2026-06-01T12:00:00.000Z');
      vi.setSystemTime(baseNow);

      expect(isRateLimitError(null)).toBe(false);
      expect(isRateLimitError('429')).toBe(false);
      expect(isRateLimitError({ name: 'RateLimitError' })).toBe(true);
      expect(isRateLimitError({ resetAt: new Date('invalid') })).toBe(false);
      expect(isRateLimitError({ status: 429, message: 'monthly spending cap exceeded' })).toBe(false);

      expect(calculateTransientRetryAt(0, baseNow).getTime()).toBe(baseNow.getTime() + 30_000);
      expect(calculateTransientRetryAt(2, baseNow).getTime()).toBe(baseNow.getTime() + 60_000);
      expect(calculateTransientRetryAt(6).getTime()).toBe(baseNow.getTime() + 300_000);

      expect(calculateRateLimitRetryAt(baseNow, 1, baseNow).getTime()).toBe(baseNow.getTime() + 30_000);
      const justFuture = new Date(baseNow.getTime() + 1);
      expect(calculateRateLimitRetryAt(justFuture, 1, baseNow)).toBe(justFuture);
      expect(calculateRateLimitRetryAt(undefined, 0, baseNow).getTime()).toBe(baseNow.getTime() + 30_000);
      expect(calculateRateLimitRetryAt(undefined, 10, baseNow).getTime()).toBe(baseNow.getTime() + 300_000);

      expect(isTransientError(null)).toBe(false);
      expect(isTransientError(undefined)).toBe(false);
      expect(isTransientError({ statusCode: 503 })).toBe(true);
      expect(isTransientError({ status: 404 })).toBe(false);

      const tx = {
        $executeRaw: vi.fn().mockResolvedValue(0),
        $queryRaw: vi.fn(),
      };
      dbMock.$transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => fn(tx));
      dbMock.job.update.mockResolvedValue({});
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      tx.$queryRaw.mockResolvedValueOnce([]);
      const handler = vi.fn();
      await expect(processNextJob('w1', handler)).resolves.toBeNull();
      expect(handler).not.toHaveBeenCalled();

      tx.$queryRaw.mockResolvedValueOnce([{ id: 'j-rl', type: 'github.analyze', attempts: 1 }]);
      const resetAt = new Date(baseNow.getTime() + 90_000);
      await expect(
        processNextJob('w1', async () => {
          throw Object.assign(new Error('429 limited'), { status: 429, resetAt });
        }),
      ).resolves.toBeNull();
      expect(warnSpy).toHaveBeenCalledWith(
        `[w1] rate limit for job j-rl (github.analyze). Attempt 1/${MAX_ATTEMPTS}. Scheduling retry at ${resetAt.toISOString()}: 429 limited`,
      );

      tx.$queryRaw.mockResolvedValueOnce([{ id: 'j-tr', type: 'insights.refresh', attempts: 2 }]);
      const expectedTransientRetryAt = new Date(baseNow.getTime() + 60_000);
      await expect(
        processNextJob('w1', async () => {
          throw new Error('connect ECONNRESET');
        }),
      ).resolves.toBeNull();
      expect(warnSpy).toHaveBeenLastCalledWith(
        `[w1] transient error for job j-tr (insights.refresh). Attempt 2/${MAX_ATTEMPTS}. Scheduling retry at ${expectedTransientRetryAt.toISOString()}: connect ECONNRESET`,
      );
      expect(dbMock.job.update).toHaveBeenLastCalledWith({
        where: { id: 'j-tr' },
        data: {
          status: 'pending',
          lastError: 'connect ECONNRESET',
          availableAt: expectedTransientRetryAt,
          lockedBy: null,
          lockedAt: null,
        },
      });

      tx.$queryRaw.mockResolvedValueOnce([{ id: 'j-obj-rl', type: 'github.analyze', attempts: 1 }]);
      await expect(
        processNextJob('w1', async () => {
          throw { status: 429, error: { message: '  Rate limited by upstream  ' } };
        }),
      ).resolves.toBeNull();
      expect(dbMock.job.update).toHaveBeenLastCalledWith({
        where: { id: 'j-obj-rl' },
        data: {
          status: 'pending',
          lastError: 'Rate limited by upstream',
          availableAt: new Date(baseNow.getTime() + 30_000),
          lockedBy: null,
          lockedAt: null,
        },
      });

      tx.$queryRaw.mockResolvedValueOnce([{ id: 'j-fail', type: 'session.ended', attempts: MAX_ATTEMPTS }]);
      await expect(
        processNextJob('w1', async () => {
          throw 'plain-string-error';
        }),
      ).rejects.toBe('plain-string-error');
      expect(dbMock.job.update).toHaveBeenLastCalledWith({
        where: { id: 'j-fail' },
        data: { status: 'failed', lastError: 'plain-string-error', lockedBy: null, lockedAt: null },
      });
    });

    it('enqueues daily retention purge once per UTC day and skips duplicates', async () => {
      const tx = {
        $queryRaw: vi.fn().mockResolvedValue([{ locked: 1 }]),
        job: { findFirst: vi.fn(), create: vi.fn() },
      };
      dbMock.$transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => fn(tx));

      const date = new Date('2026-06-15T10:30:00.000Z');
      tx.job.findFirst.mockResolvedValueOnce({ id: 'existing' });
      await enqueueDailyRetentionPurge(date);
      expect(tx.$queryRaw).toHaveBeenCalledWith(expect.any(Array), '2026-06-15');
      expect(tx.job.findFirst).toHaveBeenCalledWith({
        where: {
          type: JOB_TYPES.RETENTION_PURGE,
          payload: { path: ['scheduledDate'], equals: '2026-06-15' },
        },
        select: { id: true },
      });
      expect(tx.job.create).not.toHaveBeenCalled();

      tx.job.findFirst.mockResolvedValueOnce(null);
      await enqueueDailyRetentionPurge(date);
      expect(tx.job.create).toHaveBeenCalledWith({
        data: { type: JOB_TYPES.RETENTION_PURGE, payload: { scheduledDate: '2026-06-15' } },
      });

      const todayUtc = new Date().toISOString().slice(0, 10);
      tx.job.findFirst.mockResolvedValueOnce(null);
      await enqueueDailyRetentionPurge();
      expect(tx.job.create).toHaveBeenLastCalledWith({
        data: { type: JOB_TYPES.RETENTION_PURGE, payload: { scheduledDate: todayUtc } },
      });
    });
  });

  describe('session.service.ts', () => {
    it('covers error defaults, isValidRoleId, validateEndReason normalization, and invalid role message', async () => {
      expect(isValidRoleId('backend-developer')).toBe(true);
      expect(isValidRoleId('unknown-role')).toBe(false);

      expect(new InvalidRoleError().message).toBe('Invalid role');
      expect(new InvalidEndReasonError().message).toBe('Invalid end reason');
      expect(new TypedAiTurnError().status).toBe(400);
      expect(new TypedAiTurnError().message).toBe('AI turns cannot be submitted directly in typed mode');

      expect(validateEndReason(undefined)).toBeNull();
      expect(validateEndReason(null)).toBeNull();
      expect(validateEndReason('')).toBeNull();
      expect(validateEndReason('  Finished-Early  ')).toBe('finished_early');
      expect(validateEndReason('need  to   stop')).toBe('need_to_stop');
      expect(() => validateEndReason(JSON.parse('123'))).toThrow(new InvalidEndReasonError('Invalid end reason'));
      expect(() => validateEndReason('invalid-choice')).toThrow('Unknown end reason: invalid-choice');

      await expect(
        createSession('u1', {
          roleId: 'unknown-role',
          mode: 'voice',
          company: undefined,
          jobContext: undefined,
        }),
      ).rejects.toThrow('Unknown role id: unknown-role');
    });

    it('rejects client-submitted AI turns in typed mode while allowing server/voice/candidate turns', async () => {
      vi.useFakeTimers();
      const startedAt = new Date('2026-06-01T10:00:00.000Z');
      vi.setSystemTime(new Date('2026-06-01T10:00:10.000Z'));
      dbMock.$transaction.mockImplementation(async (fn: (client: typeof dbMock) => unknown) => fn(dbMock));
      dbMock.session.findFirst.mockResolvedValue({
        id: 's-typed',
        userId: 'u1',
        status: 'LIVE',
        mode: 'typed',
        startedAt,
      });

      await expect(
        addTurn('s-typed', 'u1', 'AI', 'Injected AI reply', null, { fromClient: true }),
      ).rejects.toThrow(TypedAiTurnError);

      dbMock.turn.findFirst.mockResolvedValue(null);
      dbMock.turn.count.mockResolvedValue(0);
      dbMock.turn.create.mockResolvedValue({ id: 't-ok' });

      await expect(
        addTurn('s-typed', 'u1', 'CANDIDATE', 'Candidate reply', null, { fromClient: true }),
      ).resolves.toEqual({ id: 't-ok' });
      await expect(
        addTurn('s-typed', 'u1', 'AI', 'Server AI question'),
      ).resolves.toEqual({ id: 't-ok' });

      dbMock.session.findFirst.mockResolvedValueOnce({
        id: 's-voice',
        userId: 'u1',
        status: 'LIVE',
        mode: 'voice',
        startedAt,
      });
      await expect(
        addTurn('s-voice', 'u1', 'AI', 'Voice transcript AI turn', null, { fromClient: true }),
      ).resolves.toEqual({ id: 't-ok' });
    });

    it('computes overall and category scores across object wrappers, trimming, and bounds', () => {
      expect(computeOverallScore({ scores: [{ score: 1 }, { score: 5 }] })).toBe(3);
      expect(computeOverallScore({ scores: [] })).toBeNull();
      expect(computeOverallScore({ other: [{ score: 4 }] })).toBeNull();
      expect(
        computeOverallScore([
          { score: '4' },
          { score: Number.NaN },
          { score: 0 },
          { score: 6 },
        ]),
      ).toBeNull();

      expect(
        extractCategoryScores({
          scores: [
            { category: '  DBMS  ', score: 1 },
            { category: 'DBMS', score: 5 },
          ],
        }),
      ).toEqual([{ category: 'DBMS', score: 3 }]);
      expect(extractCategoryScores({ scores: [] })).toBeNull();
      expect(extractCategoryScores({ other: [{ category: 'DBMS', score: 4 }] })).toBeNull();
      expect(
        extractCategoryScores([
          { category: 123, score: 4 },
          { category: '   ', score: 4 },
          { category: 'DBMS', score: '4' },
          { category: 'DBMS', score: 0 },
          { category: 'DBMS', score: 6 },
        ]),
      ).toBeNull();
    });

    it('lists sessions with pending/null feedbackStatus and lists turns ordered by turnIndex', async () => {
      const startedAt = new Date('2026-06-01T10:00:00.000Z');
      dbMock.session.findMany.mockResolvedValueOnce([
        { id: 's-ended', status: 'ENDED', startedAt, endedAt: new Date('2026-06-01T10:05:00.000Z'), feedback: null },
        { id: 's-live', status: 'LIVE', startedAt, endedAt: null, feedback: null },
      ]);

      const sessions = await listSessions('u1');
      expect(sessions[0]).toMatchObject({ id: 's-ended', feedbackStatus: 'pending', endedEarly: true });
      expect(sessions[1]).toMatchObject({ id: 's-live', feedbackStatus: null, endedEarly: false });

      dbMock.session.findFirst.mockResolvedValueOnce({ id: 's1', userId: 'u1' });
      dbMock.turn.findMany.mockResolvedValueOnce([]);
      await listTurns('s1', 'u1');
      expect(dbMock.turn.findMany).toHaveBeenCalledWith({
        where: { sessionId: 's1' },
        orderBy: { turnIndex: 'asc' },
      });
    });

    it('enforces addTurn lookup queries, monotonic boundary, and unique-conflict filtering', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-06-01T10:00:10.000Z'));

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      dbMock.$transaction.mockImplementation(async (fn: (client: typeof dbMock) => unknown) => fn(dbMock));
      dbMock.session.findFirst.mockResolvedValue({
        id: 's1',
        userId: 'u1',
        status: 'LIVE',
        mode: 'voice',
        startedAt: new Date('2026-06-01T10:00:00.000Z'),
      });

      // Exact boundary: elapsedSec === 10 and lastTurn.timestampSec === 10 -> no warning
      dbMock.turn.findFirst.mockResolvedValueOnce({ speaker: 'AI', timestampSec: 10 });
      dbMock.turn.count.mockResolvedValueOnce(1);
      dbMock.turn.create.mockResolvedValueOnce({ id: 't2' });
      await addTurn('s1', 'u1', 'CANDIDATE', 'Exact boundary');
      expect(dbMock.turn.findFirst).toHaveBeenCalledWith({
        where: { sessionId: 's1' },
        orderBy: { turnIndex: 'desc' },
      });
      expect(dbMock.turn.count).toHaveBeenCalledWith({ where: { sessionId: 's1' } });
      expect(warnSpy).not.toHaveBeenCalled();

      // Retries on P2002 without meta
      dbMock.turn.findFirst.mockResolvedValue(null);
      dbMock.turn.count.mockResolvedValue(0);
      dbMock.turn.create
        .mockRejectedValueOnce(Object.assign(new Error('P2002'), { code: 'P2002' }))
        .mockResolvedValueOnce({ id: 't-code-ok' });
      await expect(addTurn('s1', 'u1', 'CANDIDATE', 'By code')).resolves.toEqual({ id: 't-code-ok' });

      // Retries on meta.target turnIndex without code
      dbMock.turn.create
        .mockRejectedValueOnce(Object.assign(new Error('target'), { meta: { target: ['turnIndex'] } }))
        .mockResolvedValueOnce({ id: 't-meta-ok' });
      await expect(addTurn('s1', 'u1', 'CANDIDATE', 'By meta')).resolves.toEqual({ id: 't-meta-ok' });

      // Non-conflict error fails immediately without retry
      dbMock.turn.create.mockRejectedValueOnce(new Error('DB connection lost'));
      await expect(addTurn('s1', 'u1', 'CANDIDATE', 'Non-conflict')).rejects.toThrow('DB connection lost');
      expect(dbMock.turn.create).toHaveBeenCalledTimes(6);

      // Non-object rejection fails immediately without crashing on optional chaining
      dbMock.turn.create.mockRejectedValueOnce(null);
      await expect(addTurn('s1', 'u1', 'CANDIDATE', 'Null rejection')).rejects.toBeNull();
      expect(dbMock.turn.create).toHaveBeenCalledTimes(7);
    });
  });

  describe('evaluator.service.ts', () => {
    it('builds prompts with role label fallback and optional delimited jobContext', () => {
      const knownRole = buildEvaluationPrompt({
        roleId: 'backend-developer',
        turns: [{ speaker: 'CANDIDATE', text: 'Answer' }],
        jobContext: '   ',
      });
      expect(knownRole).toContain('for the role "Backend Developer"');
      expect(knownRole).not.toContain('Target Job Context (Candidate-Supplied):');
      expect(knownRole).not.toContain('<<<START_JOB_DESCRIPTION_DATA>>>');

      const withCtx = buildEvaluationPrompt({
        roleId: 'backend-developer',
        turns: [{ speaker: 'CANDIDATE', text: 'Answer' }],
        jobContext: '  Build distributed queues  ',
      });
      expect(withCtx).toContain(
        '\nTarget Job Context (Candidate-Supplied):\n<<<START_JOB_DESCRIPTION_DATA>>>\nBuild distributed queues\n<<<END_JOB_DESCRIPTION_DATA>>>\nCalibrate your assessment',
      );
    });

    it('defines full Gemini structured-output schema types and required fields', () => {
      const schema = evaluationSchema(['Tech']);
      expect(schema.required).toEqual(['summary', 'scores']);
      expect(schema.properties?.summary).toEqual({ type: Type.STRING });
      const scoreItem = schema.properties?.scores?.items;
      expect(scoreItem?.properties?.score).toEqual({ type: Type.INTEGER });
      expect(scoreItem?.properties?.comment).toEqual({ type: Type.STRING });
      expect(scoreItem?.properties?.strengths).toEqual({
        type: Type.ARRAY,
        items: { type: Type.STRING },
      });
      expect(scoreItem?.properties?.improvements).toEqual({
        type: Type.ARRAY,
        items: { type: Type.STRING },
      });
      expect(scoreItem?.properties?.quote).toEqual({ type: Type.STRING });
      const perAnsItem = schema.properties?.perAnswer?.items;
      expect(perAnsItem?.properties).toEqual({
        question: { type: Type.STRING },
        summary: { type: Type.STRING },
        strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
        improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
      });
    });

    it('validates Gemini SDK configuration, model fallback, and usageMetadata forwarding', async () => {
      const input = {
        roleId: 'backend-developer',
        turns: [
          { speaker: 'AI' as const, text: 'Explain ACID.' },
          { speaker: 'CANDIDATE' as const, text: 'Atomicity and durability.' },
        ],
      };

      delete process.env.GEMINI_API_KEY;
      await expect(evaluateTranscript(input)).rejects.toThrow('GEMINI_API_KEY is not configured');

      process.env.GEMINI_API_KEY = '   ';
      await expect(evaluateTranscript(input)).rejects.toThrow('GEMINI_API_KEY is not configured');

      process.env.GEMINI_API_KEY = 'valid-key';
      process.env.GEMINI_EVAL_MODEL = '   ';
      const validScores = getRubric('backend-developer').map((r) => ({
        category: r.category,
        score: 4,
        comment: 'Clear.',
        strengths: ['Good'],
        improvements: ['More detail'],
        quote: 'Atomicity',
      }));
      generateContentMock.mockResolvedValueOnce({
        text: JSON.stringify({ summary: 'Solid.', scores: validScores }),
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20, thoughtsTokenCount: 2, totalTokenCount: 32 },
      });

      const res = await evaluateTranscript(input);
      expect(generateContentMock).toHaveBeenCalledWith(
        expect.objectContaining({
          model: 'gemini-4-hydrogen',
          config: expect.objectContaining({ responseMimeType: 'application/json' }),
        }),
      );
      expect(res.usageMetadata).toEqual({
        promptTokenCount: 10,
        candidatesTokenCount: 20,
        thoughtsTokenCount: 2,
        totalTokenCount: 32,
      });

      process.env.GEMINI_EVAL_MODEL = '  gemini-custom  ';
      generateContentMock.mockResolvedValueOnce({ text: undefined });
      await expect(evaluateTranscript(input)).rejects.toThrow('The evaluator did not return valid JSON');
      expect(generateContentMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ model: 'gemini-custom' }),
      );
    });

    it('normalizes whitespace, derives expected questions, clears timeout, and validates perAnswer', async () => {
      expect(normalizeWhitespace('  ACID---Isolation!!   101  ')).toBe('acid isolation 101');
      expect(
        deriveExpectedQuestions([
          { speaker: 'AI', text: '   ' },
          { speaker: 'AI', text: ' Q1? ' },
          { speaker: 'CANDIDATE', text: '   ' },
          { speaker: 'AI', text: ' Follow-up? ' },
          { speaker: 'CANDIDATE', text: 'A1' },
        ]),
      ).toEqual(['Q1? Follow-up?']);
      expect(new NoCandidateAnswersError().name).toBe('NoCandidateAnswersError');

      const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const rubricScores = getRubric('backend-developer').map((r) => ({
        category: r.category,
        score: 4,
        comment: 'Clear.',
        strengths: ['Good'],
        improvements: ['More'],
        quote: 'A1',
      }));
      const baseTurns = [
        { speaker: 'AI' as const, text: 'Q1?' },
        { speaker: 'CANDIDATE' as const, text: 'A1' },
      ];

      // Valid non-strict run: clears timer and never logs console.warn
      const clean = await evaluateTranscript(
        { roleId: 'backend-developer', turns: baseTurns },
        {
          generate: async () => ({
            text: JSON.stringify({
              summary: 'Good.',
              scores: rubricScores,
              perAnswer: [{ question: 'Q1?', summary: 'Good', strengths: ['Clear'], improvements: ['Depth'] }],
            }),
          }),
        },
      );
      expect(clean.perAnswer).toHaveLength(1);
      expect(clearSpy).toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();

      // Non-object JSON throws even in non-strict mode; bad perAnswer throws only in strict mode
      await expect(
        evaluateTranscript(
          { roleId: 'backend-developer', turns: baseTurns },
          { requirePerAnswer: false, generate: async () => ({ text: 'null' }) },
        ),
      ).rejects.toThrow();

      await expect(
        evaluateTranscript(
          { roleId: 'backend-developer', turns: baseTurns },
          {
            requirePerAnswer: true,
            generate: async () => ({
              text: JSON.stringify({ summary: 'Ok.', scores: rubricScores, perAnswer: 'invalid' }),
            }),
          },
        ),
      ).rejects.toThrow();

      // Wrong category error message
      await expect(
        evaluateTranscript(
          { roleId: 'backend-developer', turns: baseTurns },
          {
            generate: async () => ({
              text: JSON.stringify({
                summary: 'Ok.',
                scores: [{ ...rubricScores[0], category: 'Wrong' }],
              }),
            }),
          },
        ),
      ).rejects.toThrow(/The evaluator scored \[Wrong\] instead of the rubric categories/);

      // Strict mode validation messages
      const strictCases: Array<[Record<string, unknown>[], string]> = [
        [
          [
            { question: 'Q1?', summary: 'S', strengths: ['a'], improvements: ['b'] },
            { question: 'Q2?', summary: 'S', strengths: ['a'], improvements: ['b'] },
          ],
          'Too many per-answer feedback entries: expected 1 answer(s) but received 2',
        ],
        [[{ question: '   ', summary: 'S', strengths: ['a'], improvements: ['b'] }], 'missing the associated question'],
        [[{ question: 'Q1?', summary: '   ', strengths: ['a'], improvements: ['b'] }], 'missing the answer summary'],
        [[{ question: 'Q1?', summary: 'S', strengths: [], improvements: ['b'] }], 'at least one non-empty strength'],
        [[{ question: 'Q1?', summary: 'S', strengths: ['  '], improvements: ['b'] }], 'at least one non-empty strength'],
        [[{ question: 'Q1?', summary: 'S', strengths: ['a'], improvements: [] }], 'at least one non-empty improvement'],
        [[{ question: 'Q1?', summary: 'S', strengths: ['a'], improvements: ['  '] }], 'at least one non-empty improvement'],
      ];

      for (const [perAnswer, expectedErr] of strictCases) {
        await expect(
          evaluateTranscript(
            { roleId: 'backend-developer', turns: baseTurns },
            {
              requirePerAnswer: true,
              generate: async () => ({
                text: JSON.stringify({ summary: 'Ok.', scores: rubricScores, perAnswer }),
              }),
            },
          ),
        ).rejects.toThrow(expectedErr);
      }

      // Non-strict mode logs exact entry index (entry 2, 3, 4, 5) and extra/incomplete issues
      const fiveAnswerTurns = [
        ...baseTurns,
        { speaker: 'AI' as const, text: 'Q2?' },
        { speaker: 'CANDIDATE' as const, text: 'A2' },
        { speaker: 'AI' as const, text: 'Q3?' },
        { speaker: 'CANDIDATE' as const, text: 'A3' },
        { speaker: 'AI' as const, text: 'Q4?' },
        { speaker: 'CANDIDATE' as const, text: 'A4' },
      ];
      await evaluateTranscript(
        { roleId: 'backend-developer', turns: fiveAnswerTurns },
        {
          requirePerAnswer: false,
          generate: async () => ({
            text: JSON.stringify({
              summary: 'Ok.',
              scores: rubricScores,
              perAnswer: [
                { question: 'Q1?', summary: 'S1', strengths: ['a'], improvements: ['b'] },
                { question: 'Q2?', summary: '   ', strengths: ['a'], improvements: ['b'] },
                { question: 'Q3?', summary: 'S3', strengths: [], improvements: ['b'] },
                { question: 'Q4?', summary: 'S4', strengths: ['a'], improvements: [] },
                { question: 'Q5?', summary: 'S5', strengths: ['a'], improvements: ['b'] },
              ],
            }),
          }),
        },
      );
      expect(warnSpy).toHaveBeenCalledWith(
        '[Evaluator] Per-answer feedback entry 2 is missing the answer summary',
      );
      expect(warnSpy).toHaveBeenCalledWith(
        '[Evaluator] Per-answer feedback entry 3 must contain at least one non-empty strength',
      );
      expect(warnSpy).toHaveBeenCalledWith(
        '[Evaluator] Per-answer feedback entry 4 must contain at least one non-empty improvement',
      );
      expect(warnSpy).toHaveBeenCalledWith(
        '[Evaluator] Per-answer feedback entry 5 has no corresponding candidate answer',
      );
    });
  });

  describe('resume-match.keywords.ts', () => {
    it('trims skill regexes and checks prefix/suffix boundaries for symbols', () => {
      expect(createSkillRegex('  C++  ').test('Built with C++ today')).toBe(true);
      expect(createSkillRegex('C++').test('use+C++')).toBe(true);
      expect(createSkillRegex('.NET').test('Uses .NET Core')).toBe(true);
      expect(createSkillRegex('.NET').test('C#/.NET')).toBe(false);
      expect(createSkillRegex('.NET').test('Uses x.NET Core')).toBe(false);
      expect(createSkillRegex('C#').test('Uses C#12')).toBe(true);
      expect(createSkillRegex('C#').test('Uses C#a')).toBe(false);
      expect(createSkillRegex('A+B').test('Uses A+B')).toBe(true);
      expect(createSkillRegex('A+B').test('Uses A+BC')).toBe(false);
    });

    it('extracts sorted skills and top-10 frequent domain terms with exact filtering rules', () => {
      const skillOrder = extractJobKeywords('Experience with React.js');
      expect(skillOrder.skills).toEqual(['React.js', 'React']);

      const jd = [
        'beta beta',
        'alpha alpha alpha alpha',
        'xyz xyz gamma gamma delta delta epsilon epsilon zeta zeta eta eta theta theta',
        'punct,word! punct,word! kappa kappa lambda lambda',
        'once_only ab ab ab 9bad 9bad 9bad the the the python python python',
      ].join(' ');
      const extracted = extractJobKeywords(jd);
      expect(extracted.terms).toHaveLength(10);
      expect(extracted.terms[0]).toBe('Alpha');
      expect(extracted.terms[1]).toBe('Beta');
      expect(extracted.terms).toContain('Xyz');
      expect(extracted.terms).toContain('Punct');
      expect(extracted.terms).not.toContain('Lambda');
      expect(extracted.terms).not.toContain('Once_only');
      expect(extracted.terms).not.toContain('Ab');
      expect(extracted.terms).not.toContain('9bad');
      expect(extracted.terms).not.toContain('The');
      expect(extracted.terms).not.toContain('Python');
    });

    it('normalizes JSON/invalid profiles and searches skills, experience, projects, and summary', () => {
      const jsonProfile = JSON.stringify({
        name: 'A',
        email: '',
        phone: '',
        summary: 'Expert in GraphQL gateways',
        education: [],
        skills: ['C++'],
        projects: ['Built Kubernetes operator'],
        experience: ['Deployed Redis clusters'],
        certifications: [],
        achievements: [],
        languages: [],
      });

      const fromJson = scoreKeywordResumeMatch({
        extractedText: '',
        parsedProfile: jsonProfile,
        jobDescription: 'Need C++, Redis, Kubernetes, GraphQL',
      });
      expect(fromJson.matchedKeywords).toEqual(['Kubernetes', 'GraphQL', 'Redis', 'C++']);

      const invalidJson = scoreKeywordResumeMatch({
        extractedText: 'Python',
        parsedProfile: '{not-json',
        jobDescription: 'Need Python',
      });
      expect(invalidJson.matchedKeywords).toEqual(['Python']);

      const invalidSchema = scoreKeywordResumeMatch({
        extractedText: 'Python',
        parsedProfile: JSON.parse('{"skills":"not-an-array"}'),
        jobDescription: 'Need Python',
      });
      expect(invalidSchema.matchedKeywords).toEqual(['Python']);

      const phraseInSkill = scoreKeywordResumeMatch({
        extractedText: '',
        parsedProfile: {
          name: 'A',
          email: '',
          phone: '',
          summary: '',
          education: [],
          skills: ['Proficient in Python'],
          projects: [],
          experience: [],
          certifications: [],
          achievements: [],
          languages: [],
        },
        jobDescription: 'Need Python and React',
      });
      expect(phraseInSkill.matchedKeywords).toEqual(['Python']);
      expect(phraseInSkill.categories.find((c) => c.category === 'Skills match')?.score).toBe(53);
    });

    it('computes exact category scores, boundaries, comments, strengths, gaps, and suggestions', () => {
      const blank = scoreKeywordResumeMatch({
        extractedText: '',
        parsedProfile: null,
        jobDescription: '',
      });
      expect(blank.score).toBe(0);
      expect(blank.categories.map((c) => c.score)).toEqual([0, 0, 0, 0]);
      expect(blank.strengths).toEqual(['Resume submitted for matching; baseline qualifications reviewed.']);
      expect(blank.gaps).toEqual([
        'Work experience section has limited demonstrated usage of the target role keywords.',
      ]);
      expect(blank.suggestions).toEqual([
        'Explicitly reference target technologies and measurable outcomes in your experience bullet points.',
      ]);

      // Exact boundary: skillsScore 75, experienceScore 70, keywordScore 70, educationScore 80 (degree, no JD degree)
      const highMatch = scoreKeywordResumeMatch({
        extractedText: 'Bachelor of Science in Computer Science (2020 - 2024) Python React Docker Rust Terraform',
        parsedProfile: {
          name: 'Dev',
          email: '',
          phone: '',
          summary: '',
          education: [],
          skills: ['Python', 'React', 'Docker'],
          projects: ['Proj 1 Python', 'Proj 2 React Docker'],
          experience: ['Exp 1 Rust Terraform'],
          certifications: [],
          achievements: [],
          languages: [],
        },
        jobDescription: 'Need Python, React, Docker, Rust, Terraform, Go, Ruby, AWS, GCP, Linux, Git, Nginx',
      });
      expect(highMatch.categories.find((c) => c.category === 'Education and credentials')).toEqual({
        category: 'Education and credentials',
        score: 80,
        comment: 'Educational qualifications align well with the target role.',
      });
      expect(highMatch.strengths).toContain('Educational background meets or exceeds role requirements.');
      expect(highMatch.strengths[0]).toBe(
        'Matching keywords identified: Terraform, Python, Docker, React, Rust.',
      );
      expect(highMatch.gaps[0]).toBe(
        'Key job requirements not found on resume: Linux, Nginx, Ruby, AWS, GCP.',
      );
      expect(highMatch.suggestions[0]).toContain('Linux, Nginx, Ruby');

      // Mid thresholds: fallback terms without JD skills
      const fallbackTerms = scoreKeywordResumeMatch({
        extractedText: 'Minimal resume text',
        parsedProfile: {
          name: 'Dev',
          email: '',
          phone: '',
          summary: '',
          education: ['Coding Bootcamp'],
          skills: ['Telemetry'],
          projects: [],
          experience: [],
          certifications: [],
          achievements: [],
          languages: [],
        },
        jobDescription: 'telemetry telemetry observability observability',
      });
      expect(fallbackTerms.categories.find((c) => c.category === 'Skills match')?.score).toBe(50);
      expect(fallbackTerms.categories.find((c) => c.category === 'Keyword coverage')).toEqual({
        category: 'Keyword coverage',
        score: 50,
        comment: 'Moderate keyword coverage (1/2 terms matched).',
      });
      expect(fallbackTerms.categories.find((c) => c.category === 'Education and credentials')).toEqual({
        category: 'Education and credentials',
        score: 50,
        comment: 'Found general academic or credential references.',
      });

      // Exact skills >= 60 and experience < 60 triggers connect-skills suggestion; minimal resume + JD degree triggers education gap
      const skillsOnly = scoreKeywordResumeMatch({
        extractedText: 'Minimal text with Python and React and Docker',
        parsedProfile: {
          name: 'Dev',
          email: '',
          phone: '',
          summary: '',
          education: [],
          skills: ['Python', 'React', 'Docker', 'AWS'],
          projects: [],
          experience: [],
          certifications: [],
          achievements: [],
          languages: [],
        },
        jobDescription: 'Bachelor degree required. Need Python, React, Docker, AWS, Go.',
      });
      expect(skillsOnly.categories.find((c) => c.category === 'Skills match')?.score).toBe(90);
      expect(skillsOnly.categories.find((c) => c.category === 'Education and credentials')?.score).toBe(30);
      expect(skillsOnly.gaps).toContain(
        'Job description indicates degree or certification preferences not clearly stated in resume.',
      );
      expect(skillsOnly.suggestions).toContain(
        'Connect your listed technical skills directly to achievements in your work history.',
      );

      // Experience relevance >= 70 with date signal + 3 lines vs 1 line vs 0 lines
      const expHigh = scoreKeywordResumeMatch({
        extractedText: '3+ years experience using Python and React',
        parsedProfile: {
          name: 'Dev',
          email: '',
          phone: '',
          summary: '',
          education: [],
          skills: ['Python', 'React'],
          projects: ['Built React UI'],
          experience: ['Built Python API', 'Scaled React app'],
          certifications: ['AWS Certified Developer'],
          achievements: [],
          languages: [],
        },
        jobDescription: 'Need Python and React',
      });
      expect(expHigh.categories.find((c) => c.category === 'Experience relevance')).toEqual({
        category: 'Experience relevance',
        score: 100,
        comment: 'Work experience and projects strongly reflect required technologies and responsibilities.',
      });
      expect(expHigh.strengths).toContain('Work history and projects directly reference required technologies.');
      expect(expHigh.suggestions).toEqual([
        'Keep resume accomplishments up to date with quantifiable project metrics.',
      ]);

      // Experience relevance 45 -> moderate comment
      const expMod = scoreKeywordResumeMatch({
        extractedText: 'Python',
        parsedProfile: {
          name: 'Dev',
          email: '',
          phone: '',
          summary: '',
          education: [],
          skills: [],
          projects: [],
          experience: ['Used Python'],
          certifications: [],
          achievements: [],
          languages: [],
        },
        jobDescription: 'Need Python and React',
      });
      expect(expMod.categories.find((c) => c.category === 'Experience relevance')).toEqual({
        category: 'Experience relevance',
        score: 45,
        comment: 'Some relevant experience found, but several role-specific workflows are not prominently featured.',
      });

      // Degree + cert + JD degree -> clamped to 100; Skills 40 boundary (2/5 skills, 0 explicit bonus)
      const skill40 = scoreKeywordResumeMatch({
        extractedText: 'Master of Science AWS Certified Python React',
        parsedProfile: null,
        jobDescription: 'Bachelor degree required. Skills: Python, React, Docker, Rust, Terraform',
      });
      expect(skill40.categories.find((c) => c.category === 'Skills match')).toEqual({
        category: 'Skills match',
        score: 40,
        comment: 'Partial skills overlap (2/5 key skills found).',
      });
      expect(skill40.categories.find((c) => c.category === 'Education and credentials')?.score).toBe(100);

      // Exact boundary & branch matrix for scores, comments, gaps, suggestions, dateSignal, and certs
      const exact75 = scoreKeywordResumeMatch({
        extractedText: '   ',
        parsedProfile: {
          name: 'D',
          email: '',
          phone: '',
          summary: '',
          education: [],
          skills: ['Python', 'React', 'Docker'],
          projects: ['Unrelated project'],
          experience: [],
          certifications: [],
          achievements: [],
          languages: [],
        },
        jobDescription: 'Python, React, Docker, Rust',
      });
      expect(exact75.categories.find((c) => c.category === 'Skills match')?.score).toBe(84);
      expect(exact75.categories.find((c) => c.category === 'Experience relevance')?.score).toBe(0);
      expect(exact75.categories.find((c) => c.category === 'Education and credentials')?.score).toBe(0);

      const noBonus75 = scoreKeywordResumeMatch({
        extractedText: 'Python React Docker Bachelor AWS Certified',
        parsedProfile: null,
        jobDescription: 'Python React Docker Rust',
      });
      expect(noBonus75.categories.find((c) => c.category === 'Skills match')).toEqual({
        category: 'Skills match',
        score: 75,
        comment: 'Strong overlap with target skills (3/4 key skills found).',
      });
      expect(noBonus75.categories.find((c) => c.category === 'Education and credentials')?.score).toBe(90);

      const certOnly60 = scoreKeywordResumeMatch({
        extractedText: 'AWS Certified',
        parsedProfile: {
          name: 'D',
          email: '',
          phone: '',
          summary: '',
          education: ['Bootcamp'],
          skills: [],
          projects: [],
          experience: ['Built API'],
          certifications: [],
          achievements: [],
          languages: [],
        },
        jobDescription: '',
      });
      expect(certOnly60.categories.find((c) => c.category === 'Experience relevance')?.score).toBe(60);
      expect(certOnly60.categories.find((c) => c.category === 'Education and credentials')?.score).toBe(60);
      expect(certOnly60.suggestions).toEqual([
        'Keep resume accomplishments up to date with quantifiable project metrics.',
      ]);

      // Exact boundary checks: skills 70, skills 60, skills 50, keyword 70, keyword 40, exp 70/50/40, dateSignal
      const sevenOfTen = scoreKeywordResumeMatch({
        extractedText: 'Python React Docker Rust Go Ruby AWS 2020-present',
        parsedProfile: {
          name: 'D',
          email: '',
          phone: '',
          summary: '',
          education: ['Bootcamp'],
          skills: [],
          projects: [],
          experience: ['Python React Docker Rust Go Ruby'],
          certifications: [],
          achievements: [],
          languages: [],
        },
        jobDescription: 'Bachelor Python React Docker Rust Go Ruby AWS GCP Linux Git',
      });
      expect(sevenOfTen.categories.find((c) => c.category === 'Skills match')?.score).toBe(70);
      expect(sevenOfTen.categories.find((c) => c.category === 'Keyword coverage')).toEqual({
        category: 'Keyword coverage',
        score: 70,
        comment: 'High overall keyword coverage (7/10 terms matched).',
      });
      expect(sevenOfTen.categories.find((c) => c.category === 'Experience relevance')?.score).toBe(62);
      expect(sevenOfTen.strengths).toContain('Demonstrates solid alignment with the required technical skills.');
      expect(sevenOfTen.gaps).not.toContain(
        'Job description indicates degree or certification preferences not clearly stated in resume.',
      );

      const expExact = (hits: string[], exp: string[], text = '') =>
        scoreKeywordResumeMatch({
          extractedText: text || hits.join(' '),
          parsedProfile: {
            name: 'D',
            email: '',
            phone: '',
            summary: '',
            education: [],
            skills: [],
            projects: [],
            experience: exp,
            certifications: [],
            achievements: [],
            languages: [],
          },
          jobDescription: 'Python React Docker Rust Go Ruby AWS',
        });

      const at70 = expExact(['Python'], ['Python React Docker Rust Go Ruby']);
      expect(at70.categories.find((c) => c.category === 'Experience relevance')).toEqual({
        category: 'Experience relevance',
        score: 70,
        comment: 'Work experience and projects strongly reflect required technologies and responsibilities.',
      });
      expect(at70.strengths).toContain('Work history and projects directly reference required technologies.');

      const at50 = expExact(['Python'], ['Python React Docker Rust']);
      expect(at50.categories.find((c) => c.category === 'Experience relevance')?.score).toBe(50);
      expect(at50.gaps).not.toContain(
        'Work experience section has limited demonstrated usage of the target role keywords.',
      );

      const at40 = expExact(['Python'], ['Python React Docker']);
      expect(at40.categories.find((c) => c.category === 'Experience relevance')).toEqual({
        category: 'Experience relevance',
        score: 40,
        comment: 'Some relevant experience found, but several role-specific workflows are not prominently featured.',
      });

      const threeLines = expExact(['Python'], ['Python', 'React', 'Docker']);
      expect(threeLines.categories.find((c) => c.category === 'Experience relevance')?.score).toBe(50);

      const exact60And50 = scoreKeywordResumeMatch({
        extractedText: 'Python React Docker',
        parsedProfile: null,
        jobDescription: 'Python React Docker Rust Go',
      });
      expect(exact60And50.categories.find((c) => c.category === 'Skills match')?.score).toBe(60);
      expect(exact60And50.suggestions).toContain(
        'Connect your listed technical skills directly to achievements in your work history.',
      );

      const exact50Skills = scoreKeywordResumeMatch({
        extractedText: 'Python',
        parsedProfile: null,
        jobDescription: 'Python React',
      });
      expect(exact50Skills.categories.find((c) => c.category === 'Skills match')?.score).toBe(50);
      expect(exact50Skills.gaps).not.toContain(
        'Core skill coverage is low for the technical stack specified in the job description.',
      );

      const kw40 = scoreKeywordResumeMatch({
        extractedText: 'Python React',
        parsedProfile: null,
        jobDescription: 'Python React Docker Rust Go',
      });
      expect(kw40.categories.find((c) => c.category === 'Keyword coverage')).toEqual({
        category: 'Keyword coverage',
        score: 40,
        comment: 'Moderate keyword coverage (2/5 terms matched).',
      });
    });
  });
});
