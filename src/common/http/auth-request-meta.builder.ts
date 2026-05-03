import type { Request } from 'express';
import type { AuthRequestMeta } from './auth-request-meta.type';
import { executeResolveClientIp } from './client-ip.util';

function executeExtractUserAgent(req: Request): string | null {
  const headerValue = req.headers?.['user-agent'];
  if (Array.isArray(headerValue)) {
    return headerValue[0] ?? null;
  }
  return headerValue ?? null;
}

export function executeBuildAuthRequestMeta(req: Request): AuthRequestMeta {
  return {
    clientIp: executeResolveClientIp(req),
    userAgent: executeExtractUserAgent(req),
  };
}
