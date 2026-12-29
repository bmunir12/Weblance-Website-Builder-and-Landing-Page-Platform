import { api, jsonResponse } from '@/lib/http';
import { previewInvitation } from '@/lib/services/organization-service';

/** Public preview of an invitation (organization, inviter, role, invited email). */
export async function GET(req: Request, routeCtx: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await routeCtx.params;
  return api(req, async () => {
    const invitation = await previewInvitation(token);
    return jsonResponse({ invitation });
  });
}
