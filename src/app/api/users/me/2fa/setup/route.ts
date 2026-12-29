import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { startTwoFactorSetup } from '@/lib/services/auth-service';

/** Generates a new TOTP secret and QR code. Not active until confirmed via /enable. */
export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const result = await startTwoFactorSetup(actor.user.id);
    return jsonResponse(result);
  });
}
