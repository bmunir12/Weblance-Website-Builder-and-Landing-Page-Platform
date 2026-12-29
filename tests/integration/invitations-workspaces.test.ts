import { beforeEach, describe, expect, it } from 'vitest';
import { GET as getSession } from '@/app/api/auth/session/route';
import { POST as acceptInvitationRoute } from '@/app/api/invitations/[token]/accept/route';
import { GET as previewInvitationRoute } from '@/app/api/invitations/[token]/route';
import { DELETE as cancelInvitationRoute } from '@/app/api/organizations/[id]/invitations/[invitationId]/route';
import { GET as listInvitationsRoute, POST as createInvitationRoute } from '@/app/api/organizations/[id]/invitations/route';
import { GET as listWorkspacesRoute, POST as createWorkspaceRoute } from '@/app/api/organizations/[id]/workspaces/route';
import { DELETE as deleteWorkspaceRoute, GET as getWorkspaceRoute, PATCH as patchWorkspaceRoute } from '@/app/api/workspaces/[id]/route';
import { GET as listWorkspaceMembersRoute, POST as addWorkspaceMemberRoute } from '@/app/api/workspaces/[id]/members/route';
import { DELETE as removeWorkspaceMemberRoute, PATCH as patchWorkspaceMemberRoute } from '@/app/api/workspaces/[id]/members/[memberId]/route';
import { sha256 } from '@/lib/crypto';
import { db, resetDatabase } from '@tests/helpers/db';
import { addOrgMember, createOrgFor, createTestUser, sessionFor, uniqueEmail } from '@tests/helpers/factories';
import { callRoute } from '@tests/helpers/http';
import { extractToken, latestEmail, latestToken } from '@tests/helpers/mail';

beforeEach(async () => {
  await resetDatabase();
});

async function setupOrg(name = 'Acme Inc', workspaceName = 'Marketing') {
  const owner = await createTestUser({ email: uniqueEmail('owner'), name: 'Owner Person' });
  const session = await sessionFor(owner);
  const org = await createOrgFor(owner, name, workspaceName);
  return { owner, cookie: session.cookie, session, org };
}

async function upgradePlan(organizationId: string, planSlug: string): Promise<void> {
  const plan = await db.plan.findUniqueOrThrow({ where: { slug: planSlug } });
  await db.subscription.update({ where: { organizationId }, data: { planId: plan.id } });
}

/** Invites an email through the API and returns the raw token from the delivered email. */
async function invite(cookie: string, organizationId: string, body: Record<string, unknown>) {
  const res = await callRoute(createInvitationRoute, `/api/organizations/${organizationId}/invitations`, {
    method: 'POST',
    cookie,
    body,
  });
  return res;
}

// ---------------------------------------------------------------------------
// Invitations
// ---------------------------------------------------------------------------

describe('invitations', () => {
  it('creates an invitation, emails a single-use hashed token and lists it as pending', async () => {
    const { owner, cookie, org } = await setupOrg('Acme Inc');
    const invitee = uniqueEmail('invitee');

    const res = await invite(cookie, org.organizationId, { email: invitee.toUpperCase(), role: 'EDITOR' });
    expect(res.status).toBe(201);
    expect(res.body.invitation).toMatchObject({
      email: invitee,
      role: 'EDITOR',
      workspaceId: null,
      workspaceName: null,
    });
    expect(res.body.invitation.expiresAt).toBeTruthy();
    expect(res.body.message).toBe(`Invitation sent to ${invitee}.`);

    // Stored invitation: hashed token, pending status, 7 day expiry.
    const stored = await db.invitation.findUniqueOrThrow({ where: { id: res.body.invitation.id } });
    expect(stored.status).toBe('PENDING');
    expect(stored.invitedById).toBe(owner.id);
    expect(stored.tokenHash).toHaveLength(64);
    expect(stored.acceptedAt).toBeNull();
    const ttlDays = (stored.expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    expect(ttlDays).toBeGreaterThan(6.9);
    expect(ttlDays).toBeLessThanOrEqual(7.01);

    // Email is delivered through the local transport and carries the raw token in a link.
    const mail = await latestEmail(invitee, 'invitation');
    expect(mail.status).toBe('SENT');
    expect(mail.subject).toContain('Acme Inc');
    expect(mail.html).toContain('Owner Person');
    expect(mail.html).toContain('Editor');
    expect(mail.html).toContain('/accept-invitation?token=');
    const token = extractToken(mail);
    expect(stored.tokenHash).toBe(sha256(token));
    expect(stored.tokenHash).not.toContain(token);

    // Pending list exposes metadata but never the token or its hash.
    const listed = await callRoute(listInvitationsRoute, `/api/organizations/${org.organizationId}/invitations`, { cookie });
    expect(listed.status).toBe(200);
    expect(listed.body.invitations).toHaveLength(1);
    expect(listed.body.invitations[0]).toMatchObject({
      id: stored.id,
      email: invitee,
      role: 'EDITOR',
      workspaceName: null,
      invitedByName: 'Owner Person',
      expired: false,
    });
    expect(listed.text).not.toContain(token);
    expect(listed.text).not.toContain(stored.tokenHash);

    // Audit trail.
    const audit = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'invitation.created' } });
    expect(audit.targetId).toBe(stored.id);
    expect(audit.metadata).toEqual({ email: invitee, role: 'EDITOR', workspaceId: null });
    expect(audit.actorId).toBe(owner.id);

    // Inviting an existing (non-member) account also creates an in-app notification with the link.
    const existing = await createTestUser({ email: uniqueEmail('existing'), name: 'Existing User' });
    const forExisting = await invite(cookie, org.organizationId, { email: existing.email, role: 'VIEWER' });
    expect(forExisting.status).toBe(201);
    const notification = await db.notification.findFirstOrThrow({ where: { userId: existing.id, type: 'team.invitation_received' } });
    expect(notification.title).toBe("You're invited to Acme Inc");
    expect(notification.body).toContain('Viewer');
    expect(notification.link).toMatch(/^\/accept-invitation\?token=/);
    expect(await db.notification.count({ where: { userId: existing.id, readAt: null } })).toBe(1);

    // Re-inviting the same email supersedes the earlier pending invitation.
    const reinvite = await invite(cookie, org.organizationId, { email: invitee, role: 'ADMIN' });
    expect(reinvite.status).toBe(201);
    expect((await db.invitation.findUniqueOrThrow({ where: { id: stored.id } })).status).toBe('CANCELLED');
    const pending = await db.invitation.findMany({ where: { organizationId: org.organizationId, email: invitee, status: 'PENDING' } });
    expect(pending).toHaveLength(1);
    expect(pending[0]!.role).toBe('ADMIN');
    const freshToken = await latestToken(invitee, 'invitation');
    expect(freshToken).not.toBe(token);
  });

  it('enforces invite permissions, admin-invite restrictions, duplicates and payload validation', async () => {
    const { cookie, org } = await setupOrg('Acme Inc');
    // Four active members exceed the Free plan's 3-seat limit, so upgrade first.
    await upgradePlan(org.organizationId, 'starter');
    const admin = await createTestUser({ email: uniqueEmail('admin') });
    const adminCookie = (await sessionFor(admin)).cookie;
    await addOrgMember(org.organizationId, admin, 'ADMIN');
    const editor = await createTestUser({ email: uniqueEmail('editor') });
    const editorCookie = (await sessionFor(editor)).cookie;
    await addOrgMember(org.organizationId, editor, 'EDITOR');
    const viewer = await createTestUser({ email: uniqueEmail('viewer') });
    const viewerCookie = (await sessionFor(viewer)).cookie;
    await addOrgMember(org.organizationId, viewer, 'VIEWER');

    const url = `/api/organizations/${org.organizationId}/invitations`;

    // Owners can invite any assignable role, including ADMIN.
    expect((await invite(cookie, org.organizationId, { email: uniqueEmail('a'), role: 'ADMIN' })).status).toBe(201);
    // Administrators can invite non-admin roles only.
    expect((await invite(adminCookie, org.organizationId, { email: uniqueEmail('v'), role: 'VIEWER' })).status).toBe(201);
    const adminInvitesAdmin = await invite(adminCookie, org.organizationId, { email: uniqueEmail('x'), role: 'ADMIN' });
    expect(adminInvitesAdmin.status).toBe(403);
    expect(adminInvitesAdmin.body.error.message).toContain('Only the organization owner can invite administrators');
    // Editors and viewers cannot invite at all.
    expect((await invite(editorCookie, org.organizationId, { email: uniqueEmail('e'), role: 'VIEWER' })).status).toBe(403);
    expect((await invite(viewerCookie, org.organizationId, { email: uniqueEmail('w'), role: 'VIEWER' })).status).toBe(403);

    // Existing members cannot be invited again.
    const already = await invite(cookie, org.organizationId, { email: editor.email, role: 'VIEWER' });
    expect(already.status).toBe(409);
    expect(already.body.error.code).toBe('ALREADY_MEMBER');

    // OWNER is not assignable through invitations; malformed payloads are rejected.
    for (const bad of [
      { email: uniqueEmail('o'), role: 'OWNER' },
      { email: 'not-an-email', role: 'EDITOR' },
      { email: uniqueEmail('m'), role: 'SUPERADMIN' },
    ]) {
      const res = await invite(cookie, org.organizationId, bad);
      expect(res.status, JSON.stringify(bad)).toBe(422);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }

    // A workspace from another organization cannot be referenced.
    const other = await setupOrg('Other Org');
    const crossWorkspace = await invite(cookie, org.organizationId, {
      email: uniqueEmail('cross'),
      role: 'EDITOR',
      workspaceId: other.org.workspaceId,
    });
    expect(crossWorkspace.status).toBe(404);
    expect(crossWorkspace.body.error.message).toBe('Workspace not found.');

    // Listing invitations requires the invite/read permission: viewers may read, anonymous users may not.
    expect((await callRoute(listInvitationsRoute, url, { cookie: viewerCookie })).status).toBe(200);
    expect((await callRoute(listInvitationsRoute, url)).status).toBe(401);
    expect((await callRoute(createInvitationRoute, url, { method: 'POST', body: { email: uniqueEmail('anon'), role: 'VIEWER' } })).status).toBe(401);
  });

  it('enforces the plan member limit across active members and pending invitations', async () => {
    // Free plan: maxMembers = 3.
    const { cookie, org } = await setupOrg('Acme Inc');

    const first = await invite(cookie, org.organizationId, { email: uniqueEmail('one'), role: 'VIEWER' });
    expect(first.status).toBe(201);
    const second = await invite(cookie, org.organizationId, { email: uniqueEmail('two'), role: 'EDITOR' });
    expect(second.status).toBe(201);

    // 1 active member + 2 pending invitations = 3 seats used.
    const blocked = await invite(cookie, org.organizationId, { email: uniqueEmail('three'), role: 'VIEWER' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PLAN_LIMIT_REACHED');
    expect(blocked.body.error.message).toContain('Free plan allows up to 3 members');

    // Cancelling a pending invitation frees the seat immediately.
    const cancel = await callRoute(
      cancelInvitationRoute,
      `/api/organizations/${org.organizationId}/invitations/${second.body.invitation.id}`,
      { method: 'DELETE', cookie },
    );
    expect(cancel.status).toBe(200);
    expect(cancel.body).toEqual({ cancelled: true });

    const third = await invite(cookie, org.organizationId, { email: uniqueEmail('three'), role: 'VIEWER' });
    expect(third.status).toBe(201);

    // Re-inviting the same pending email replaces the old invitation and does not consume an extra seat.
    const reinvite = await invite(cookie, org.organizationId, { email: first.body.invitation.email, role: 'MARKETER' });
    expect(reinvite.status).toBe(201);

    // Removing an active member also frees a seat.
    const member = await createTestUser({ email: uniqueEmail('member') });
    const thirdMembership = await addOrgMember(org.organizationId, member, 'VIEWER');
    expect(thirdMembership.memberId).toBeTruthy();
    // Now: 2 active members + 2 pending = 4 > 3 -> blocked.
    const blockedAgain = await invite(cookie, org.organizationId, { email: uniqueEmail('four'), role: 'VIEWER' });
    expect(blockedAgain.status).toBe(403);

    // Upgrading the plan lifts the limit (Starter: 8 members).
    await upgradePlan(org.organizationId, 'starter');
    const afterUpgrade = await invite(cookie, org.organizationId, { email: uniqueEmail('four'), role: 'VIEWER' });
    expect(afterUpgrade.status).toBe(201);
  });

  it('previews publicly, accepts only with the invited email, assigns roles and notifies the inviter', async () => {
    const { owner, cookie, org } = await setupOrg('Acme Inc');
    const inviteeEmail = uniqueEmail('newcomer');
    const created = await invite(cookie, org.organizationId, { email: inviteeEmail, role: 'EDITOR' });
    expect(created.status).toBe(201);
    const token = await latestToken(inviteeEmail, 'invitation');

    // Public preview works without a session and exposes only safe fields.
    const preview = await callRoute(previewInvitationRoute, `/api/invitations/${token}`);
    expect(preview.status).toBe(200);
    expect(preview.body.invitation).toMatchObject({
      organizationName: 'Acme Inc',
      inviterName: 'Owner Person',
      email: inviteeEmail,
      role: 'EDITOR',
      workspaceName: null,
      existingUser: false,
    });
    expect(preview.text).not.toContain(token);

    // An account with a different email cannot accept.
    const stranger = await createTestUser({ email: uniqueEmail('stranger') });
    const strangerCookie = (await sessionFor(stranger)).cookie;
    const wrongUser = await callRoute(acceptInvitationRoute, `/api/invitations/${token}/accept`, { method: 'POST', cookie: strangerCookie });
    expect(wrongUser.status).toBe(403);
    expect(wrongUser.body.error.message).toContain(inviteeEmail);
    expect(await db.organizationMember.count({ where: { organizationId: org.organizationId } })).toBe(1);
    expect((await db.invitation.findUniqueOrThrow({ where: { id: created.body.invitation.id } })).status).toBe('PENDING');

    // Anonymous requests cannot accept.
    expect((await callRoute(acceptInvitationRoute, `/api/invitations/${token}/accept`, { method: 'POST' })).status).toBe(401);

    // The invited user accepts.
    const invitee = await createTestUser({ email: inviteeEmail, name: 'New Comer' });
    const inviteeCookie = (await sessionFor(invitee)).cookie;
    const accepted = await callRoute(acceptInvitationRoute, `/api/invitations/${token}/accept`, { method: 'POST', cookie: inviteeCookie });
    expect(accepted.status).toBe(200);
    expect(accepted.body).toMatchObject({
      accepted: true,
      organizationId: org.organizationId,
      workspaceId: org.workspaceId,
      alreadyMember: false,
    });
    expect(accepted.body.context).toMatchObject({
      activeOrganizationId: org.organizationId,
      activeWorkspaceId: org.workspaceId,
      role: 'EDITOR',
      workspaceRole: 'EDITOR',
    });
    expect(accepted.body.context.organizations).toEqual([
      expect.objectContaining({ organizationId: org.organizationId, name: 'Acme Inc', role: 'EDITOR' }),
    ]);

    // Membership + workspace membership + invitation state.
    const membership = await db.organizationMember.findUniqueOrThrow({
      where: { organizationId_userId: { organizationId: org.organizationId, userId: invitee.id } },
    });
    expect(membership.role).toBe('EDITOR');
    const workspaceMember = await db.workspaceMember.findUniqueOrThrow({
      where: { workspaceId_userId: { workspaceId: org.workspaceId, userId: invitee.id } },
    });
    expect(workspaceMember.role).toBe('EDITOR');
    const storedInvitation = await db.invitation.findUniqueOrThrow({ where: { id: created.body.invitation.id } });
    expect(storedInvitation.status).toBe('ACCEPTED');
    expect(storedInvitation.acceptedById).toBe(invitee.id);
    expect(storedInvitation.acceptedAt).not.toBeNull();

    // Audit, inviter notification and welcome email.
    const audit = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'invitation.accepted' } });
    expect(audit.actorId).toBe(invitee.id);
    expect(audit.metadata).toEqual({ email: inviteeEmail, role: 'EDITOR' });
    const notification = await db.notification.findFirstOrThrow({ where: { userId: owner.id, type: 'team.invitation_accepted' } });
    expect(notification.title).toBe('New Comer accepted your invitation');
    expect(notification.body).toContain('New Comer (newcomer.');
    expect(notification.link).toBe('/team');
    const welcome = await latestEmail(inviteeEmail, 'invitation-accepted');
    expect(welcome.status).toBe('SENT');
    expect(welcome.subject).toBe('New Comer joined Acme Inc');

    // The session now reflects the new organization.
    const context = await callRoute(getSession, '/api/auth/session', { cookie: inviteeCookie });
    expect(context.body.context.organizations.map((entry: any) => entry.organizationId)).toEqual([org.organizationId]);
    expect(context.body.context.activeOrganizationId).toBe(org.organizationId);

    // Re-accepting is rejected and the preview explains why.
    const replay = await callRoute(acceptInvitationRoute, `/api/invitations/${token}/accept`, { method: 'POST', cookie: inviteeCookie });
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe('INVITATION_USED');
    const previewAfter = await callRoute(previewInvitationRoute, `/api/invitations/${token}`);
    expect(previewAfter.status).toBe(400);
    expect(previewAfter.body.error.code).toBe('INVALID_TOKEN');
    expect(previewAfter.body.error.message).toContain('already been accepted');

    // A user who became a member after being invited just has the invitation marked as accepted.
    const lateEmail = uniqueEmail('late');
    const lateUser = await createTestUser({ email: lateEmail });
    const lateInvite = await invite(cookie, org.organizationId, { email: lateEmail, role: 'VIEWER' });
    expect(lateInvite.status).toBe(201);
    await addOrgMember(org.organizationId, lateUser, 'VIEWER');
    const lateToken = await latestToken(lateEmail, 'invitation');
    const lateAccept = await callRoute(acceptInvitationRoute, `/api/invitations/${lateToken}/accept`, {
      method: 'POST',
      cookie: (await sessionFor(lateUser)).cookie,
    });
    expect(lateAccept.status).toBe(200);
    expect(lateAccept.body).toMatchObject({ accepted: true, alreadyMember: true, organizationId: org.organizationId });
    expect((await db.invitation.findUniqueOrThrow({ where: { id: lateInvite.body.invitation.id } })).status).toBe('ACCEPTED');
    // No duplicate membership was created.
    const lateMembership = await db.organizationMember.findMany({ where: { organizationId: org.organizationId, userId: lateUser.id } });
    expect(lateMembership).toHaveLength(1);
    expect(lateMembership[0]!.role).toBe('VIEWER');
  });

  it('cancels, expires and rejects tampered invitation tokens', async () => {
    const { cookie, org } = await setupOrg('Acme Inc');
    const editor = await createTestUser({ email: uniqueEmail('editor') });
    const editorCookie = (await sessionFor(editor)).cookie;
    await addOrgMember(org.organizationId, editor, 'EDITOR');

    // Bogus tokens never preview or accept.
    expect((await callRoute(previewInvitationRoute, '/api/invitations/not-a-real-token')).status).toBe(404);
    expect((await callRoute(acceptInvitationRoute, '/api/invitations/not-a-real-token/accept', { method: 'POST', cookie })).status).toBe(404);

    // Cancellation: only pending invitations, requires member:invite.
    const emailA = uniqueEmail('cancel');
    const createdA = await invite(cookie, org.organizationId, { email: emailA, role: 'VIEWER' });
    const tokenA = await latestToken(emailA, 'invitation');
    const cancelUrl = `/api/organizations/${org.organizationId}/invitations/${createdA.body.invitation.id}`;
    expect((await callRoute(cancelInvitationRoute, cancelUrl, { method: 'DELETE', cookie: editorCookie })).status).toBe(403);
    expect((await callRoute(cancelInvitationRoute, cancelUrl, { method: 'DELETE', cookie })).status).toBe(200);
    expect((await callRoute(cancelInvitationRoute, cancelUrl, { method: 'DELETE', cookie })).status).toBe(409);
    expect((await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'invitation.cancelled' } })).targetId).toBe(
      createdA.body.invitation.id,
    );
    const previewCancelled = await callRoute(previewInvitationRoute, `/api/invitations/${tokenA}`);
    expect(previewCancelled.status).toBe(400);
    expect(previewCancelled.body.error.message).toContain('cancelled');
    const inviteeA = await createTestUser({ email: emailA });
    const acceptCancelled = await callRoute(acceptInvitationRoute, `/api/invitations/${tokenA}/accept`, {
      method: 'POST',
      cookie: (await sessionFor(inviteeA)).cookie,
    });
    expect(acceptCancelled.status).toBe(400);
    expect(acceptCancelled.body.error.code).toBe('INVALID_TOKEN');
    // Cancelling a non-existent invitation in this organization is a 404.
    expect(
      (await callRoute(cancelInvitationRoute, `/api/organizations/${org.organizationId}/invitations/does-not-exist`, { method: 'DELETE', cookie })).status,
    ).toBe(404);

    // Expiry detected by preview: status is moved to EXPIRED and the link is refused.
    const emailB = uniqueEmail('expired-preview');
    const createdB = await invite(cookie, org.organizationId, { email: emailB, role: 'VIEWER' });
    const tokenB = await latestToken(emailB, 'invitation');
    await db.invitation.update({ where: { id: createdB.body.invitation.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const previewExpired = await callRoute(previewInvitationRoute, `/api/invitations/${tokenB}`);
    expect(previewExpired.status).toBe(400);
    expect(previewExpired.body.error.message).toContain('expired');
    expect((await db.invitation.findUniqueOrThrow({ where: { id: createdB.body.invitation.id } })).status).toBe('EXPIRED');
    // Expired invitations no longer appear in the pending list.
    const listed = await callRoute(listInvitationsRoute, `/api/organizations/${org.organizationId}/invitations`, { cookie });
    expect(listed.body.invitations.map((entry: any) => entry.id)).not.toContain(createdB.body.invitation.id);

    // Expiry detected at acceptance time.
    const emailC = uniqueEmail('expired-accept');
    const createdC = await invite(cookie, org.organizationId, { email: emailC, role: 'VIEWER' });
    const tokenC = await latestToken(emailC, 'invitation');
    const inviteeC = await createTestUser({ email: emailC });
    await db.invitation.update({ where: { id: createdC.body.invitation.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const acceptExpired = await callRoute(acceptInvitationRoute, `/api/invitations/${tokenC}/accept`, {
      method: 'POST',
      cookie: (await sessionFor(inviteeC)).cookie,
    });
    expect(acceptExpired.status).toBe(400);
    expect(acceptExpired.body.error.code).toBe('INVALID_TOKEN');
    expect((await db.invitation.findUniqueOrThrow({ where: { id: createdC.body.invitation.id } })).status).toBe('EXPIRED');

    // A tampered token does not match the stored hash.
    const emailD = uniqueEmail('tampered');
    await invite(cookie, org.organizationId, { email: emailD, role: 'VIEWER' });
    const tokenD = await latestToken(emailD, 'invitation');
    const tampered = `${tokenD.slice(0, -2)}zz`;
    expect((await callRoute(previewInvitationRoute, `/api/invitations/${tampered}`)).status).toBe(404);
    expect((await db.invitation.findFirstOrThrow({ where: { email: emailD } })).tokenHash).not.toBe(tampered);
  });

  it('supports workspace-scoped invitations with a dedicated workspace role', async () => {
    const { cookie, org } = await setupOrg('Acme Inc');
    const email = uniqueEmail('scoped');

    const created = await invite(cookie, org.organizationId, {
      email,
      role: 'VIEWER',
      workspaceId: org.workspaceId,
      workspaceRole: 'EDITOR',
    });
    expect(created.status).toBe(201);
    expect(created.body.invitation).toMatchObject({
      email,
      role: 'VIEWER',
      workspaceId: org.workspaceId,
      workspaceName: 'Marketing',
    });
    const stored = await db.invitation.findUniqueOrThrow({ where: { id: created.body.invitation.id } });
    expect(stored.workspaceRole).toBe('EDITOR');
    const mail = await latestEmail(email, 'invitation');
    expect(mail.html).toContain('Marketing');

    const invitee = await createTestUser({ email, name: 'Scoped Viewer' });
    const token = extractToken(mail);
    const accepted = await callRoute(acceptInvitationRoute, `/api/invitations/${token}/accept`, {
      method: 'POST',
      cookie: (await sessionFor(invitee)).cookie,
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body.context).toMatchObject({
      activeOrganizationId: org.organizationId,
      activeWorkspaceId: org.workspaceId,
      role: 'VIEWER',
      workspaceRole: 'EDITOR',
    });

    // Organization role stays VIEWER while workspace access is EDITOR.
    const membership = await db.organizationMember.findUniqueOrThrow({
      where: { organizationId_userId: { organizationId: org.organizationId, userId: invitee.id } },
    });
    expect(membership.role).toBe('VIEWER');
    const wsMember = await db.workspaceMember.findUniqueOrThrow({
      where: { workspaceId_userId: { workspaceId: org.workspaceId, userId: invitee.id } },
    });
    expect(wsMember.role).toBe('EDITOR');

    const workspace = await callRoute(getWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, {
      cookie: (await sessionFor(invitee)).cookie,
    });
    expect(workspace.status).toBe(200);
    expect(workspace.body.role).toBe('EDITOR');
    expect(workspace.body.orgRole).toBe('VIEWER');
    expect(workspace.body.permissions).toContain('website:update');
    expect(workspace.body.permissions).not.toContain('workspace:update');
    expect(workspace.body.permissions).not.toContain('org:update');

    // Without a workspaceRole the invitation defaults to the mapped organization role.
    const email2 = uniqueEmail('mapped');
    const mapped = await invite(cookie, org.organizationId, { email: email2, role: 'DESIGNER', workspaceId: org.workspaceId });
    expect(mapped.status).toBe(201);
    expect((await db.invitation.findUniqueOrThrow({ where: { id: mapped.body.invitation.id } })).workspaceRole).toBe('DESIGNER');
  });
});

// ---------------------------------------------------------------------------
// Workspaces
// ---------------------------------------------------------------------------

describe('workspaces', () => {
  it('creates workspaces with unique slugs, enforces plan limits and requires workspace:create', async () => {
    const { owner, cookie, org } = await setupOrg('Acme Inc', 'Default');
    const editor = await createTestUser({ email: uniqueEmail('editor') });
    const editorCookie = (await sessionFor(editor)).cookie;
    await addOrgMember(org.organizationId, editor, 'EDITOR');
    const url = `/api/organizations/${org.organizationId}/workspaces`;

    // Free plan: only one workspace. The failure is a plan limit, not a validation error.
    const blocked = await callRoute(createWorkspaceRoute, url, { method: 'POST', cookie, body: { name: 'Landing Pages' } });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PLAN_LIMIT_REACHED');
    expect(blocked.body.error.message).toContain('Free plan is limited to 1 workspace');
    expect(await db.workspace.count({ where: { organizationId: org.organizationId, deletedAt: null } })).toBe(1);

    // Editors and viewers are refused before plan checks.
    expect((await callRoute(createWorkspaceRoute, url, { method: 'POST', cookie: editorCookie, body: { name: 'Editor Space' } })).status).toBe(403);

    await upgradePlan(org.organizationId, 'starter'); // 3 workspaces

    const created = await callRoute(createWorkspaceRoute, url, {
      method: 'POST',
      cookie,
      body: { name: 'Landing Pages', description: 'Campaign landing pages' },
    });
    expect(created.status).toBe(201);
    expect(created.body.workspace).toMatchObject({
      name: 'Landing Pages',
      slug: 'landing-pages',
      description: 'Campaign landing pages',
      isDefault: false,
    });
    expect(created.body.workspace.createdAt).toBeTruthy();

    // Creator gets explicit ADMIN access; the audit log records the creation.
    const stored = await db.workspace.findUniqueOrThrow({ where: { id: created.body.workspace.id }, include: { members: true } });
    expect(stored.organizationId).toBe(org.organizationId);
    expect(stored.members).toEqual([expect.objectContaining({ userId: owner.id, role: 'ADMIN' })]);
    const audit = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'workspace.created', targetId: stored.id } });
    expect(audit.metadata).toEqual({ name: 'Landing Pages' });
    expect(audit.actorId).toBe(owner.id);

    // Duplicate names receive a -2 suffix.
    const second = await callRoute(createWorkspaceRoute, url, { method: 'POST', cookie, body: { name: 'Landing Pages' } });
    expect(second.status).toBe(201);
    expect(second.body.workspace.slug).toBe('landing-pages-2');

    // Starter allows 3 workspaces (Default + 2 new ones); the next one is blocked.
    const third = await callRoute(createWorkspaceRoute, url, { method: 'POST', cookie, body: { name: 'Landing Pages' } });
    expect(third.status).toBe(403);
    expect(third.body.error.code).toBe('PLAN_LIMIT_REACHED');
    expect(third.body.error.message).toContain('Starter plan is limited to 3 workspaces');

    // Validation.
    expect((await callRoute(createWorkspaceRoute, url, { method: 'POST', cookie, body: { name: 'X' } })).status).toBe(422);
    expect((await callRoute(createWorkspaceRoute, url, { method: 'POST', cookie, body: { name: 'Valid', description: 'x'.repeat(201) } })).status).toBe(422);
    expect((await callRoute(createWorkspaceRoute, url, { method: 'POST', body: { name: 'Valid' } })).status).toBe(401);

    // Listing shows every workspace (admins see all) with default first and accurate counts.
    const listed = await callRoute(listWorkspacesRoute, url, { cookie });
    expect(listed.status).toBe(200);
    expect(listed.body.workspaces).toHaveLength(3);
    expect(listed.body.workspaces.map((workspace: any) => workspace.slug)).toEqual(['default', 'landing-pages', 'landing-pages-2']);
    expect(listed.body.workspaces[0]).toMatchObject({
      name: 'Default',
      isDefault: true,
      role: 'ADMIN',
      memberCount: 1,
      websiteCount: 0,
    });
    expect(listed.body.workspaces[1]).toMatchObject({ description: 'Campaign landing pages', role: 'ADMIN' });

    // Editors cannot create in another organization's workspace list either (404 before anything else).
    const outsider = await setupOrg('Other Org');
    expect((await callRoute(listWorkspacesRoute, url, { cookie: outsider.cookie })).status).toBe(404);
    expect((await callRoute(createWorkspaceRoute, url, { method: 'POST', cookie: outsider.cookie, body: { name: 'Planted' } })).status).toBe(404);
  });

  it('returns workspace details with effective roles, permissions and explicit members only where access allows', async () => {
    const { owner, cookie, org } = await setupOrg('Acme Inc', 'Default');
    await upgradePlan(org.organizationId, 'starter');
    const blog = await db.workspace.create({
      data: { organizationId: org.organizationId, name: 'Blog', slug: 'blog', description: 'Editorial' },
    });
    const editor = await createTestUser({ email: uniqueEmail('editor'), name: 'Ed Editor' });
    const editorCookie = (await sessionFor(editor)).cookie;
    await addOrgMember(org.organizationId, editor, 'EDITOR', { id: blog.id, role: 'EDITOR' });
    const viewer = await createTestUser({ email: uniqueEmail('viewer'), name: 'Vic Viewer' });
    const viewerCookie = (await sessionFor(viewer)).cookie;
    await addOrgMember(org.organizationId, viewer, 'VIEWER');

    // Owner: full details, effective role ADMIN through organization ownership.
    const asOwner = await callRoute(getWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, { cookie });
    expect(asOwner.status).toBe(200);
    expect(asOwner.body.workspace).toMatchObject({
      id: org.workspaceId,
      organizationId: org.organizationId,
      organizationName: 'Acme Inc',
      name: 'Default',
      slug: 'default',
      isDefault: true,
    });
    expect(asOwner.body.role).toBe('ADMIN');
    expect(asOwner.body.orgRole).toBe('OWNER');
    expect(asOwner.body.permissions).toContain('workspace:delete');
    expect(asOwner.body.permissions).toContain('website:publish');
    expect(asOwner.body.members).toEqual([
      expect.objectContaining({
        userId: owner.id,
        role: 'ADMIN',
        implicit: false,
        user: { id: owner.id, name: 'Owner Person', email: owner.email, avatarUrl: null },
      }),
    ]);

    // Organization admins see every workspace; non-admins only the ones they belong to.
    const ownerList = await callRoute(listWorkspacesRoute, `/api/organizations/${org.organizationId}/workspaces`, { cookie });
    expect(ownerList.body.workspaces.map((workspace: any) => workspace.slug)).toEqual(['default', 'blog']);
    expect(ownerList.body.workspaces.find((workspace: any) => workspace.slug === 'blog')).toMatchObject({ memberCount: 1, websiteCount: 0 });

    const editorList = await callRoute(listWorkspacesRoute, `/api/organizations/${org.organizationId}/workspaces`, { cookie: editorCookie });
    expect(editorList.status).toBe(200);
    expect(editorList.body.workspaces).toEqual([expect.objectContaining({ id: blog.id, slug: 'blog', role: 'EDITOR' })]);

    // Editor can read the workspace they belong to (with their workspace role) but not the other one.
    const editorBlog = await callRoute(getWorkspaceRoute, `/api/workspaces/${blog.id}`, { cookie: editorCookie });
    expect(editorBlog.status).toBe(200);
    expect(editorBlog.body.role).toBe('EDITOR');
    expect(editorBlog.body.orgRole).toBe('EDITOR');
    expect(editorBlog.body.permissions).toContain('website:update');
    expect(editorBlog.body.permissions).not.toContain('workspace:update');
    expect(editorBlog.body.permissions).not.toContain('org:update');
    const editorDefault = await callRoute(getWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, { cookie: editorCookie });
    expect(editorDefault.status).toBe(403);
    expect(editorDefault.body.error.code).toBe('FORBIDDEN');

    // A viewer with no workspace membership sees an empty list and is refused on every workspace.
    const viewerList = await callRoute(listWorkspacesRoute, `/api/organizations/${org.organizationId}/workspaces`, { cookie: viewerCookie });
    expect(viewerList.status).toBe(200);
    expect(viewerList.body.workspaces).toEqual([]);
    expect((await callRoute(getWorkspaceRoute, `/api/workspaces/${blog.id}`, { cookie: viewerCookie })).status).toBe(403);
    expect((await callRoute(getWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, { cookie: viewerCookie })).status).toBe(403);

    // Outsiders get 404 (not 403) so workspace existence is not disclosed.
    const outsider = await setupOrg('Other Org');
    expect((await callRoute(getWorkspaceRoute, `/api/workspaces/${blog.id}`, { cookie: outsider.cookie })).status).toBe(404);
    expect((await callRoute(patchWorkspaceRoute, `/api/workspaces/${blog.id}`, { method: 'PATCH', cookie: outsider.cookie, body: { name: 'Stolen' } })).status).toBe(404);
    expect((await callRoute(getWorkspaceRoute, `/api/workspaces/${blog.id}`)).status).toBe(401);
  });

  it('updates workspace name and description with validation and permission checks', async () => {
    const { owner, cookie, org } = await setupOrg('Acme Inc', 'Default');
    await upgradePlan(org.organizationId, 'starter');

    const editor = await createTestUser({ email: uniqueEmail('editor') });
    const editorCookie = (await sessionFor(editor)).cookie;
    // An editor in the organization who is an ADMIN of this workspace may update it.
    await addOrgMember(org.organizationId, editor, 'EDITOR', { id: org.workspaceId, role: 'ADMIN' });
    const writer = await createTestUser({ email: uniqueEmail('writer') });
    const writerCookie = (await sessionFor(writer)).cookie;
    await addOrgMember(org.organizationId, writer, 'EDITOR', { id: org.workspaceId, role: 'EDITOR' });

    const asOwner = await callRoute(patchWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, {
      method: 'PATCH',
      cookie,
      body: { name: 'Growth Marketing', description: 'Demand generation' },
    });
    expect(asOwner.status).toBe(200);
    expect(asOwner.body.workspace).toMatchObject({
      id: org.workspaceId,
      name: 'Growth Marketing',
      description: 'Demand generation',
      isDefault: true,
      slug: 'default', // slug is stable once created
    });
    const stored = await db.workspace.findUniqueOrThrow({ where: { id: org.workspaceId } });
    expect(stored.name).toBe('Growth Marketing');
    expect(stored.description).toBe('Demand generation');
    const audit = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'workspace.updated' } });
    expect(audit.targetId).toBe(org.workspaceId);
    expect(audit.metadata).toEqual({ fields: ['name', 'description'] });
    expect(audit.actorId).toBe(owner.id);

    // Workspace ADMIN (non-org-admin) may update; workspace EDITOR may not.
    const asWorkspaceAdmin = await callRoute(patchWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, {
      method: 'PATCH',
      cookie: editorCookie,
      body: { description: null },
    });
    expect(asWorkspaceAdmin.status).toBe(200);
    expect(asWorkspaceAdmin.body.workspace.description).toBeNull();
    expect((await db.workspace.findUniqueOrThrow({ where: { id: org.workspaceId } })).description).toBeNull();

    const asWriter = await callRoute(patchWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, {
      method: 'PATCH',
      cookie: writerCookie,
      body: { name: 'Writer Rename' },
    });
    expect(asWriter.status).toBe(403);
    expect(asWriter.body.error.code).toBe('FORBIDDEN');

    // Validation: empty body, bad name, description too long.
    expect((await callRoute(patchWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, { method: 'PATCH', cookie, body: {} })).status).toBe(422);
    expect((await callRoute(patchWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, { method: 'PATCH', cookie, body: { name: ' ' } })).status).toBe(422);
    expect(
      (await callRoute(patchWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, { method: 'PATCH', cookie, body: { description: 'x'.repeat(201) } })).status,
    ).toBe(422);
    expect((await db.workspace.findUniqueOrThrow({ where: { id: org.workspaceId } })).name).toBe('Growth Marketing');

    // Unknown workspace id.
    expect((await callRoute(patchWorkspaceRoute, '/api/workspaces/missing', { method: 'PATCH', cookie, body: { name: 'Nope' } })).status).toBe(404);
  });

  it('grants, changes and revokes workspace access for existing organization members only', async () => {
    const { owner, cookie, org } = await setupOrg('Acme Inc', 'Default');
    const editor = await createTestUser({ email: uniqueEmail('editor'), name: 'Ed Editor' });
    const editorCookie = (await sessionFor(editor)).cookie;
    await addOrgMember(org.organizationId, editor, 'EDITOR');
    const viewer = await createTestUser({ email: uniqueEmail('viewer'), name: 'Vic Viewer' });
    const viewerCookie = (await sessionFor(viewer)).cookie;
    await addOrgMember(org.organizationId, viewer, 'VIEWER');
    const outsider = await createTestUser({ email: uniqueEmail('outsider') });
    const outsiderCookie = (await sessionFor(outsider)).cookie;
    const base = `/api/workspaces/${org.workspaceId}/members`;

    // Viewers without workspace access cannot even list members; anonymous users are unauthorized.
    expect((await callRoute(listWorkspaceMembersRoute, base, { cookie: viewerCookie })).status).toBe(403);
    expect((await callRoute(listWorkspaceMembersRoute, base)).status).toBe(401);
    expect((await callRoute(addWorkspaceMemberRoute, base, { method: 'POST', cookie: editorCookie, body: { userId: viewer.id, role: 'VIEWER' } })).status).toBe(403);

    // Owner grants the editor EDITOR access.
    const granted = await callRoute(addWorkspaceMemberRoute, base, {
      method: 'POST',
      cookie,
      body: { userId: editor.id, role: 'EDITOR' },
    });
    expect(granted.status).toBe(201);
    expect(granted.body.message).toBe('Workspace access granted.');
    expect(granted.body.member).toMatchObject({
      userId: editor.id,
      role: 'EDITOR',
      implicit: false,
      user: { id: editor.id, name: 'Ed Editor', email: editor.email, avatarUrl: null },
    });
    const memberId: string = granted.body.member.id;
    expect(await db.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: org.workspaceId, userId: editor.id } } })).not.toBeNull();

    // Audit + notification + email.
    const addedAudit = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'workspace.member_added' } });
    expect(addedAudit.targetId).toBe(editor.id);
    expect(addedAudit.metadata).toEqual({ workspaceId: org.workspaceId, role: 'EDITOR' });
    const notification = await db.notification.findFirstOrThrow({ where: { userId: editor.id, type: 'team.workspace_access_granted' } });
    expect(notification.title).toBe('You were added to Default');
    expect(notification.body).toContain('Owner Person added you to the Default workspace as Editor.');
    expect(notification.link).toBe('/dashboard');
    const mail = await latestEmail(editor.email, 'team.workspace_access_granted');
    expect(mail.status).toBe('SENT');

    // Adding the same user again updates their role (upsert) instead of duplicating the row.
    const regrant = await callRoute(addWorkspaceMemberRoute, base, {
      method: 'POST',
      cookie,
      body: { userId: editor.id, role: 'VIEWER' },
    });
    expect(regrant.status).toBe(201);
    expect(regrant.body.member).toMatchObject({ id: memberId, role: 'VIEWER' });
    expect(await db.workspaceMember.count({ where: { workspaceId: org.workspaceId, userId: editor.id } })).toBe(1);

    // Non-organization members, invalid roles and missing users are rejected.
    const nonMember = await callRoute(addWorkspaceMemberRoute, base, { method: 'POST', cookie, body: { userId: outsider.id, role: 'VIEWER' } });
    expect(nonMember.status).toBe(404);
    expect(nonMember.body.error.message).toBe('Organization member not found.');
    expect((await callRoute(addWorkspaceMemberRoute, base, { method: 'POST', cookie, body: { userId: editor.id, role: 'OWNER' } })).status).toBe(422);
    expect((await callRoute(addWorkspaceMemberRoute, base, { method: 'POST', cookie, body: { userId: 'ghost', role: 'VIEWER' } })).status).toBe(404);

    // Outsiders cannot read or modify members of a workspace they do not belong to.
    expect((await callRoute(listWorkspaceMembersRoute, base, { cookie: outsiderCookie })).status).toBe(404);
    expect((await callRoute(addWorkspaceMemberRoute, base, { method: 'POST', cookie: outsiderCookie, body: { userId: outsider.id, role: 'ADMIN' } })).status).toBe(404);

    // Listing shows explicit memberships (owner + editor).
    const members = await callRoute(listWorkspaceMembersRoute, base, { cookie });
    expect(members.status).toBe(200);
    expect(members.body.members.map((member: any) => [member.user.email, member.role])).toEqual([
      [owner.email, 'ADMIN'],
      [editor.email, 'VIEWER'],
    ]);

    // Granting the viewer workspace ADMIN lets them manage members despite being an org VIEWER.
    expect((await callRoute(addWorkspaceMemberRoute, base, { method: 'POST', cookie, body: { userId: viewer.id, role: 'ADMIN' } })).status).toBe(201);
    const viewerAdminList = await callRoute(listWorkspaceMembersRoute, base, { cookie: viewerCookie });
    expect(viewerAdminList.status).toBe(200);
    expect(viewerAdminList.body.members).toHaveLength(3);

    // Change the editor's workspace role.
    const patched = await callRoute(patchWorkspaceMemberRoute, `${base}/${memberId}`, {
      method: 'PATCH',
      cookie: viewerCookie,
      body: { role: 'DESIGNER' },
    });
    expect(patched.status).toBe(200);
    expect(patched.body).toEqual({ member: { id: memberId, role: 'DESIGNER' } });
    expect((await db.workspaceMember.findUniqueOrThrow({ where: { id: memberId } })).role).toBe('DESIGNER');
    const roleAudit = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'workspace.member_role_changed' } });
    expect(roleAudit.metadata).toEqual({ workspaceId: org.workspaceId, from: 'VIEWER', to: 'DESIGNER' });
    expect(roleAudit.actorId).toBe(viewer.id);
    expect(await db.notification.count({ where: { userId: editor.id, type: 'team.workspace_role_changed' } })).toBe(1);
    // Two grant notifications: the original grant and the role update via the add endpoint.
    expect(await db.notification.count({ where: { userId: editor.id, type: 'team.workspace_access_granted' } })).toBe(2);

    // Setting the same role is a no-op and writes no extra audit row.
    const auditCountBefore = await db.auditLog.count({ where: { organizationId: org.organizationId, action: 'workspace.member_role_changed' } });
    const same = await callRoute(patchWorkspaceMemberRoute, `${base}/${memberId}`, { method: 'PATCH', cookie, body: { role: 'DESIGNER' } });
    expect(same.status).toBe(200);
    expect(await db.auditLog.count({ where: { organizationId: org.organizationId, action: 'workspace.member_role_changed' } })).toBe(auditCountBefore);

    // A member id from a different workspace is not found.
    const other = await setupOrg('Other Org');
    const otherMember = await db.workspaceMember.findFirstOrThrow({ where: { workspaceId: other.org.workspaceId } });
    expect((await callRoute(patchWorkspaceMemberRoute, `${base}/${otherMember.id}`, { method: 'PATCH', cookie, body: { role: 'VIEWER' } })).status).toBe(404);
    expect((await callRoute(removeWorkspaceMemberRoute, `${base}/${otherMember.id}`, { method: 'DELETE', cookie })).status).toBe(404);
    expect((await callRoute(patchWorkspaceMemberRoute, `${base}/${memberId}`, { method: 'PATCH', cookie, body: { role: 'OWNER' } })).status).toBe(422);

    // Remove the editor's access: row deleted, audit + notification recorded, access lost immediately.
    const removed = await callRoute(removeWorkspaceMemberRoute, `${base}/${memberId}`, { method: 'DELETE', cookie: viewerCookie });
    expect(removed.status).toBe(200);
    expect(removed.body).toEqual({ removed: true });
    expect(await db.workspaceMember.findUnique({ where: { id: memberId } })).toBeNull();
    const removeAudit = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'workspace.member_removed' } });
    expect(removeAudit.targetId).toBe(editor.id);
    expect(await db.notification.count({ where: { userId: editor.id, type: 'team.workspace_access_removed' } })).toBe(1);
    expect((await callRoute(getWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, { cookie: editorCookie })).status).toBe(403);
    expect((await callRoute(removeWorkspaceMemberRoute, `${base}/${memberId}`, { method: 'DELETE', cookie })).status).toBe(404);
  });

  it('deletes workspaces with typed confirmation, never the last one and never one that still has websites', async () => {
    const { owner, cookie, org } = await setupOrg('Acme Inc', 'Default');
    await upgradePlan(org.organizationId, 'starter');

    const blog = await db.workspace.create({
      data: { organizationId: org.organizationId, name: 'Blog', slug: 'blog' },
    });
    const website = await db.website.create({
      data: { organizationId: org.organizationId, workspaceId: blog.id, name: 'Blog Site', slug: 'blog-site', createdById: owner.id },
    });
    const editor = await createTestUser({ email: uniqueEmail('editor') });
    const editorCookie = (await sessionFor(editor)).cookie;
    // Workspace EDITOR (not ADMIN) can read the workspace but lacks workspace:delete.
    await addOrgMember(org.organizationId, editor, 'EDITOR', { id: blog.id, role: 'EDITOR' });

    const url = `/api/workspaces/${blog.id}`;

    // Wrong confirmation.
    const wrong = await callRoute(deleteWorkspaceRoute, url, { method: 'DELETE', cookie, body: { confirmation: 'Something Else' } });
    expect(wrong.status).toBe(422);
    expect(wrong.body.error.details[0].path).toBe('confirmation');
    expect((await db.workspace.findUniqueOrThrow({ where: { id: blog.id } })).deletedAt).toBeNull();

    // A workspace still containing websites cannot be deleted.
    const notEmpty = await callRoute(deleteWorkspaceRoute, url, { method: 'DELETE', cookie, body: { confirmation: 'Blog' } });
    expect(notEmpty.status).toBe(409);
    expect(notEmpty.body.error.code).toBe('WORKSPACE_NOT_EMPTY');
    expect(notEmpty.body.error.message).toContain('1 website');

    // Once the website is removed, the workspace editor still cannot delete (lacks workspace:delete).
    await db.website.update({ where: { id: website.id }, data: { deletedAt: new Date() } });
    const byEditor = await callRoute(deleteWorkspaceRoute, url, { method: 'DELETE', cookie: editorCookie, body: { confirmation: 'Blog' } });
    expect(byEditor.status).toBe(403);
    expect(byEditor.body.error.code).toBe('FORBIDDEN');
    expect((await db.workspace.findUniqueOrThrow({ where: { id: blog.id } })).deletedAt).toBeNull();

    // Owner deletes with a case-insensitive typed confirmation.
    const deleted = await callRoute(deleteWorkspaceRoute, url, { method: 'DELETE', cookie, body: { confirmation: 'blog' } });
    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ deleted: true });
    const stored = await db.workspace.findUniqueOrThrow({ where: { id: blog.id } });
    expect(stored.deletedAt).not.toBeNull();
    expect(stored.isDefault).toBe(false);
    const audit = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.organizationId, action: 'workspace.deleted' } });
    expect(audit.targetId).toBe(blog.id);
    expect(audit.metadata).toEqual({ name: 'Blog' });

    // Deleted workspaces disappear from the API and can no longer be read or deleted again.
    expect((await callRoute(getWorkspaceRoute, url, { cookie })).status).toBe(404);
    expect((await callRoute(deleteWorkspaceRoute, url, { method: 'DELETE', cookie, body: { confirmation: 'Blog' } })).status).toBe(404);
    const listed = await callRoute(listWorkspacesRoute, `/api/organizations/${org.organizationId}/workspaces`, { cookie });
    expect(listed.body.workspaces.map((workspace: any) => workspace.slug)).toEqual(['default']);

    // The last remaining workspace can never be deleted.
    const last = await callRoute(deleteWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, {
      method: 'DELETE',
      cookie,
      body: { confirmation: 'Default' },
    });
    expect(last.status).toBe(409);
    expect(last.body.error.code).toBe('LAST_WORKSPACE');
    expect((await db.workspace.findUniqueOrThrow({ where: { id: org.workspaceId } })).deletedAt).toBeNull();

    // Deleting the default workspace promotes the oldest remaining one to default and updates the active context.
    const second = await db.workspace.create({
      data: { organizationId: org.organizationId, name: 'Secondary', slug: 'secondary' },
    });
    const deletedDefault = await callRoute(deleteWorkspaceRoute, `/api/workspaces/${org.workspaceId}`, {
      method: 'DELETE',
      cookie,
      body: { confirmation: 'Default' },
    });
    expect(deletedDefault.status).toBe(200);
    expect((await db.workspace.findUniqueOrThrow({ where: { id: second.id } })).isDefault).toBe(true);
    const context = await callRoute(getSession, '/api/auth/session', { cookie });
    expect(context.body.context.activeWorkspaceId).toBe(second.id);
    expect(context.body.context.workspaces.map((workspace: any) => workspace.id)).toEqual([second.id]);

    // Outsiders get 404 for delete attempts.
    const outsider = await setupOrg('Other Org');
    expect((await callRoute(deleteWorkspaceRoute, `/api/workspaces/${second.id}`, { method: 'DELETE', cookie: outsider.cookie, body: { confirmation: 'Secondary' } })).status).toBe(404);
  });
});
