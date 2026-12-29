import { api, jsonResponse } from '@/lib/http';
import { enforceRateLimit } from '@/lib/rate-limit';
import { requestPasswordReset } from '@/lib/services/auth-service';
import { forgotPasswordSchema } from '@/lib/validation/auth';
import { metaOf, readBody } from '@/lib/api-helpers';

export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const input = await readBody(req, forgotPasswordSchema);
    await enforceRateLimit(
      `forgot-password:${input.email}:${ctx.ip}`,
      10,
      15 * 60,
      'Too many password reset requests. Please wait a few minutes and try again.',
    );
    await requestPasswordReset(input.email, metaOf(ctx));
    // Always the same response so account existence is never leaked.
    return jsonResponse({
      message: 'If an account exists for that email, you will receive a password reset link shortly.',
    });
  });
}
