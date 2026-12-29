import { actorOf, metaOf } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { cancelInvitation } from '@/lib/services/organization-service';

/** Cancels a pending invitation so its link stops working immediately. */
export async function DELETE(req: Request, routeCtx: { params: Promise<{ id: string; invitationId: string }> }): Promise<Response> {
  const { id, invitationId } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    await cancelInvitation(actorOf(actor.user), id, invitationId, metaOf(ctx));
    return jsonResponse({ cancelled: true });
  });
}
