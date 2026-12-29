import { requireUserFromRequest } from '@/lib/auth/guards';
import { searchParamsOf } from '@/lib/api-helpers';
import { api, jsonResponse, parseWithSchema } from '@/lib/http';
import { listNotifications } from '@/lib/services/notification-service';
import { notificationListQuerySchema } from '@/lib/validation/auth';

export async function GET(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const params = searchParamsOf(req);
    const query = parseWithSchema(notificationListQuerySchema, {
      page: params.get('page') ?? undefined,
      limit: params.get('limit') ?? undefined,
    });
    const result = await listNotifications(actor.user.id, query.page, query.limit);
    return jsonResponse(result);
  });
}
