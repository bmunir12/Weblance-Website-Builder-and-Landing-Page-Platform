import { buildClearSessionCookie } from '@/lib/auth/session';
import { SESSION_COOKIE } from '@/lib/constants';
import { api, jsonResponse } from '@/lib/http';
import { logoutSession } from '@/lib/services/auth-service';
import { metaOf } from '@/lib/api-helpers';

export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    await logoutSession(ctx.cookies[SESSION_COOKIE], metaOf(ctx));
    return jsonResponse({ success: true }, { cookies: [buildClearSessionCookie()] });
  });
}
