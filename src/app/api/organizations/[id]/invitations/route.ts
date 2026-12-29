import { actorOf, metaOf, readBody } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { createInvitation, listInvitations } from '@/lib/services/organization-service';
import { createInvitationSchema } from '@/lib/validation/organization';

type Params = { params: Promise<{ id: string }> };

/** Lists pending invitations for the organization. */
export async function GET(req: Request, routeCtx: Params): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const invitations = await listInvitations(actorOf(actor.user), id);
    return jsonResponse({ invitations });
  });
}

/** Creates an invitation and emails a secure acceptance link. */
export async function POST(req: Request, routeCtx: Params): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, createInvitationSchema);
    const invitation = await createInvitation(actorOf(actor.user), id, input, metaOf(ctx));
    return jsonResponse({ invitation, message: `Invitation sent to ${invitation.email}.` }, { status: 201 });
  });
}
