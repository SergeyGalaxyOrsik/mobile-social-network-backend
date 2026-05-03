import { createHash } from 'crypto';

/**
 * Returns a 64-char lowercase hex SHA-256 of the opaque refresh token for storage.
 */
export function executeHashRefreshToken(plainToken: string): string {
  return createHash('sha256').update(plainToken, 'utf8').digest('hex');
}
