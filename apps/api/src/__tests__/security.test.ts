import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import path from 'node:path';

// Helper to create a syntactically valid unsigned/mock JWT with an arbitrary exp claim
function makeJwtWithExp(expEpochSeconds: number, sub = 'supa-expired'): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub, exp: expEpochSeconds })).toString('base64url');
  return `${header}.${payload}.mock-signature`;
}

// In-memory multi-user dataset to verify database-query ownership filtering (FR-27)
interface MockStore {
  users: Array<{
    id: string;
    supabaseUserId: string;
    email: string;
    name: string;
    createdAt: Date;
    updatedAt: Date;
  }>;
  resumes: Array<{
    id: string;
    userId: string;
    fileName: string;
    extractedText: string;
    parsedProfile: string;
    createdAt: Date;
  }>;
  resumeMatches: Array<{
    id: string;
    resumeId: string;
    userId: string;
    jobDescription: string;
    score: number;
    source: string;
    result: Record<string, unknown>;
    createdAt: Date;
  }>;
  sessions: Array<{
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
  }>;
  turns: Array<{
    id: string;
    sessionId: string;
    turnIndex: number;
    speaker: 'AI' | 'CANDIDATE';
    text: string;
    timestampSec: number;
    latencyMs: number | null;
    createdAt: Date;
  }>;
  feedbacks: Array<{
    id: string;
    sessionId: string;
    status: 'pending' | 'ready' | 'failed';
    summary: string | null;
    scores: unknown;
    error: string | null;
    createdAt: Date;
    updatedAt: Date;
  }>;
  improvementPlans: Array<{
    id: string;
    userId: string;
    topics: unknown;
    plan: unknown;
    createdAt: Date;
    updatedAt: Date;
  }>;
  githubProfiles: Array<{
    id: string;
    userId: string;
    login: string;
    contributions: unknown[];
    fetchedAt: Date;
  }>;
}

const { store, mockGetUser, mockDeleteUser, mockGetUserById } = vi.hoisted(() => ({
  store: {
    users: [],
    resumes: [],
    resumeMatches: [],
    sessions: [],
    turns: [],
    feedbacks: [],
    improvementPlans: [],
    githubProfiles: [],
  } as MockStore,
  mockGetUser: vi.fn(),
  mockDeleteUser: vi.fn(),
  mockGetUserById: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: {
      getUser: mockGetUser,
      admin: {
        deleteUser: mockDeleteUser,
        getUserById: mockGetUserById,
      },
    },
  })),
}));

vi.mock('../db', () => {
  const matchWhere = <T extends Record<string, any>>(row: T, where?: Record<string, any>): boolean => {
    if (!where) return true;
    return Object.entries(where).every(([k, v]) => {
      if (v === undefined) return true;
      if (k === 'OR' && Array.isArray(v)) {
        return v.some((sub) => matchWhere(row, sub));
      }
      if (v && typeof v === 'object' && 'in' in v && Array.isArray(v.in)) {
        return v.in.includes(row[k]);
      }
      if (v && typeof v === 'object' && 'not' in v) {
        return row[k] !== v.not;
      }
      return row[k] === v;
    });
  };

  const dbMock: any = {
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        const user = store.users.find((u) => matchWhere(u, where));
        if (!user) return null;
        return {
          ...user,
          resumes: store.resumes.filter((r) => r.userId === user.id),
          improvementPlan: store.improvementPlans.find((p) => p.userId === user.id) ?? null,
          githubProfile: store.githubProfiles.find((g) => g.userId === user.id) ?? null,
          sessions: store.sessions
            .filter((s) => s.userId === user.id)
            .map((s) => ({
              ...s,
              turns: store.turns.filter((t) => t.sessionId === s.id),
              feedback: store.feedbacks.find((f) => f.sessionId === s.id) ?? null,
            })),
          resumeMatches: store.resumeMatches.filter((m) => m.userId === user.id),
        };
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = {
          id: `local-${store.users.length + 1}`,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        store.users.push(created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const user = store.users.find((u) => matchWhere(u, where));
        if (!user) throw new Error('User not found');
        Object.assign(user, data);
        return user;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const before = store.users.length;
        store.users = store.users.filter((u) => !matchWhere(u, where));
        return { count: before - store.users.length };
      }),
      count: vi.fn(async () => store.users.length),
    },
    resume: {
      findFirst: vi.fn(async ({ where }: any) => store.resumes.find((r) => matchWhere(r, where)) ?? null),
      findUnique: vi.fn(async ({ where }: any) => store.resumes.find((r) => matchWhere(r, where)) ?? null),
      create: vi.fn(async ({ data }: any) => {
        const created = {
          id: `res-${store.resumes.length + 1}`,
          ...data,
          createdAt: new Date(),
        };
        store.resumes.push(created);
        return created;
      }),
    },
    resumeMatch: {
      findFirst: vi.fn(async ({ where }: any) => store.resumeMatches.find((m) => matchWhere(m, where)) ?? null),
      findMany: vi.fn(async ({ where }: any) => store.resumeMatches.filter((m) => matchWhere(m, where))),
      create: vi.fn(async ({ data }: any) => {
        const created = {
          id: `match-${store.resumeMatches.length + 1}`,
          ...data,
          createdAt: new Date(),
        };
        store.resumeMatches.push(created);
        return created;
      }),
      delete: vi.fn(async ({ where }: any) => {
        const idx = store.resumeMatches.findIndex((m) => matchWhere(m, where));
        if (idx === -1) throw new Error('Not found');
        const [removed] = store.resumeMatches.splice(idx, 1);
        return removed;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const before = store.resumeMatches.length;
        store.resumeMatches = store.resumeMatches.filter((m) => !matchWhere(m, where));
        return { count: before - store.resumeMatches.length };
      }),
    },
    session: {
      findFirst: vi.fn(async ({ where }: any) => store.sessions.find((s) => matchWhere(s, where)) ?? null),
      findMany: vi.fn(async ({ where }: any) =>
        store.sessions
          .filter((s) => matchWhere(s, where))
          .map((s) => ({
            ...s,
            feedback: store.feedbacks.find((f) => f.sessionId === s.id) ?? null,
          }))
      ),
      create: vi.fn(async ({ data }: any) => {
        const created = {
          id: `sess-${store.sessions.length + 1}`,
          company: null,
          level: null,
          focus: null,
          mode: 'voice',
          jobContext: null,
          resumeId: null,
          status: 'LIVE' as const,
          keep: false,
          startedAt: new Date(),
          endedAt: null,
          endReason: null,
          createdAt: new Date(),
          ...data,
        };
        store.sessions.push(created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const sess = store.sessions.find((s) => matchWhere(s, where));
        if (!sess) throw new Error('Session not found');
        Object.assign(sess, data);
        return sess;
      }),
      delete: vi.fn(async ({ where }: any) => {
        const idx = store.sessions.findIndex((s) => matchWhere(s, where));
        if (idx === -1) throw new Error('Session not found');
        const [removed] = store.sessions.splice(idx, 1);
        return removed;
      }),
    },
    turn: {
      findFirst: vi.fn(async ({ where }: any) => store.turns.find((t) => matchWhere(t, where)) ?? null),
      findMany: vi.fn(async ({ where }: any) => store.turns.filter((t) => matchWhere(t, where))),
      count: vi.fn(async ({ where }: any) => store.turns.filter((t) => matchWhere(t, where)).length),
      create: vi.fn(async ({ data }: any) => {
        const created = {
          id: `turn-${store.turns.length + 1}`,
          latencyMs: null,
          createdAt: new Date(),
          ...data,
        };
        store.turns.push(created);
        return created;
      }),
    },
    feedback: {
      findUnique: vi.fn(async ({ where }: any) => store.feedbacks.find((f) => matchWhere(f, where)) ?? null),
      count: vi.fn(async ({ where }: any) => store.feedbacks.filter((f) => matchWhere(f, where)).length),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const f of store.feedbacks) {
          if (matchWhere(f, where)) {
            Object.assign(f, data);
            count++;
          }
        }
        return { count };
      }),
    },
    job: {
      create: vi.fn(async ({ data }: any) => ({ id: 'job-1', ...data })),
    },
    improvementPlan: {
      findUnique: vi.fn(async ({ where }: any) =>
        store.improvementPlans.find((p) => matchWhere(p, where)) ?? null
      ),
      update: vi.fn(async ({ where, data }: any) => {
        const plan = store.improvementPlans.find((p) => matchWhere(p, where));
        if (!plan) throw new Error('Plan not found');
        Object.assign(plan, data);
        return plan;
      }),
    },
    githubProfile: {
      findUnique: vi.fn(async ({ where }: any) =>
        store.githubProfiles.find((g) => matchWhere(g, where)) ?? null
      ),
    },
    $transaction: vi.fn(async (arg: any) => {
      if (Array.isArray(arg)) {
        return Promise.all(arg);
      }
      return arg(dbMock);
    }),
  };

  return { default: dbMock };
});

vi.mock('../services/pdf.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/pdf.service')>();
  return {
    ...actual,
    extractTextFromPdfBuffer: vi.fn().mockResolvedValue(
      'Alice Candidate\nalice@example.com\nSkills:\nTypeScript, PostgreSQL\nExperience:\nBackend Engineer'
    ),
  };
});

vi.mock('../services/gemini.service', () => ({
  analyzeResumeWithAI: vi.fn().mockResolvedValue({
    source: 'ai',
    looksLikeResume: true,
    profile: {
      name: 'Alice Candidate',
      email: 'alice@example.com',
      phone: '',
      summary: 'Backend engineer',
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

vi.mock('../services/resume-match.service', () => ({
  matchResumeWithJobDescription: vi.fn().mockResolvedValue({
    score: 80,
    source: 'keywords',
    categories: [],
    matchedKeywords: ['TypeScript'],
    missingKeywords: [],
    strengths: [],
    gaps: [],
    suggestions: [],
  }),
}));

vi.mock('../services/voice-provider.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/voice-provider.service')>();
  return {
    ...actual,
    mintVoiceToken: vi.fn().mockResolvedValue('auth_tokens/ephemeral-test-token'),
  };
});

import app from '../server';
import { resetRateLimiters } from '../middleware/rate-limit';
import { mintVoiceToken } from '../services/voice-provider.service';

const ALICE = {
  id: 'user-alice',
  supabaseUserId: 'supa-alice',
  email: 'alice@example.com',
  name: 'Alice',
};

const BOB = {
  id: 'user-bob',
  supabaseUserId: 'supa-bob',
  email: 'bob@example.com',
  name: 'Bob',
};

function configureTokens(): void {
  mockGetUser.mockImplementation(async (token: string) => {
    if (token === 'token-alice') {
      return {
        data: { user: { id: ALICE.supabaseUserId, email: ALICE.email, email_confirmed_at: '2026-01-01T00:00:00Z' } },
        error: null,
      };
    }
    if (token === 'token-bob') {
      return {
        data: { user: { id: BOB.supabaseUserId, email: BOB.email, email_confirmed_at: '2026-01-01T00:00:00Z' } },
        error: null,
      };
    }
    if (token === 'token-no-email') {
      return {
        data: { user: { id: 'supa-no-email', email: null } },
        error: null,
      };
    }
    if (token === 'token-throw') {
      throw new Error('Supabase network failure');
    }
    // Simulate Supabase rejecting expired JWTs based on exp claim
    const parts = token.split('.');
    if (parts.length === 3) {
      try {
        const decoded = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        if (typeof decoded.exp === 'number' && decoded.exp < Math.floor(Date.now() / 1000)) {
          return {
            data: { user: null },
            error: { message: 'invalid JWT: unable to parse or verify signature, token is expired', status: 401 },
          };
        }
      } catch {
        // fall through to invalid token
      }
    }
    return { data: { user: null }, error: { message: 'Invalid token' } };
  });
}

function seedMultiUserStore(): void {
  const now = new Date('2026-11-15T10:00:00.000Z');
  store.users = [
    { ...ALICE, createdAt: now, updatedAt: now },
    { ...BOB, createdAt: now, updatedAt: now },
  ];
  store.resumes = [
    {
      id: 'alice-resume-1',
      userId: ALICE.id,
      fileName: 'alice-cv.pdf',
      extractedText: 'Alice confidential resume text',
      parsedProfile: JSON.stringify({ name: 'Alice Secret Name', email: 'alice@example.com', skills: ['Go'], source: 'ai' }),
      createdAt: now,
    },
  ];
  store.resumeMatches = [
    {
      id: 'alice-match-1',
      resumeId: 'alice-resume-1',
      userId: ALICE.id,
      jobDescription: 'Alice secret JD',
      score: 91,
      source: 'keywords',
      result: { categories: [], matchedKeywords: ['Go'] },
      createdAt: now,
    },
  ];
  store.sessions = [
    {
      id: 'alice-live-session',
      userId: ALICE.id,
      resumeId: 'alice-resume-1',
      role: 'software-engineer',
      company: 'SecretCorp',
      level: 'mid',
      focus: 'System design',
      mode: 'typed',
      jobContext: 'Alice private job context',
      status: 'LIVE',
      keep: false,
      startedAt: new Date(Date.now() - 10_000),
      endedAt: null,
      endReason: null,
      createdAt: now,
    },
    {
      id: 'alice-ended-session',
      userId: ALICE.id,
      resumeId: 'alice-resume-1',
      role: 'backend-developer',
      company: 'SecretCorp',
      level: 'senior',
      focus: 'Databases',
      mode: 'voice',
      jobContext: null,
      status: 'ENDED',
      keep: true,
      startedAt: new Date(Date.now() - 120_000),
      endedAt: new Date(Date.now() - 60_000),
      endReason: 'finished_early',
      createdAt: now,
    },
  ];
  store.turns = [
    {
      id: 'alice-turn-1',
      sessionId: 'alice-live-session',
      turnIndex: 1,
      speaker: 'AI',
      text: 'Alice confidential question',
      timestampSec: 1,
      latencyMs: null,
      createdAt: now,
    },
    {
      id: 'alice-turn-2',
      sessionId: 'alice-ended-session',
      turnIndex: 1,
      speaker: 'CANDIDATE',
      text: 'Alice confidential answer',
      timestampSec: 5,
      latencyMs: null,
      createdAt: now,
    },
  ];
  store.feedbacks = [
    {
      id: 'alice-fb-1',
      sessionId: 'alice-ended-session',
      status: 'failed',
      summary: 'Alice confidential feedback summary',
      scores: [],
      error: 'Internal provider error with secret',
      createdAt: now,
      updatedAt: now,
    },
  ];
  store.improvementPlans = [
    {
      id: 'alice-plan-1',
      userId: ALICE.id,
      topics: [{ topic: 'DBMS', score: 2, summary: 'Alice private DBMS weakness' }],
      plan: [
        {
          id: 'plan-dbms',
          topic: 'DBMS',
          score: 2,
          actions: [{ id: 'alice-act-1', action: 'Study ACID', resourceId: 'dbms-acid-transactions', completed: false }],
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];
  store.githubProfiles = [
    {
      id: 'alice-gh-1',
      userId: ALICE.id,
      login: 'alice-secret-gh',
      contributions: [],
      fetchedAt: now,
    },
  ];
}

describe('FR-27 & NFR-07..NFR-12 Comprehensive Security Audit Suite', () => {
  const originalWebOrigin = process.env.WEB_ORIGIN;
  const originalAdminEmails = process.env.ADMIN_EMAILS;

  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimiters();
    configureTokens();
    seedMultiUserStore();
    process.env.ADMIN_EMAILS = 'admin@example.com';
  });

  afterEach(() => {
    process.env.WEB_ORIGIN = originalWebOrigin;
    process.env.ADMIN_EMAILS = originalAdminEmails;
  });

  describe('A. Authentication across all API routes (missing, malformed, empty, invalid, expired tokens)', () => {
    it('keeps GET /health intentionally public without authentication', async () => {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'ok', message: 'Backend is running' });
    });

    const protectedRoutes: Array<{
      method: 'get' | 'post' | 'patch' | 'delete';
      path: string;
      body?: Record<string, unknown>;
    }> = [
      { method: 'get', path: '/api/auth/me' },
      { method: 'delete', path: '/api/auth/account' },
      { method: 'post', path: '/api/resume/analyze' },
      { method: 'get', path: '/api/resume/latest' },
      { method: 'get', path: '/api/resume/alice-resume-1' },
      { method: 'post', path: '/api/resume/alice-resume-1/matches', body: { jobDescription: 'Engineer' } },
      { method: 'get', path: '/api/resume/alice-resume-1/matches' },
      { method: 'delete', path: '/api/resume/alice-resume-1/matches/alice-match-1' },
      { method: 'get', path: '/api/sessions/roles' },
      { method: 'post', path: '/api/sessions', body: { roleId: 'software-engineer' } },
      { method: 'get', path: '/api/sessions' },
      { method: 'get', path: '/api/sessions/alice-live-session' },
      { method: 'post', path: '/api/sessions/alice-live-session/turns', body: { speaker: 'CANDIDATE', text: 'hi' } },
      { method: 'post', path: '/api/sessions/alice-live-session/end' },
      { method: 'patch', path: '/api/sessions/alice-live-session/keep', body: { keep: true } },
      { method: 'post', path: '/api/sessions/alice-live-session/voice-token' },
      { method: 'post', path: '/api/sessions/alice-live-session/next-question' },
      { method: 'delete', path: '/api/sessions/alice-live-session' },
      { method: 'get', path: '/api/sessions/alice-ended-session/feedback' },
      { method: 'post', path: '/api/sessions/alice-ended-session/feedback/retry' },
      { method: 'get', path: '/api/insights' },
      { method: 'get', path: '/api/insights/user-alice' },
      { method: 'patch', path: '/api/insights/progress', body: { actionId: 'alice-act-1', completed: true } },
      { method: 'get', path: '/api/me/github' },
      { method: 'get', path: '/api/me/export' },
    ];

    const expiredJwt = makeJwtWithExp(Math.floor(Date.now() / 1000) - 3600);

    const authFailureVectors: Array<{ label: string; header?: string; expectedMessage: string }> = [
      { label: 'missing Authorization header', header: undefined, expectedMessage: 'Authentication required' },
      { label: 'malformed Basic header', header: 'Basic dXNlcjpwYXNz', expectedMessage: 'Authentication required' },
      { label: 'malformed Token scheme', header: 'Token abc123', expectedMessage: 'Authentication required' },
      { label: 'empty Bearer token', header: 'Bearer    ', expectedMessage: 'Authentication required' },
      { label: 'invalid token', header: 'Bearer invalid-token', expectedMessage: 'Invalid or expired token' },
      { label: 'expired JWT token', header: `Bearer ${expiredJwt}`, expectedMessage: 'Invalid or expired token' },
    ];

    it.each(protectedRoutes)(
      'rejects all unauthenticated/invalid token vectors with 401 on $method $path',
      async ({ method, path: routePath, body }) => {
        for (const vector of authFailureVectors) {
          const req = request(app)[method](routePath);
          if (vector.header !== undefined) {
            req.set('Authorization', vector.header);
          }
          if (body !== undefined) {
            req.send(body);
          }
          const res = await req;
          expect(res.status, `${method.toUpperCase()} ${routePath} (${vector.label})`).toBe(401);
          expect(res.body.success).toBe(false);
          expect(res.body.message).toBe(vector.expectedMessage);
        }
      }
    );

    it('rejects Supabase user without email (401) and Supabase auth exception (401)', async () => {
      const noEmailRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer token-no-email');
      expect(noEmailRes.status).toBe(401);
      expect(noEmailRes.body.message).toBe('Authenticated user has no email address');

      const logSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const errRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer token-throw');
      logSpy.mockRestore();
      expect(errRes.status).toBe(401);
      expect(errRes.body.message).toBe('Invalid or expired token');
    });

    it('adminOnly returns 404 (not 401/403) for missing, malformed, empty, invalid, expired, and non-admin tokens', async () => {
      const vectors = [
        undefined,
        'Basic abc',
        'Bearer   ',
        'Bearer invalid-token',
        `Bearer ${expiredJwt}`,
        'Bearer token-alice', // valid candidate, not in ADMIN_EMAILS
      ];

      for (const header of vectors) {
        const req = request(app).get('/api/admin/stats');
        if (header !== undefined) {
          req.set('Authorization', header);
        }
        const res = await req;
        expect(res.status).toBe(404);
        expect(res.body).toEqual({ success: false, message: 'Not found' });
      }
    });
  });

  describe('B. Resource Ownership / IDOR Protection (FR-27)', () => {
    const bobAuth = 'Bearer token-bob';

    it('isolates session listing and blocks cross-user session reads, turns, end, keep, delete, and next-question with 404', async () => {
      // List sessions returns 0 sessions for Bob (Alice's 2 sessions never leak)
      const listRes = await request(app).get('/api/sessions').set('Authorization', bobAuth);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toEqual([]);

      // Direct GET on Alice's session returns 404 and leaks nothing
      const getRes = await request(app).get('/api/sessions/alice-live-session').set('Authorization', bobAuth);
      expect(getRes.status).toBe(404);
      expect(JSON.stringify(getRes.body)).not.toContain('SecretCorp');
      expect(JSON.stringify(getRes.body)).not.toContain('Alice confidential');

      // POST turn to Alice's session returns 404
      const turnRes = await request(app)
        .post('/api/sessions/alice-live-session/turns')
        .set('Authorization', bobAuth)
        .send({ speaker: 'CANDIDATE', text: 'Forged turn' });
      expect(turnRes.status).toBe(404);
      expect(store.turns.some((t) => t.text === 'Forged turn')).toBe(false);

      // POST next-question on Alice's session (real generateNextQuestion -> getOwnedSession) returns 404
      const nqRes = await request(app)
        .post('/api/sessions/alice-live-session/next-question')
        .set('Authorization', bobAuth);
      expect(nqRes.status).toBe(404);

      // POST end on Alice's session returns 404 and does not mutate Alice's session
      const endRes = await request(app)
        .post('/api/sessions/alice-live-session/end')
        .set('Authorization', bobAuth);
      expect(endRes.status).toBe(404);
      expect(store.sessions.find((s) => s.id === 'alice-live-session')?.status).toBe('LIVE');

      // PATCH keep on Alice's session returns 404 and does not mutate keep flag
      const keepRes = await request(app)
        .patch('/api/sessions/alice-live-session/keep')
        .set('Authorization', bobAuth)
        .send({ keep: true });
      expect(keepRes.status).toBe(404);
      expect(store.sessions.find((s) => s.id === 'alice-live-session')?.keep).toBe(false);

      // DELETE Alice's session returns 404 and preserves Alice's session
      const delRes = await request(app)
        .delete('/api/sessions/alice-live-session')
        .set('Authorization', bobAuth);
      expect(delRes.status).toBe(404);
      expect(store.sessions.some((s) => s.id === 'alice-live-session')).toBe(true);
    });

    it('ignores client-supplied userId in POST /api/sessions (prevents session creation for another user)', async () => {
      const res = await request(app)
        .post('/api/sessions')
        .set('Authorization', bobAuth)
        .send({ roleId: 'software-engineer', userId: ALICE.id });

      expect(res.status).toBe(201);
      expect(res.body.data.userId).toBe(BOB.id);
      expect(res.body.data.userId).not.toBe(ALICE.id);
    });

    it('blocks cross-user feedback reads and retries with 404', async () => {
      const fbRes = await request(app)
        .get('/api/sessions/alice-ended-session/feedback')
        .set('Authorization', bobAuth);
      expect(fbRes.status).toBe(404);
      expect(JSON.stringify(fbRes.body)).not.toContain('Alice confidential');

      const retryRes = await request(app)
        .post('/api/sessions/alice-ended-session/feedback/retry')
        .set('Authorization', bobAuth);
      expect(retryRes.status).toBe(404);
      expect(store.feedbacks[0].status).toBe('failed');
    });

    it('blocks cross-user resume and resume-match access with 404', async () => {
      // Bob has no resume, so /latest returns 404 (not Alice's resume)
      const latestRes = await request(app).get('/api/resume/latest').set('Authorization', bobAuth);
      expect(latestRes.status).toBe(404);

      // Direct GET on Alice's resume returns 404
      const getResumeRes = await request(app).get('/api/resume/alice-resume-1').set('Authorization', bobAuth);
      expect(getResumeRes.status).toBe(404);
      expect(JSON.stringify(getResumeRes.body)).not.toContain('Alice Secret Name');

      // POST, GET, DELETE matches on Alice's resume all return 404
      const postMatchRes = await request(app)
        .post('/api/resume/alice-resume-1/matches')
        .set('Authorization', bobAuth)
        .send({ jobDescription: 'Backend Engineer' });
      expect(postMatchRes.status).toBe(404);

      const getMatchesRes = await request(app)
        .get('/api/resume/alice-resume-1/matches')
        .set('Authorization', bobAuth);
      expect(getMatchesRes.status).toBe(404);
      expect(JSON.stringify(getMatchesRes.body)).not.toContain('Alice secret JD');

      const delMatchViaAliceResume = await request(app)
        .delete('/api/resume/alice-resume-1/matches/alice-match-1')
        .set('Authorization', bobAuth);
      expect(delMatchViaAliceResume.status).toBe(404);

      // Even if Bob owns a resume, deleting Alice's matchId under Bob's resumeId returns 404
      store.resumes.push({
        id: 'bob-resume-1',
        userId: BOB.id,
        fileName: 'bob-cv.pdf',
        extractedText: 'Bob resume',
        parsedProfile: JSON.stringify({ name: 'Bob', skills: ['JS'] }),
        createdAt: new Date(),
      });
      const delMatchViaBobResume = await request(app)
        .delete('/api/resume/bob-resume-1/matches/alice-match-1')
        .set('Authorization', bobAuth);
      expect(delMatchViaBobResume.status).toBe(404);
      expect(store.resumeMatches.some((m) => m.id === 'alice-match-1')).toBe(true);
    });

    it('blocks cross-user insights, data export, and GitHub profile access', async () => {
      // Bob has no improvement plan -> GET /api/insights returns 404 (not Alice's)
      const ownInsightsRes = await request(app).get('/api/insights').set('Authorization', bobAuth);
      expect(ownInsightsRes.status).toBe(404);

      // Querying Alice's userId via param or query returns 404
      const paramInsightsRes = await request(app).get(`/api/insights/${ALICE.id}`).set('Authorization', bobAuth);
      expect(paramInsightsRes.status).toBe(404);

      const queryInsightsRes = await request(app).get(`/api/insights?userId=${ALICE.id}`).set('Authorization', bobAuth);
      expect(queryInsightsRes.status).toBe(404);

      const patchInsightsRes = await request(app)
        .patch(`/api/insights/progress?userId=${ALICE.id}`)
        .set('Authorization', bobAuth)
        .send({ actionId: 'alice-act-1', completed: true });
      expect(patchInsightsRes.status).toBe(404);

      // Export for Bob only exports Bob's empty records, never Alice's
      const exportRes = await request(app).get('/api/me/export').set('Authorization', bobAuth);
      expect(exportRes.status).toBe(200);
      expect(exportRes.body.profile.id).toBe(BOB.id);
      expect(exportRes.body.sessions).toEqual([]);
      expect(exportRes.body.resumes).toEqual([]);
      expect(JSON.stringify(exportRes.body)).not.toContain(ALICE.email);
      expect(JSON.stringify(exportRes.body)).not.toContain('alice-secret-gh');

      // GET /api/me/github ignores ?userId= or ?login= query parameters
      const ghRes = await request(app)
        .get(`/api/me/github?userId=${ALICE.id}&login=alice-secret-gh`)
        .set('Authorization', bobAuth);
      expect(ghRes.status).toBe(200);
      expect(ghRes.body.data.linked).toBe(false);
      expect(JSON.stringify(ghRes.body)).not.toContain('alice-secret-gh');
    });
  });

  describe('C. CORS Verification', () => {
    it('allows default localhost origin, rejects echoing unrelated origin, and serves non-browser requests without Origin', async () => {
      const allowedRes = await request(app)
        .get('/health')
        .set('Origin', 'http://localhost:5173');
      expect(allowedRes.status).toBe(200);
      expect(allowedRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');

      const preflightAllowed = await request(app)
        .options('/api/sessions')
        .set('Origin', 'http://localhost:5173')
        .set('Access-Control-Request-Method', 'POST');
      expect(preflightAllowed.status).toBe(204);
      expect(preflightAllowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

      const evilRes = await request(app)
        .get('/health')
        .set('Origin', 'https://evil.example.com');
      expect(evilRes.headers['access-control-allow-origin']).not.toBe('https://evil.example.com');
      expect(evilRes.headers['access-control-allow-origin']).not.toBe('*');

      const noOriginRes = await request(app).get('/health');
      expect(noOriginRes.status).toBe(200);
    });

    it('uses configured WEB_ORIGIN when set (production origin does not fall back to localhost)', async () => {
      vi.resetModules();
      process.env.WEB_ORIGIN = 'https://ai-interviewer-it314.web.app';
      const { default: prodApp } = await import('../server');

      const prodOriginRes = await request(prodApp)
        .get('/health')
        .set('Origin', 'https://ai-interviewer-it314.web.app');
      expect(prodOriginRes.status).toBe(200);
      expect(prodOriginRes.headers['access-control-allow-origin']).toBe('https://ai-interviewer-it314.web.app');

      const localhostRes = await request(prodApp)
        .get('/health')
        .set('Origin', 'http://localhost:5173');
      expect(localhostRes.headers['access-control-allow-origin']).not.toBe('http://localhost:5173');
      expect(localhostRes.headers['access-control-allow-origin']).toBe('https://ai-interviewer-it314.web.app');
    });
  });

  describe('E. Security Headers Audit (Firebase Hosting vs Express API)', () => {
    it('verifies firebase.json configures the 5 FX-13 frontend headers and does not declare HSTS', () => {
      const firebasePath = path.resolve(process.cwd(), '../../firebase.json');
      const raw = fs.readFileSync(firebasePath, 'utf8');
      const config = JSON.parse(raw);

      const globalRule = config.hosting.headers.find((h: any) => h.source === '**');
      expect(globalRule).toBeDefined();

      const headerMap = Object.fromEntries(
        globalRule.headers.map((h: { key: string; value: string }) => [h.key, h.value])
      );

      expect(headerMap['Content-Security-Policy']).toBe("frame-ancestors 'none'");
      expect(headerMap['X-Frame-Options']).toBe('DENY');
      expect(headerMap['Permissions-Policy']).toBe('microphone=(self)');
      expect(headerMap['X-Content-Type-Options']).toBe('nosniff');
      expect(headerMap['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
      expect(headerMap['Strict-Transport-Security']).toBeUndefined();
    });

    it('sets security headers and disables X-Powered-By on API, error, and CORS preflight responses', async () => {
      const responses = await Promise.all([
        request(app).get('/health'),
        request(app).get('/api/sessions').set('Authorization', 'Bearer token-alice'),
        request(app).get('/api/auth/me'), // 401
        request(app).get('/api/does-not-exist'), // 404
        request(app)
          .options('/api/sessions')
          .set('Origin', 'http://localhost:5173')
          .set('Access-Control-Request-Method', 'POST'),
      ]);

      expect(responses.map((r) => r.status)).toEqual([200, 200, 401, 404, 204]);

      for (const res of responses) {
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(res.headers['x-frame-options']).toBe('DENY');
        expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
        expect(res.headers['content-security-policy']).toBe("default-src 'none'; frame-ancestors 'none'");
        expect(res.headers['x-powered-by']).toBeUndefined();
      }
    });

    it('omits Strict-Transport-Security on local HTTP and emits it only in production HTTPS requests', async () => {
      const savedNodeEnv = process.env.NODE_ENV;
      try {
        // Non-production: never emits HSTS even if proxy header is present
        process.env.NODE_ENV = 'test';
        const testRes = await request(app).get('/health').set('X-Forwarded-Proto', 'https');
        expect(testRes.headers['strict-transport-security']).toBeUndefined();

        // Production over plain HTTP (e.g. local container health check): omits HSTS
        process.env.NODE_ENV = 'production';
        const prodHttpRes = await request(app).get('/health');
        expect(prodHttpRes.headers['strict-transport-security']).toBeUndefined();

        // Production behind Cloud Run HTTPS ingress: emits HSTS
        const prodHttpsRes = await request(app)
          .get('/health')
          .set('X-Forwarded-Proto', 'https');
        expect(prodHttpsRes.headers['strict-transport-security']).toBe(
          'max-age=31536000; includeSubDomains'
        );

        // Multi-hop proxy list starting with https
        const prodMultiProxyRes = await request(app)
          .get('/health')
          .set('X-Forwarded-Proto', 'https, http');
        expect(prodMultiProxyRes.headers['strict-transport-security']).toBe(
          'max-age=31536000; includeSubDomains'
        );
      } finally {
        process.env.NODE_ENV = savedNodeEnv;
      }
    });
  });

  describe('F. Rate Limiting Verification (S-9) — all 4 protected endpoints & headers', () => {
    it('enforces 5 req/hr/user on POST /api/resume/analyze with Retry-After and X-RateLimit-* headers and isolates users', async () => {
      const aliceAuth = 'Bearer token-alice';
      const bobAuth = 'Bearer token-bob';

      for (let i = 0; i < 5; i++) {
        const res = await request(app)
          .post('/api/resume/analyze')
          .set('Authorization', aliceAuth)
          .attach('resume', Buffer.from('%PDF-1.4 valid resume'), 'cv.pdf');
        expect(res.status).toBe(200);
        expect(res.headers['x-ratelimit-limit']).toBe('5');
        expect(res.headers['x-ratelimit-remaining']).toBe(String(4 - i));
        expect(res.headers['x-ratelimit-reset']).toBeDefined();
      }

      const blocked = await request(app)
        .post('/api/resume/analyze')
        .set('Authorization', aliceAuth)
        .attach('resume', Buffer.from('%PDF-1.4 valid resume'), 'cv.pdf');
      expect(blocked.status).toBe(429);
      expect(blocked.headers['x-ratelimit-limit']).toBe('5');
      expect(blocked.headers['x-ratelimit-remaining']).toBe('0');
      expect(blocked.headers['x-ratelimit-reset']).toBeDefined();
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);

      // Bob has an independent bucket
      const bobRes = await request(app)
        .post('/api/resume/analyze')
        .set('Authorization', bobAuth)
        .attach('resume', Buffer.from('%PDF-1.4 valid resume'), 'bob-cv.pdf');
      expect(bobRes.status).toBe(200);
      expect(bobRes.headers['x-ratelimit-remaining']).toBe('4');
    });

    it('isolates per-user rate limits on voice-token (5/hr) and feedback/retry (5/hr)', async () => {
      const aliceAuth = 'Bearer token-alice';
      const bobAuth = 'Bearer token-bob';

      store.sessions.push({
        id: 'bob-live-session',
        userId: BOB.id,
        resumeId: null,
        role: 'software-engineer',
        company: null,
        level: null,
        focus: null,
        mode: 'voice',
        jobContext: null,
        status: 'LIVE',
        keep: false,
        startedAt: new Date(),
        endedAt: null,
        endReason: null,
        createdAt: new Date(),
      });
      store.sessions.push({
        id: 'bob-ended-session',
        userId: BOB.id,
        resumeId: null,
        role: 'software-engineer',
        company: null,
        level: null,
        focus: null,
        mode: 'typed',
        jobContext: null,
        status: 'ENDED',
        keep: false,
        startedAt: new Date(Date.now() - 60_000),
        endedAt: new Date(),
        endReason: null,
        createdAt: new Date(),
      });
      store.feedbacks.push({
        id: 'bob-fb-1',
        sessionId: 'bob-ended-session',
        status: 'failed',
        summary: null,
        scores: [],
        error: 'transient',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      // Exhaust Alice's feedback/retry quota (5/hr)
      for (let i = 0; i < 5; i++) {
        store.feedbacks[0].status = 'failed';
        const res = await request(app)
          .post('/api/sessions/alice-ended-session/feedback/retry')
          .set('Authorization', aliceAuth);
        expect(res.status).toBe(200);
        expect(res.headers['x-ratelimit-limit']).toBe('5');
      }
      const aliceBlocked = await request(app)
        .post('/api/sessions/alice-ended-session/feedback/retry')
        .set('Authorization', aliceAuth);
      expect(aliceBlocked.status).toBe(429);
      expect(aliceBlocked.headers['x-ratelimit-remaining']).toBe('0');
      expect(Number(aliceBlocked.headers['retry-after'])).toBeGreaterThan(0);

      // Bob's feedback/retry still succeeds
      const bobFbRes = await request(app)
        .post('/api/sessions/bob-ended-session/feedback/retry')
        .set('Authorization', bobAuth);
      expect(bobFbRes.status).toBe(200);
      expect(bobFbRes.headers['x-ratelimit-remaining']).toBe('4');

      // Exhaust Alice's voice-token quota (5/hr)
      for (let i = 0; i < 5; i++) {
        const res = await request(app)
          .post('/api/sessions/alice-live-session/voice-token')
          .set('Authorization', aliceAuth);
        expect(res.status).toBe(200);
      }
      const aliceVtBlocked = await request(app)
        .post('/api/sessions/alice-live-session/voice-token')
        .set('Authorization', aliceAuth);
      expect(aliceVtBlocked.status).toBe(429);

      // Bob's voice-token still succeeds
      const bobVtRes = await request(app)
        .post('/api/sessions/bob-live-session/voice-token')
        .set('Authorization', bobAuth);
      expect(bobVtRes.status).toBe(200);
    });
  });

  describe('G. Voice Token Security (NFR-09 & FR-27)', () => {
    it('configures uses=1, expireTime (~30m), and newSessionExpireTime (~2m) in provider token request', async () => {
      const { mintVoiceToken: realMint } = await vi.importActual<
        typeof import('../services/voice-provider.service')
      >('../services/voice-provider.service');

      const fixedNow = new Date('2026-12-01T12:00:00.000Z').getTime();
      const dateSpy = vi.spyOn(Date, 'now').mockReturnValue(fixedNow);

      const fetchFn = vi.fn(async () => new Response(JSON.stringify({ name: 'auth_tokens/ephemeral-xyz' })));

      try {
        const token = await realMint({
          apiKey: 'AIzaTestSecretProviderKey1234567890',
          briefing: 'Confidential interviewer briefing',
          fetchFn: fetchFn as unknown as typeof fetch,
        });

        expect(token).toBe('auth_tokens/ephemeral-xyz');
        const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
        const body = JSON.parse(init.body as string);

        expect(body.uses).toBe(1);
        expect(body.expireTime).toBe(new Date(fixedNow + 30 * 60 * 1000).toISOString());
        expect(body.newSessionExpireTime).toBe(new Date(fixedNow + 2 * 60 * 1000).toISOString());
        expect(body.bidiGenerateContentSetup.model).toBe('models/gemini-3.8-live');
        expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(
          'AIzaTestSecretProviderKey1234567890'
        );
      } finally {
        dateSpy.mockRestore();
      }
    });

    it('rejects foreign (404) and ENDED (409) sessions and never exposes API keys or briefing in response', async () => {
      const foreignRes = await request(app)
        .post('/api/sessions/alice-live-session/voice-token')
        .set('Authorization', 'Bearer token-bob');
      expect(foreignRes.status).toBe(404);
      expect(mintVoiceToken).not.toHaveBeenCalled();

      const endedRes = await request(app)
        .post('/api/sessions/alice-ended-session/voice-token')
        .set('Authorization', 'Bearer token-alice');
      expect(endedRes.status).toBe(409);
      expect(mintVoiceToken).not.toHaveBeenCalled();

      const okRes = await request(app)
        .post('/api/sessions/alice-live-session/voice-token')
        .set('Authorization', 'Bearer token-alice');
      expect(okRes.status).toBe(200);
      expect(okRes.body).toEqual({
        success: true,
        data: { token: 'auth_tokens/ephemeral-test-token' },
      });
      const serialized = JSON.stringify(okRes.body);
      expect(serialized).not.toContain('GEMINI_API_KEY');
      expect(serialized).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
      expect(serialized).not.toContain('systemInstruction');
    });
  });
});
