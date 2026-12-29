import { api, jsonResponse } from '@/lib/http';
import { resetPassword } from '@/lib/services/auth-service';
import { resetPasswordSchema } from '@/lib/validation/auth';
import { metaOf, readBody } from '@/lib/api-helpers';

export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const input = await readBody(req, resetPasswordSchema);
    const result = await resetPassword(input.token, input.password, metaOf(ctx));
    return jsonResponse({
      email: result.email,
      message: 'Your password has been reset. Sign in with your new password.',
    });
  });
}
