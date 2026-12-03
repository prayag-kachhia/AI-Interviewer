import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Job } from '../generated/prisma/client';

const mocks = vi.hoisted(() => ({
  processNextJob: vi.fn(),
  enqueueDailyRetentionPurge: vi.fn(),
  enqueuePeriodicSessionSweep: vi.fn(),
  handleSessionEnded: vi.fn(),
  handleInsightsRefresh: vi.fn(),
  purgeExpiredSessions: vi.fn(),
  purgeCompletedJobs: vi.fn(),
  sweepExpiredLiveSessions: vi.fn(),
  handleGithubAnalyze: vi.fn(),
}));

vi.mock('../services/job-queue.service', async () => {
  const { JOB_TYPES } = await import('../services/job-types');
  return {
    JOB_TYPES,
    SESSION_SWEEP_INTERVAL_MS: 5 * 60 * 1000,
    processNextJob: mocks.processNextJob,
    enqueueDailyRetentionPurge: mocks.enqueueDailyRetentionPurge,
    enqueuePeriodicSessionSweep: mocks.enqueuePeriodicSessionSweep,
  };
});
vi.mock('../services/feedback.service', () => ({ handleSessionEnded: mocks.handleSessionEnded }));
vi.mock('../services/insights.service', () => ({ handleInsightsRefresh: mocks.handleInsightsRefresh }));
vi.mock('../services/retention.service', () => ({
  purgeExpiredSessions: mocks.purgeExpiredSessions,
  purgeCompletedJobs: mocks.purgeCompletedJobs,
}));
vi.mock('../services/session.service', () => ({
  sweepExpiredLiveSessions: mocks.sweepExpiredLiveSessions,
}));
vi.mock('../services/github.service', () => ({ handleGithubAnalyze: mocks.handleGithubAnalyze }));

import { handleJob, runWorker } from '../worker';

function job(type: string, overrides: Partial<Job> = {}): Job {
  return {
    id: `job-${type}`,
    type,
    sessionId: 'session-1',
    payload: {},
    status: 'running',
    attempts: 1,
    ...overrides,
  } as Job;
}

type JobHandler = (j: Job) => Promise<void>;

// A processNextJob stand-in that claims `j`, runs the worker's handler on it, and reports it.
function claims(j: Job) {
  return async (_workerId: string, handler: JobHandler) => {
    await handler(j);
    return j;
  };
}

let logSpy: ReturnType<typeof vi.spyOn>;
let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  mocks.sweepExpiredLiveSessions.mockResolvedValue({ endedCount: 2 });
  mocks.purgeExpiredSessions.mockResolvedValue({ count: 3 });
  mocks.purgeCompletedJobs.mockResolvedValue({ count: 4 });
});

afterEach(() => {
  vi.useRealTimers();
  logSpy.mockRestore();
  errorSpy.mockRestore();
});

describe('handleJob', () => {
  it.each([
    ['session.ended', mocks.handleSessionEnded],
    ['insights.refresh', mocks.handleInsightsRefresh],
    ['github.analyze', mocks.handleGithubAnalyze],
  ])('passes a %s job to its handler', async (type, handler) => {
    const j = job(type);

    await handleJob(j);

    expect(handler).toHaveBeenCalledWith(j);
  });

  it('ends expired live sessions for a session.sweep job and logs how many', async () => {
    await handleJob(job('session.sweep'));

    expect(mocks.sweepExpiredLiveSessions).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith('[session-sweep] ended 2 expired live sessions');
  });

  it('purges expired sessions and completed jobs for a retention.purge job', async () => {
    await handleJob(job('retention.purge'));

    expect(mocks.purgeExpiredSessions).toHaveBeenCalledTimes(1);
    expect(mocks.purgeCompletedJobs).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith(
      '[retention] purged 3 expired sessions and 4 completed jobs'
    );
  });

  it('rejects a job type it does not know', async () => {
    await expect(handleJob(job('mystery.job'))).rejects.toThrow('Unknown job type: mystery.job');
  });
});

describe('runWorker', () => {
  it('announces which jobs it waits for and stops at once when already aborted', async () => {
    const ac = new AbortController();
    ac.abort();

    await runWorker('w-any', ac.signal);
    await runWorker('w-typed', ac.signal, 'session.ended');

    expect(logSpy).toHaveBeenCalledWith('[w-any] waiting for jobs');
    expect(logSpy).toHaveBeenCalledWith('[w-typed] waiting for jobs of type session.ended');
    expect(mocks.processNextJob).not.toHaveBeenCalled();
    expect(mocks.enqueueDailyRetentionPurge).not.toHaveBeenCalled();
  });

  it('keeps polling through scheduling and job errors, logging each finished job', async () => {
    vi.useFakeTimers();
    const now = new Date('2026-12-03T10:00:00.000Z');
    vi.setSystemTime(now);
    const ac = new AbortController();
    const claimError = new Error('claim failed');
    const dbDown = new Error('db down');

    mocks.enqueueDailyRetentionPurge.mockRejectedValueOnce(dbDown).mockResolvedValue(undefined);
    mocks.enqueuePeriodicSessionSweep.mockRejectedValueOnce(dbDown).mockResolvedValue(undefined);
    mocks.processNextJob
      .mockImplementationOnce(claims(job('session.ended', { sessionId: 's-1' })))
      .mockImplementationOnce(claims(job('insights.refresh', { id: 'job-9', sessionId: null })))
      .mockImplementationOnce(claims(job('github.analyze', { payload: { userId: 'u-7' } })))
      .mockImplementationOnce(claims(job('session.sweep')))
      .mockRejectedValueOnce(claimError)
      .mockImplementationOnce(async () => {
        ac.abort();
        return null;
      });

    const done = runWorker('w-1', ac.signal);
    await vi.advanceTimersByTimeAsync(2000);
    await done;

    // A failed enqueue is retried on the next pass; after it succeeds it is not repeated
    // within the same UTC day / sweep window.
    expect(mocks.enqueueDailyRetentionPurge).toHaveBeenCalledTimes(2);
    expect(mocks.enqueueDailyRetentionPurge).toHaveBeenNthCalledWith(1, now);
    expect(mocks.enqueuePeriodicSessionSweep).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenCalledWith('[w-1] failed to enqueue daily retention purge:', dbDown);
    expect(errorSpy).toHaveBeenCalledWith('[w-1] failed to enqueue session sweep:', dbDown);
    expect(errorSpy).toHaveBeenCalledWith('[w-1] job failed:', claimError);

    expect(mocks.processNextJob).toHaveBeenCalledTimes(6);
    expect(mocks.processNextJob).toHaveBeenCalledWith('w-1', expect.any(Function), undefined);
    expect(mocks.handleSessionEnded).toHaveBeenCalledTimes(1);
    expect(mocks.handleInsightsRefresh).toHaveBeenCalledTimes(1);
    expect(mocks.handleGithubAnalyze).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith('[w-1] feedback written for session s-1');
    expect(logSpy).toHaveBeenCalledWith('[w-1] insights refreshed for session job-9');
    expect(logSpy).toHaveBeenCalledWith('[w-1] github analysis completed for user u-7');
    expect(logSpy).toHaveBeenCalledWith('[session-sweep] ended 2 expired live sessions');
  });

  it('sleeps when idle and schedules the purge and sweep again in a new day and window', async () => {
    vi.useFakeTimers();
    const beforeMidnight = new Date('2026-12-03T23:59:59.500Z');
    vi.setSystemTime(beforeMidnight);
    const ac = new AbortController();

    mocks.enqueueDailyRetentionPurge.mockResolvedValue(undefined);
    mocks.enqueuePeriodicSessionSweep.mockResolvedValue(undefined);
    mocks.processNextJob.mockResolvedValueOnce(null).mockImplementationOnce(async () => {
      ac.abort();
      return null;
    });

    const done = runWorker('w-2', ac.signal, 'retention.purge');
    // Nothing more is claimed until the idle poll interval has passed.
    await vi.advanceTimersByTimeAsync(999);
    expect(mocks.processNextJob).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1001);
    await done;

    const afterMidnight = new Date('2026-12-04T00:00:00.500Z');
    expect(mocks.processNextJob).toHaveBeenCalledTimes(2);
    expect(mocks.processNextJob).toHaveBeenCalledWith('w-2', expect.any(Function), 'retention.purge');
    expect(mocks.enqueueDailyRetentionPurge).toHaveBeenCalledTimes(2);
    expect(mocks.enqueueDailyRetentionPurge).toHaveBeenNthCalledWith(1, beforeMidnight);
    expect(mocks.enqueueDailyRetentionPurge).toHaveBeenNthCalledWith(2, afterMidnight);
    expect(mocks.enqueuePeriodicSessionSweep).toHaveBeenCalledTimes(2);
    expect(mocks.enqueuePeriodicSessionSweep).toHaveBeenNthCalledWith(2, afterMidnight);
  });
});
