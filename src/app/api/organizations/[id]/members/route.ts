import { actorOf } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { listOrganizationMembers } from '@/lib/services/organization-service';

export async function GET(req: Request, routeCtx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const members = await listOrganizationMembers(actorOf(actor.user), id);
    return jsonResponse({ members });
  });
}
