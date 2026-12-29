import { actorOf, metaOf } from '@/lib/api-helpers';
import { requirePlatformAdmin, requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { setUserStatus } from '@/lib/services/admin-service';

/** Suspends a user and revokes all of their sessions immediately. */
export async function POST(req: Request, routeCtx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    await requirePlatformAdmin(actor);
    const result = await setUserStatus(actorOf(actor.user), id, 'SUSPENDED', metaOf(ctx));
    return jsonResponse({ ...result, message: 'User suspended and signed out of all sessions.' });
  });
}
