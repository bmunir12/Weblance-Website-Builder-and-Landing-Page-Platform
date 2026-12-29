import { requireUserFromRequest } from '@/lib/auth/guards';
import { getSessionContextFromToken } from '@/lib/auth/context';
import { SESSION_COOKIE } from '@/lib/constants';
import { api, jsonResponse } from '@/lib/http';
import { switchContext } from '@/lib/services/organization-service';
import { switchContextSchema } from '@/lib/validation/organization';
import { readBody } from '@/lib/api-helpers';

/**
 * Switches the active organization and/or workspace for the current session.
 * The target is always re-validated against the user's memberships.
 */
export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, switchContextSchema);
    const result = await switchContext(actor.user.id, actor.session.id, input);
    const context = await getSessionContextFromToken(ctx.cookies[SESSION_COOKIE]);
    return jsonResponse({ ...result, context });
  });
}
