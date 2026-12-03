import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { NextFunction, Request, Response } from 'express';

const { getUserMock, db } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  db: {
    user: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  },
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({ auth: { getUser: getUserMock } })),
}));
vi.mock('../db', () => ({ default: db }));
vi.mock('../services/github.service', () => ({
  extractVerifiedGitHubLogin: vi.fn(() => null),
}));

import { authenticate, createAuthMiddleware } from '../middleware/auth';
import { createUserRateLimiter } from '../middleware/rate-limit';
import { securityHeaders } from '../middleware/security-headers';

function fakeReq(init: { authorization?: string; user?: unknown; headers?: Record<string, unknown> } = {}) {
  return {
    headers: { ...(init.authorization ? { authorization: init.authorization } : {}), ...init.headers },
    user: init.user,
    secure: false,
  } as unknown as Request;
}

function fakeRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      res.body = body;
      return res;
    }),
    setHeader: vi.fn((name: string, value: string) => {
      res.headers[name] = value;
      return res;
    }),
  };
  return res;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('authenticate: bearer token checks', () => {
  it('rejects a Bearer header with an empty token without calling Supabase', async () => {
    const res = fakeRes();
    const next = vi.fn();

    await authenticate(fakeReq({ authorization: 'Bearer    ' }), res as unknown as Response, next);

    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ success: false, message: 'Authentication required' });
    expect(getUserMock).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('uses the configured message for an empty token', async () => {
    const res = fakeRes();
    const guard = createAuthMiddleware({ unauthorizedStatus: 404, unauthorizedMessage: 'Nothing here' });

    await guard(fakeReq({ authorization: 'Bearer ' }), res as unknown as Response, vi.fn());

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ success: false, message: 'Nothing here' });
  });
});

describe('authenticate: first sign-in provisioning', () => {
  function supabaseUser(userMetadata: Record<string, unknown> | undefined) {
    getUserMock.mockResolvedValue({
      data: {
        user: {
          id: 'sb-new',
          email: 'New.Person@Example.com',
          email_confirmed_at: '2026-12-01T00:00:00Z',
          user_metadata: userMetadata,
          app_metadata: { provider: 'email', providers: ['email'] },
        },
      },
      error: null,
    });
    db.user.findUnique.mockResolvedValue(null);
    db.user.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'u-new',
      ...data,
    }));
  }

  it.each([
    ['the metadata name when there is no full name', { name: 'Asha' }, 'Asha'],
    ['"Candidate" when Supabase has no name at all', undefined, 'Candidate'],
  ])('names a new user with %s', async (_label, metadata, expectedName) => {
    supabaseUser(metadata);
    const req = fakeReq({ authorization: 'Bearer good-token' });
    const next = vi.fn();

    await authenticate(req, fakeRes() as unknown as Response, next);

    expect(db.user.create).toHaveBeenCalledWith({
      data: { supabaseUserId: 'sb-new', email: 'new.person@example.com', name: expectedName },
    });
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toMatchObject({
      id: 'u-new',
      email: 'new.person@example.com',
      name: expectedName,
      provider: 'email',
      isGitHubUser: false,
    });
  });
});

describe('adminOnly', () => {
  it('forwards an error reported by authentication instead of authorizing', async () => {
    vi.resetModules();
    const failure = new Error('auth backend failed');
    vi.doMock('../middleware/auth', () => ({
      createAuthMiddleware: () => (_req: Request, _res: Response, next: NextFunction) => next(failure),
    }));
    try {
      const { adminOnly } = await import('../middleware/adminAuth');
      const res = fakeRes();
      const next = vi.fn();

      adminOnly(fakeReq(), res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(failure);
      expect(res.status).not.toHaveBeenCalled();
    } finally {
      vi.doUnmock('../middleware/auth');
    }
  });
});

describe('createUserRateLimiter', () => {
  it('answers 401 when no signed-in user is attached to the request', () => {
    const limiter = createUserRateLimiter({ windowMs: 1000, max: 1, message: 'slow down' });
    const res = fakeRes();
    const next = vi.fn();

    limiter(fakeReq(), res as unknown as Response, next);

    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ success: false, message: 'Authentication required' });
    expect(next).not.toHaveBeenCalled();
  });

  it('keeps unexpired hits when its periodic sweep drops expired users', () => {
    const t0 = 1_000_000;
    const now = vi.spyOn(Date, 'now').mockReturnValue(t0);
    const limiter = createUserRateLimiter({ windowMs: 1000, max: 2, message: 'slow down' });
    const call = (userId: string) => {
      const res = fakeRes();
      const next = vi.fn();
      limiter(fakeReq({ user: { id: userId } }), res as unknown as Response, next);
      return { res, next };
    };

    now.mockReturnValue(t0 + 100);
    call('early-user');
    now.mockReturnValue(t0 + 950);
    call('late-user');

    // A full window after the limiter started, the next request sweeps the map:
    // early-user's hit has expired, late-user's hit is still inside the window.
    now.mockReturnValue(t0 + 1100);
    const early = call('early-user');
    const late = call('late-user');
    const lateAgain = call('late-user');

    expect(early.next).toHaveBeenCalled();
    expect(early.res.headers['X-RateLimit-Remaining']).toBe('1');
    expect(late.next).toHaveBeenCalled();
    expect(late.res.headers['X-RateLimit-Remaining']).toBe('0');
    expect(lateAgain.next).not.toHaveBeenCalled();
    expect(lateAgain.res.statusCode).toBe(429);
    expect(lateAgain.res.body).toEqual({ success: false, message: 'slow down' });
  });
});

describe('securityHeaders', () => {
  it('reads the first value when X-Forwarded-Proto arrives as an array', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const res = fakeRes();
    const next = vi.fn();

    securityHeaders(
      fakeReq({ headers: { 'x-forwarded-proto': ['https', 'http'] } }),
      res as unknown as Response,
      next
    );

    expect(res.headers['Strict-Transport-Security']).toBe('max-age=31536000; includeSubDomains');
    expect(next).toHaveBeenCalled();
  });

  it('omits HSTS when the first forwarded protocol in the array is http', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const res = fakeRes();

    securityHeaders(
      fakeReq({ headers: { 'x-forwarded-proto': ['http', 'https'] } }),
      res as unknown as Response,
      vi.fn()
    );

    expect(res.headers['Strict-Transport-Security']).toBeUndefined();
    expect(res.headers['X-Frame-Options']).toBe('DENY');
  });
});
