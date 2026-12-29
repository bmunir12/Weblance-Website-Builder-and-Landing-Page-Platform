import type { OrgRole, Session, User, WorkspaceRole } from '@prisma/client';
import { db } from '../db';
import { validateSessionToken } from './session';

export interface SessionUserView {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  isPlatformAdmin: boolean;
  theme: string;
  twoFactorEnabled: boolean;
  createdAt: string;
}

export interface OrgMembershipView {
  organizationId: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  role: OrgRole;
  status: string;
}

export interface WorkspaceView {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isDefault: boolean;
  /** Effective role of the current user in this workspace. */
  role: WorkspaceRole;
}

export interface SessionContext {
  sessionId: string;
  user: SessionUserView;
  organizations: OrgMembershipView[];
  activeOrganizationId: string | null;
  activeOrganization: OrgMembershipView | null;
  workspaces: WorkspaceView[];
  activeWorkspaceId: string | null;
  activeWorkspace: WorkspaceView | null;
  /** Org role of the user in the active organization. */
  role: OrgRole | null;
  /** Effective workspace role in the active workspace. */
  workspaceRole: WorkspaceRole | null;
  unreadNotifications: number;
}

export function toSessionUserView(user: User, twoFactorConfirmed: boolean): SessionUserView {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    emailVerified: user.emailVerifiedAt !== null,
    isPlatformAdmin: user.isPlatformAdmin,
    theme: user.theme,
    twoFactorEnabled: twoFactorConfirmed,
    createdAt: user.createdAt.toISOString(),
  };
}

/**
 * Resolves the tenant context for a session:
 *  - organizations the user is an active member of
 *  - the active organization (session selection, falling back to the oldest membership)
 *  - workspaces visible inside the active organization with effective roles
 * Never trusts client-provided ids: selections are re-validated against the DB.
 */
export async function resolveSessionContext(session: Session, user: User): Promise<SessionContext> {
  const [memberships, twoFactor, unreadNotifications] = await Promise.all([
    db.organizationMember.findMany({
      where: { userId: user.id, organization: { deletedAt: null, status: 'ACTIVE' } },
      include: { organization: true },
      orderBy: { joinedAt: 'asc' },
    }),
    db.twoFactorAuth.findUnique({ where: { userId: user.id }, select: { confirmedAt: true } }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);

  const organizations: OrgMembershipView[] = memberships.map((membership) => ({
    organizationId: membership.organizationId,
    name: membership.organization.name,
    slug: membership.organization.slug,
    logoUrl: membership.organization.logoUrl,
    role: membership.role,
    status: membership.organization.status,
  }));

  let activeOrganizationId: string | null =
    session.activeOrganizationId && organizations.some((org) => org.organizationId === session.activeOrganizationId)
      ? session.activeOrganizationId
      : (organizations[0]?.organizationId ?? null);

  const activeOrganization = organizations.find((org) => org.organizationId === activeOrganizationId) ?? null;
  if (!activeOrganization) activeOrganizationId = null;

  let workspaces: WorkspaceView[] = [];
  const role = activeOrganization?.role ?? null;

  if (activeOrganizationId && role) {
    if (role === 'OWNER' || role === 'ADMIN') {
      const rows = await db.workspace.findMany({
        where: { organizationId: activeOrganizationId, deletedAt: null },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        select: { id: true, name: true, slug: true, description: true, isDefault: true },
      });
      workspaces = rows.map((row) => ({ ...row, role: 'ADMIN' as WorkspaceRole }));
    } else {
      const rows = await db.workspaceMember.findMany({
        where: { userId: user.id, workspace: { organizationId: activeOrganizationId, deletedAt: null } },
        include: { workspace: true },
        orderBy: { workspace: { createdAt: 'asc' } },
      });
      workspaces = rows
        .map((row) => ({
          id: row.workspace.id,
          name: row.workspace.name,
          slug: row.workspace.slug,
          description: row.workspace.description,
          isDefault: row.workspace.isDefault,
          role: row.role,
        }))
        .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
    }
  }

  const activeWorkspace =
    workspaces.find((workspace) => workspace.id === session.activeWorkspaceId) ??
    workspaces.find((workspace) => workspace.isDefault) ??
    workspaces[0] ??
    null;

  return {
    sessionId: session.id,
    user: toSessionUserView(user, twoFactor?.confirmedAt != null),
    organizations,
    activeOrganizationId,
    activeOrganization,
    workspaces,
    activeWorkspaceId: activeWorkspace?.id ?? null,
    activeWorkspace,
    role,
    workspaceRole: activeWorkspace?.role ?? null,
    unreadNotifications,
  };
}

/** Validates a raw token and returns the full context, or null when not signed in. */
export async function getSessionContextFromToken(token: string | undefined | null): Promise<SessionContext | null> {
  const validated = await validateSessionToken(token);
  if (!validated) return null;
  return resolveSessionContext(validated.session, validated.user);
}
