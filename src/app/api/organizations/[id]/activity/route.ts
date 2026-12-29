import { actorOf, searchParamsOf } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse, parseWithSchema } from '@/lib/http';
import { listOrganizationActivity } from '@/lib/services/organization-service';
import { activityQuerySchema } from '@/lib/validation/organization';

/** Paginated audit/activity feed for the organization. */
export async function GET(req: Request, routeCtx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const params = searchParamsOf(req);
    const query = parseWithSchema(activityQuerySchema, {
      page: params.get('page') ?? undefined,
      limit: params.get('limit') ?? undefined,
    });
    const result = await listOrganizationActivity(actorOf(actor.user), id, query.page, query.limit);
    return jsonResponse(result);
  });
}
