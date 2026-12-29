import { actorOf, metaOf, readBody } from '@/lib/api-helpers';
import { getSessionContextFromToken } from '@/lib/auth/context';
import { requireUserFromRequest } from '@/lib/auth/guards';
import { SESSION_COOKIE } from '@/lib/constants';
import { db } from '@/lib/db';
import { api, jsonResponse } from '@/lib/http';
import { createOrganization } from '@/lib/services/organization-service';
import { createOrganizationSchema } from '@/lib/validation/organization';

/** Lists organizations the current user belongs to. */
export async function GET(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    await requireUserFromRequest(ctx);
    const context = await getSessionContextFromToken(ctx.cookies[SESSION_COOKIE]);
    if (!context) return jsonResponse({ organizations: [] });
    return jsonResponse({ organizations: context.organizations, activeOrganizationId: context.activeOrganizationId });
  });
}

/**
 * Creates an organization with its first workspace and makes it the active
 * organization for this session. New organizations start on the Free plan.
 */
export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, createOrganizationSchema);
    const { organization, workspace } = await createOrganization(actorOf(actor.user), input, metaOf(ctx));

    await db.session.update({
      where: { id: actor.session.id },
      data: { activeOrganizationId: organization.id, activeWorkspaceId: workspace.id },
    });

    const context = await getSessionContextFromToken(ctx.cookies[SESSION_COOKIE]);
    return jsonResponse(
      {
        organization: { id: organization.id, name: organization.name, slug: organization.slug },
        workspace: { id: workspace.id, name: workspace.name, slug: workspace.slug },
        context,
      },
      { status: 201 },
    );
  });
}
