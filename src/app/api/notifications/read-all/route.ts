import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { markAllNotificationsRead } from '@/lib/services/notification-service';

export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const result = await markAllNotificationsRead(actor.user.id);
    return jsonResponse(result);
  });
}
