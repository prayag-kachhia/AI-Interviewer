import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'crypto';
import type { Prisma } from '../generated/prisma/client';

interface SessionRow {
  id: string;
  userId: string;
  resumeId: string | null;
  role: string;
  company: string | null;
  level: string | null;
  focus: string | null;
  mode: string;
  jobContext: string | null;
  status: 'LIVE' | 'ENDED';
  keep: boolean;
  startedAt: Date;
  endedAt: Date | null;
  endReason: string | null;
  createdAt: Date;
}

interface TurnRow {
  id: string;
  sessionId: string;
  turnIndex: number;
  speaker: 'AI' | 'CANDIDATE';
  text: string;
  timestampSec: number;
  latencyMs: number | null;
  createdAt: Date;
}

interface JobRow {
  id: string;
  type: string;
  sessionId: string | null;
  payload: Prisma.JsonValue;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  attempts: number;
  availableAt: Date;
  lockedBy: string | null;
  lockedAt: Date | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const { store, mockGetUser, mockGenerateContent } = vi.hoisted(() => ({
  store: {
    users: [] as Array<{ id: string; supabaseUserId: string; email: string; name: string }>,
    sessions: [] as SessionRow[],
    turns: [] as TurnRow[],
    jobs: [] as JobRow[],
  },
  mockGetUser: vi.fn(),
  mockGenerateContent: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(function (this: any) {
    return {
      models: {
        generateContent: mockGenerateContent,
      },
    };
  }),
  Type: { OBJECT: 'OBJECT', ARRAY: 'ARRAY', STRING: 'STRING', INTEGER: 'INTEGER' },
}));

vi.mock('../services/voice-provider.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/voice-provider.service')>();
  return {
    ...actual,
    mintVoiceToken: vi.fn().mockResolvedValue('auth_tokens/ephemeral-lifecycle-token'),
  };
});

vi.mock('../db', () => {
  const matchField = (actual: unknown, expected: unknown): boolean => {
    if (expected === undefined) return true;
    if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
      const cond = expected as Record<string, unknown>;
      if ('lt' in cond && cond.lt instanceof Date) {
        if (!(actual instanceof Date)) return false;
        return actual.getTime() < cond.lt.getTime();
      }
      if ('in' in cond && Array.isArray(cond.in)) {
        return cond.in.includes(actual);
      }
      if ('path' in cond && Array.isArray(cond.path) && 'equals' in cond) {
        const rec = actual as Record<string, unknown> | undefined;
        const key = cond.path[0] as string;
        return rec?.[key] === cond.equals;
      }
    }
    return actual === expected;
  };

  const matchWhere = <T extends Record<string, any>>(row: T, where?: Record<string, any>): boolean => {
    if (!where) return true;
    return Object.entries(where).every(([k, v]) => {
      if (v === undefined) return true;
      if (k === 'OR' && Array.isArray(v)) {
        return v.some((sub) => matchWhere(row, sub));
      }
      return matchField(row[k], v);
    });
  };

  let txLock = Promise.resolve();

  const dbMock: any = {
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        return store.users.find((u) => matchWhere(u, where)) ?? null;
      }),
    },
    session: {
      findFirst: vi.fn(async ({ where }: any) => {
        return store.sessions.find((s) => matchWhere(s, where)) ?? null;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return store.sessions.filter((s) => matchWhere(s, where));
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const s of store.sessions) {
          if (matchWhere(s, where)) {
            Object.assign(s, data);
            count++;
          }
        }
        return { count };
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const before = store.sessions.length;
        const removedIds = new Set(
          store.sessions.filter((s) => matchWhere(s, where)).map((s) => s.id)
        );
        store.sessions = store.sessions.filter((s) => !removedIds.has(s.id));
        // Mirror Prisma onDelete: Cascade on turns and session-scoped jobs
        store.turns = store.turns.filter((t) => !removedIds.has(t.sessionId));
        store.jobs = store.jobs.filter((j) => !j.sessionId || !removedIds.has(j.sessionId));
        return { count: before - store.sessions.length };
      }),
    },
    turn: {
      findFirst: vi.fn(async ({ where }: any) => {
        const matches = store.turns.filter((t) => matchWhere(t, where));
        return matches[matches.length - 1] ?? null;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return store.turns
          .filter((t) => matchWhere(t, where))
          .sort((a, b) => a.turnIndex - b.turnIndex);
      }),
      count: vi.fn(async ({ where }: any) => {
        return store.turns.filter((t) => matchWhere(t, where)).length;
      }),
      create: vi.fn(async ({ data }: any) => {
        const created: TurnRow = {
          id: `turn-${randomUUID()}`,
          latencyMs: null,
          createdAt: new Date(),
          ...data,
        };
        store.turns.push(created);
        return created;
      }),
    },
    job: {
      findFirst: vi.fn(async ({ where }: any) => {
        return store.jobs.find((j) => matchWhere(j, where)) ?? null;
      }),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created: JobRow = {
          id: `job-${randomUUID()}`,
          sessionId: null,
          payload: {},
          status: 'pending',
          attempts: 0,
          availableAt: now,
          lockedBy: null,
          lockedAt: null,
          lastError: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        store.jobs.push(created);
        return created;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const before = store.jobs.length;
        store.jobs = store.jobs.filter((j) => !matchWhere(j, where));
        return { count: before - store.jobs.length };
      }),
    },
    feedback: {
      findUnique: vi.fn(async () => null),
    },
    resume: {
      findUnique: vi.fn(async () => null),
    },
    githubProfile: {
      findUnique: vi.fn(async () => null),
    },
    $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?');
      if (sql.includes('pg_advisory_xact_lock')) {
        return [{ locked: 1 }];
      }
      if (sql.includes('FROM sessions') && sql.includes('FOR UPDATE')) {
        const [sessionId, userId] = values as [string, string];
        const match = store.sessions.find((s) => s.id === sessionId && s.userId === userId);
        return match ? [match] : [];
      }
      return [];
    }),
    $transaction: vi.fn(async (arg: any) => {
      if (Array.isArray(arg)) {
        return Promise.all(arg);
      }
      // Serialize interactive transactions like PostgreSQL row/advisory locks.
      const prev = txLock;
      let release!: () => void;
      txLock = new Promise<void>((resolve) => {
        release = resolve;
      });
      await prev;
      try {
        return await arg(dbMock);
      } finally {
        release();
      }
    }),
  };

  return { default: dbMock };
});

import app from '../server';
import prisma from '../db';
import { resetRateLimiters } from '../middleware/rate-limit';
import { mintVoiceToken } from '../services/voice-provider.service';
import {
  DEFAULT_SESSION_MAX_DURATION_MINUTES,
  DEFAULT_SESSION_GRACE_PERIOD_MINUTES,
  getSessionMaxDurationMinutes,
  getSessionGracePeriodMinutes,
  getSessionAllowedDurationMs,
  isSessionExpired,
  addTurn,
  endSession,
  SessionEndedError,
  sweepExpiredLiveSessions,
} from '../services/session.service';
import {
  JOB_TYPES,
  SESSION_SWEEP_INTERVAL_MS,
  enqueuePeriodicSessionSweep,
} from '../services/job-queue.service';
import { purgeCompletedJobs, purgeExpiredSessions } from '../services/retention.service';
import { handleJob } from '../worker';

const OWNER = {
  id: 'user-owner',
  supabaseUserId: 'supa-owner',
  email: 'vismay@example.com',
  name: 'Vismay',
};

const OTHER_USER = {
  id: 'user-other',
  supabaseUserId: 'supa-other',
  email: 'other@example.com',
  name: 'Other',
};

function makeSession(overrides: Partial<SessionRow> = {}): SessionRow {
  const now = new Date();
  return {
    id: `sess-${randomUUID()}`,
    userId: OWNER.id,
    resumeId: null,
    role: 'software-engineer',
    company: null,
    level: null,
    focus: null,
    mode: 'voice',
    jobContext: null,
    status: 'LIVE',
    keep: false,
    startedAt: now,
    endedAt: null,
    endReason: null,
    createdAt: now,
    ...overrides,
  };
}

function makeJob(overrides: Partial<JobRow> = {}): JobRow {
  const now = new Date();
  return {
    id: `job-${randomUUID()}`,
    type: JOB_TYPES.SESSION_ENDED,
    sessionId: null,
    payload: {},
    status: 'pending',
    attempts: 0,
    availableAt: now,
    lockedBy: null,
    lockedAt: null,
    lastError: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('NFR-11 — Session lifecycle, sweep, expiry guards, concurrency-safe /end, and job retention', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimiters();
    process.env = { ...originalEnv };
    delete process.env.SESSION_MAX_DURATION_MINUTES;
    delete process.env.SESSION_GRACE_PERIOD_MINUTES;
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    store.users = [OWNER, OTHER_USER];
    store.sessions = [];
    store.turns = [];
    store.jobs = [];

    mockGetUser.mockImplementation(async (token: string) => {
      if (token === 'token-owner') {
        return { data: { user: { id: OWNER.supabaseUserId, email: OWNER.email } }, error: null };
      }
      if (token === 'token-other') {
        return { data: { user: { id: OTHER_USER.supabaseUserId, email: OTHER_USER.email } }, error: null };
      }
      return { data: { user: null }, error: { message: 'Invalid token' } };
    });

    mockGenerateContent.mockResolvedValue({
      text: 'Can you walk me through how you would scale this service?',
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('Duration and grace period configuration', () => {
    it('defaults to 15 minutes interview duration plus 5 minutes grace period (20 minutes total)', () => {
      expect(DEFAULT_SESSION_MAX_DURATION_MINUTES).toBe(15);
      expect(DEFAULT_SESSION_GRACE_PERIOD_MINUTES).toBe(5);
      expect(getSessionMaxDurationMinutes({})).toBe(15);
      expect(getSessionGracePeriodMinutes({})).toBe(5);
      expect(getSessionAllowedDurationMs({})).toBe(20 * 60 * 1000);
    });

    it('reads custom duration and grace period from environment variables and falls back safely on invalid input', () => {
      expect(
        getSessionAllowedDurationMs({
          SESSION_MAX_DURATION_MINUTES: '25',
          SESSION_GRACE_PERIOD_MINUTES: '10',
        })
      ).toBe(35 * 60 * 1000);

      expect(
        getSessionAllowedDurationMs({
          SESSION_MAX_DURATION_MINUTES: '15',
          SESSION_GRACE_PERIOD_MINUTES: '0',
        })
      ).toBe(15 * 60 * 1000);

      expect(
        getSessionAllowedDurationMs({
          SESSION_MAX_DURATION_MINUTES: '-5',
          SESSION_GRACE_PERIOD_MINUTES: 'not-a-number',
        })
      ).toBe(20 * 60 * 1000);
    });

    it('fails closed on null/invalid startedAt, and fails closed on undefined startedAt outside test environments', () => {
      const now = new Date('2026-12-03T12:00:00.000Z');
      expect(isSessionExpired({ status: 'LIVE', startedAt: null }, now, { NODE_ENV: 'test' })).toBe(true);
      expect(
        isSessionExpired({ status: 'LIVE', startedAt: 'not-a-date' }, now, { NODE_ENV: 'test' })
      ).toBe(true);
      expect(
        isSessionExpired({ status: 'LIVE', startedAt: new Date('invalid') }, now, { NODE_ENV: 'test' })
      ).toBe(true);

      // Minimal test mocks that omit startedAt remain supported under test env
      expect(isSessionExpired({ status: 'LIVE' }, now, { NODE_ENV: 'test' })).toBe(false);
      // Production fails closed if startedAt were ever missing
      expect(isSessionExpired({ status: 'LIVE' }, now, { NODE_ENV: 'production' })).toBe(true);
    });
  });

  describe('Abandoned-session sweep and periodic job scheduling', () => {
    it('ends a LIVE session older than max duration + grace period and queues one session.ended job', async () => {
      const now = new Date('2026-12-03T12:00:00.000Z');
      const expiredSession = makeSession({
        id: 'sess-abandoned',
        status: 'LIVE',
        startedAt: new Date(now.getTime() - 21 * 60 * 1000),
      });
      const activeSession = makeSession({
        id: 'sess-active',
        status: 'LIVE',
        startedAt: new Date(now.getTime() - 19 * 60 * 1000),
      });
      const alreadyEnded = makeSession({
        id: 'sess-already-ended',
        status: 'ENDED',
        startedAt: new Date(now.getTime() - 40 * 60 * 1000),
        endedAt: new Date(now.getTime() - 25 * 60 * 1000),
      });
      store.sessions.push(expiredSession, activeSession, alreadyEnded);

      const result = await sweepExpiredLiveSessions(now);

      expect(result.endedCount).toBe(1);
      expect(result.endedSessionIds).toEqual(['sess-abandoned']);
      expect(expiredSession.status).toBe('ENDED');
      expect(expiredSession.endedAt).toEqual(now);
      expect(activeSession.status).toBe('LIVE');
      expect(activeSession.endedAt).toBeNull();

      const endedJobs = store.jobs.filter((j) => j.type === JOB_TYPES.SESSION_ENDED);
      expect(endedJobs).toHaveLength(1);
      expect(endedJobs[0]?.sessionId).toBe('sess-abandoned');
      expect(endedJobs[0]?.status).toBe('pending');
    });

    it('respects configured SESSION_MAX_DURATION_MINUTES and SESSION_GRACE_PERIOD_MINUTES in sweep', async () => {
      const now = new Date('2026-12-03T12:00:00.000Z');
      const sess12m = makeSession({
        id: 'sess-12m',
        startedAt: new Date(now.getTime() - 12 * 60 * 1000),
      });
      const sess8m = makeSession({
        id: 'sess-8m',
        startedAt: new Date(now.getTime() - 8 * 60 * 1000),
      });
      store.sessions.push(sess12m, sess8m);

      const env = {
        SESSION_MAX_DURATION_MINUTES: '8',
        SESSION_GRACE_PERIOD_MINUTES: '2',
      };
      const result = await sweepExpiredLiveSessions(now, env);

      expect(result.endedCount).toBe(1);
      expect(result.endedSessionIds).toEqual(['sess-12m']);
      expect(sess12m.status).toBe('ENDED');
      expect(sess8m.status).toBe('LIVE');
    });

    it('does not create duplicate jobs when sweep runs repeatedly', async () => {
      const now = new Date('2026-12-03T12:00:00.000Z');
      const expiredSession = makeSession({
        id: 'sess-repeat',
        startedAt: new Date(now.getTime() - 25 * 60 * 1000),
      });
      store.sessions.push(expiredSession);

      const first = await sweepExpiredLiveSessions(now);
      const second = await sweepExpiredLiveSessions(new Date(now.getTime() + 60_000));

      expect(first.endedCount).toBe(1);
      expect(second.endedCount).toBe(0);
      expect(store.jobs.filter((j) => j.sessionId === 'sess-repeat')).toHaveLength(1);
    });

    it('creates exactly one session.ended job when two sweeps execute concurrently', async () => {
      const now = new Date('2026-12-03T12:00:00.000Z');
      const expiredSession = makeSession({
        id: 'sess-concurrent-sweep',
        startedAt: new Date(now.getTime() - 30 * 60 * 1000),
      });
      store.sessions.push(expiredSession);

      const [sweep1, sweep2] = await Promise.all([
        sweepExpiredLiveSessions(now),
        sweepExpiredLiveSessions(now),
      ]);

      expect(sweep1.endedCount + sweep2.endedCount).toBe(1);
      expect(expiredSession.status).toBe('ENDED');
      expect(
        store.jobs.filter(
          (j) => j.type === JOB_TYPES.SESSION_ENDED && j.sessionId === 'sess-concurrent-sweep'
        )
      ).toHaveLength(1);
    });

    it('dispatches session.sweep via worker handleJob and deduplicates enqueuePeriodicSessionSweep', async () => {
      const now = new Date();
      const expiredSession = makeSession({
        id: 'sess-worker-sweep',
        startedAt: new Date(now.getTime() - 30 * 60 * 1000),
      });
      store.sessions.push(expiredSession);

      // Concurrent enqueue calls in the same window produce a single session.sweep job
      await Promise.all([
        enqueuePeriodicSessionSweep(now),
        enqueuePeriodicSessionSweep(new Date(now.getTime() + 10_000)),
      ]);
      const sweepJobs = store.jobs.filter((j) => j.type === JOB_TYPES.SESSION_SWEEP);
      expect(sweepJobs).toHaveLength(1);

      // Next window skips enqueueing while previous sweep is still pending
      await enqueuePeriodicSessionSweep(new Date(now.getTime() + SESSION_SWEEP_INTERVAL_MS));
      expect(store.jobs.filter((j) => j.type === JOB_TYPES.SESSION_SWEEP)).toHaveLength(1);

      await handleJob(sweepJobs[0]!);
      expect(expiredSession.status).toBe('ENDED');
      expect(
        store.jobs.filter(
          (j) => j.type === JOB_TYPES.SESSION_ENDED && j.sessionId === 'sess-worker-sweep'
        )
      ).toHaveLength(1);
    });

    it('deduplicates sweep jobs across a 5-minute window boundary using a stable advisory lock key', async () => {
      const beforeBoundary = new Date('2026-12-03T10:04:59.999Z');
      const afterBoundary = new Date('2026-12-03T10:05:00.001Z');

      await Promise.all([
        enqueuePeriodicSessionSweep(beforeBoundary),
        enqueuePeriodicSessionSweep(afterBoundary),
      ]);

      const sweepJobs = store.jobs.filter((j) => j.type === JOB_TYPES.SESSION_SWEEP);
      expect(sweepJobs).toHaveLength(1);

      const lockCall = (prisma.$queryRaw as any).mock.calls.find((call: any[]) =>
        Array.isArray(call[0]) && call[0].join('').includes('pg_advisory_xact_lock')
      );
      expect(lockCall).toBeDefined();
      expect(lockCall[0].join('')).toContain('pg_advisory_xact_lock(329, 1)');
    });
  });

  describe('Endpoint rejection (HTTP 409) after session time limit', () => {
    it('rejects POST /turns, POST /next-question, and POST /voice-token with 409 for expired LIVE sessions', async () => {
      const expired = makeSession({
        id: 'sess-expired-live',
        startedAt: new Date(Date.now() - 21 * 60 * 1000),
        status: 'LIVE',
      });
      store.sessions.push(expired);

      const turnsRes = await request(app)
        .post(`/api/sessions/${expired.id}/turns`)
        .set('Authorization', 'Bearer token-owner')
        .send({ speaker: 'CANDIDATE', text: 'Late answer after expiry' });

      expect(turnsRes.status).toBe(409);
      expect(turnsRes.body.success).toBe(false);
      expect(store.turns).toHaveLength(0);

      // Even if client passes a forged remainingSeconds, server time check still rejects with 409
      const nextQRes = await request(app)
        .post(`/api/sessions/${expired.id}/next-question`)
        .set('Authorization', 'Bearer token-owner')
        .send({ remainingSeconds: 600 });

      expect(nextQRes.status).toBe(409);
      expect(nextQRes.body.success).toBe(false);
      expect(mockGenerateContent).not.toHaveBeenCalled();

      const voiceRes = await request(app)
        .post(`/api/sessions/${expired.id}/voice-token`)
        .set('Authorization', 'Bearer token-owner');

      expect(voiceRes.status).toBe(409);
      expect(voiceRes.body.success).toBe(false);
      expect(mintVoiceToken).not.toHaveBeenCalled();
    });

    it('allows POST /turns, POST /next-question, and POST /voice-token for non-expired LIVE sessions', async () => {
      const active = makeSession({
        id: 'sess-active-live',
        startedAt: new Date(Date.now() - 10 * 60 * 1000),
        status: 'LIVE',
      });
      store.sessions.push(active);

      const turnsRes = await request(app)
        .post(`/api/sessions/${active.id}/turns`)
        .set('Authorization', 'Bearer token-owner')
        .send({ speaker: 'CANDIDATE', text: 'Valid answer within limit' });
      expect(turnsRes.status).toBe(201);

      const nextQRes = await request(app)
        .post(`/api/sessions/${active.id}/next-question`)
        .set('Authorization', 'Bearer token-owner')
        .send({ remainingSeconds: 300 });
      expect(nextQRes.status).toBe(200);
      expect(mockGenerateContent).toHaveBeenCalledTimes(1);

      const voiceRes = await request(app)
        .post(`/api/sessions/${active.id}/voice-token`)
        .set('Authorization', 'Bearer token-owner');
      expect(voiceRes.status).toBe(200);
      expect(mintVoiceToken).toHaveBeenCalledTimes(1);
    });

    it('rejects already-ENDED sessions with 409 across /turns, /next-question, and /voice-token', async () => {
      const ended = makeSession({
        id: 'sess-ended',
        status: 'ENDED',
        startedAt: new Date(Date.now() - 5 * 60 * 1000),
        endedAt: new Date(Date.now() - 1 * 60 * 1000),
      });
      store.sessions.push(ended);

      const turnsRes = await request(app)
        .post(`/api/sessions/${ended.id}/turns`)
        .set('Authorization', 'Bearer token-owner')
        .send({ speaker: 'CANDIDATE', text: 'After end' });
      expect(turnsRes.status).toBe(409);

      const nextQRes = await request(app)
        .post(`/api/sessions/${ended.id}/next-question`)
        .set('Authorization', 'Bearer token-owner');
      expect(nextQRes.status).toBe(409);

      const voiceRes = await request(app)
        .post(`/api/sessions/${ended.id}/voice-token`)
        .set('Authorization', 'Bearer token-owner');
      expect(voiceRes.status).toBe(409);

      expect(store.turns).toHaveLength(0);
      expect(mockGenerateContent).not.toHaveBeenCalled();
      expect(mintVoiceToken).not.toHaveBeenCalled();
    });

    it('returns 404 (not 409) when another user hits an expired session (FR-27)', async () => {
      const ownersExpired = makeSession({
        id: 'sess-owner-expired',
        userId: OWNER.id,
        status: 'LIVE',
        startedAt: new Date(Date.now() - 30 * 60 * 1000),
      });
      store.sessions.push(ownersExpired);

      const turnsRes = await request(app)
        .post(`/api/sessions/${ownersExpired.id}/turns`)
        .set('Authorization', 'Bearer token-other')
        .send({ speaker: 'CANDIDATE', text: 'Intruder turn' });
      expect(turnsRes.status).toBe(404);

      const nextQRes = await request(app)
        .post(`/api/sessions/${ownersExpired.id}/next-question`)
        .set('Authorization', 'Bearer token-other');
      expect(nextQRes.status).toBe(404);

      const voiceRes = await request(app)
        .post(`/api/sessions/${ownersExpired.id}/voice-token`)
        .set('Authorization', 'Bearer token-other');
      expect(voiceRes.status).toBe(404);
    });

    it('enforces custom SESSION_MAX_DURATION_MINUTES and SESSION_GRACE_PERIOD_MINUTES across /turns, /next-question, and /voice-token', async () => {
      process.env.SESSION_MAX_DURATION_MINUTES = '5';
      process.env.SESSION_GRACE_PERIOD_MINUTES = '2'; // 7 min total allowed

      const withinLimit = makeSession({
        id: 'sess-custom-ok',
        startedAt: new Date(Date.now() - 6 * 60 * 1000),
      });
      const overLimit = makeSession({
        id: 'sess-custom-expired',
        startedAt: new Date(Date.now() - 8 * 60 * 1000),
      });
      store.sessions.push(withinLimit, overLimit);

      expect(
        (
          await request(app)
            .post(`/api/sessions/${withinLimit.id}/turns`)
            .set('Authorization', 'Bearer token-owner')
            .send({ speaker: 'CANDIDATE', text: 'Within custom 7m window' })
        ).status
      ).toBe(201);
      expect(
        (
          await request(app)
            .post(`/api/sessions/${withinLimit.id}/next-question`)
            .set('Authorization', 'Bearer token-owner')
        ).status
      ).toBe(200);
      expect(
        (
          await request(app)
            .post(`/api/sessions/${withinLimit.id}/voice-token`)
            .set('Authorization', 'Bearer token-owner')
        ).status
      ).toBe(200);

      expect(
        (
          await request(app)
            .post(`/api/sessions/${overLimit.id}/turns`)
            .set('Authorization', 'Bearer token-owner')
            .send({ speaker: 'CANDIDATE', text: 'Past custom 7m window' })
        ).status
      ).toBe(409);
      expect(
        (
          await request(app)
            .post(`/api/sessions/${overLimit.id}/next-question`)
            .set('Authorization', 'Bearer token-owner')
        ).status
      ).toBe(409);
      expect(
        (
          await request(app)
            .post(`/api/sessions/${overLimit.id}/voice-token`)
            .set('Authorization', 'Bearer token-owner')
        ).status
      ).toBe(409);
    });

    it('prevents addTurn from inserting a turn if another transaction ended the session before lock acquisition', async () => {
      const live = makeSession({ id: 'sess-turn-race', status: 'LIVE' });
      store.sessions.push(live);

      // Hold the transaction lock with endSession first, then invoke addTurn while endSession is committing.
      const originalTx = (prisma.$transaction as any).getMockImplementation();
      let signalEndEntered!: () => void;
      const endEntered = new Promise<void>((resolve) => {
        signalEndEntered = resolve;
      });
      let releaseEnd!: () => void;
      const holdEnd = new Promise<void>((resolve) => {
        releaseEnd = resolve;
      });

      (prisma.$transaction as any).mockImplementationOnce(async (cb: any) =>
        originalTx(async (tx: any) => {
          signalEndEntered();
          await holdEnd;
          return cb(tx);
        })
      );

      const endPromise = endSession(live.id, OWNER.id);
      await endEntered;

      // Start addTurn while endSession's transaction is still in flight; addTurn blocks on the lock.
      const turnPromise = addTurn(live.id, OWNER.id, 'CANDIDATE', 'Late answer during /end');
      releaseEnd();

      await endPromise;
      await expect(turnPromise).rejects.toThrow(SessionEndedError);
      expect(store.turns.filter((t) => t.sessionId === live.id)).toHaveLength(0);

      // Verify FOR UPDATE query was executed inside addTurn's transaction
      const forUpdateCall = (prisma.$queryRaw as any).mock.calls.find((call: any[]) =>
        Array.isArray(call[0]) && call[0].join('').includes('FOR UPDATE')
      );
      expect(forUpdateCall).toBeDefined();
    });

    it('prevents POST /next-question from inserting an AI turn when the session ends during Gemini generation', async () => {
      const live = makeSession({ id: 'sess-nq-race', status: 'LIVE' });
      store.sessions.push(live);

      mockGenerateContent.mockImplementationOnce(async () => {
        // Simulate /end completing while Gemini is generating the next question.
        await endSession(live.id, OWNER.id);
        return { text: 'Question generated right after /end' };
      });

      const res = await request(app)
        .post(`/api/sessions/${live.id}/next-question`)
        .set('Authorization', 'Bearer token-owner');

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(store.turns.filter((t) => t.sessionId === live.id)).toHaveLength(0);
    });
  });

  describe('Idempotent and concurrency-safe POST /api/sessions/:id/end', () => {
    it('ends a LIVE session and queues exactly one session.ended job', async () => {
      const live = makeSession({ id: 'sess-normal-end', status: 'LIVE' });
      store.sessions.push(live);

      const res = await request(app)
        .post(`/api/sessions/${live.id}/end`)
        .set('Authorization', 'Bearer token-owner')
        .send({ endReason: 'finished_early' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('ENDED');
      expect(res.body.data.endReason).toBe('finished_early');
      expect(store.jobs.filter((j) => j.sessionId === live.id && j.type === 'session.ended')).toHaveLength(1);
    });

    it('creates exactly one session.ended job across two concurrent /end requests', async () => {
      const live = makeSession({ id: 'sess-concurrent-end', status: 'LIVE' });
      store.sessions.push(live);

      const [res1, res2] = await Promise.all([
        request(app)
          .post(`/api/sessions/${live.id}/end`)
          .set('Authorization', 'Bearer token-owner'),
        request(app)
          .post(`/api/sessions/${live.id}/end`)
          .set('Authorization', 'Bearer token-owner'),
      ]);

      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      expect(res1.body.data.status).toBe('ENDED');
      expect(res2.body.data.status).toBe('ENDED');
      expect(
        store.jobs.filter((j) => j.sessionId === live.id && j.type === JOB_TYPES.SESSION_ENDED)
      ).toHaveLength(1);
    });

    it('handles repeated /end requests idempotently without duplicate jobs', async () => {
      const live = makeSession({ id: 'sess-repeat-end', status: 'LIVE' });
      store.sessions.push(live);

      const first = await request(app)
        .post(`/api/sessions/${live.id}/end`)
        .set('Authorization', 'Bearer token-owner');
      const second = await request(app)
        .post(`/api/sessions/${live.id}/end`)
        .set('Authorization', 'Bearer token-owner');

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(
        store.jobs.filter((j) => j.sessionId === live.id && j.type === JOB_TYPES.SESSION_ENDED)
      ).toHaveLength(1);
    });

    it('preserves 404 ownership and 401 auth checks on /end', async () => {
      const ownersLive = makeSession({ id: 'sess-owned', userId: OWNER.id, status: 'LIVE' });
      store.sessions.push(ownersLive);

      const unauth = await request(app).post(`/api/sessions/${ownersLive.id}/end`);
      expect(unauth.status).toBe(401);

      const otherUser = await request(app)
        .post(`/api/sessions/${ownersLive.id}/end`)
        .set('Authorization', 'Bearer token-other');
      expect(otherUser.status).toBe(404);
      expect(ownersLive.status).toBe('LIVE');
      expect(store.jobs).toHaveLength(0);
    });

    it('allows POST /end to cleanly end an expired but still LIVE session with one job', async () => {
      const expiredLive = makeSession({
        id: 'sess-expired-manual-end',
        status: 'LIVE',
        startedAt: new Date(Date.now() - 25 * 60 * 1000),
      });
      store.sessions.push(expiredLive);

      const res = await request(app)
        .post(`/api/sessions/${expiredLive.id}/end`)
        .set('Authorization', 'Bearer token-owner');

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('ENDED');
      expect(
        store.jobs.filter((j) => j.sessionId === expiredLive.id && j.type === JOB_TYPES.SESSION_ENDED)
      ).toHaveLength(1);
    });

    it('creates exactly one session.ended job when endSession races directly against sweepExpiredLiveSessions', async () => {
      const now = new Date();
      const expiredLive = makeSession({
        id: 'sess-end-vs-sweep',
        status: 'LIVE',
        startedAt: new Date(now.getTime() - 25 * 60 * 1000),
      });
      store.sessions.push(expiredLive);

      const [endResult, sweepResult] = await Promise.all([
        endSession(expiredLive.id, OWNER.id),
        sweepExpiredLiveSessions(now),
      ]);

      expect(endResult.status).toBe('ENDED');
      expect(expiredLive.status).toBe('ENDED');
      expect(sweepResult.endedCount).toBeLessThanOrEqual(1);
      expect(
        store.jobs.filter(
          (j) => j.sessionId === expiredLive.id && j.type === JOB_TYPES.SESSION_ENDED
        )
      ).toHaveLength(1);
    });
  });

  describe('Retention of completed jobs and session keep protection', () => {
    it('purges completed jobs older than 30 days while keeping recent completed and active/pending/failed jobs', async () => {
      const now = new Date('2026-12-03T12:00:00.000Z');
      const oldDate = new Date(now.getTime() - 31 * 24 * 60 * 60 * 1000);
      const recentDate = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);

      const oldCompleted = makeJob({ id: 'job-old-done', status: 'completed', createdAt: oldDate, updatedAt: oldDate });
      const recentCompleted = makeJob({ id: 'job-new-done', status: 'completed', createdAt: recentDate, updatedAt: recentDate });
      const oldPending = makeJob({ id: 'job-old-pending', status: 'pending', createdAt: oldDate, updatedAt: oldDate });
      const oldProcessing = makeJob({ id: 'job-old-proc', status: 'processing', createdAt: oldDate, updatedAt: oldDate });
      const oldFailed = makeJob({ id: 'job-old-fail', status: 'failed', createdAt: oldDate, updatedAt: oldDate });

      store.jobs.push(oldCompleted, recentCompleted, oldPending, oldProcessing, oldFailed);

      const first = await purgeCompletedJobs(now);
      expect(first.count).toBe(1);
      expect(store.jobs.map((j) => j.id)).toEqual([
        'job-new-done',
        'job-old-pending',
        'job-old-proc',
        'job-old-fail',
      ]);

      // Idempotent when called again
      const second = await purgeCompletedJobs(now);
      expect(second.count).toBe(0);
    });

    it('preserves keep: true sessions while retention.purge removes old unkept sessions and old completed jobs', async () => {
      const now = new Date();
      const oldDate = new Date(now.getTime() - 35 * 24 * 60 * 60 * 1000);

      const oldUnkept = makeSession({
        id: 'sess-unkept-old',
        status: 'ENDED',
        keep: false,
        endedAt: oldDate,
      });
      const oldKept = makeSession({
        id: 'sess-kept-old',
        status: 'ENDED',
        keep: true,
        endedAt: oldDate,
      });
      const oldCompletedJob = makeJob({
        id: 'job-old-retention',
        type: JOB_TYPES.RETENTION_PURGE,
        status: 'completed',
        createdAt: oldDate,
        updatedAt: oldDate,
      });
      store.sessions.push(oldUnkept, oldKept);
      store.jobs.push(oldCompletedJob);

      const sessionResult = await purgeExpiredSessions(now);
      expect(sessionResult.count).toBe(1);
      expect(store.sessions.map((s) => s.id)).toEqual(['sess-kept-old']);

      await handleJob(makeJob({ id: 'job-run-retention', type: JOB_TYPES.RETENTION_PURGE }));
      expect(store.jobs.some((j) => j.id === 'job-old-retention')).toBe(false);
      expect(store.sessions.map((s) => s.id)).toEqual(['sess-kept-old']);
    });
  });
});
