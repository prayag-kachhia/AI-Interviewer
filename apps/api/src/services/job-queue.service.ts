import type { Job, Prisma } from '../generated/prisma/client';
import prisma from '../db';
import { JOB_TYPES, type JobType } from './job-types';

export { JOB_TYPES, type JobType };

// A job whose worker stopped responding is retried until it has been claimed
// this many times; after that it is marked failed so it can't loop forever.
export const MAX_ATTEMPTS = 3;

export interface EnqueueJobParams {
  type: JobType;
  sessionId?: string;
  payload?: Prisma.InputJsonObject;
  availableAt?: Date;
}

export async function enqueueJob(params: EnqueueJobParams): Promise<Job> {
  return prisma.job.create({
    data: {
      type: params.type,
      sessionId: params.sessionId ?? null,
      payload: params.payload ?? {},
      ...(params.availableAt ? { availableAt: params.availableAt } : {}),
    },
  });
}

/**
 * Claims the oldest pending job (optionally of one type) with
 * SELECT ... FOR UPDATE SKIP LOCKED, so two workers never get the same row.
 * Jobs left 'processing' by a crashed worker for over 5 minutes are claimed
 * again, up to MAX_ATTEMPTS; past that they are marked failed.
 */

export async function claimNextJob(workerId: string, jobType?: string): Promise<Job | null> {
  return prisma.$transaction(async (tx) => {
    // Give up on jobs whose worker kept dying, and mark their feedback failed so
    // the candidate sees "Try again" instead of a result that stays pending forever.
    await tx.$executeRaw`
      WITH given_up AS (
        UPDATE jobs
        SET status = 'failed',
            "lastError" = 'Worker stopped responding',
            "lockedBy" = NULL,
            "lockedAt" = NULL,
            "updatedAt" = timezone('UTC', NOW())
        WHERE status = 'processing'
          AND "lockedAt" < timezone('UTC', NOW()) - INTERVAL '5 minutes'
          AND attempts >= ${MAX_ATTEMPTS}
        RETURNING "sessionId", type
      )
      INSERT INTO feedback (id, "sessionId", status, error, "updatedAt")
      SELECT gen_random_uuid()::text, "sessionId", 'failed', 'Worker stopped responding', timezone('UTC', NOW())
      FROM given_up
      WHERE type = 'session.ended' AND "sessionId" IS NOT NULL
      ON CONFLICT ("sessionId") DO UPDATE
      SET status = 'failed', error = EXCLUDED.error, "updatedAt" = timezone('UTC', NOW())
      WHERE feedback.status <> 'ready'`;

    const type = jobType ?? null;

    const rows = await tx.$queryRaw<Job[]>`
      WITH next_job AS (
        SELECT id
        FROM jobs
        WHERE (${type}::text IS NULL OR type = ${type}::text)
          AND (
            (status = 'pending' AND "availableAt" <= timezone('UTC', NOW()))
            OR (
              status = 'processing'
              AND "lockedAt" < timezone('UTC', NOW()) - INTERVAL '5 minutes'
            )
          )
        ORDER BY "createdAt" ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      UPDATE jobs AS j
      SET status = 'processing',
          "lockedBy" = ${workerId},
          "lockedAt" = timezone('UTC', NOW()),
          attempts = j.attempts + 1,
          "updatedAt" = timezone('UTC', NOW())
      FROM next_job
      WHERE j.id = next_job.id
      RETURNING j.*;
    `;

    return rows[0] ?? null;
  });
}

export async function completeJob(jobId: string): Promise<void> {
  await prisma.job.update({
    where: { id: jobId },
    data: { status: 'completed', lockedBy: null, lockedAt: null },
  });
}

export async function failJob(jobId: string, error: string): Promise<void> {
  await prisma.job.update({
    where: { id: jobId },
    data: { status: 'failed', lastError: error, lockedBy: null, lockedAt: null },
  });
}

/**
 * Resets a job back to 'pending' with its error so another worker (or this one
 * after its availableAt timestamp) can retry it. Does NOT increment attempts: attempts is
 * only incremented when claimed by claimNextJob.
 */
export async function requeueJob(jobId: string, error: string, availableAt?: Date): Promise<void> {
  await prisma.job.update({
    where: { id: jobId },
    data: {
      status: 'pending',
      lastError: error,
      ...(availableAt ? { availableAt } : {}),
      lockedBy: null,
      lockedAt: null,
    },
  });
}

export interface RateLimitErrorLike {
  name?: string;
  status?: number;
  statusCode?: number;
  resetAt?: Date;
  [key: string]: unknown;
}

const MAX_BACKOFF_SECONDS = 300;
const BASE_BACKOFF_SECONDS = 30;

const SPENDING_CAP_PATTERNS: RegExp[] = [
  /monthly[\s_-]+spend(?:ing)?[\s_-]+(?:cap|limit)/i,
  /spend(?:ing)?[\s_-]*cap/i,
  /monthly[\s_-]*billing[\s_-]*(?:cap|limit)/i,
  /billing[\s_-]*(?:account[\s_-]+)?(?:spending[\s_-]+)?cap/i,
];

function getRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function tryParseJsonRecord(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) {
    return null;
  }
  try {
    return getRecord(JSON.parse(trimmed));
  } catch {
    return null;
  }
}

function collectStringsFromValue(value: unknown, out: string[]): void {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length > 0) {
      out.push(trimmed);
      const parsed = tryParseJsonRecord(trimmed);
      if (parsed) {
        collectStringsFromRecord(parsed, out);
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectStringsFromValue(item, out);
    }
    return;
  }
  const rec = getRecord(value);
  if (rec) {
    collectStringsFromRecord(rec, out);
  }
}

function collectStringsFromRecord(rec: Record<string, unknown>, out: string[]): void {
  const stringKeys = ['message', 'body', 'code', 'reason', 'status', 'statusText', 'quotaMetric', 'quotaId'];
  for (const key of stringKeys) {
    const val = rec[key];
    if (typeof val === 'string') {
      collectStringsFromValue(val, out);
    }
  }
  if (rec.error !== undefined) {
    collectStringsFromValue(rec.error, out);
  }
  if (rec.details !== undefined) {
    collectStringsFromValue(rec.details, out);
  }
  if (rec.violations !== undefined) {
    collectStringsFromValue(rec.violations, out);
  }
}

function extractErrorDetails(err: unknown): { status?: number; strings: string[]; readableMessage?: string } {
  const strings: string[] = [];
  let status: number | undefined;

  if (typeof err === 'string') {
    collectStringsFromValue(err, strings);
    return { strings, readableMessage: err };
  }

  const rec = getRecord(err);
  if (rec) {
    if (typeof rec.status === 'number') {
      status = rec.status;
    } else if (typeof rec.statusCode === 'number') {
      status = rec.statusCode;
    }
    collectStringsFromRecord(rec, strings);
  }

  if (err instanceof Error && err.message) {
    collectStringsFromValue(err.message, strings);
  }

  // Prefer the unwrapped provider message (e.g. Google GenAI ApiError JSON error.message)
  let readableMessage: string | undefined;
  const rawMessage =
    err instanceof Error
      ? err.message
      : rec && typeof rec.message === 'string'
        ? rec.message
        : undefined;

  if (rawMessage) {
    const parsed = tryParseJsonRecord(rawMessage);
    const parsedNested = parsed ? getRecord(parsed.error) : null;
    if (parsedNested && typeof parsedNested.message === 'string' && parsedNested.message.trim().length > 0) {
      readableMessage = parsedNested.message.trim();
    } else if (parsed && typeof parsed.message === 'string' && parsed.message.trim().length > 0) {
      readableMessage = parsed.message.trim();
    } else if (!parsed && rawMessage.trim().length > 0) {
      readableMessage = rawMessage.trim();
    }
  }

  if (!readableMessage && rec) {
    const nested = getRecord(rec.error);
    if (nested && typeof nested.message === 'string' && nested.message.trim().length > 0) {
      readableMessage = nested.message.trim();
    }
  }

  return { status, strings, readableMessage };
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  const { readableMessage } = extractErrorDetails(err);
  return readableMessage ?? String(err);
}

/**
 * Identifies 429/provider errors indicating the monthly spending/billing cap has been exceeded.
 * Ordinary 429 rate-limit errors (RPM/TPM/retry-after) must return false.
 */
export function isMonthlySpendingCapError(err: unknown): boolean {
  if (!err) return false;
  const { status, strings } = extractErrorDetails(err);
  if (typeof status === 'number' && status !== 429) {
    return false;
  }
  return strings.some((text) => SPENDING_CAP_PATTERNS.some((pattern) => pattern.test(text)));
}

/**
 * Produces a clear, human-readable failure message for monthly spending-cap errors.
 */
export function formatMonthlySpendingCapErrorMessage(err: unknown): string {
  const { readableMessage, strings } = extractErrorDetails(err);
  const codeHint = strings.find((s) => /^(?:monthly[_-]?)?(?:spend(?:ing)?|billing)[_-]?cap/i.test(s));
  const detail = readableMessage ?? codeHint;

  if (!detail) {
    return 'Monthly spending cap exceeded. Automatic retries disabled; check provider billing limits.';
  }
  if (/^monthly\s+spending\s+cap\s+exceeded\b/i.test(detail)) {
    return detail;
  }
  return `Monthly spending cap exceeded: ${detail}`;
}

/**
 * Identifies whether an error represents a rate-limit error with an optional retry/reset timestamp.
 * Monthly spending-cap errors are excluded so they fail immediately instead of retrying.
 */
export function isRateLimitError(err: unknown): err is RateLimitErrorLike {
  if (!err || typeof err !== 'object') return false;
  if (isMonthlySpendingCapError(err)) return false;
  const anyErr = err as RateLimitErrorLike;
  return (
    anyErr.name === 'GitHubRateLimitError' ||
    anyErr.name === 'RateLimitError' ||
    (anyErr.resetAt instanceof Date && !isNaN(anyErr.resetAt.getTime())) ||
    anyErr.status === 429 ||
    anyErr.statusCode === 429
  );
}

/**
 * Calculates the next availableAt date for a transient error retry using
 * bounded exponential backoff: 30s * 2^(attempt - 1), capped at 5 minutes (300s).
 * - attempt 1 (1st retry): 30s
 * - attempt 2 (2nd retry): 60s
 * - attempt 3 (3rd retry): 120s
 * - ... capped at 300s
 */
export function calculateTransientRetryAt(
  attempts: number,
  now: Date = new Date()
): Date {
  const attemptIndex = Math.max(0, attempts - 1);
  const backoffSec = Math.min(MAX_BACKOFF_SECONDS, BASE_BACKOFF_SECONDS * Math.pow(2, attemptIndex));
  return new Date(now.getTime() + backoffSec * 1000);
}

/**
 * Calculates the next availableAt date for a rate-limited job.
 * If resetAt is provided, valid, and in the future, it is used.
 * Otherwise, falls back to bounded exponential backoff via calculateTransientRetryAt.
 */
export function calculateRateLimitRetryAt(
  resetAt: Date | undefined,
  attempts: number,
  now: Date = new Date()
): Date {
  const nowMs = now.getTime();
  if (resetAt instanceof Date && !isNaN(resetAt.getTime()) && resetAt.getTime() > nowMs) {
    return resetAt;
  }

  return calculateTransientRetryAt(attempts, now);
}

/**
 * Identifies transient Gemini/network errors that should be retried:
 * - HTTP 429 (Rate Limit / RESOURCE_EXHAUSTED), excluding monthly spending-cap errors
 * - HTTP 5xx (500–599: Server error / UNAVAILABLE / DEADLINE_EXCEEDED)
 * - Timeouts (client-side timeout, abort signal, gateway timeout)
 *
 * Permanent errors (400, 401, 402, 403, 404, bad JSON, missing API key, codes >= 600,
 * monthly spending-cap errors, etc.) return false so they fail immediately.
 */
export function isTransientError(err: unknown): boolean {
  if (isMonthlySpendingCapError(err)) {
    return false;
  }
  const rec = getRecord(err);
  const status = rec?.status ?? rec?.statusCode;
  if (typeof status === 'number') {
    return status === 429 || (status >= 500 && status <= 599);
  }
  const msg = getErrorMessage(err);
  if (/\b(429|5\d{2})\b/.test(msg)) {
    return true;
  }
  const lower = msg.toLowerCase();
  return (
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    lower.includes('econnreset') ||
    lower.includes('econnrefused') ||
    lower.includes('resource_exhausted') ||
    lower.includes('unavailable') ||
    lower.includes('deadline_exceeded')
  );
}

/**
 * One worker cycle: claim a job, run the handler, then mark the job completed.
 * On transient errors with attempts < MAX_ATTEMPTS, the job is requeued as
 * pending with lastError and a delayed availableAt timestamp, returning null.
 * On monthly spending-cap errors, permanent errors, or when attempts reach
 * MAX_ATTEMPTS, the job is marked failed immediately and the error rethrown.
 * Returns null when there was nothing to do.
 */
export async function processNextJob(
  workerId: string,
  handler: (job: Job) => Promise<void>,
  jobType?: string
): Promise<Job | null> {
  const job = await claimNextJob(workerId, jobType);
  if (!job) {
    return null;
  }

  try {
    await handler(job);
    await completeJob(job.id);
    return job;
  } catch (err: unknown) {
    if (isMonthlySpendingCapError(err)) {
      const failureMessage = formatMonthlySpendingCapErrorMessage(err);
      console.error(
        `[${workerId}] monthly spending cap exceeded for job ${job.id} (${job.type}) ` +
        `on attempt ${job.attempts}/${MAX_ATTEMPTS}. Failing immediately without retry: ${failureMessage}`
      );
      await failJob(job.id, failureMessage);
      throw err;
    }

    const message = getErrorMessage(err);
    if (isTransientError(err) && job.attempts < MAX_ATTEMPTS) {
      if (isRateLimitError(err)) {
        const retryAt = calculateRateLimitRetryAt(err.resetAt, job.attempts);
        console.warn(
          `[${workerId}] rate limit for job ${job.id} (${job.type}). ` +
          `Attempt ${job.attempts}/${MAX_ATTEMPTS}. Scheduling retry at ${retryAt.toISOString()}: ${message}`
        );
        await requeueJob(job.id, message, retryAt);
        return null;
      }

      const retryAt = calculateTransientRetryAt(job.attempts);
      console.warn(
        `[${workerId}] transient error for job ${job.id} (${job.type}). ` +
        `Attempt ${job.attempts}/${MAX_ATTEMPTS}. Scheduling retry at ${retryAt.toISOString()}: ${message}`
      );
      await requeueJob(job.id, message, retryAt);
      return null;
    }
    await failJob(job.id, message);
    throw err;
  }
}

export const SESSION_SWEEP_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Ensures at most one abandoned-session sweep job is queued per sweep interval
 * (and skips queuing if a sweep job is already pending or processing).
 * PostgreSQL advisory locking prevents duplicate jobs across multiple workers.
 */
export async function enqueuePeriodicSessionSweep(now: Date = new Date()): Promise<void> {
  const windowBucket = Math.floor(now.getTime() / SESSION_SWEEP_INTERVAL_MS);
  const scheduledWindow = new Date(windowBucket * SESSION_SWEEP_INTERVAL_MS).toISOString();

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT 1::int AS locked
      FROM (
        SELECT pg_advisory_xact_lock(329, 1)
      ) AS advisory_lock
    `;

    const existingJob = await tx.job.findFirst({
      where: {
        type: JOB_TYPES.SESSION_SWEEP,
        OR: [
          {
            payload: {
              path: ['scheduledWindow'],
              equals: scheduledWindow,
            },
          },
          {
            status: {
              in: ['pending', 'processing'],
            },
          },
        ],
      },
      select: { id: true },
    });

    if (existingJob) {
      return;
    }

    await tx.job.create({
      data: {
        type: JOB_TYPES.SESSION_SWEEP,
        payload: { scheduledWindow },
      },
    });
  });
}

/**
 * Ensures exactly one retention purge job is queued per UTC calendar day.
 * PostgreSQL advisory locking prevents duplicate jobs across multiple workers.
 */
export async function enqueueDailyRetentionPurge(now: Date = new Date()): Promise<void> {
  const scheduledDate = now.toISOString().slice(0, 10);

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT 1::int AS locked
      FROM (
        SELECT pg_advisory_xact_lock(190, hashtext(${scheduledDate}))
      ) AS advisory_lock
    `;

    const existingJob = await tx.job.findFirst({
      where: {
        type: JOB_TYPES.RETENTION_PURGE,
        payload: {
          path: ['scheduledDate'],
          equals: scheduledDate,
        },
      },
      select: { id: true },
    });

    if (existingJob) {
      return;
    }

    await tx.job.create({
      data: {
        type: JOB_TYPES.RETENTION_PURGE,
        payload: { scheduledDate },
      },
    });
  });
}
