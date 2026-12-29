import type { Session, User } from '@prisma/client';
import { SESSION_COOKIE } from '../constants';
import { Errors } from '../errors';
import type { ApiRequestContext } from '../http';
import { validateSessionToken } from './session';

export interface AuthenticatedActor {
  user: User;
  session: Session;
}

/** Requires a valid session for an API route (throws 401 otherwise). */
export async function requireUser(token: string | undefined | null): Promise<AuthenticatedActor> {
  if (!token) throw Errors.unauthorized();
  const result = await validateSessionToken(token);
  if (!result) throw Errors.unauthorized('Your session has expired. Please sign in again.');
  return result;
}

/** Reads the session cookie from an API request context and validates it. */
export async function requireUserFromRequest(ctx: ApiRequestContext): Promise<AuthenticatedActor> {
  return requireUser(ctx.cookies[SESSION_COOKIE]);
}

/** Requires a platform administrator (super admin). */
export async function requirePlatformAdmin(actor: AuthenticatedActor): Promise<void> {
  if (!actor.user.isPlatformAdmin) {
    throw Errors.forbidden('Administrator access is required.');
  }
}
