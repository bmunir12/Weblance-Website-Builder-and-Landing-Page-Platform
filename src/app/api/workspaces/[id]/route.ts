import { actorOf, metaOf, readBody } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import {
  deleteWorkspace,
  listWorkspaceMembers,
  updateWorkspace,
} from '@/lib/services/organization-service';
import { requireWorkspaceAccess } from '@/lib/tenancy/access';
import { permissionsForRole } from '@/lib/tenancy/permissions';
import { deleteWorkspaceSchema, updateWorkspaceSchema } from '@/lib/validation/organization';

type Params = { params: Promise<{ id: string }> };

/** Workspace details + members (requires workspace read access). */
export async function GET(req: Request, routeCtx: Params): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const access = await requireWorkspaceAccess(actor.user.id, id, 'workspace:read');
    const members = await listWorkspaceMembers(actorOf(actor.user), id);
    return jsonResponse({
      workspace: {
        id: access.workspace.id,
        organizationId: access.organization.id,
        organizationName: access.organization.name,
        name: access.workspace.name,
        slug: access.workspace.slug,
        description: access.workspace.description,
        isDefault: access.workspace.isDefault,
        createdAt: access.workspace.createdAt.toISOString(),
      },
      role: access.workspaceRole,
      orgRole: access.orgRole,
      permissions: permissionsForRole(access.workspaceRole),
      members,
    });
  });
}

export async function PATCH(req: Request, routeCtx: Params): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, updateWorkspaceSchema);
    const workspace = await updateWorkspace(actorOf(actor.user), id, input, metaOf(ctx));
    return jsonResponse({
      workspace: {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        description: workspace.description,
        isDefault: workspace.isDefault,
      },
    });
  });
}

export async function DELETE(req: Request, routeCtx: Params): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, deleteWorkspaceSchema);
    await deleteWorkspace(actorOf(actor.user), id, input.confirmation, metaOf(ctx));
    return jsonResponse({ deleted: true });
  });
}
