import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { disableTwoFactor } from '@/lib/services/auth-service';
import { twoFactorDisableSchema } from '@/lib/validation/auth';
import { metaOf, readBody } from '@/lib/api-helpers';

/** Disables two-factor authentication after re-verifying password + current code. */
export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, twoFactorDisableSchema);
    await disableTwoFactor(actor.user.id, input, metaOf(ctx));
    return jsonResponse({ enabled: false, message: 'Two-factor authentication has been disabled.' });
  });
}
