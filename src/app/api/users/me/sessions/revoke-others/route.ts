import { requireUserFromRequest } from '@/lib/auth/guards';
import { revokeAllSessions } from '@/lib/auth/session';
import { recordAudit } from '@/lib/audit';
import { api, jsonResponse } from '@/lib/http';
import { metaOf } from '@/lib/api-helpers';

/** Signs out every other active session of the current user. */
export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const revokedSessions = await revokeAllSessions(actor.user.id, actor.session.id);
    await recordAudit({
      actorId: actor.user.id,
      actorEmail: actor.user.email,
      action: 'auth.sessions_revoked',
      targetType: 'user',
      targetId: actor.user.id,
      metadata: { revokedSessions },
      ...metaOf(ctx),
    });
    return jsonResponse({
      revokedSessions,
      message:
        revokedSessions > 0
          ? `Signed out ${revokedSessions} other session${revokedSessions === 1 ? '' : 's'}.`
          : 'There were no other active sessions to sign out.',
    });
  });
}
