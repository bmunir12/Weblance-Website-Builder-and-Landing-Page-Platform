import type { Organization, OrganizationMember, OrgRole, Workspace, WorkspaceRole } from '@prisma/client';
import { db } from '../db';
import { Errors } from '../errors';
import { roleHasPermission, type Permission } from './permissions';

export interface OrgAccess {
  userId: string;
  organization: Organization;
  member: OrganizationMember;
  role: OrgRole;
}

export interface WorkspaceAccess {
  userId: string;
  organization: Organization;
  workspace: Workspace;
  orgMember: OrganizationMember;
  orgRole: OrgRole;
  /** Effective role in the workspace (org OWNER/ADMIN are implicit workspace ADMINs). */
  workspaceRole: WorkspaceRole;
}

/**
 * Verifies that the user is a member of the organization and that their role
 * grants `permission`.
 *
 * Non-members receive 404 (not 403) so that private organization ids cannot be
 * probed for existence. Members without the required permission receive 403.
 */
export async function requireOrgAccess(userId: string, organizationId: string, permission: Permission): Promise<OrgAccess> {
  const member = await db.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId } },
    include: { organization: true },
  });

  if (!member || member.organization.deletedAt) {
    throw Errors.notFound('Organization');
  }
  if (member.organization.status !== 'ACTIVE') {
    throw Errors.forbidden('This organization has been suspended. Contact support for help.');
  }
  if (!roleHasPermission(member.role, permission)) {
    throw Errors.forbidden();
  }

  const { organization, ...memberRow } = member;
  return { userId, organization, member: memberRow, role: member.role };
}

/**
 * Verifies access to a workspace-level resource.
 *  - organization OWNER / ADMIN have implicit ADMIN access to every workspace
 *  - other members need a WorkspaceMember row whose role grants the permission
 */
export async function requireWorkspaceAccess(userId: string, workspaceId: string, permission: Permission): Promise<WorkspaceAccess> {
  const workspace = await db.workspace.findUnique({
    where: { id: workspaceId },
    include: { organization: true },
  });
  if (!workspace || workspace.deletedAt || workspace.organization.deletedAt) {
    throw Errors.notFound('Workspace');
  }
  const { organization, ...workspaceRow } = workspace;

  const orgMember = await db.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId: organization.id, userId } },
  });
  if (!orgMember) {
    throw Errors.notFound('Workspace');
  }
  if (organization.status !== 'ACTIVE') {
    throw Errors.forbidden('This organization has been suspended. Contact support for help.');
  }

  if (orgMember.role === 'OWNER' || orgMember.role === 'ADMIN') {
    return {
      userId,
      organization,
      workspace: workspaceRow,
      orgMember,
      orgRole: orgMember.role,
      workspaceRole: 'ADMIN',
    };
  }

  const workspaceMember = await db.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
  });
  if (!workspaceMember || !roleHasPermission(workspaceMember.role, permission)) {
    throw Errors.forbidden();
  }

  return {
    userId,
    organization,
    workspace: workspaceRow,
    orgMember,
    orgRole: orgMember.role,
    workspaceRole: workspaceMember.role,
  };
}

/** Loads the user's membership without throwing (null when not a member). */
export async function getOrgMembership(userId: string, organizationId: string) {
  return db.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId } },
    include: { organization: true },
  });
}
