import { actorOf, metaOf, readBody } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { transferOwnership } from '@/lib/services/organization-service';
import { transferOwnershipSchema } from '@/lib/validation/organization';

/** Transfers organization ownership to another member (owner only). */
export async function POST(req: Request, routeCtx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, transferOwnershipSchema);
    const result = await transferOwnership(actorOf(actor.user), id, input.userId, metaOf(ctx));
    return jsonResponse({
      transferred: true,
      newOwnerId: result.newOwnerId,
      message: 'Ownership transferred. You are now an administrator of this organization.',
    });
  });
}
