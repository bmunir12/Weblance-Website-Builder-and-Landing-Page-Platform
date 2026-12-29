import { buildSessionCookie, createSession } from '@/lib/auth/session';
import { db } from '@/lib/db';
import { api, jsonResponse } from '@/lib/http';
import { verifyEmail } from '@/lib/services/auth-service';
import { verifyEmailSchema } from '@/lib/validation/auth';
import { metaOf, readBody, safeNextPath } from '@/lib/api-helpers';

/**
 * Verifies an email address and immediately signs the user in (they just
 * proved control of the inbox). New users are sent to onboarding, returning
 * users to their dashboard.
 */
export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const input = await readBody(req, verifyEmailSchema);
    const result = await verifyEmail(input.token, metaOf(ctx));

    const user = await db.user.findUnique({
      where: { email: result.email },
      select: { id: true, status: true, deletedAt: true, _count: { select: { orgMemberships: true } } },
    });
    if (!user || user.deletedAt || user.status !== 'ACTIVE') {
      return jsonResponse({ verified: true, alreadyVerified: result.alreadyVerified, next: '/login' });
    }

    const { token, session } = await createSession(user.id, {
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      remember: false,
    });
    // Prefer a validated destination carried from registration (e.g. an invitation), otherwise
    // send brand-new users to onboarding and returning users to their dashboard.
    const next = safeNextPath(input.next, '') || (user._count.orgMemberships > 0 ? '/dashboard' : '/onboarding');
    return jsonResponse(
      { verified: true, alreadyVerified: result.alreadyVerified, next },
      { cookies: [buildSessionCookie(token, session.expiresAt)] },
    );
  });
}
