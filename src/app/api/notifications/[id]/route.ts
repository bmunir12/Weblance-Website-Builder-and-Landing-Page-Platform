import { z } from 'zod';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import {
  deleteNotification,
  markNotificationRead,
  markNotificationUnread,
} from '@/lib/services/notification-service';
import { readBody } from '@/lib/api-helpers';

const updateSchema = z.object({ read: z.boolean() });

/** Marks one of the current user's notifications read/unread. */
export async function PATCH(req: Request, routeCtx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, updateSchema);
    if (input.read) await markNotificationRead(actor.user.id, id);
    else await markNotificationUnread(actor.user.id, id);
    return jsonResponse({ id, read: input.read });
  });
}

/** Deletes one of the current user's notifications. */
export async function DELETE(req: Request, routeCtx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    await deleteNotification(actor.user.id, id);
    return jsonResponse({ deleted: true, id });
  });
}
