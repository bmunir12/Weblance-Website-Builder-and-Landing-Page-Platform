import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { getNotificationPreferences } from '@/lib/notifications';
import { updateNotificationPreferences } from '@/lib/services/notification-service';
import { notificationPreferencesUpdateSchema } from '@/lib/validation/auth';
import { readBody } from '@/lib/api-helpers';

export async function GET(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    return jsonResponse({ preferences: await getNotificationPreferences(actor.user.id) });
  });
}

export async function PUT(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, notificationPreferencesUpdateSchema);
    const preferences = await updateNotificationPreferences(actor.user.id, input.preferences);
    return jsonResponse({ preferences, message: 'Notification preferences saved.' });
  });
}
