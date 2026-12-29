import { actorOf, metaOf, readBody } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { createWorkspace, listOrganizationWorkspaces } from '@/lib/services/organization-service';
import { createWorkspaceSchema } from '@/lib/validation/organization';

type Params = { params: Promise<{ id: string }> };

/** Lists workspaces visible to the current member. */
export async function GET(req: Request, routeCtx: Params): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const workspaces = await listOrganizationWorkspaces(actorOf(actor.user), id);
    return jsonResponse({ workspaces });
  });
}

/** Creates a workspace (subject to the plan's workspace limit). */
export async function POST(req: Request, routeCtx: Params): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, createWorkspaceSchema);
    const workspace = await createWorkspace(actorOf(actor.user), id, input, metaOf(ctx));
    return jsonResponse(
      {
        workspace: {
          id: workspace.id,
          name: workspace.name,
          slug: workspace.slug,
          description: workspace.description,
          isDefault: workspace.isDefault,
          createdAt: workspace.createdAt.toISOString(),
        },
      },
      { status: 201 },
    );
  });
}
