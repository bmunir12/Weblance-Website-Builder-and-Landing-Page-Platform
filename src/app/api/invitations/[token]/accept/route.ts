import { actorOf, metaOf } from '@/lib/api-helpers';
import { getSessionContextFromToken } from '@/lib/auth/context';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { SESSION_COOKIE } from '@/lib/constants';
import { db } from '@/lib/db';
import { api, jsonResponse } from '@/lib/http';
import { acceptInvitation } from '@/lib/services/organization-service';

/**
 * Accepts an invitation on behalf of the signed-in user. The account email
 * must match the invited email; the new organization/workspace becomes active.
 */
export async function POST(req: Request, routeCtx: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const result = await acceptInvitation(actorOf(actor.user), token, metaOf(ctx));

    await db.session.update({
      where: { id: actor.session.id },
      data: {
        activeOrganizationId: result.organizationId,
        ...(result.workspaceId ? { activeWorkspaceId: result.workspaceId } : {}),
      },
    });

    const context = await getSessionContextFromToken(ctx.cookies[SESSION_COOKIE]);
    return jsonResponse({
      accepted: true,
      organizationId: result.organizationId,
      workspaceId: result.workspaceId,
      alreadyMember: result.alreadyMember,
      context,
    });
  });
}
