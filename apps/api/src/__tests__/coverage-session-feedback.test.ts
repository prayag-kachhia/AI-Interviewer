import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Job } from '../generated/prisma/client';

// One transaction client and one root client. prisma.$transaction runs its callback with `tx`.
const { db, tx, evaluateTranscriptMock } = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    turn: { findFirst: vi.fn(), count: vi.fn(), create: vi.fn() },
    session: { updateMany: vi.fn(), findFirst: vi.fn() },
    job: { create: vi.fn() },
  };
  const db = {
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    session: { findFirst: vi.fn(), findUniqueOrThrow: vi.fn() },
    feedback: { upsert: vi.fn(), findUnique: vi.fn() },
  };
  return { db, tx, evaluateTranscriptMock: vi.fn() };
});

vi.mock('../db', () => ({ default: db }));
vi.mock('../services/evaluator.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/evaluator.service')>()),
  evaluateTranscript: evaluateTranscriptMock,
}));

import { addTurn, endSession, isSessionExpired } from '../services/session.service';
import {
  getFeedbackForSession,
  handleSessionEnded,
  saveFeedback,
} from '../services/feedback.service';
import { MAX_ATTEMPTS } from '../services/job-queue.service';

const liveSession = {
  id: 's-1',
  userId: 'u-1',
  role: 'backend-developer',
  level: null,
  mode: 'voice',
  status: 'LIVE',
  startedAt: new Date('2026-12-03T10:00:00.000Z'),
  endedAt: null,
  endReason: null,
  jobContext: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  tx.turn.findFirst.mockResolvedValue(null);
  tx.turn.count.mockResolvedValue(2);
  tx.turn.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
    id: 't-3',
    ...data,
  }));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('addTurn: elapsed time from the locked session row', () => {
  it('measures elapsed seconds from an ISO-string startedAt returned by the row lock', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T10:00:30.000Z'));
    tx.$queryRaw.mockResolvedValue([
      { id: 's-1', userId: 'u-1', status: 'LIVE', mode: 'voice', startedAt: '2026-12-03T10:00:00.000Z' },
    ]);

    const turn = await addTurn('s-1', 'u-1', 'CANDIDATE', 'My answer', 1200);

    expect(tx.turn.create).toHaveBeenCalledWith({
      data: {
        sessionId: 's-1',
        speaker: 'CANDIDATE',
        text: 'My answer',
        timestampSec: 30,
        turnIndex: 3,
        latencyMs: 1200,
      },
    });
    expect(turn).toMatchObject({ id: 't-3', timestampSec: 30 });
  });

  it('records 0 elapsed seconds for a row without startedAt (accepted only in test mode)', async () => {
    // isSessionExpired lets a missing startedAt through only under NODE_ENV=test/VITEST,
    // so minimal mocks keep working; in production the same row fails closed as expired.
    expect(
      isSessionExpired({ status: 'LIVE' }, new Date(), { NODE_ENV: 'production' } as NodeJS.ProcessEnv)
    ).toBe(true);
    tx.$queryRaw.mockResolvedValue([{ id: 's-1', userId: 'u-1', status: 'LIVE', mode: 'voice' }]);

    await addTurn('s-1', 'u-1', 'CANDIDATE', 'Answer without a start time');

    expect(tx.turn.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ timestampSec: 0, turnIndex: 3, latencyMs: null }),
    });
  });
});

describe('endSession: the re-read inside the transaction finds no row', () => {
  it('returns the session it loaded when another request already ended it', async () => {
    db.session.findFirst.mockResolvedValue(liveSession);
    tx.session.updateMany.mockResolvedValue({ count: 0 });
    tx.session.findFirst.mockResolvedValue(null);

    const result = await endSession('s-1', 'u-1', 'other');

    expect(result).toBe(liveSession);
    expect(tx.job.create).not.toHaveBeenCalled();
  });

  it.each([
    ['with', 'technical_problem' as const, 'technical_problem'],
    ['without', undefined, null],
  ])(
    'builds the ENDED session itself after queueing feedback, %s an end reason',
    async (_label, endReason, expectedReason) => {
      vi.useFakeTimers();
      const endedAt = new Date('2026-12-03T10:12:00.000Z');
      vi.setSystemTime(endedAt);
      db.session.findFirst.mockResolvedValue(liveSession);
      tx.session.updateMany.mockResolvedValue({ count: 1 });
      tx.job.create.mockResolvedValue({ id: 'job-1' });
      tx.session.findFirst.mockResolvedValue(null);

      const result = await endSession('s-1', 'u-1', endReason);

      expect(tx.session.updateMany).toHaveBeenCalledWith({
        where: { id: 's-1', status: 'LIVE' },
        data: { status: 'ENDED', endedAt, endReason: expectedReason },
      });
      expect(tx.job.create).toHaveBeenCalledWith({
        data: { type: 'session.ended', sessionId: 's-1', status: 'pending' },
      });
      expect(result).toEqual({
        ...liveSession,
        status: 'ENDED',
        endedAt,
        endReason: expectedReason,
      });
    }
  );
});

describe('saveFeedback', () => {
  it('stores an empty score list next to per-answer feedback when scores are missing', async () => {
    const perAnswer = [{ turnIndex: 2, comment: 'Clear example.' }];
    db.feedback.upsert.mockImplementation(async ({ create }: { create: Record<string, unknown> }) => ({
      id: 'f-1',
      ...create,
    }));

    const saved = await saveFeedback({ sessionId: 's-1', status: 'ready', summary: 'Solid', perAnswer });

    const stored = { scores: [], perAnswer };
    expect(db.feedback.upsert).toHaveBeenCalledWith({
      where: { sessionId: 's-1' },
      create: { sessionId: 's-1', status: 'ready', summary: 'Solid', scores: stored, error: null },
      update: { status: 'ready', summary: 'Solid', scores: stored, error: null },
    });
    expect(saved).toMatchObject({ id: 'f-1', scores: stored });
  });
});

describe('getFeedbackForSession', () => {
  it('returns a ready row without scores when the stored scores are neither a list nor an object', async () => {
    db.session.findFirst.mockResolvedValue(liveSession);
    db.feedback.findUnique.mockResolvedValue({
      sessionId: 's-1',
      status: 'ready',
      summary: 'Legacy summary',
      scores: 'legacy-format',
      error: null,
    });

    const feedback = await getFeedbackForSession('s-1', 'u-1');

    expect(feedback).toEqual({ sessionId: 's-1', status: 'ready', summary: 'Legacy summary' });
    expect(feedback.scores).toBeUndefined();
    expect(feedback.perAnswer).toBeUndefined();
  });
});

describe('handleSessionEnded', () => {
  it('records a non-Error rejection as text on the final attempt and rethrows it', async () => {
    db.session.findUniqueOrThrow.mockResolvedValue({
      ...liveSession,
      status: 'ENDED',
      turns: [
        { speaker: 'AI', text: 'Tell me about a project.', turnIndex: 1 },
        { speaker: 'CANDIDATE', text: 'I built a compiler.', turnIndex: 2 },
      ],
    });
    evaluateTranscriptMock.mockRejectedValue('evaluator crashed');
    db.feedback.upsert.mockResolvedValue({ id: 'f-1' });
    const job = {
      id: 'job-1',
      type: 'session.ended',
      sessionId: 's-1',
      attempts: MAX_ATTEMPTS,
      payload: {},
    } as unknown as Job;

    await expect(handleSessionEnded(job)).rejects.toBe('evaluator crashed');

    expect(db.feedback.upsert).toHaveBeenCalledWith({
      where: { sessionId: 's-1' },
      create: {
        sessionId: 's-1',
        status: 'failed',
        summary: null,
        scores: [],
        error: 'evaluator crashed',
      },
      update: { status: 'failed', summary: null, scores: [], error: 'evaluator crashed' },
    });
  });
});
