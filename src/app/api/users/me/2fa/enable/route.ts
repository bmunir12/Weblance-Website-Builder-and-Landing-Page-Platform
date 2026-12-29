import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { enableTwoFactor } from '@/lib/services/auth-service';
import { twoFactorCodeSchema } from '@/lib/validation/auth';
import { metaOf, readBody } from '@/lib/api-helpers';

/** Confirms two-factor setup with a live code and returns one-time recovery codes. */
export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, twoFactorCodeSchema);
    const result = await enableTwoFactor(actor.user.id, input.code, metaOf(ctx));
    return jsonResponse({
      enabled: true,
      recoveryCodes: result.recoveryCodes,
      message: 'Two-factor authentication is now enabled. Save your recovery codes somewhere safe.',
    });
  });
}
