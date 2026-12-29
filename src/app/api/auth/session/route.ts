import { resolveSessionContext } from '@/lib/auth/context';
import { validateSessionToken } from '@/lib/auth/session';
import { SESSION_COOKIE } from '@/lib/constants';
import { api, jsonResponse } from '@/lib/http';

/** Returns the full session context (user, organizations, workspaces, roles). */
export async function GET(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const validated = await validateSessionToken(ctx.cookies[SESSION_COOKIE]);
    if (!validated) {
      return jsonResponse({ authenticated: false, context: null });
    }
    const context = await resolveSessionContext(validated.session, validated.user);
    return jsonResponse({ authenticated: true, context });
  });
}
