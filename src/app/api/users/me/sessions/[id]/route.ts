import { requireUserFromRequest } from '@/lib/auth/guards';
import { revokeSession } from '@/lib/auth/session';
import { recordAudit } from '@/lib/audit';
import { db } from '@/lib/db';
import { Errors } from '@/lib/errors';
import { api, jsonResponse } from '@/lib/http';
import { metaOf } from '@/lib/api-helpers';

/** Revokes one of the current user's other active sessions. */
export async function DELETE(req: Request, routeCtx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    if (id === actor.session.id) {
      throw Errors.badRequest('You cannot revoke the session you are using right now. Sign out instead.', 'CURRENT_SESSION');
    }
    const target = await db.session.findFirst({ where: { id, userId: actor.user.id }, select: { id: true, revokedAt: true } });
    if (!target) throw Errors.notFound('Session');

    const revoked = target.revokedAt ? false : await revokeSession(id, actor.user.id);
    await recordAudit({
      actorId: actor.user.id,
      actorEmail: actor.user.email,
      action: 'auth.session_revoked',
      targetType: 'session',
      targetId: id,
      ...metaOf(ctx),
    });
    return jsonResponse({ revoked });
  });
}
