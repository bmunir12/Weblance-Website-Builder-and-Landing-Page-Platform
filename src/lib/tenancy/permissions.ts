import type { OrgRole, WorkspaceRole } from '@prisma/client';

export const PERMISSIONS = [
  'org:read',
  'org:update',
  'org:delete',
  'org:transfer_ownership',
  'member:read',
  'member:invite',
  'member:update_role',
  'member:remove',
  'workspace:read',
  'workspace:create',
  'workspace:update',
  'workspace:delete',
  'website:read',
  'website:create',
  'website:update',
  'website:delete',
  'website:publish',
  'asset:read',
  'asset:upload',
  'asset:update',
  'asset:delete',
  'form:read',
  'form:manage',
  'lead:read',
  'lead:manage',
  'cms:read',
  'cms:manage',
  'blog:read',
  'blog:manage',
  'analytics:read',
  'experiment:read',
  'experiment:manage',
  'billing:read',
  'billing:manage',
  'integration:read',
  'integration:manage',
  'ai:use',
  'activity:read',
  'template:read',
  'template:manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const VIEWER_PERMISSIONS: Permission[] = [
  'org:read',
  'member:read',
  'workspace:read',
  'website:read',
  'asset:read',
  'form:read',
  'lead:read',
  'cms:read',
  'blog:read',
  'analytics:read',
  'experiment:read',
  'billing:read',
  'integration:read',
  'activity:read',
  'template:read',
];

/**
 * Role -> permission matrix. This is the single source of truth used by every
 * server-side authorization check. Workspace roles reuse the same matrix
 * (ADMIN/EDITOR/DESIGNER/MARKETER/VIEWER exist in both enums).
 */
export const ROLE_PERMISSIONS: Record<OrgRole, ReadonlySet<Permission>> = {
  VIEWER: new Set<Permission>([...VIEWER_PERMISSIONS]),

  MARKETER: new Set<Permission>([
    ...VIEWER_PERMISSIONS,
    'website:create',
    'website:update',
    'website:publish',
    'asset:upload',
    'asset:update',
    'form:manage',
    'lead:manage',
    'cms:manage',
    'blog:manage',
    'experiment:manage',
    'integration:manage',
    'ai:use',
  ]),

  DESIGNER: new Set<Permission>([
    ...VIEWER_PERMISSIONS,
    'website:create',
    'website:update',
    'asset:upload',
    'asset:update',
    'asset:delete',
    'template:manage',
    'ai:use',
  ]),

  EDITOR: new Set<Permission>([
    ...VIEWER_PERMISSIONS,
    'website:create',
    'website:update',
    'website:delete',
    'website:publish',
    'asset:upload',
    'asset:update',
    'form:manage',
    'cms:manage',
    'blog:manage',
    'template:manage',
    'ai:use',
  ]),

  // Administrators can do everything inside the organization except delete it
  // or transfer ownership, which are reserved for the Owner.
  ADMIN: new Set<Permission>(PERMISSIONS.filter((permission) => permission !== 'org:delete' && permission !== 'org:transfer_ownership')),

  OWNER: new Set<Permission>(PERMISSIONS),
};

export function roleHasPermission(role: OrgRole | WorkspaceRole, permission: Permission): boolean {
  const permissions = ROLE_PERMISSIONS[role as OrgRole];
  return permissions ? permissions.has(permission) : false;
}

export function permissionsForRole(role: OrgRole | WorkspaceRole): Permission[] {
  return [...(ROLE_PERMISSIONS[role as OrgRole] ?? [])];
}

/** Workspace roles are the organization roles without OWNER. */
export function isWorkspaceRole(value: string): value is WorkspaceRole {
  return (['ADMIN', 'EDITOR', 'DESIGNER', 'MARKETER', 'VIEWER'] as string[]).includes(value);
}

/** Maps an organization role to the workspace role granted on invitation acceptance. */
export function workspaceRoleForOrgRole(role: OrgRole): WorkspaceRole {
  if (role === 'OWNER') return 'ADMIN';
  return role as WorkspaceRole;
}
