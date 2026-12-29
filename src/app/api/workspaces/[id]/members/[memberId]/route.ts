import { actorOf, metaOf, readBody } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { removeWorkspaceMember, updateWorkspaceMember } from '@/lib/services/organization-service';
import { updateWorkspaceMemberSchema } from '@/lib/validation/organization';

type Params = { params: Promise<{ id: string; memberId: string }> };

/** Changes a workspace member's role. */
export async function PATCH(req: Request, routeCtx: Params): Promise<Response> {
  const { id, memberId } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, updateWorkspaceMemberSchema);
    const member = await updateWorkspaceMember(actorOf(actor.user), id, memberId, input.role, metaOf(ctx));
    return jsonResponse({ member });
  });
}

/** Removes a member's explicit access to the workspace. */
export async function DELETE(req: Request, routeCtx: Params): Promise<Response> {
  const { id, memberId } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    await removeWorkspaceMember(actorOf(actor.user), id, memberId, metaOf(ctx));
    return jsonResponse({ removed: true });
  });
}
