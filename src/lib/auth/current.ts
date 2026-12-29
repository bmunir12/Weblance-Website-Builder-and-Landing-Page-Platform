import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE } from '../constants';
import { getSessionContextFromToken, type SessionContext } from './context';

/** Server components only: resolves the current session context from the cookie. */
export async function getOptionalSessionContext(): Promise<SessionContext | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return getSessionContextFromToken(token);
}

/** Server components only: redirects to /login when there is no valid session. */
export async function requireSessionContext(nextPath?: string): Promise<SessionContext> {
  const context = await getOptionalSessionContext();
  if (!context) {
    redirect(nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : '/login');
  }
  return context;
}

/** Server components only: also requires an active organization (else onboarding). */
export async function requireOrgContext(nextPath?: string): Promise<SessionContext & { activeOrganizationId: string; activeOrganization: NonNullable<SessionContext['activeOrganization']>; role: NonNullable<SessionContext['role']> }> {
  const context = await requireSessionContext(nextPath);
  if (!context.activeOrganizationId || !context.activeOrganization || !context.role) {
    // Platform administrators do not need a tenant to work; send them to the admin console
    // instead of the tenant onboarding flow (they can still open /onboarding directly).
    redirect(context.user.isPlatformAdmin ? '/admin' : '/onboarding');
  }
  return context as SessionContext & {
    activeOrganizationId: string;
    activeOrganization: NonNullable<SessionContext['activeOrganization']>;
    role: NonNullable<SessionContext['role']>;
  };
}
