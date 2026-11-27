import { createHash, randomBytes } from 'node:crypto';

export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

/** 256 bits of randomness; given to the client once, never stored as-is. */
export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** What the database stores and looks up. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
