import { searchParamsOf } from '@/lib/api-helpers';
import { requirePlatformAdmin, requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse, parseWithSchema } from '@/lib/http';
import { listAdminAuditLogs } from '@/lib/services/admin-service';
import { paginationSchema, searchQuerySchema } from '@/lib/validation/common';

const querySchema = paginationSchema.extend({
  query: searchQuerySchema,
  action: searchQuerySchema,
});

/** Platform-wide audit log (all organizations + account-level events). */
export async function GET(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    await requirePlatformAdmin(actor);
    const params = searchParamsOf(req);
    const query = parseWithSchema(querySchema, {
      page: params.get('page') ?? undefined,
      limit: params.get('limit') ?? undefined,
      query: params.get('query') ?? undefined,
      action: params.get('action') ?? undefined,
    });
    return jsonResponse(await listAdminAuditLogs({ ...query, action: query.action || undefined }));
  });
}
