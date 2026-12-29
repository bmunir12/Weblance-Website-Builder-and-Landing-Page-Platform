import { actorOf } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { getOrganizationBillingOverview } from '@/lib/services/organization-service';
import { serializePlan } from '@/lib/plans';

/**
 * Read-only billing overview: current plan, subscription state, real usage
 * counters and the plan catalogue. Checkout is not available in this build.
 */
export async function GET(req: Request, routeCtx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const { billing, plans } = await getOrganizationBillingOverview(actorOf(actor.user), id);
    return jsonResponse({ billing, plans: plans.map(serializePlan) });
  });
}
