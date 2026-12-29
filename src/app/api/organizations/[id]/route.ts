import { actorOf, metaOf, readBody } from '@/lib/api-helpers';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { db } from '@/lib/db';
import { api, jsonResponse } from '@/lib/http';
import { deleteOrganization, updateOrganization } from '@/lib/services/organization-service';
import { requireOrgAccess } from '@/lib/tenancy/access';
import { permissionsForRole } from '@/lib/tenancy/permissions';
import { deleteOrganizationSchema, updateOrganizationSchema } from '@/lib/validation/organization';

type Params = { params: Promise<{ id: string }> };

/** Organization details for members. Non-members receive 404. */
export async function GET(req: Request, routeCtx: Params): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const access = await requireOrgAccess(actor.user.id, id, 'org:read');
    const [memberCount, workspaceCount, websiteCount] = await Promise.all([
      db.organizationMember.count({ where: { organizationId: id } }),
      db.workspace.count({ where: { organizationId: id, deletedAt: null } }),
      db.website.count({ where: { organizationId: id, deletedAt: null } }),
    ]);
    return jsonResponse({
      organization: {
        id: access.organization.id,
        name: access.organization.name,
        slug: access.organization.slug,
        logoUrl: access.organization.logoUrl,
        status: access.organization.status,
        createdAt: access.organization.createdAt.toISOString(),
        ownerId: access.organization.ownerId,
      },
      role: access.role,
      permissions: permissionsForRole(access.role),
      counts: { members: memberCount, workspaces: workspaceCount, websites: websiteCount },
    });
  });
}

export async function PATCH(req: Request, routeCtx: Params): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, updateOrganizationSchema);
    const organization = await updateOrganization(actorOf(actor.user), id, input, metaOf(ctx));
    return jsonResponse({
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        logoUrl: organization.logoUrl,
        status: organization.status,
      },
    });
  });
}

export async function DELETE(req: Request, routeCtx: Params): Promise<Response> {
  const { id } = await routeCtx.params;
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, deleteOrganizationSchema);
    await deleteOrganization(actorOf(actor.user), id, input.confirmation, metaOf(ctx));
    return jsonResponse({ deleted: true });
  });
}
