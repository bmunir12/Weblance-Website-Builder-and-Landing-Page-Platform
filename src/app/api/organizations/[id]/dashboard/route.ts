import { searchParamsOf } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { Errors } from '@/lib/errors';
import { api, jsonResponse } from '@/lib/http';
import { getDashboardData } from '@/lib/services/dashboard-service';
import { requireWorkspaceAccess } from '@/lib/tenancy/access';

/** Real dashboard metrics computed from persisted records for the organization/workspace. */
export async function GET(req: Request, routeCtx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const params = searchParamsOf(req);
    const workspaceId = params.get('workspaceId');

    if (workspaceId) {
      const access = await requireWorkspaceAccess(actor.user.id, workspaceId, 'workspace:read');
      if (access.organization.id !== id) {
        throw Errors.notFound('Workspace');
      }
    }

    const data = await getDashboardData(actor.user.id, id, workspaceId, 30);
    return jsonResponse(data);
  });
}
