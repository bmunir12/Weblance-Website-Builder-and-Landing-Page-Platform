import type { OrgRole, WorkspaceRole } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  isWorkspaceRole,
  permissionsForRole,
  roleHasPermission,
  workspaceRoleForOrgRole,
  type Permission,
} from '@/lib/tenancy/permissions';

const ALL = new Set<Permission>(PERMISSIONS);
const ORG_ROLES: OrgRole[] = ['OWNER', 'ADMIN', 'EDITOR', 'DESIGNER', 'MARKETER', 'VIEWER'];

describe('role permission matrix', () => {
  it('exposes the full permission list without duplicates', () => {
    expect(ALL.size).toBe(PERMISSIONS.length);
    for (const role of ORG_ROLES) {
      for (const permission of ROLE_PERMISSIONS[role]) {
        expect(ALL.has(permission)).toBe(true);
      }
    }
  });

  it('grants the owner every permission', () => {
    expect(ROLE_PERMISSIONS.OWNER.size).toBe(PERMISSIONS.length);
    for (const permission of PERMISSIONS) expect(roleHasPermission('OWNER', permission)).toBe(true);
  });

  it('reserves organization deletion and ownership transfer for the owner only', () => {
    for (const role of ORG_ROLES.filter((value) => value !== 'OWNER')) {
      expect(roleHasPermission(role, 'org:delete')).toBe(false);
      expect(roleHasPermission(role, 'org:transfer_ownership')).toBe(false);
    }
    // The administrator gets everything else the owner has.
    const adminMissing = PERMISSIONS.filter((permission) => !roleHasPermission('ADMIN', permission));
    expect(adminMissing.sort()).toEqual(['org:delete', 'org:transfer_ownership']);
  });

  it('gives viewers read-only access', () => {
    for (const permission of PERMISSIONS) {
      const readOnly = permission.endsWith(':read');
      expect(roleHasPermission('VIEWER', permission)).toBe(readOnly);
    }
  });

  it('keeps every other role additive on top of viewer permissions', () => {
    for (const role of ['ADMIN', 'EDITOR', 'DESIGNER', 'MARKETER'] as OrgRole[]) {
      for (const permission of ROLE_PERMISSIONS.VIEWER) {
        expect(roleHasPermission(role, permission)).toBe(true);
      }
    }
  });

  it('applies role-specific write permissions correctly', () => {
    // Marketer: campaigns, forms, leads, CMS, blog, experiments - but no website deletion or asset deletion.
    expect(roleHasPermission('MARKETER', 'form:manage')).toBe(true);
    expect(roleHasPermission('MARKETER', 'lead:manage')).toBe(true);
    expect(roleHasPermission('MARKETER', 'experiment:manage')).toBe(true);
    expect(roleHasPermission('MARKETER', 'website:publish')).toBe(true);
    expect(roleHasPermission('MARKETER', 'website:delete')).toBe(false);
    expect(roleHasPermission('MARKETER', 'asset:delete')).toBe(false);
    expect(roleHasPermission('MARKETER', 'template:manage')).toBe(false);
    expect(roleHasPermission('MARKETER', 'org:update')).toBe(false);

    // Designer: websites + brand assets + templates, but no publishing or forms.
    expect(roleHasPermission('DESIGNER', 'website:update')).toBe(true);
    expect(roleHasPermission('DESIGNER', 'asset:delete')).toBe(true);
    expect(roleHasPermission('DESIGNER', 'template:manage')).toBe(true);
    expect(roleHasPermission('DESIGNER', 'website:publish')).toBe(false);
    expect(roleHasPermission('DESIGNER', 'form:manage')).toBe(false);
    expect(roleHasPermission('DESIGNER', 'website:delete')).toBe(false);

    // Editor: creates, updates, publishes and deletes websites and content.
    expect(roleHasPermission('EDITOR', 'website:delete')).toBe(true);
    expect(roleHasPermission('EDITOR', 'website:publish')).toBe(true);
    expect(roleHasPermission('EDITOR', 'form:manage')).toBe(true);
    expect(roleHasPermission('EDITOR', 'ai:use')).toBe(true);
    expect(roleHasPermission('EDITOR', 'asset:delete')).toBe(false);
    expect(roleHasPermission('EDITOR', 'member:invite')).toBe(false);
    expect(roleHasPermission('EDITOR', 'org:update')).toBe(false);
    expect(roleHasPermission('EDITOR', 'billing:manage')).toBe(false);

    // Administrators manage people, workspaces, billing and settings.
    for (const permission of ['org:update', 'member:invite', 'member:update_role', 'member:remove', 'workspace:create', 'workspace:delete', 'billing:manage', 'integration:manage'] as Permission[]) {
      expect(roleHasPermission('ADMIN', permission)).toBe(true);
    }
  });

  it('treats workspace roles consistently with the shared matrix', () => {
    const workspaceRoles: WorkspaceRole[] = ['ADMIN', 'EDITOR', 'DESIGNER', 'MARKETER', 'VIEWER'];
    for (const role of workspaceRoles) {
      expect(roleHasPermission(role, 'website:read')).toBe(true);
      expect(roleHasPermission(role, 'org:delete')).toBe(false);
    }
    expect(roleHasPermission('ADMIN', 'workspace:update')).toBe(true);
    expect(roleHasPermission('VIEWER', 'workspace:update')).toBe(false);
    expect(roleHasPermission('EDITOR', 'website:update')).toBe(true);
  });

  it('maps organization roles to workspace roles without OWNER', () => {
    expect(workspaceRoleForOrgRole('OWNER')).toBe('ADMIN');
    for (const role of ['ADMIN', 'EDITOR', 'DESIGNER', 'MARKETER', 'VIEWER'] as OrgRole[]) {
      expect(workspaceRoleForOrgRole(role)).toBe(role);
    }
    expect(isWorkspaceRole('ADMIN')).toBe(true);
    expect(isWorkspaceRole('OWNER')).toBe(false);
    expect(isWorkspaceRole('SUPERUSER')).toBe(false);
  });

  it('returns a defensive copy from permissionsForRole', () => {
    const first = permissionsForRole('ADMIN');
    first.pop();
    expect(permissionsForRole('ADMIN')).toHaveLength(ROLE_PERMISSIONS.ADMIN.size);
    expect(permissionsForRole('VIEWER').sort()).toEqual(
      PERMISSIONS.filter((permission) => permission.endsWith(':read')).sort(),
    );
  });
});
