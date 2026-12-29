import { actorOf, metaOf, readBody } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { addWorkspaceMember, listWorkspaceMembers } from '@/lib/services/organization-service';
import { addWorkspaceMemberSchema } from '@/lib/validation/organization';

type Params = { params: Promise<{ id: string }> };

/** Lists members with explicit access to the workspace. */
export async function GET(req: Request, routeCtx: Params): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const members = await listWorkspaceMembers(actorOf(actor.user), id);
    return jsonResponse({ members });
  });
}

/** Grants an existing organization member access to this workspace. */
export async function POST(req: Request, routeCtx: Params): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, addWorkspaceMemberSchema);
    const member = await addWorkspaceMember(actorOf(actor.user), id, input, metaOf(ctx));
    return jsonResponse({ member, message: 'Workspace access granted.' }, { status: 201 });
  });
}
