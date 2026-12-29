import { actorOf, metaOf } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { getSessionContextFromToken } from '@/lib/auth/context';
import { SESSION_COOKIE } from '@/lib/constants';
import { api, jsonResponse } from '@/lib/http';
import { leaveOrganization } from '@/lib/services/organization-service';

/** Leaves an organization (the owner must transfer ownership first). */
export async function POST(req: Request, routeCtx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    await leaveOrganization(actorOf(actor.user), id, metaOf(ctx));
    const context = await getSessionContextFromToken(ctx.cookies[SESSION_COOKIE]);
    return jsonResponse({ left: true, context });
  });
}
