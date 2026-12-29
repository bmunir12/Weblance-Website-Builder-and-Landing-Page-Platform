import { requirePlatformAdmin, requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { getAdminOverview } from '@/lib/services/admin-service';

/** Platform-wide metrics for administrators, computed from persisted records. */
export async function GET(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    await requirePlatformAdmin(actor);
    const overview = await getAdminOverview();
    return jsonResponse({ overview });
  });
}
