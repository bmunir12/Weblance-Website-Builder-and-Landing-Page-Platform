import { api, jsonResponse } from '@/lib/http';
import { enforceRateLimit } from '@/lib/rate-limit';
import { resendVerificationEmail } from '@/lib/services/auth-service';
import { resendVerificationSchema } from '@/lib/validation/auth';
import { metaOf, readBody } from '@/lib/api-helpers';

export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const input = await readBody(req, resendVerificationSchema);
    await enforceRateLimit(
      `resend-verification:${input.email}:${ctx.ip}`,
      10,
      15 * 60,
      'Too many verification emails requested. Please wait a bit before trying again.',
    );
    await resendVerificationEmail(input.email, metaOf(ctx));
    return jsonResponse({
      message: 'If an unverified account exists for that email, a new verification link is on its way.',
    });
  });
}
