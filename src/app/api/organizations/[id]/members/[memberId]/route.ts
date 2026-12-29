import { actorOf, metaOf, readBody } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { removeMember, updateMemberRole } from '@/lib/services/organization-service';
import { updateMemberRoleSchema } from '@/lib/validation/organization';

type Params = { params: Promise<{ id: string; memberId: string }> };

/** Changes an organization member's role. */
export async function PATCH(req: Request, routeCtx: Params): Promise<Response> {
  const { id, memberId } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, updateMemberRoleSchema);
    const result = await updateMemberRole(actorOf(actor.user), id, memberId, input.role, metaOf(ctx));
    return jsonResponse({ member: result, message: 'Member role updated.' });
  });
}

/** Removes a member from the organization and all of its workspaces. */
export async function DELETE(req: Request, routeCtx: Params): Promise<Response> {
  const { id, memberId } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    await removeMember(actorOf(actor.user), id, memberId, metaOf(ctx));
    return jsonResponse({ removed: true });
  });
}
