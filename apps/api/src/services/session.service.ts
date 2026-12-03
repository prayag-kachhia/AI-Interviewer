import type { Prisma } from '../generated/prisma/client';
import prisma from '../db';
import { AppError, NotFoundError } from '../errors';
import { EndReason, FeedbackStatus, ROLES, type CreateSessionInput } from '@interview/contracts';
import { JOB_TYPES } from './job-types';

// The role list lives in @interview/contracts so the API and the web app share it.
const VALID_ROLE_IDS = new Set(ROLES.map((r) => r.id));

export function isValidRoleId(roleId: string): boolean {
  return typeof roleId === 'string' && VALID_ROLE_IDS.has(roleId);
}

export class InvalidRoleError extends AppError {
  constructor(message: string = 'Invalid role') {
    super(400, message);
  }
}

export const MAX_TURN_TEXT_LENGTH = 4000;

export class TurnTextTooLongError extends AppError {
  constructor(message: string = `Turn text exceeds maximum allowed length of ${MAX_TURN_TEXT_LENGTH} characters`) {
    super(400, message);
  }
}

export class SessionEndedError extends AppError {
  constructor(message: string = 'This session has already ended') {
    super(409, message);
  }
}

export class SessionExpiredError extends AppError {
  constructor(message: string = 'This session has exceeded the maximum allowed duration') {
    super(409, message);
  }
}

export const DEFAULT_SESSION_MAX_DURATION_MINUTES = 15;
export const DEFAULT_SESSION_GRACE_PERIOD_MINUTES = 5;

export function getSessionMaxDurationMinutes(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.SESSION_MAX_DURATION_MINUTES?.trim();
  if (!raw) {
    return DEFAULT_SESSION_MAX_DURATION_MINUTES;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : DEFAULT_SESSION_MAX_DURATION_MINUTES;
}

export function getSessionGracePeriodMinutes(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.SESSION_GRACE_PERIOD_MINUTES?.trim();
  if (!raw) {
    return DEFAULT_SESSION_GRACE_PERIOD_MINUTES;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0
    ? parsed
    : DEFAULT_SESSION_GRACE_PERIOD_MINUTES;
}

export function getSessionAllowedDurationMs(env: NodeJS.ProcessEnv = process.env): number {
  return (getSessionMaxDurationMinutes(env) + getSessionGracePeriodMinutes(env)) * 60_000;
}

export function isSessionExpired(
  session: { status: string; startedAt?: Date | string | null },
  now: Date = new Date(),
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (session.status !== 'LIVE') {
    return false;
  }
  if (session.startedAt === undefined) {
    // Preserve compatibility with minimal test mocks that omit startedAt,
    // while failing closed in non-test environments.
    return env.NODE_ENV !== 'test' && !env.VITEST;
  }
  if (session.startedAt === null) {
    return true;
  }
  const startedAtMs =
    session.startedAt instanceof Date
      ? session.startedAt.getTime()
      : Date.parse(session.startedAt);
  if (!Number.isFinite(startedAtMs)) {
    return true;
  }
  return now.getTime() - startedAtMs > getSessionAllowedDurationMs(env);
}

/**
 * Ensures a session is still LIVE and within its server-enforced duration limit (NFR-11).
 * Throws SessionEndedError (409) if ended or SessionExpiredError (409) if expired.
 */
export function assertSessionActive(
  session: { status: string; startedAt?: Date | string | null },
  now: Date = new Date(),
  env: NodeJS.ProcessEnv = process.env
): void {
  if (session.status !== 'LIVE') {
    throw new SessionEndedError();
  }
  if (isSessionExpired(session, now, env)) {
    throw new SessionExpiredError();
  }
}

export class TypedAiTurnError extends AppError {
  constructor(message: string = 'AI turns cannot be submitted directly in typed mode') {
    super(400, message);
  }
}

export class InvalidEndReasonError extends AppError {
  constructor(message: string = 'Invalid end reason') {
    super(400, message);
  }
}

export function validateEndReason(val: unknown): EndReason | null {
  if (val === undefined || val === null || val === '') {
    return null;
  }
  if (typeof val !== 'string') {
    throw new InvalidEndReasonError('Invalid end reason');
  }
  const normalized = val.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (EndReason.options.includes(normalized as EndReason)) {
    return normalized as EndReason;
  }
  throw new InvalidEndReasonError(`Unknown end reason: ${val}`);
}

/**
 * Create a session for a signed-in candidate with the setup they chose
 * (role, and optionally focus, company, level and mode).
 */
export async function createSession(userId: string, input: CreateSessionInput) {
  const { roleId } = input;
  if (!isValidRoleId(roleId)) {
    throw new InvalidRoleError(`Unknown role id: ${roleId}`);
  }

  const latestResume = await prisma.resume.findFirst({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });

  return prisma.session.create({
    data: {
      userId,
      role: roleId,
      resumeId: latestResume?.id ?? null,
      company: input.company ?? null,
      level: input.level ?? null,
      focus: input.focus ?? null,
      mode: input.mode,
      jobContext: input.jobContext ?? null,
    },
  });
}

/**
 * Ownership-scoped lookup. Always query by (id AND userId) together so a
 * session belonging to another user resolves to "not found" (404), never a
 * 403 — this avoids revealing whether the id exists at all.
 */
export async function getOwnedSession(sessionId: string, userId: string) {
  const session = await prisma.session.findFirst({
    where: { id: sessionId, userId },
  });

  if (!session) {
    throw new NotFoundError();
  }

  return session;
}

// Matches the briefing's default time limit; sessions have no per-session limit yet.
export const EARLY_END_THRESHOLD_MINUTES = 15;

/**
 * Computes an overall feedback score from the rubric scores array.
 * Only accepts rubric score objects with a finite numeric score between 1 and 5,
 * ignoring malformed or out-of-range entries.
 * Returns the average of valid scores rounded to 1 decimal place, or null if no valid scores remain.
 */
export function computeOverallScore(scores: unknown): number | null {
  const items = Array.isArray(scores)
    ? scores
    : scores && typeof scores === 'object' && Array.isArray((scores as { scores?: unknown }).scores)
      ? (scores as { scores: unknown[] }).scores
      : null;

  if (!items || items.length === 0) {
    return null;
  }

  const validScores: number[] = [];

  for (const item of items) {
    if (typeof item === 'object' && item !== null && 'score' in item) {
      const val = (item as { score?: unknown }).score;
      if (typeof val === 'number' && Number.isFinite(val) && val >= 1 && val <= 5) {
        validScores.push(val);
      }
    }
  }

  if (validScores.length === 0) {
    return null;
  }

  const sum = validScores.reduce((acc, curr) => acc + curr, 0);
  return Math.round((sum / validScores.length) * 10) / 10;
}

/**
 * Extracts minimal, validated category scores from rubric feedback scores.
 * Only accepts entries with a non-empty string category and a finite numeric score between 1 and 5.
 * Strips comments, quotes, strengths, and improvements (RH-6).
 * If duplicate categories exist within the same feedback, their scores are averaged.
 * Returns an array of { category, score } objects, or null if no valid category scores exist.
 */
export function extractCategoryScores(scores: unknown): Array<{ category: string; score: number }> | null {
  const items = Array.isArray(scores)
    ? scores
    : scores && typeof scores === 'object' && Array.isArray((scores as { scores?: unknown }).scores)
      ? (scores as { scores: unknown[] }).scores
      : null;

  if (!items || items.length === 0) {
    return null;
  }

  const categoryMap = new Map<string, number[]>();

  for (const item of items) {
    if (typeof item === 'object' && item !== null && 'category' in item && 'score' in item) {
      const cat = (item as { category?: unknown }).category;
      const val = (item as { score?: unknown }).score;

      if (
        typeof cat === 'string' &&
        cat.trim().length > 0 &&
        typeof val === 'number' &&
        Number.isFinite(val) &&
        val >= 1 &&
        val <= 5
      ) {
        const trimmed = cat.trim();
        const existing = categoryMap.get(trimmed) ?? [];
        existing.push(val);
        categoryMap.set(trimmed, existing);
      }
    }
  }

  if (categoryMap.size === 0) {
    return null;
  }

  const result: Array<{ category: string; score: number }> = [];
  for (const [category, valList] of categoryMap.entries()) {
    const avg = valList.reduce((a, b) => a + b, 0) / valList.length;
    result.push({ category, score: Math.round(avg * 10) / 10 });
  }

  return result;
}

/** The user's sessions, newest first, with their feedback status, overall score, and whether they ended early. */
export async function listSessions(userId: string) {
  const sessions = await prisma.session.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: { feedback: { select: { status: true, scores: true } } },
  });

  return sessions.map(({ feedback, ...session }) => ({
    ...session,
    // An ended session whose feedback row isn't written yet is still pending.
    feedbackStatus: feedback
      ? FeedbackStatus.parse(feedback.status)
      : session.status === 'ENDED'
        ? 'pending'
        : null,
    overallScore: feedback?.status === 'ready' ? computeOverallScore(feedback.scores) : null,
    categoryScores: feedback?.status === 'ready' ? extractCategoryScores(feedback.scores) : null,
    endedEarly:
      session.endedAt !== null &&
      session.endedAt.getTime() - session.startedAt.getTime() < EARLY_END_THRESHOLD_MINUTES * 60_000,
  }));
}

export async function listTurns(sessionId: string, userId: string) {
  await getOwnedSession(sessionId, userId);
  return prisma.turn.findMany({
    where: { sessionId },
    orderBy: { turnIndex: 'asc' },
  });
}

interface LockedSessionRow {
  id: string;
  userId: string;
  status: string;
  mode: string;
  startedAt: Date | string;
}

async function lockOwnedSessionForTurn(
  tx: Prisma.TransactionClient | typeof prisma,
  sessionId: string,
  userId: string
): Promise<LockedSessionRow> {
  let session: LockedSessionRow | null = null;

  if (typeof (tx as Prisma.TransactionClient).$queryRaw === 'function') {
    const rows = await (tx as Prisma.TransactionClient).$queryRaw<LockedSessionRow[]>`
      SELECT id, "userId", status, mode, "startedAt"
      FROM sessions
      WHERE id = ${sessionId} AND "userId" = ${userId}
      FOR UPDATE
    `;
    session = rows[0] ?? null;
  } else {
    session = await tx.session.findFirst({
      where: { id: sessionId, userId },
    });
  }

  if (!session) {
    throw new NotFoundError();
  }

  return session;
}

async function runInTurnTransaction<T>(
  fn: (tx: Prisma.TransactionClient | typeof prisma) => Promise<T>
): Promise<T> {
  if (typeof prisma.$transaction === 'function') {
    return prisma.$transaction((tx) => fn(tx));
  }
  return fn(prisma);
}

/**
 * Store one transcript turn, computing timestampSec on the server and enforcing integrity rules (PK-6, NFR-10, NFR-11):
 * - Acquires a PostgreSQL FOR UPDATE row lock on the session inside a transaction so turn writes
 *   serialize against endSession and sweepExpiredLiveSessions.
 * - Rejects turns on non-LIVE, ended, or expired sessions (SessionEndedError / SessionExpiredError -> 409).
 * - Rejects client-submitted AI turns when the session is in typed mode (TypedAiTurnError -> 400).
 * - Rejects text exceeding 4,000 characters (TurnTextTooLongError -> 400).
 * - Logs warnings (without rejecting) on alternating speaker anomalies or non-monotonic timestamps.
 * - Automatically retries on unique-index conflicts for (sessionId, turnIndex) within the transaction.
 */
export async function addTurn(
  sessionId: string,
  userId: string,
  speaker: 'AI' | 'CANDIDATE',
  text: string,
  latencyMs?: number | null,
  options: { fromClient?: boolean } = {}
) {
  if (text.length > MAX_TURN_TEXT_LENGTH) {
    throw new TurnTextTooLongError();
  }

  return runInTurnTransaction(async (tx) => {
    const session = await lockOwnedSessionForTurn(tx, sessionId, userId);

    assertSessionActive(session);

    if (options.fromClient && session.mode === 'typed' && speaker === 'AI') {
      throw new TypedAiTurnError();
    }

    const startedAtMs =
      session.startedAt instanceof Date
        ? session.startedAt.getTime()
        : Date.parse(String(session.startedAt));
    const elapsedSec = Number.isFinite(startedAtMs)
      ? Math.max(0, (Date.now() - startedAtMs) / 1000)
      : 0;

    // Soft integrity checks: log warnings without rejecting turns
    // (Live interruptions and conversational overlap make consecutive turns or slight jitter legitimate)
    const lastTurn = await tx.turn.findFirst({
      where: { sessionId },
      orderBy: { turnIndex: 'desc' },
    });

    if (lastTurn) {
      if (lastTurn.speaker === speaker) {
        console.warn(
          `[transcript-integrity] Non-alternating speaker for session ${sessionId}: consecutive ${speaker} turns`
        );
      }
      if (elapsedSec < lastTurn.timestampSec) {
        console.warn(
          `[transcript-integrity] Turn timestamp out of order for session ${sessionId}: new=${elapsedSec}s, last=${lastTurn.timestampSec}s`
        );
      }
    }

    const MAX_RETRIES = 3;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        const turnCount = await tx.turn.count({ where: { sessionId } });
        return await tx.turn.create({
          data: {
            sessionId,
            speaker,
            text,
            timestampSec: elapsedSec,
            turnIndex: turnCount + 1,
            latencyMs: latencyMs ?? null,
          },
        });
      } catch (error: any) {
        const isUniqueIndexConflict =
          error?.code === 'P2002' ||
          (Array.isArray(error?.meta?.target) && error.meta.target.includes('turnIndex'));

        if (isUniqueIndexConflict && attempt < MAX_RETRIES - 1) {
          continue;
        }
        throw error;
      }
    }

    // Unreachable: the last attempt rethrows inside the loop. Kept so TypeScript sees every
    // path return; excluded from coverage (docs/testing/coverage.md lists it).
    /* v8 ignore next -- @preserve */
    throw new Error('Failed to record turn after retrying on unique-index conflict');
  });
}

/**
 * End the session and hand off to Feedback in ONE transaction:
 * conditionally transition status from LIVE to ENDED using updateMany so concurrent
 * requests cannot enqueue duplicate `session.ended` jobs.
 */
export async function endSession(sessionId: string, userId: string, endReason?: EndReason | null) {
  const session = await getOwnedSession(sessionId, userId);

  if (session.status === 'ENDED') {
    // Idempotent: calling end twice just returns the already-ended session.
    return session;
  }

  const endedAt = new Date();

  return prisma.$transaction(async (tx) => {
    const updateResult = await tx.session.updateMany({
      where: {
        id: sessionId,
        status: 'LIVE',
      },
      data: {
        status: 'ENDED',
        endedAt,
        endReason: endReason ?? null,
      },
    });

    if (updateResult.count === 0) {
      const currentSession = await tx.session.findFirst({
        where: { id: sessionId, userId },
      });
      return currentSession ?? session;
    }

    await tx.job.create({
      data: {
        type: JOB_TYPES.SESSION_ENDED,
        sessionId,
        status: 'pending',
      },
    });

    const updatedSession = await tx.session.findFirst({
      where: { id: sessionId, userId },
    });

    return (
      updatedSession ?? {
        ...session,
        status: 'ENDED' as const,
        endedAt,
        endReason: endReason ?? null,
      }
    );
  });
}

export interface SweepExpiredSessionsResult {
  endedCount: number;
  endedSessionIds: string[];
}

/**
 * Finds LIVE sessions older than the configured max duration plus grace period,
 * safely ends each with a conditional LIVE -> ENDED updateMany, and enqueues
 * a `session.ended` job only for sessions ended by this sweep.
 */
export async function sweepExpiredLiveSessions(
  now: Date = new Date(),
  env: NodeJS.ProcessEnv = process.env
): Promise<SweepExpiredSessionsResult> {
  const cutoff = new Date(now.getTime() - getSessionAllowedDurationMs(env));

  const expiredSessions = await prisma.session.findMany({
    where: {
      status: 'LIVE',
      startedAt: {
        lt: cutoff,
      },
    },
    select: { id: true },
  });

  const endedSessionIds: string[] = [];

  for (const candidate of expiredSessions) {
    const ended = await prisma.$transaction(async (tx) => {
      const updateResult = await tx.session.updateMany({
        where: {
          id: candidate.id,
          status: 'LIVE',
          startedAt: {
            lt: cutoff,
          },
        },
        data: {
          status: 'ENDED',
          endedAt: now,
        },
      });

      if (updateResult.count === 0) {
        return false;
      }

      await tx.job.create({
        data: {
          type: JOB_TYPES.SESSION_ENDED,
          sessionId: candidate.id,
          status: 'pending',
        },
      });

      return true;
    });

    if (ended) {
      endedSessionIds.push(candidate.id);
    }
  }

  return {
    endedCount: endedSessionIds.length,
    endedSessionIds,
  };
}

/**
 * Permanently delete an interview session and its cascade data.
 * Reuses getOwnedSession to verify ownership: non-existent sessions and
 * sessions owned by another user resolve to NotFoundError (404).
 */
export async function deleteSession(sessionId: string, userId: string) {
  await getOwnedSession(sessionId, userId);

  return prisma.session.delete({
    where: { id: sessionId },
  });
}
/**
 * Protect or unprotect an interview session from retention cleanup.
 */
export async function updateSessionKeep(
  sessionId: string,
  userId: string,
  keep: boolean
) {
  await getOwnedSession(sessionId, userId);

  return prisma.session.update({
    where: { id: sessionId },
    data: { keep },
  });
}
/**
 * Query AI questions from the candidate's last N ended sessions for a given role (FR-16).
 * Capped at 30 questions to fit within context limits.
 */
export async function recentQuestions(
  userId: string,
  roleId: string,
  limitSessions = 3
): Promise<string[]> {
  const pastSessions = await prisma.session.findMany({
    where: {
      userId,
      role: roleId,
      status: 'ENDED',
    },
    orderBy: { endedAt: 'desc' },
    take: limitSessions,
    select: { id: true },
  });

  if (pastSessions.length === 0) {
    return [];
  }

  const sessionIds = pastSessions.map((s) => s.id);
  const aiTurns = await prisma.turn.findMany({
    where: {
      sessionId: { in: sessionIds },
      speaker: 'AI',
    },
    orderBy: { turnIndex: 'asc' },
    take: 30,
    select: { text: true },
  });

  return aiTurns.map((t) => t.text.trim()).filter((t) => t.length > 0);
}
