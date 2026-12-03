import type { NextFunction, Request, RequestHandler, Response } from 'express';

export const ONE_HOUR_MS = 60 * 60 * 1000;

export interface RateLimitOptions {
  /** Sliding window duration in milliseconds. */
  windowMs: number;
  /** Maximum requests allowed per user within `windowMs` on this API instance. */
  max: number;
  /** User-facing message returned in the 429 JSON response. */
  message: string;
}

export interface UserRateLimiter extends RequestHandler {
  /** Clears all recorded timestamps (intended for test isolation). */
  reset: () => void;
}

/**
 * Creates a per-user in-memory sliding-window rate limiter middleware.
 *
 * Note on multi-instance deployments:
 * Counters live in process memory and are therefore enforced **per API instance**
 * (with at most 2 instances, a user may reach up to `2 * max` across instances),
 * and counters reset on server restart or deployment.
 */
export function createUserRateLimiter(options: RateLimitOptions): UserRateLimiter {
  const { windowMs, max, message } = options;
  const hits = new Map<string, number[]>();
  let lastSweepAt = Date.now();

  const pruneExpired = (now: number) => {
    const cutoff = now - windowMs;
    for (const [key, timestamps] of hits) {
      const valid = timestamps.filter((t) => t > cutoff);
      if (valid.length === 0) {
        hits.delete(key);
      } else {
        hits.set(key, valid);
      }
    }
    lastSweepAt = now;
  };

  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    const key = req.user?.id;
    if (!key) {
      res.status(401).json({ success: false, message: 'Authentication required' });
      return;
    }

    const now = Date.now();
    // Periodically sweep stale user entries so inactive users don't accumulate in memory.
    if (now - lastSweepAt >= windowMs || hits.size > 1000) {
      pruneExpired(now);
    }

    const cutoff = now - windowMs;
    const recent = (hits.get(key) ?? []).filter((t) => t > cutoff);

    if (recent.length >= max) {
      hits.set(key, recent);
      const oldest = recent[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      const resetEpochSec = Math.ceil((oldest + windowMs) / 1000);

      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(max));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('X-RateLimit-Reset', String(resetEpochSec));
      res.status(429).json({ success: false, message });
      return;
    }

    recent.push(now);
    hits.set(key, recent);

    const remaining = Math.max(0, max - recent.length);
    const resetEpochSec = Math.ceil((recent[0] + windowMs) / 1000);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetEpochSec));
    next();
  };

  middleware.reset = () => {
    hits.clear();
    lastSweepAt = Date.now();
  };

  return middleware;
}

export const voiceTokenLimiter = createUserRateLimiter({
  windowMs: ONE_HOUR_MS,
  max: 5,
  message: 'Too many voice session requests. Please wait before starting another interview.',
});

export const nextQuestionLimiter = createUserRateLimiter({
  windowMs: ONE_HOUR_MS,
  max: 60,
  message: 'Too many interview question requests. Please wait a while before continuing.',
});

export const resumeAnalyzeLimiter = createUserRateLimiter({
  windowMs: ONE_HOUR_MS,
  max: 5,
  message: 'Too many resume analysis requests. Please wait before uploading another resume.',
});

export const feedbackRetryLimiter = createUserRateLimiter({
  windowMs: ONE_HOUR_MS,
  max: 5,
  message: 'Too many feedback retry requests. Please wait before trying again.',
});

/** Resets all preconfigured endpoint rate limiters (for test isolation). */
export function resetRateLimiters(): void {
  voiceTokenLimiter.reset();
  nextQuestionLimiter.reset();
  resumeAnalyzeLimiter.reset();
  feedbackRetryLimiter.reset();
}
