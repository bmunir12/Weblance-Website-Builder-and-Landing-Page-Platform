import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { getSecurityOverview } from '@/lib/services/auth-service';

/** Active sessions, recent login history and two-factor status for the current user. */
export async function GET(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const overview = await getSecurityOverview(actor.user.id, actor.session.id);
    return jsonResponse({ ...overview, hasPassword: Boolean(actor.user.passwordHash) });
  });
}
