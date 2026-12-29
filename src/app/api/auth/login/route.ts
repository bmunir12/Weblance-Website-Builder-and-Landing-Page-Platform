import { buildSessionCookie } from '@/lib/auth/session';
import { api, jsonResponse } from '@/lib/http';
import { enforceRateLimit } from '@/lib/rate-limit';
import { loginUser } from '@/lib/services/auth-service';
import { loginSchema } from '@/lib/validation/auth';
import { metaOf, readBody } from '@/lib/api-helpers';

export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const input = await readBody(req, loginSchema);
    await enforceRateLimit(
      `login:${ctx.ip}:${input.email}`,
      20,
      5 * 60,
      'Too many sign-in attempts. Please wait a few minutes and try again.',
    );
    const result = await loginUser(input, metaOf(ctx));
    if (result.twoFactorRequired) {
      return jsonResponse({ twoFactorRequired: true, challengeToken: result.challengeToken });
    }
    return jsonResponse(
      {
        twoFactorRequired: false,
        user: result.user,
        expiresAt: result.expiresAt,
      },
      { cookies: [buildSessionCookie(result.token, new Date(result.expiresAt))] },
    );
  });
}
