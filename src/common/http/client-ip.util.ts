import type { Request } from 'express';

/**
 * Resolves a client IP for audit logs; prefers X-Forwarded-For when present.
 */
export function executeResolveClientIp(req: Request): string | null {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  const direct = req.ip ?? req.socket?.remoteAddress;
  return direct ?? null;
}
