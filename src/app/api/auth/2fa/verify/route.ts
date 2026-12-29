import { buildSessionCookie } from '@/lib/auth/session';
import { api, jsonResponse } from '@/lib/http';
import { enforceRateLimit } from '@/lib/rate-limit';
import { completeTwoFactorLogin } from '@/lib/services/auth-service';
import { twoFactorChallengeSchema } from '@/lib/validation/auth';
import { metaOf, readBody } from '@/lib/api-helpers';

export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    await enforceRateLimit(`2fa:${ctx.ip}`, 40, 5 * 60, 'Too many verification attempts. Please wait a few minutes and try again.');
    const input = await readBody(req, twoFactorChallengeSchema);
    const result = await completeTwoFactorLogin(input, metaOf(ctx));
    return jsonResponse(
      { user: result.user, expiresAt: result.expiresAt },
      { cookies: [buildSessionCookie(result.token, new Date(result.expiresAt))] },
    );
  });
}
