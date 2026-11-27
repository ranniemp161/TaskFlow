import type { Request } from 'express';

/** The fields of a user that are safe to send to clients. */
export type AuthUser = { id: string; name: string; email: string };

export type AuthenticatedRequest = Request & {
  user?: AuthUser;
  sessionToken?: string;
};

export type SessionResponse = {
  user: AuthUser;
  token: string;
  expiresAt: Date;
};
