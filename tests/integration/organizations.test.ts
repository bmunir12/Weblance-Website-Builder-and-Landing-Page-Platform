import { beforeEach, describe, expect, it } from 'vitest';
import { GET as getSession } from '@/app/api/auth/session/route';
import { POST as switchContextRoute } from '@/app/api/context/switch/route';
import { GET as activityRoute } from '@/app/api/organizations/[id]/activity/route';
import { GET as billingRoute } from '@/app/api/organizations/[id]/billing/route';
import { GET as dashboardRoute } from '@/app/api/organizations/[id]/dashboard/route';
import { GET as listInvitationsRoute, POST as createInvitationRoute } from '@/app/api/organizations/[id]/invitations/route';
import { DELETE as cancelInvitationRoute } from '@/app/api/organizations/[id]/invitations/[invitationId]/route';
import { POST as leaveOrgRoute } from '@/app/api/organizations/[id]/leave/route';
import { GET as listMembersRoute } from '@/app/api/organizations/[id]/members/route';
import { DELETE as removeMemberRoute, PATCH as patchMemberRoute } from '@/app/api/organizations/[id]/members/[memberId]/route';
import { DELETE as deleteOrgRoute, GET as getOrgRoute, PATCH as patchOrgRoute } from '@/app/api/organizations/[id]/route';
import { POST as transferOwnershipRoute } from '@/app/api/organizations/[id]/transfer-ownership/route';
import { GET as listWorkspacesRoute, POST as createWorkspaceRoute } from '@/app/api/organizations/[id]/workspaces/route';
import { GET as listOrgsRoute, POST as createOrgRoute } from '@/app/api/organizations/route';
import { POST as acceptInvitationRoute } from '@/app/api/invitations/[token]/accept/route';
import { GET as previewInvitationRoute } from '@/app/api/invitations/[token]/route';
import { DELETE as deleteWorkspaceRoute, GET as getWorkspaceRoute, PATCH as patchWorkspaceRoute } from '@/app/api/workspaces/[id]/route';
import { GET as listWorkspaceMembersRoute, POST as addWorkspaceMemberRoute } from '@/app/api/workspaces/[id]/members/route';
import { DELETE as removeWorkspaceMemberRoute, PATCH as patchWorkspaceMemberRoute } from '@/app/api/workspaces/[id]/members/[memberId]/route';
import { db, resetDatabase } from '@tests/helpers/db';
import { addOrgMember, actorFor, createOrgFor, createTestUser, DEFAULT_PASSWORD, sessionFor, uniqueEmail, TEST_META } from '@tests/helpers/factories';
import { callRoute } from '@tests/helpers/http';
import { createWorkspace } from '@/lib/services/organization-service';

beforeEach(async () => {
  await resetDatabase();
});

/** Owner + org with a default workspace and an active session cookie. */
async function setupOrg(name = 'Acme Inc', workspaceName = 'Marketing') {
  const owner = await createTestUser({ email: uniqueEmail('owner'), name: 'Owner Person' });
  const session = await sessionFor(owner);
  const org = await createOrgFor(owner, name, workspaceName);
  return { owner, cookie: session.cookie, session, org };
}

/** Moves an organization's subscription onto another seeded plan. */
async function upgradePlan(organizationId: string, planSlug: string): Promise<void> {
  const plan = await db.plan.findUniqueOrThrow({ where: { slug: planSlug } });
  await db.subscription.update({ where: { organizationId }, data: { planId: plan.id } });
}

describe('organization creation', () => {
  it('creates the organization, first workspace, FREE subscription and makes it the active context', async () => {
    const user = await createTestUser({ email: uniqueEmail('founder'), name: 'Founder' });
    const session = await sessionFor(user);

    const res = await callRoute(createOrgRoute, '/api/organizations', {
      method: 'POST',
      cookie: session.cookie,
      body: { name: '  Northwind Labs  ', workspaceName: 'Marketing' },
    });

    expect(res.status).toBe(201);
    expect(res.body.organization).toMatchObject({ name: 'Northwind Labs', slug: 'northwind-labs' });
    expect(res.body.workspace).toMatchObject({ name: 'Marketing', slug: 'marketing' });
    expect(res.body.context.activeOrganizationId).toBe(res.body.organization.id);
    expect(res.body.context.activeWorkspaceId).toBe(res.body.workspace.id);
    expect(res.body.context.role).toBe('OWNER');
    expect(res.body.context.workspaceRole).toBe('ADMIN');
    expect(res.body.context.organizations).toEqual([
      expect.objectContaining({ organizationId: res.body.organization.id, name: 'Northwind Labs', role: 'OWNER' }),
    ]);

    const stored = await db.organization.findUniqueOrThrow({
      where: { id: res.body.organization.id },
      include: {
        members: true,
        workspaces: { include: { members: true } },
        subscription: { include: { plan: true } },
      },
    });
    expect(stored.ownerId).toBe(user.id);
    expect(stored.members).toHaveLength(1);
    expect(stored.members[0]).toMatchObject({ userId: user.id, role: 'OWNER' });
    expect(stored.workspaces).toHaveLength(1);
    expect(stored.workspaces[0]).toMatchObject({ name: 'Marketing', slug: 'marketing', isDefault: true });
    expect(stored.workspaces[0]!.members).toEqual([expect.objectContaining({ userId: user.id, role: 'ADMIN' })]);
    expect(stored.subscription?.plan.slug).toBe('free');
    expect(stored.subscription?.status).toBe('ACTIVE');

    // Real audit trail for both creation events.
    const audits = await db.auditLog.findMany({ where: { organizationId: stored.id }, orderBy: { createdAt: 'asc' } });
    expect(audits.map((row) => row.action)).toEqual(['organization.created', 'workspace.created']);
    expect(audits[0]).toMatchObject({ actorId: user.id, actorEmail: user.email, targetType: 'organization', targetId: stored.id });

    // The session now reports the new organization as active.
    const ctx = await callRoute(getSession, '/api/auth/session', { cookie: session.cookie });
    expect(ctx.body.context.activeOrganizationId).toBe(stored.id);
    expect(ctx.body.context.activeWorkspaceId).toBe(stored.workspaces[0]!.id);

    const listed = await callRoute(listOrgsRoute, '/api/organizations', { cookie: session.cookie });
    expect(listed.status).toBe(200);
    expect(listed.body.activeOrganizationId).toBe(stored.id);
    expect(listed.body.organizations).toHaveLength(1);
  });

  it('generates unique slugs for organizations with the same name and switches context for repeat founders', async () => {
    const first = await setupOrg('Northwind Labs');
    const otherUser = await createTestUser({ email: uniqueEmail('second'), name: 'Second Founder' });

    const second = await callRoute(createOrgRoute, '/api/organizations', {
      method: 'POST',
      cookie: (await sessionFor(otherUser)).cookie,
      body: { name: 'Northwind Labs' },
    });
    expect(second.status).toBe(201);
    expect(second.body.organization.slug).toBe('northwind-labs-2');
    // Default workspace name when omitted.
    expect(second.body.workspace).toMatchObject({ name: 'Default', slug: 'default' });

    // The original owner creates a second organization: its slug gets the next free suffix.
    const third = await callRoute(createOrgRoute, '/api/organizations', {
      method: 'POST',
      cookie: first.cookie,
      body: { name: 'Northwind Labs', workspaceName: 'Client Work' },
    });
    expect(third.status).toBe(201);
    expect(third.body.organization.slug).toBe('northwind-labs-3');
    expect(third.body.context.organizations).toHaveLength(2);
    expect(third.body.context.activeOrganizationId).toBe(third.body.organization.id);

    // Names without ASCII letters fall back to the generic "org" slug instead of an empty one.
    const symbolOrg = await callRoute(createOrgRoute, '/api/organizations', {
      method: 'POST',
      cookie: first.cookie,
      body: { name: '!!!' },
    });
    expect(symbolOrg.status).toBe(201);
    expect(symbolOrg.body.organization.slug).toBe('org');

    const list = await callRoute(listOrgsRoute, '/api/organizations', { cookie: first.cookie });
    expect(list.body.organizations).toHaveLength(3);
  });

  it('validates input, requires authentication and blocks cross-origin writes', async () => {
    const anon = await callRoute(createOrgRoute, '/api/organizations', { method: 'POST', body: { name: 'Anon Org' } });
    expect(anon.status).toBe(401);
    expect(anon.body.error.code).toBe('UNAUTHORIZED');

    const user = await createTestUser({ email: uniqueEmail('validation') });
    const cookie = (await sessionFor(user)).cookie;

    const short = await callRoute(createOrgRoute, '/api/organizations', { method: 'POST', cookie, body: { name: 'A' } });
    expect(short.status).toBe(422);
    expect(short.body.error.code).toBe('VALIDATION_ERROR');
    expect(short.body.error.details.some((detail: { path: string }) => detail.path === 'name')).toBe(true);

    const badJson = await callRoute(createOrgRoute, '/api/organizations', { method: 'POST', cookie, rawBody: '{not json' });
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe('INVALID_JSON');

    const evil = await callRoute(createOrgRoute, '/api/organizations', {
      method: 'POST',
      cookie,
      headers: { origin: 'https://evil.example' },
      body: { name: 'Evil Org' },
    });
    expect(evil.status).toBe(403);
    expect(evil.body.error.message).toContain('Cross-origin');

    const sameOrigin = await callRoute(createOrgRoute, '/api/organizations', {
      method: 'POST',
      cookie,
      headers: { origin: 'http://localhost:3000' },
      body: { name: 'Same Origin Org' },
    });
    expect(sameOrigin.status).toBe(201);

    expect(await db.organization.count({ where: { name: 'Evil Org' } })).toBe(0);
    expect(await db.organization.count({ where: { deletedAt: null } })).toBe(1);

    const anonList = await callRoute(listOrgsRoute, '/api/organizations');
    expect(anonList.status).toBe(401);
  });
});

describe('organization details, updates and deletion', () => {
  it('returns details with role, permissions and live counts for members only', async () => {
    const { owner, cookie, org } = await setupOrg('Acme Inc');
    const viewer = await createTestUser({ email: uniqueEmail('viewer') });
    const viewerSession = await sessionFor(viewer);
    const viewerMembership = await addOrgMember(org.organizationId, viewer, 'VIEWER', { id: org.workspaceId, role: 'VIEWER' });

    const asOwner = await callRoute(getOrgRoute, `/api/organizations/${org.organizationId}`, { cookie });
    expect(asOwner.status).toBe(200);
    expect(asOwner.body.organization).toMatchObject({
      id: org.organizationId,
      name: 'Acme Inc',
      slug: 'acme-inc',
      ownerId: owner.id,
      status: 'ACTIVE',
    });
    expect(asOwner.body.role).toBe('OWNER');
    expect(asOwner.body.permissions).toContain('org:delete');
    expect(asOwner.body.permissions).toContain('org:transfer_ownership');
    expect(asOwner.body.counts).toEqual({ members: 2, workspaces: 1, websites: 0 });

    const asViewer = await callRoute(getOrgRoute, `/api/organizations/${org.organizationId}`, { cookie: viewerSession.cookie });
    expect(asViewer.status).toBe(200);
    expect(asViewer.body.role).toBe('VIEWER');
    expect(asViewer.body.permissions).toContain('org:read');
    expect(asViewer.body.permissions).not.toContain('org:update');
    expect(asViewer.body.permissions).not.toContain('member:invite');

    const anon = await callRoute(getOrgRoute, `/api/organizations/${org.organizationId}`);
    expect(anon.status).toBe(401);

    const missing = await callRoute(getOrgRoute, '/api/organizations/does-not-exist', { cookie });
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
    expect(viewerMembership.memberId).toBeTruthy();
  });

  it('lets owners and administrators rename the organization and change its slug, enforcing role and uniqueness rules', async () => {
    const { cookie, org } = await setupOrg('Acme Inc');
    const admin = await createTestUser({ email: uniqueEmail('admin') });
    const adminCookie = (await sessionFor(admin)).cookie;
    const editor = await createTestUser({ email: uniqueEmail('editor') });
    const editorCookie = (await sessionFor(editor)).cookie;
    const viewer = await createTestUser({ email: uniqueEmail('viewer') });
    const viewerCookie = (await sessionFor(viewer)).cookie;
    await addOrgMember(org.organizationId, admin, 'ADMIN');
    await addOrgMember(org.organizationId, editor, 'EDITOR');
    await addOrgMember(org.organizationId, viewer, 'VIEWER');

    // Someone else's organization slug is already taken.
    const taken = await setupOrg('Taken Name', 'Main');
    expect(taken.org.organizationId).toBeTruthy();

    const asOwner = await callRoute(patchOrgRoute, `/api/organizations/${org.organizationId}`, {
      method: 'PATCH',
      cookie,
      body: { name: 'Acme Corporation', slug: 'acme-corp' },
    });
    expect(asOwner.status).toBe(200);
    expect(asOwner.body.organization).toMatchObject({ name: 'Acme Corporation', slug: 'acme-corp' });

    const stored = await db.organization.findUniqueOrThrow({ where: { id: org.organizationId } });
    expect(stored.name).toBe('Acme Corporation');
    expect(stored.slug).toBe('acme-corp');

    const audit = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'organization.updated' } });
    expect(audit.metadata).toEqual({ fields: ['name', 'slug'] });
    expect(audit.actorId).toBeTruthy();

    // Administrators may update; editors and viewers may not.
    const asAdmin = await callRoute(patchOrgRoute, `/api/organizations/${org.organizationId}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { name: 'Acme Corp' },
    });
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.body.organization.name).toBe('Acme Corp');

    const asEditor = await callRoute(patchOrgRoute, `/api/organizations/${org.organizationId}`, {
      method: 'PATCH',
      cookie: editorCookie,
      body: { name: 'Editor Rename' },
    });
    expect(asEditor.status).toBe(403);
    expect(asEditor.body.error.code).toBe('FORBIDDEN');

    const asViewer = await callRoute(patchOrgRoute, `/api/organizations/${org.organizationId}`, {
      method: 'PATCH',
      cookie: viewerCookie,
      body: { name: 'Viewer Rename' },
    });
    expect(asViewer.status).toBe(403);

    expect((await db.organization.findUniqueOrThrow({ where: { id: org.organizationId } })).name).toBe('Acme Corp');

    // Validation: empty body, invalid slug, conflicting slug.
    expect((await callRoute(patchOrgRoute, `/api/organizations/${org.organizationId}`, { method: 'PATCH', cookie, body: {} })).status).toBe(422);
    expect(
      (await callRoute(patchOrgRoute, `/api/organizations/${org.organizationId}`, { method: 'PATCH', cookie, body: { slug: 'Not A Slug' } })).status,
    ).toBe(422);

    const conflict = await callRoute(patchOrgRoute, `/api/organizations/${org.organizationId}`, {
      method: 'PATCH',
      cookie,
      body: { slug: 'taken-name' },
    });
    expect(conflict.status).toBe(422);
    expect(conflict.body.error.details).toEqual([{ path: 'slug', message: 'That URL slug is already taken. Choose another one.' }]);

    // Re-submitting the same values is a harmless no-op.
    const noop = await callRoute(patchOrgRoute, `/api/organizations/${org.organizationId}`, {
      method: 'PATCH',
      cookie,
      body: { name: 'Acme Corp', slug: 'acme-corp' },
    });
    expect(noop.status).toBe(200);
    expect(await db.auditLog.count({ where: { organizationId: org.organizationId, action: 'organization.updated' } })).toBe(2);
  });

  it('restricts deletion to the owner with an exact typed-name confirmation and hides the organization afterwards', async () => {
    const { cookie, org } = await setupOrg('Acme Inc');
    const admin = await createTestUser({ email: uniqueEmail('admin') });
    const adminCookie = (await sessionFor(admin)).cookie;
    await addOrgMember(org.organizationId, admin, 'ADMIN');

    const asAdmin = await callRoute(deleteOrgRoute, `/api/organizations/${org.organizationId}`, {
      method: 'DELETE',
      cookie: adminCookie,
      body: { confirmation: 'Acme Inc' },
    });
    expect(asAdmin.status).toBe(403);

    const wrong = await callRoute(deleteOrgRoute, `/api/organizations/${org.organizationId}`, {
      method: 'DELETE',
      cookie,
      body: { confirmation: 'Wrong Name' },
    });
    expect(wrong.status).toBe(422);
    expect(wrong.body.error.details[0].path).toBe('confirmation');
    expect((await db.organization.findUniqueOrThrow({ where: { id: org.organizationId } })).deletedAt).toBeNull();

    const empty = await callRoute(deleteOrgRoute, `/api/organizations/${org.organizationId}`, {
      method: 'DELETE',
      cookie,
      body: { confirmation: '   ' },
    });
    expect(empty.status).toBe(422);

    const deleted = await callRoute(deleteOrgRoute, `/api/organizations/${org.organizationId}`, {
      method: 'DELETE',
      cookie,
      body: { confirmation: 'acme inc' }, // case-insensitive match
    });
    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ deleted: true });

    const stored = await db.organization.findUniqueOrThrow({ where: { id: org.organizationId } });
    expect(stored.deletedAt).not.toBeNull();
    expect(await db.auditLog.count({ where: { organizationId: org.organizationId, action: 'organization.deleted' } })).toBe(1);

    // Soft-deleted organizations vanish for every member and from the session context.
    for (const sessionCookieValue of [cookie, adminCookie]) {
      expect((await callRoute(getOrgRoute, `/api/organizations/${org.organizationId}`, { cookie: sessionCookieValue })).status).toBe(404);
      const ctx = await callRoute(getSession, '/api/auth/session', { cookie: sessionCookieValue });
      expect(ctx.body.context.organizations).toEqual([]);
      expect(ctx.body.context.activeOrganizationId).toBeNull();
    }
    expect((await callRoute(deleteOrgRoute, `/api/organizations/${org.organizationId}`, { method: 'DELETE', cookie, body: { confirmation: 'Acme Inc' } })).status).toBe(404);
  });
});

describe('members and role management', () => {
  it('lists members with public fields only and lets admins change non-admin roles', async () => {
    const { owner, cookie, org } = await setupOrg('Acme Inc');
    const admin = await createTestUser({ email: uniqueEmail('admin'), name: 'Ada Admin' });
    const editor = await createTestUser({ email: uniqueEmail('editor'), name: 'Ed Editor' });
    const viewer = await createTestUser({ email: uniqueEmail('viewer'), name: 'Vic Viewer' });
    const memberships = {
      admin: await addOrgMember(org.organizationId, admin, 'ADMIN'),
      editor: await addOrgMember(org.organizationId, editor, 'EDITOR', { id: org.workspaceId, role: 'EDITOR' }),
      viewer: await addOrgMember(org.organizationId, viewer, 'VIEWER'),
    };
    const viewerCookie = (await sessionFor(viewer)).cookie;

    const listed = await callRoute(listMembersRoute, `/api/organizations/${org.organizationId}/members`, { cookie: viewerCookie });
    expect(listed.status).toBe(200);
    expect(listed.body.members).toHaveLength(4);
    const roles = Object.fromEntries(listed.body.members.map((member: any) => [member.user.email, member.role]));
    expect(roles).toEqual({ [owner.email]: 'OWNER', [admin.email]: 'ADMIN', [editor.email]: 'EDITOR', [viewer.email]: 'VIEWER' });
    const sample = listed.body.members[0];
    expect(sample).toHaveProperty('joinedAt');
    expect(sample.user).toHaveProperty('twoFactorEnabled', false);
    expect(JSON.stringify(listed.body)).not.toContain('passwordHash');
    expect(JSON.stringify(listed.body)).not.toContain(DEFAULT_PASSWORD);

    // Editors and viewers cannot manage roles at all.
    const editorCookie = (await sessionFor(editor)).cookie;
    const editorAttempt = await callRoute(patchMemberRoute, `/api/organizations/${org.organizationId}/members/${memberships.viewer.memberId}`, {
      method: 'PATCH',
      cookie: editorCookie,
      body: { role: 'MARKETER' },
    });
    expect(editorAttempt.status).toBe(403);
    expect(editorAttempt.body.error.code).toBe('FORBIDDEN');
    const viewerAttempt = await callRoute(patchMemberRoute, `/api/organizations/${org.organizationId}/members/${memberships.editor.memberId}`, {
      method: 'PATCH',
      cookie: viewerCookie,
      body: { role: 'MARKETER' },
    });
    expect(viewerAttempt.status).toBe(403);

    // Owner promotes the editor to administrator.
    const promote = await callRoute(patchMemberRoute, `/api/organizations/${org.organizationId}/members/${memberships.editor.memberId}`, {
      method: 'PATCH',
      cookie,
      body: { role: 'ADMIN' },
    });
    expect(promote.status).toBe(200);
    expect(promote.body).toEqual({ member: { id: memberships.editor.memberId, role: 'ADMIN' }, message: 'Member role updated.' });
    expect((await db.organizationMember.findUniqueOrThrow({ where: { id: memberships.editor.memberId } })).role).toBe('ADMIN');

    const audit = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'member.role_changed' } });
    expect(audit.metadata).toEqual({ from: 'EDITOR', to: 'ADMIN' });
    expect(audit.targetId).toBe(editor.id);
    const notification = await db.notification.findFirst({ where: { userId: editor.id, type: 'team.role_changed' } });
    expect(notification?.title).toContain('Administrator');
    expect(notification?.body).toContain('Editor to Administrator');

    // Administrator demotes an editor (allowed) but cannot touch administrators.
    const adminCookie = (await sessionFor(admin)).cookie;
    const demoteEditor = await callRoute(patchMemberRoute, `/api/organizations/${org.organizationId}/members/${memberships.editor.memberId}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { role: 'EDITOR' },
    });
    expect(demoteEditor.status).toBe(403); // target is now an ADMIN

    const demoteViewer = await callRoute(patchMemberRoute, `/api/organizations/${org.organizationId}/members/${memberships.viewer.memberId}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { role: 'MARKETER' },
    });
    expect(demoteViewer.status).toBe(200);
    expect(demoteViewer.body.member.role).toBe('MARKETER');

    const promoteToAdmin = await callRoute(patchMemberRoute, `/api/organizations/${org.organizationId}/members/${memberships.viewer.memberId}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { role: 'ADMIN' },
    });
    expect(promoteToAdmin.status).toBe(403);
    expect(promoteToAdmin.body.error.message).toContain('Only the organization owner');

    // The owner's role cannot be changed through this endpoint.
    const ownerMembership = await db.organizationMember.findUniqueOrThrow({
      where: { organizationId_userId: { organizationId: org.organizationId, userId: owner.id } },
    });
    const changeOwner = await callRoute(patchMemberRoute, `/api/organizations/${org.organizationId}/members/${ownerMembership.id}`, {
      method: 'PATCH',
      cookie,
      body: { role: 'ADMIN' },
    });
    expect(changeOwner.status).toBe(403);
    expect(changeOwner.body.error.message).toContain('transferring ownership');

    // Administrators cannot change their own role.
    const adminMembership = memberships.admin;
    const selfChange = await callRoute(patchMemberRoute, `/api/organizations/${org.organizationId}/members/${adminMembership.memberId}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { role: 'VIEWER' },
    });
    expect(selfChange.status).toBe(400);
    expect(selfChange.body.error.code).toBe('SELF_ROLE_CHANGE');

    // OWNER can never be assigned through the role endpoint.
    const ownerAssignment = await callRoute(patchMemberRoute, `/api/organizations/${org.organizationId}/members/${memberships.viewer.memberId}`, {
      method: 'PATCH',
      cookie,
      body: { role: 'OWNER' },
    });
    expect(ownerAssignment.status).toBe(422);
    expect(ownerAssignment.body.error.details[0].path).toBe('role');

    // The promoted editor, now an administrator, still cannot touch other administrators.
    const asPromotedAdmin = await callRoute(patchMemberRoute, `/api/organizations/${org.organizationId}/members/${adminMembership.memberId}`, {
      method: 'PATCH',
      cookie: editorCookie,
      body: { role: 'VIEWER' },
    });
    expect(asPromotedAdmin.status).toBe(403);

    // A member id from another organization is not found in this one.
    const outsider = await setupOrg('Other Org');
    const otherOwnerMembership = await db.organizationMember.findUniqueOrThrow({
      where: { organizationId_userId: { organizationId: outsider.org.organizationId, userId: outsider.owner.id } },
    });
    const crossOrgMember = await callRoute(patchMemberRoute, `/api/organizations/${org.organizationId}/members/${otherOwnerMembership.id}`, {
      method: 'PATCH',
      cookie,
      body: { role: 'VIEWER' },
    });
    expect(crossOrgMember.status).toBe(404);
  });

  it('removes members along with their workspace access and revokes visibility immediately', async () => {
    const { owner, cookie, org } = await setupOrg('Acme Inc');
    const admin = await createTestUser({ email: uniqueEmail('admin') });
    const adminCookie = (await sessionFor(admin)).cookie;
    const adminMembership = await addOrgMember(org.organizationId, admin, 'ADMIN');
    const editor = await createTestUser({ email: uniqueEmail('editor') });
    const editorCookie = (await sessionFor(editor)).cookie;
    const editorMembership = await addOrgMember(org.organizationId, editor, 'EDITOR', { id: org.workspaceId, role: 'EDITOR' });
    const secondEditor = await createTestUser({ email: uniqueEmail('editor2') });
    const secondMembership = await addOrgMember(org.organizationId, secondEditor, 'EDITOR');

    // Administrators cannot remove other administrators or the owner.
    expect(
      (await callRoute(removeMemberRoute, `/api/organizations/${org.organizationId}/members/${adminMembership.memberId}`, { method: 'DELETE', cookie: editorCookie })).status,
    ).toBe(403);
    const ownerMembership = await db.organizationMember.findFirstOrThrow({ where: { organizationId: org.organizationId, userId: owner.id } });
    // Self-removal: owner is refused as OWNER_CANNOT_BE_REMOVED; an admin removing themselves gets SELF_REMOVAL.
    const ownerSelf = await callRoute(removeMemberRoute, `/api/organizations/${org.organizationId}/members/${ownerMembership.id}`, { method: 'DELETE', cookie });
    expect(ownerSelf.status).toBe(400);
    expect(ownerSelf.body.error.code).toBe('OWNER_CANNOT_BE_REMOVED');
    const adminSelf = await callRoute(removeMemberRoute, `/api/organizations/${org.organizationId}/members/${adminMembership.memberId}`, { method: 'DELETE', cookie: adminCookie });
    expect(adminSelf.status).toBe(400);
    expect(adminSelf.body.error.code).toBe('SELF_REMOVAL');

    // Admin removes an editor: membership and workspace access are both removed.
    const removed = await callRoute(removeMemberRoute, `/api/organizations/${org.organizationId}/members/${editorMembership.memberId}`, { method: 'DELETE', cookie: adminCookie });
    expect(removed.status).toBe(200);
    expect(removed.body).toEqual({ removed: true });
    expect(await db.organizationMember.findUnique({ where: { id: editorMembership.memberId } })).toBeNull();
    expect(await db.workspaceMember.count({ where: { workspaceId: org.workspaceId, userId: editor.id } })).toBe(0);

    const audit = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'member.removed' } });
    expect(audit.targetId).toBe(editor.id);
    expect(audit.metadata).toEqual({ role: 'EDITOR' });
    const notification = await db.notification.findFirst({ where: { userId: editor.id, type: 'team.member_removed' } });
    expect(notification?.title).toContain('You were removed from Acme Inc');

    // The removed member immediately loses access and no longer sees the organization.
    expect((await callRoute(getOrgRoute, `/api/organizations/${org.organizationId}`, { cookie: editorCookie })).status).toBe(404);
    expect((await callRoute(getWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, { cookie: editorCookie })).status).toBe(404);
    const ctx = await callRoute(getSession, '/api/auth/session', { cookie: editorCookie });
    expect(ctx.body.context.organizations).toEqual([]);
    expect(ctx.body.context.activeOrganizationId).toBeNull();

    // Removing an already removed member is a 404.
    expect((await callRoute(removeMemberRoute, `/api/organizations/${org.organizationId}/members/${editorMembership.memberId}`, { method: 'DELETE', cookie })).status).toBe(404);

    // A removed administrator's session also loses access immediately.
    const ownerRemovesAdmin = await callRoute(removeMemberRoute, `/api/organizations/${org.organizationId}/members/${adminMembership.memberId}`, { method: 'DELETE', cookie });
    expect(ownerRemovesAdmin.status).toBe(200);
    expect(await db.organizationMember.findUnique({ where: { id: adminMembership.memberId } })).toBeNull();
    expect((await callRoute(getOrgRoute, `/api/organizations/${org.organizationId}`, { cookie: adminCookie })).status).toBe(404);
    expect(secondMembership.memberId).toBeTruthy();
  });
});

describe('ownership transfer and leaving an organization', () => {
  it('transfers ownership atomically and moves owner-only powers to the new owner', async () => {
    const { owner, cookie, org } = await setupOrg('Acme Inc');
    const admin = await createTestUser({ email: uniqueEmail('admin'), name: 'Ada Admin' });
    const adminCookie = (await sessionFor(admin)).cookie;
    const adminMembership = await addOrgMember(org.organizationId, admin, 'ADMIN');
    const outsider = await createTestUser({ email: uniqueEmail('outsider') });

    // Non-owners, self and non-members are rejected.
    const byAdmin = await callRoute(transferOwnershipRoute, `/api/organizations/${org.organizationId}/transfer-ownership`, {
      method: 'POST',
      cookie: adminCookie,
      body: { userId: admin.id },
    });
    expect(byAdmin.status).toBe(403);
    const toSelf = await callRoute(transferOwnershipRoute, `/api/organizations/${org.organizationId}/transfer-ownership`, {
      method: 'POST',
      cookie,
      body: { userId: owner.id },
    });
    expect(toSelf.status).toBe(400);
    expect(toSelf.body.error.code).toBe('ALREADY_OWNER');
    const toOutsider = await callRoute(transferOwnershipRoute, `/api/organizations/${org.organizationId}/transfer-ownership`, {
      method: 'POST',
      cookie,
      body: { userId: outsider.id },
    });
    expect(toOutsider.status).toBe(404);

    const transfer = await callRoute(transferOwnershipRoute, `/api/organizations/${org.organizationId}/transfer-ownership`, {
      method: 'POST',
      cookie,
      body: { userId: admin.id },
    });
    expect(transfer.status).toBe(200);
    expect(transfer.body).toEqual({
      transferred: true,
      newOwnerId: admin.id,
      message: 'Ownership transferred. You are now an administrator of this organization.',
    });

    const stored = await db.organization.findUniqueOrThrow({ where: { id: org.organizationId } });
    expect(stored.ownerId).toBe(admin.id);
    const oldOwnerMembership = await db.organizationMember.findUniqueOrThrow({
      where: { organizationId_userId: { organizationId: org.organizationId, userId: owner.id } },
    });
    expect(oldOwnerMembership.role).toBe('ADMIN');
    expect((await db.organizationMember.findUniqueOrThrow({ where: { id: adminMembership.memberId } })).role).toBe('OWNER');

    const audit = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'organization.ownership_transferred' } });
    expect(audit.metadata).toEqual({ from: owner.id, to: admin.id });
    const notification = await db.notification.findFirst({ where: { userId: admin.id, type: 'team.ownership_received' } });
    expect(notification?.title).toBe('You are now the owner of Acme Inc');

    // The previous owner can no longer delete the organization or transfer it.
    const oldOwnerDelete = await callRoute(deleteOrgRoute, `/api/organizations/${org.organizationId}`, {
      method: 'DELETE',
      cookie,
      body: { confirmation: 'Acme Inc' },
    });
    expect(oldOwnerDelete.status).toBe(403);
    const oldOwnerTransfer = await callRoute(transferOwnershipRoute, `/api/organizations/${org.organizationId}/transfer-ownership`, {
      method: 'POST',
      cookie,
      body: { userId: owner.id },
    });
    expect(oldOwnerTransfer.status).toBe(403);

    // The new owner now holds owner-only permissions and can transfer back.
    const asNewOwner = await callRoute(getOrgRoute, `/api/organizations/${org.organizationId}`, { cookie: adminCookie });
    expect(asNewOwner.body.role).toBe('OWNER');
    expect(asNewOwner.body.permissions).toContain('org:delete');

    const transferBack = await callRoute(transferOwnershipRoute, `/api/organizations/${org.organizationId}/transfer-ownership`, {
      method: 'POST',
      cookie: adminCookie,
      body: { userId: owner.id },
    });
    expect(transferBack.status).toBe(200);
    expect((await db.organization.findUniqueOrThrow({ where: { id: org.organizationId } })).ownerId).toBe(owner.id);
  });

  it('lets non-owner members leave, blocks the owner, and re-validates the active context', async () => {
    const { owner, cookie, org } = await setupOrg('Primary Org');
    const secondOwner = await createTestUser({ email: uniqueEmail('owner2') });
    const secondOrg = await createOrgFor(secondOwner, 'Secondary Org');

    // The primary owner is also a VIEWER in the secondary organization and the secondary owner is an EDITOR in the primary.
    const secondOrgCookie = (await sessionFor(secondOwner)).cookie;
    await addOrgMember(secondOrg.organizationId, owner, 'VIEWER', { id: secondOrg.workspaceId, role: 'VIEWER' });
    const secondOwnerMembership = await addOrgMember(org.organizationId, secondOwner, 'EDITOR', { id: org.workspaceId, role: 'EDITOR' });

    // Owners cannot leave; they must transfer ownership first.
    const ownerLeave = await callRoute(leaveOrgRoute, `/api/organizations/${org.organizationId}/leave`, { method: 'POST', cookie });
    expect(ownerLeave.status).toBe(409);
    expect(ownerLeave.body.error.code).toBe('OWNERSHIP_REQUIRED');

    // Switch the secondary owner's session into the primary org, then leave it.
    const switched = await callRoute(switchContextRoute, '/api/context/switch', {
      method: 'POST',
      cookie: secondOrgCookie,
      body: { organizationId: org.organizationId },
    });
    expect(switched.status).toBe(200);
    expect(switched.body).toMatchObject({ organizationId: org.organizationId, workspaceId: org.workspaceId });
    expect(switched.body.context.activeOrganizationId).toBe(org.organizationId);
    expect(switched.body.context.role).toBe('EDITOR');

    const left = await callRoute(leaveOrgRoute, `/api/organizations/${org.organizationId}/leave`, {
      method: 'POST',
      cookie: secondOrgCookie,
    });
    expect(left.status).toBe(200);
    expect(left.body.left).toBe(true);
    // Active context falls back to the remaining organization.
    expect(left.body.context.activeOrganizationId).toBe(secondOrg.organizationId);
    expect(left.body.context.organizations.map((entry: any) => entry.organizationId)).toEqual([secondOrg.organizationId]);

    expect(await db.organizationMember.findUnique({ where: { id: secondOwnerMembership.memberId } })).toBeNull();
    expect(await db.workspaceMember.count({ where: { workspaceId: org.workspaceId, userId: secondOwner.id } })).toBe(0);
    expect((await callRoute(getOrgRoute, `/api/organizations/${org.organizationId}`, { cookie: secondOrgCookie })).status).toBe(404);

    const audit = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'member.left' } });
    expect(audit.actorId).toBe(secondOwner.id);
    const notification = await db.notification.findFirst({ where: { userId: owner.id, type: 'team.member_left' } });
    expect(notification?.title).toContain('left Primary Org');

    // A second leave attempt is a 404 (no longer a member).
    const again = await callRoute(leaveOrgRoute, `/api/organizations/${org.organizationId}/leave`, { method: 'POST', cookie: secondOrgCookie });
    expect(again.status).toBe(404);

    // The primary owner leaving the secondary org (where they are a viewer) empties their context cleanly.
    const viewerLeave = await callRoute(leaveOrgRoute, `/api/organizations/${secondOrg.organizationId}/leave`, { method: 'POST', cookie });
    expect(viewerLeave.status).toBe(200);
    expect(viewerLeave.body.context.organizations.map((entry: any) => entry.organizationId)).toEqual([org.organizationId]);
    expect(viewerLeave.body.context.activeOrganizationId).toBe(org.organizationId);
  });
});

describe('context switching', () => {
  it('validates membership on every switch and sets the active organization/workspace on the session', async () => {
    const { owner, cookie, org } = await setupOrg('Alpha Org', 'Alpha Default');
    const betaOwner = await createTestUser({ email: uniqueEmail('beta-owner') });
    const betaOrg = await createOrgFor(betaOwner, 'Beta Org', 'Beta Default');
    const outsider = await setupOrg('Gamma Org');

    // The alpha owner is a VIEWER in Beta with access only to the default workspace.
    await addOrgMember(betaOrg.organizationId, owner, 'VIEWER', { id: betaOrg.workspaceId, role: 'VIEWER' });
    // Both organizations need room for a second workspace (Free allows only one).
    await upgradePlan(betaOrg.organizationId, 'starter');
    await upgradePlan(org.organizationId, 'starter');
    const betaSecondWorkspace = await createWorkspace(actorFor(betaOwner), betaOrg.organizationId, { name: 'Private Workspace' }, TEST_META);
    // The alpha owner creates an extra workspace in Alpha, explicitly without the Beta owner.
    await createWorkspace(actorFor(owner), org.organizationId, { name: 'Skunkworks' }, TEST_META);

    const initial = await callRoute(getSession, '/api/auth/session', { cookie });
    expect(initial.body.context.activeOrganizationId).toBe(org.organizationId);
    expect(initial.body.context.organizations).toHaveLength(2);

    // Switch by organization: picks the default workspace visible to the member.
    const toBeta = await callRoute(switchContextRoute, '/api/context/switch', {
      method: 'POST',
      cookie,
      body: { organizationId: betaOrg.organizationId },
    });
    expect(toBeta.status).toBe(200);
    expect(toBeta.body.organizationId).toBe(betaOrg.organizationId);
    expect(toBeta.body.workspaceId).toBe(betaOrg.workspaceId);
    expect(toBeta.body.context).toMatchObject({
      activeOrganizationId: betaOrg.organizationId,
      activeWorkspaceId: betaOrg.workspaceId,
      role: 'VIEWER',
      workspaceRole: 'VIEWER',
    });
    expect(toBeta.body.context.workspaces.map((workspace: any) => workspace.id)).toEqual([betaOrg.workspaceId]);

    // Switching to a workspace the user cannot see is a 404.
    const hiddenWorkspace = await callRoute(switchContextRoute, '/api/context/switch', {
      method: 'POST',
      cookie,
      body: { workspaceId: betaSecondWorkspace.id },
    });
    expect(hiddenWorkspace.status).toBe(404);
    expect(hiddenWorkspace.body.error.code).toBe('NOT_FOUND');

    // Switching to another organization's workspace (non-member) is also a 404.
    const foreignWorkspace = await callRoute(switchContextRoute, '/api/context/switch', {
      method: 'POST',
      cookie,
      body: { workspaceId: outsider.org.workspaceId },
    });
    expect(foreignWorkspace.status).toBe(404);

    // Switch back to Alpha by workspace; the user is the owner there.
    const alphaWorkspaces = await db.workspace.findMany({ where: { organizationId: org.organizationId }, orderBy: { createdAt: 'asc' } });
    const skunkworks = alphaWorkspaces.find((workspace) => workspace.name === 'Skunkworks')!;
    const toSkunkworks = await callRoute(switchContextRoute, '/api/context/switch', {
      method: 'POST',
      cookie,
      body: { workspaceId: skunkworks.id },
    });
    expect(toSkunkworks.status).toBe(200);
    expect(toSkunkworks.body).toMatchObject({ organizationId: org.organizationId, workspaceId: skunkworks.id });
    expect(toSkunkworks.body.context.activeOrganizationId).toBe(org.organizationId);
    expect(toSkunkworks.body.context.activeWorkspaceId).toBe(skunkworks.id);
    expect(toSkunkworks.body.context.role).toBe('OWNER');
    expect(toSkunkworks.body.context.workspaceRole).toBe('ADMIN');

    // The active selection is persisted on the session row and survives a fresh context read.
    const stored = await db.session.findUniqueOrThrow({ where: { id: (await db.session.findFirstOrThrow({ where: { userId: owner.id } })).id } });
    expect(stored.activeOrganizationId).toBe(org.organizationId);
    expect(stored.activeWorkspaceId).toBe(skunkworks.id);
    const reread = await callRoute(getSession, '/api/auth/session', { cookie });
    expect(reread.body.context.activeWorkspaceId).toBe(skunkworks.id);

    // Organizations the user does not belong to can never be selected.
    for (const target of [{ organizationId: outsider.org.organizationId }, { workspaceId: outsider.org.workspaceId }, { organizationId: 'nope' }]) {
      const res = await callRoute(switchContextRoute, '/api/context/switch', { method: 'POST', cookie, body: target });
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
    expect((await callRoute(switchContextRoute, '/api/context/switch', { method: 'POST', cookie, body: {} })).status).toBe(422);
    expect((await callRoute(switchContextRoute, '/api/context/switch', { method: 'POST', body: { organizationId: org.organizationId } })).status).toBe(401);
  });
});

describe('activity feed, billing overview and dashboard', () => {
  it('returns the paginated, tenant-scoped audit activity feed', async () => {
    const { owner, cookie, org } = await setupOrg('Acme Inc');
    await callRoute(patchOrgRoute, `/api/organizations/${org.organizationId}`, { method: 'PATCH', cookie, body: { name: 'Acme Two' } });
    await callRoute(patchOrgRoute, `/api/organizations/${org.organizationId}`, { method: 'PATCH', cookie, body: { slug: 'acme-two' } });

    const res = await callRoute(activityRoute, `/api/organizations/${org.organizationId}/activity?page=1&limit=50`, { cookie });
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(4);
    expect(res.body.totalPages).toBe(1);
    expect(res.body.items.map((item: any) => item.action).sort()).toEqual([
      'organization.created',
      'organization.updated',
      'organization.updated',
      'workspace.created',
    ]);
    const updated = res.body.items.find((item: any) => item.action === 'organization.updated');
    expect(updated).toMatchObject({ actorName: 'Owner Person', actorEmail: owner.email, targetType: 'organization' });
    expect(updated.metadata).toHaveProperty('fields');
    // Newest first.
    const timestamps = res.body.items.map((item: any) => Date.parse(item.createdAt));
    expect([...timestamps].sort((a, b) => b - a)).toEqual(timestamps);

    const page = await callRoute(activityRoute, `/api/organizations/${org.organizationId}/activity?page=2&limit=3`, { cookie });
    expect(page.body.items).toHaveLength(1);
    expect(page.body).toMatchObject({ total: 4, page: 2, limit: 3, totalPages: 2 });
    // The oldest event is the organization creation.
    expect(page.body.items[0].action).toBe('organization.created');

    const invalid = await callRoute(activityRoute, `/api/organizations/${org.organizationId}/activity?limit=500`, { cookie });
    expect(invalid.status).toBe(422);

    // A member with read access can view it; another organization's activity is never mixed in.
    const viewer = await createTestUser({ email: uniqueEmail('viewer') });
    await addOrgMember(org.organizationId, viewer, 'VIEWER');
    const asViewer = await callRoute(activityRoute, `/api/organizations/${org.organizationId}/activity`, { cookie: (await sessionFor(viewer)).cookie });
    expect(asViewer.status).toBe(200);
    expect(asViewer.body.total).toBe(4);

    const other = await setupOrg('Other Org');
    const otherFeed = await callRoute(activityRoute, `/api/organizations/${other.org.organizationId}/activity`, { cookie });
    expect(otherFeed.status).toBe(404);
  });

  it('reports the real plan, subscription and usage counters computed from the database', async () => {
    const { owner, cookie, org } = await setupOrg('Acme Inc');

    // Free plan allows a single workspace, so a second one is refused with a plan-limit error.
    await expect(createWorkspace(actorFor(owner), org.organizationId, { name: 'Extra' }, TEST_META)).rejects.toMatchObject({
      code: 'PLAN_LIMIT_REACHED',
      status: 403,
    });

    const res = await callRoute(billingRoute, `/api/organizations/${org.organizationId}/billing`, { cookie });
    expect(res.status).toBe(200);

    // Usage reflects exactly what is persisted (one workspace, one member).
    expect(res.body.billing.plan).toMatchObject({ slug: 'free', name: 'Free', priceMonthly: 0 });
    expect(res.body.billing.subscription).toMatchObject({ status: 'ACTIVE', interval: 'MONTHLY', provider: 'internal' });
    expect(res.body.billing.limits).toMatchObject({
      maxWorkspaces: 1,
      maxMembers: 3,
      maxWebsites: 2,
      customDomain: false,
      aiGeneration: false,
    });
    expect(res.body.billing.usage).toEqual({
      workspaces: 1,
      members: 1,
      websites: 0,
      storageBytes: 0,
      forms: 0,
      leads: 0,
      domains: 0,
    });

    // The catalogue mirrors the seeded plans with parsed limits.
    expect(res.body.plans.map((plan: any) => plan.slug)).toEqual(['free', 'starter', 'pro', 'agency']);
    expect(res.body.plans.find((plan: any) => plan.slug === 'pro')).toMatchObject({
      priceMonthly: 4900,
      priceAnnual: 49000,
      limits: expect.objectContaining({ maxMembers: 20, aiGeneration: true, abTesting: true }),
    });

    // An organization on the Starter plan sees the upgraded limits immediately.
    const starter = await db.plan.findUniqueOrThrow({ where: { slug: 'starter' } });
    await db.subscription.update({ where: { organizationId: org.organizationId }, data: { planId: starter.id } });
    const upgraded = await callRoute(billingRoute, `/api/organizations/${org.organizationId}/billing`, { cookie });
    expect(upgraded.body.billing.plan.slug).toBe('starter');
    expect(upgraded.body.billing.limits.maxMembers).toBe(8);
    expect(upgraded.body.billing.limits.maxWorkspaces).toBe(3);

    // Viewers can read billing; non-members cannot.
    const viewer = await createTestUser({ email: uniqueEmail('viewer') });
    await addOrgMember(org.organizationId, viewer, 'VIEWER');
    expect((await callRoute(billingRoute, `/api/organizations/${org.organizationId}/billing`, { cookie: (await sessionFor(viewer)).cookie })).status).toBe(200);
    const outsider = await setupOrg('Other Org');
    expect((await callRoute(billingRoute, `/api/organizations/${org.organizationId}/billing`, { cookie: outsider.cookie })).status).toBe(404);
  });

  it('builds a zero-filled dashboard from real data and scopes workspace visibility by role', async () => {
    const { cookie, org } = await setupOrg('Acme Inc');
    const editor = await createTestUser({ email: uniqueEmail('editor'), name: 'Ed Editor' });
    const editorCookie = (await sessionFor(editor)).cookie;
    await addOrgMember(org.organizationId, editor, 'EDITOR', { id: org.workspaceId, role: 'EDITOR' });
    const unassigned = await createTestUser({ email: uniqueEmail('unassigned') });
    const unassignedCookie = (await sessionFor(unassigned)).cookie;
    await addOrgMember(org.organizationId, unassigned, 'EDITOR');

    const asOwner = await callRoute(dashboardRoute, `/api/organizations/${org.organizationId}/dashboard`, { cookie });
    expect(asOwner.status).toBe(200);
    expect(asOwner.body.workspace).toEqual({ id: org.workspaceId, name: 'Marketing', role: 'ADMIN' });
    expect(asOwner.body.role).toBe('OWNER');
    expect(asOwner.body.periodDays).toBe(30);
    expect(asOwner.body.websites).toEqual({ total: 0, published: 0, draft: 0, archived: 0, recent: [] });
    expect(asOwner.body.counts).toEqual({ members: 3, workspaces: 1, forms: 0, leads: 0, domains: 0 });
    expect(asOwner.body.analytics.totalEvents).toBe(0);
    expect(asOwner.body.analytics.visitors).toBe(0);
    expect(asOwner.body.analytics.pageViews).toBe(0);
    expect(asOwner.body.analytics.conversionRate).toBe(0);
    expect(asOwner.body.analytics.series).toHaveLength(30);
    expect(asOwner.body.analytics.series.every((point: any) => point.pageViews === 0 && point.visitors === 0 && point.conversions === 0)).toBe(true);
    expect(asOwner.body.analytics.series.at(-1).date).toBe(new Date().toISOString().slice(0, 10));
    expect(asOwner.body.billing.plan.slug).toBe('free');
    expect(asOwner.body.recentActivity.map((row: any) => row.action)).toContain('organization.created');

    // Workspace-scoped member sees their workspace role.
    const asEditor = await callRoute(dashboardRoute, `/api/organizations/${org.organizationId}/dashboard`, { cookie: editorCookie });
    expect(asEditor.status).toBe(200);
    expect(asEditor.body.workspace).toEqual({ id: org.workspaceId, name: 'Marketing', role: 'EDITOR' });
    expect(asEditor.body.role).toBe('EDITOR');

    // Organization members without workspace access see org counts but no workspace data.
    const asUnassigned = await callRoute(dashboardRoute, `/api/organizations/${org.organizationId}/dashboard`, { cookie: unassignedCookie });
    expect(asUnassigned.status).toBe(200);
    expect(asUnassigned.body.workspace).toBeNull();
    expect(asUnassigned.body.counts.members).toBe(3);
    expect(asUnassigned.body.analytics.series).toHaveLength(30);

    // Passing another organization's workspace id is rejected.
    const other = await setupOrg('Other Org');
    const crossOrg = await callRoute(dashboardRoute, `/api/organizations/${org.organizationId}/dashboard?workspaceId=${other.org.workspaceId}`, { cookie });
    expect(crossOrg.status).toBe(404);

    // A member of another organization cannot read this dashboard at all.
    const outsider = await callRoute(dashboardRoute, `/api/organizations/${org.organizationId}/dashboard`, { cookie: other.cookie });
    expect(outsider.status).toBe(404);
    expect((await callRoute(dashboardRoute, `/api/organizations/${org.organizationId}/dashboard`)).status).toBe(401);
  });
});

describe('cross-tenant isolation', () => {
  it('returns 404 (never 403 or data) for every organization-scoped endpoint when called by an outsider', async () => {
    const victim = await setupOrg('Victim Corp', 'Victim Workspace');
    const victimMembership = await db.organizationMember.findUniqueOrThrow({
      where: { organizationId_userId: { organizationId: victim.org.organizationId, userId: victim.owner.id } },
    });
    const victimWorkspaceMember = await db.workspaceMember.findFirstOrThrow({ where: { workspaceId: victim.org.workspaceId } });
    const victimInvitation = await db.invitation.create({
      data: {
        organizationId: victim.org.organizationId,
        invitedById: victim.owner.id,
        email: uniqueEmail('pending'),
        role: 'EDITOR',
        tokenHash: 'a'.repeat(64),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    const attacker = await setupOrg('Attacker LLC', 'Attacker Workspace');
    const cookie = attacker.cookie;
    const orgId = victim.org.organizationId;
    const wsId = victim.org.workspaceId;

    const attempts: Array<[string, () => Promise<{ status: number; body: any }>]> = [
      ['GET org', () => callRoute(getOrgRoute, `/api/organizations/${orgId}`, { cookie, params: { id: orgId } })],
      ['PATCH org', () => callRoute(patchOrgRoute, `/api/organizations/${orgId}`, { method: 'PATCH', cookie, params: { id: orgId }, body: { name: 'Hijacked' } })],
      ['DELETE org', () => callRoute(deleteOrgRoute, `/api/organizations/${orgId}`, { method: 'DELETE', cookie, params: { id: orgId }, body: { confirmation: 'Victim Corp' } })],
      ['list members', () => callRoute(listMembersRoute, `/api/organizations/${orgId}/members`, { cookie, params: { id: orgId } })],
      ['PATCH member', () => callRoute(patchMemberRoute, `/api/organizations/${orgId}/members/${victimMembership.id}`, { method: 'PATCH', cookie, params: { id: orgId, memberId: victimMembership.id }, body: { role: 'VIEWER' } })],
      ['DELETE member', () => callRoute(removeMemberRoute, `/api/organizations/${orgId}/members/${victimMembership.id}`, { method: 'DELETE', cookie, params: { id: orgId, memberId: victimMembership.id } })],
      ['list invitations', () => callRoute(listInvitationsRoute, `/api/organizations/${orgId}/invitations`, { cookie, params: { id: orgId } })],
      ['create invitation', () => callRoute(createInvitationRoute, `/api/organizations/${orgId}/invitations`, { method: 'POST', cookie, params: { id: orgId }, body: { email: uniqueEmail('spy'), role: 'VIEWER' } })],
      ['cancel invitation', () => callRoute(cancelInvitationRoute, `/api/organizations/${orgId}/invitations/${victimInvitation.id}`, { method: 'DELETE', cookie, params: { id: orgId, invitationId: victimInvitation.id } })],
      ['transfer ownership', () => callRoute(transferOwnershipRoute, `/api/organizations/${orgId}/transfer-ownership`, { method: 'POST', cookie, params: { id: orgId }, body: { userId: attacker.owner.id } })],
      ['leave org', () => callRoute(leaveOrgRoute, `/api/organizations/${orgId}/leave`, { method: 'POST', cookie, params: { id: orgId } })],
      ['list workspaces', () => callRoute(listWorkspacesRoute, `/api/organizations/${orgId}/workspaces`, { cookie, params: { id: orgId } })],
      ['create workspace', () => callRoute(createWorkspaceRoute, `/api/organizations/${orgId}/workspaces`, { method: 'POST', cookie, params: { id: orgId }, body: { name: 'Planted' } })],
      ['get workspace', () => callRoute(getWorkspaceRoute, `/api/workspaces/${wsId}`, { cookie, params: { id: wsId } })],
      ['patch workspace', () => callRoute(patchWorkspaceRoute, `/api/workspaces/${wsId}`, { method: 'PATCH', cookie, params: { id: wsId }, body: { name: 'Hijacked WS' } })],
      ['delete workspace', () => callRoute(deleteWorkspaceRoute, `/api/workspaces/${wsId}`, { method: 'DELETE', cookie, params: { id: wsId }, body: { confirmation: 'Victim Workspace' } })],
      ['list workspace members', () => callRoute(listWorkspaceMembersRoute, `/api/workspaces/${wsId}/members`, { cookie, params: { id: wsId } })],
      ['add workspace member', () => callRoute(addWorkspaceMemberRoute, `/api/workspaces/${wsId}/members`, { method: 'POST', cookie, params: { id: wsId }, body: { userId: attacker.owner.id, role: 'ADMIN' } })],
      ['patch workspace member', () => callRoute(patchWorkspaceMemberRoute, `/api/workspaces/${wsId}/members/${victimWorkspaceMember.id}`, { method: 'PATCH', cookie, params: { id: wsId, memberId: victimWorkspaceMember.id }, body: { role: 'VIEWER' } })],
      ['remove workspace member', () => callRoute(removeWorkspaceMemberRoute, `/api/workspaces/${wsId}/members/${victimWorkspaceMember.id}`, { method: 'DELETE', cookie, params: { id: wsId, memberId: victimWorkspaceMember.id } })],
      ['activity', () => callRoute(activityRoute, `/api/organizations/${orgId}/activity`, { cookie, params: { id: orgId } })],
      ['billing', () => callRoute(billingRoute, `/api/organizations/${orgId}/billing`, { cookie, params: { id: orgId } })],
      ['dashboard', () => callRoute(dashboardRoute, `/api/organizations/${orgId}/dashboard`, { cookie, params: { id: orgId } })],
      ['switch context to org', () => callRoute(switchContextRoute, '/api/context/switch', { method: 'POST', cookie, body: { organizationId: orgId } })],
      ['switch context to workspace', () => callRoute(switchContextRoute, '/api/context/switch', { method: 'POST', cookie, body: { workspaceId: wsId } })],
      ['accept invitation for someone else', () => callRoute(acceptInvitationRoute, '/api/invitations/token/accept', { method: 'POST', cookie, params: { token: 'some-token' } })],
    ];

    for (const [label, attempt] of attempts) {
      const res = await attempt();
      expect(res.status, `${label} should be 404 for outsiders but was ${res.status}: ${JSON.stringify(res.body)}`).toBe(404);
    }

    // Public invitation preview only exposes data to holders of the raw token.
    const preview = await callRoute(previewInvitationRoute, '/api/invitations/not-the-token', { params: { token: 'not-the-token' } });
    expect(preview.status).toBe(404);

    // Nothing in the victim organization changed.
    const org = await db.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect(org.name).toBe('Victim Corp');
    expect(org.deletedAt).toBeNull();
    expect(org.ownerId).toBe(victim.owner.id);
    const workspace = await db.workspace.findUniqueOrThrow({ where: { id: wsId } });
    expect(workspace.name).toBe('Victim Workspace');
    expect(workspace.deletedAt).toBeNull();
    expect(await db.workspaceMember.count({ where: { workspaceId: wsId, userId: attacker.owner.id } })).toBe(0);
    expect((await db.invitation.findUniqueOrThrow({ where: { id: victimInvitation.id } })).status).toBe('PENDING');

    // And the attacker's own context was not switched to the victim tenant.
    const session = await db.session.findFirstOrThrow({ where: { userId: attacker.owner.id } });
    expect(session.activeOrganizationId).not.toBe(orgId);
    expect(session.activeWorkspaceId).not.toBe(wsId);
  });

  it('rejects members without the required permission with 403 and leaks nothing about other tenants', async () => {
    const { cookie, org } = await setupOrg('Acme Inc');
    const viewer = await createTestUser({ email: uniqueEmail('viewer') });
    const viewerCookie = (await sessionFor(viewer)).cookie;
    const viewerMembership = await addOrgMember(org.organizationId, viewer, 'VIEWER');
    const other = await setupOrg('Other Org');

    // A viewer can read but cannot mutate or invite.
    for (const attempt of [
      () => callRoute(patchOrgRoute, `/api/organizations/${org.organizationId}`, { method: 'PATCH', cookie: viewerCookie, body: { name: 'Nope' } }),
      () => callRoute(createInvitationRoute, `/api/organizations/${org.organizationId}/invitations`, { method: 'POST', cookie: viewerCookie, body: { email: uniqueEmail('new'), role: 'VIEWER' } }),
      () => callRoute(createWorkspaceRoute, `/api/organizations/${org.organizationId}/workspaces`, { method: 'POST', cookie: viewerCookie, body: { name: 'Nope' } }),
      () => callRoute(patchMemberRoute, `/api/organizations/${org.organizationId}/members/${viewerMembership.memberId}`, { method: 'PATCH', cookie: viewerCookie, body: { role: 'EDITOR' } }),
      () => callRoute(addWorkspaceMemberRoute, `/api/workspaces/${org.workspaceId}/members`, { method: 'POST', cookie: viewerCookie, body: { userId: other.owner.id, role: 'ADMIN' } }),
      () => callRoute(transferOwnershipRoute, `/api/organizations/${org.organizationId}/transfer-ownership`, { method: 'POST', cookie: viewerCookie, body: { userId: viewer.id } }),
    ]) {
      const res = await attempt();
      expect(res.status, JSON.stringify(res.body)).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }

    // Cross-tenant references inside a member's own request are treated as not found.
    const crossInvite = await callRoute(createInvitationRoute, `/api/organizations/${org.organizationId}/invitations`, {
      method: 'POST',
      cookie,
      body: { email: uniqueEmail('cross'), role: 'VIEWER', workspaceId: other.org.workspaceId },
    });
    expect(crossInvite.status).toBe(404);
    expect(crossInvite.body.error.message).toBe('Workspace not found.');

    const crossAdd = await callRoute(addWorkspaceMemberRoute, `/api/workspaces/${org.workspaceId}/members`, {
      method: 'POST',
      cookie,
      body: { userId: other.owner.id, role: 'ADMIN' },
    });
    expect(crossAdd.status).toBe(404);
    expect(crossAdd.body.error.message).toBe('Organization member not found.');

    // An account with no organization at all simply has no context and receives 404s on any org id.
    const loner = await createTestUser({ email: uniqueEmail('loner') });
    const lonerCookie = (await sessionFor(loner)).cookie;
    expect((await callRoute(listOrgsRoute, '/api/organizations', { cookie: lonerCookie })).body.organizations).toEqual([]);
    expect((await callRoute(getOrgRoute, `/api/organizations/${org.organizationId}`, { cookie: lonerCookie })).status).toBe(404);
    expect((await callRoute(getWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, { cookie: lonerCookie })).status).toBe(404);
    const lonerSession = await callRoute(getSession, '/api/auth/session', { cookie: lonerCookie });
    expect(lonerSession.body.authenticated).toBe(true);
    expect(lonerSession.body.context.activeOrganizationId).toBeNull();
    expect(lonerSession.body.context.organizations).toEqual([]);
  });
});
