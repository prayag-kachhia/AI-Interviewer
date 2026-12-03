import type { NextFunction, Request, Response } from 'express';

/**
 * Sets defensive HTTP security headers on every API response.
 *
 * HSTS is emitted only in production when the request arrived over HTTPS
 * (either direct TLS via `req.secure` or Cloud Run's `X-Forwarded-Proto: https`
 * header) so local plain-HTTP development and test traffic are unaffected.
 */
export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");

  const forwardedProto = req.headers['x-forwarded-proto'];
  const firstProto = Array.isArray(forwardedProto)
    ? forwardedProto[0]
    : forwardedProto?.split(',')[0];
  const isHttps = req.secure || firstProto?.trim().toLowerCase() === 'https';

  if (process.env.NODE_ENV === 'production' && isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  next();
}
