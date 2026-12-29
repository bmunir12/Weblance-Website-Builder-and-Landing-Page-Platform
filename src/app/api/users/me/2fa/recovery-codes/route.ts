import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { regenerateRecoveryCodes } from '@/lib/services/auth-service';
import { twoFactorDisableSchema } from '@/lib/validation/auth';
import { metaOf, readBody } from '@/lib/api-helpers';

/** Generates a fresh set of recovery codes (invalidates the old ones). */
export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, twoFactorDisableSchema);
    const result = await regenerateRecoveryCodes(actor.user.id, input, metaOf(ctx));
    return jsonResponse({
      recoveryCodes: result.recoveryCodes,
      message: 'New recovery codes generated. Your previous codes no longer work.',
    });
  });
}
