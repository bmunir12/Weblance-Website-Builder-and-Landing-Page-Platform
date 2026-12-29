import { api, jsonResponse } from '@/lib/http';
import { enforceRateLimit } from '@/lib/rate-limit';
import { registerUser } from '@/lib/services/auth-service';
import { registerSchema } from '@/lib/validation/auth';
import { metaOf, readBody, safeNextPath } from '@/lib/api-helpers';

export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    await enforceRateLimit(`register:${ctx.ip}`, 30, 10 * 60, 'Too many sign-up attempts. Please wait a few minutes and try again.');
    const input = await readBody(req, registerSchema);
    // Carry a safe, app-relative `next` destination (for example an invitation link) into the verification email.
    const result = await registerUser({ ...input, next: safeNextPath(input.next, '') || undefined }, metaOf(ctx));
    return jsonResponse(
      {
        userId: result.userId,
        email: result.email,
        message: 'Account created. Check your inbox for a verification link to activate your account.',
      },
      { status: 201 },
    );
  });
}
