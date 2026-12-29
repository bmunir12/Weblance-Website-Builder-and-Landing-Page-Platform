import { expect, test } from '@playwright/test';
import {
  dbQuery,
  emailLink,
  latestEmail,
  registerVerifyAndOnboard,
  signOutViaUi,
  TEST_PASSWORD,
  uniqueEmail,
} from './helpers';

test.describe('Team invitations and roles', () => {
  test('an owner invites a teammate who signs up through the link, then changes their role and removes them', async ({
    page,
    browser,
  }) => {
    const ownerEmail = uniqueEmail('owner');
    await registerVerifyAndOnboard(page, {
      prefix: 'owner',
      name: 'Olivia Owner',
      email: ownerEmail,
      organizationName: 'Nimbus Studio',
      workspaceName: 'Client Work',
    });

    // Team page lists the owner as the only member.
    await page.getByTestId('nav-team').click();
    await expect(page).toHaveURL(/\/team$/);
    await expect(page.getByTestId('team-page')).toBeVisible();
    await expect(page.getByTestId(`member-row-${ownerEmail}`)).toBeVisible();
    await expect(page.getByTestId(`member-row-${ownerEmail}`)).toContainText('Owner');
    await expect(page.getByText('No pending invitations')).toBeVisible();

    // Invalid email is rejected in the browser without sending anything.
    await page.locator('#invite-email').fill('not-an-email');
    await page.getByTestId('invite-submit').click();
    await expect(page.getByText('Enter a valid email address.')).toBeVisible();

    // Invite a teammate as Editor with organization-wide access (the default role).
    const inviteeEmail = uniqueEmail('teammate');
    await page.locator('#invite-email').fill(inviteeEmail);
    await expect(page.locator('#invite-role')).toHaveValue('EDITOR');
    await page.getByTestId('invite-submit').click();
    const pendingRow = page.locator('li', { hasText: inviteeEmail }).first();
    await expect(pendingRow).toBeVisible();
    await expect(pendingRow).toContainText('Editor');
    await expect(page.getByText('1 pending', { exact: true })).toBeVisible();
    await expect(page.locator('#invite-email')).toHaveValue('');

    // The invitation email was really delivered with a working link.
    const email = await latestEmail(inviteeEmail, 'invitation');
    expect(email.status).toBe('SENT');
    const inviteLink = await emailLink(inviteeEmail, 'invitation');
    const invited = await dbQuery<{ role: string; status: string }>(
      `SELECT i.role::text AS role, i.status::text AS status FROM "Invitation" i WHERE lower(i.email) = lower($1) ORDER BY i."createdAt" DESC LIMIT 1`,
      [inviteeEmail],
    );
    expect(invited[0]).toMatchObject({ role: 'EDITOR', status: 'PENDING' });

    // The invitee opens the link in a clean browser and sees the real invitation details.
    const inviteeContext = await browser.newContext();
    const inviteePage = await inviteeContext.newPage();
    await inviteePage.goto(inviteLink);
    await expect(inviteePage.getByTestId('invitation-preview')).toBeVisible();
    await expect(inviteePage.getByRole('heading', { name: 'Join Nimbus Studio' })).toBeVisible();
    await expect(inviteePage.getByText('Olivia Owner invited you to collaborate on Weblance.')).toBeVisible();
    await expect(inviteePage.getByTestId('invitation-preview')).toContainText(inviteeEmail);
    await expect(inviteePage.getByTestId('invitation-preview')).toContainText('Editor');
    await expect(inviteePage.getByTestId('invitation-signin')).toBeVisible();

    // "Create an account" keeps the invitation as the destination after verification.
    await inviteePage.getByTestId('invitation-register').click();
    await expect(inviteePage).toHaveURL(/\/register\?next=/);
    await inviteePage.locator('#name').fill('Theo Teammate');
    await inviteePage.locator('#email').fill(inviteeEmail);
    await inviteePage.locator('#password').fill(TEST_PASSWORD);
    await inviteePage.getByTestId('accept-terms').click();
    await inviteePage.getByTestId('register-submit').click();
    await expect(inviteePage.getByTestId('register-success')).toBeVisible();

    const verifyLink = await emailLink(inviteeEmail, 'verify-email');
    await inviteePage.goto(verifyLink);
    // Verification signs the new user in and returns them straight to the invitation.
    await expect(inviteePage).toHaveURL(/\/accept-invitation\?token=/, { timeout: 20_000 });
    await expect(inviteePage.getByTestId('invitation-preview')).toBeVisible();
    await expect(inviteePage.getByTestId('invitation-preview')).toContainText('Signed in as');
    await inviteePage.getByTestId('accept-invitation').click();
    await expect(inviteePage).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
    await expect(inviteePage.getByTestId('dashboard')).toBeVisible();
    await expect(inviteePage.getByRole('heading', { name: 'Welcome back, Theo' })).toBeVisible();
    await expect(inviteePage.getByText('Nimbus Studio').first()).toBeVisible();
    await expect(inviteePage.getByTestId('org-switcher')).toContainText('Nimbus Studio');

    // An Editor can view the team but cannot invite or manage members.
    await inviteePage.getByTestId('nav-team').click();
    await expect(inviteePage.getByTestId('team-page')).toBeVisible();
    await expect(inviteePage.getByTestId(`member-row-${inviteeEmail}`)).toBeVisible();
    await expect(inviteePage.getByTestId(`member-row-${ownerEmail}`)).toBeVisible();
    await expect(inviteePage.getByTestId('invite-submit')).toHaveCount(0);
    await expect(inviteePage.getByTestId(`role-select-${ownerEmail}`)).toHaveCount(0);
    await expect(inviteePage.getByTestId(`role-select-${inviteeEmail}`)).toHaveCount(0);

    // Back in the owner's browser the pending invitation became a member.
    await page.reload();
    await expect(page.getByTestId(`member-row-${inviteeEmail}`)).toBeVisible();
    await expect(page.getByTestId(`member-row-${inviteeEmail}`)).toContainText('Theo Teammate');
    await expect(page.getByText('No pending invitations')).toBeVisible();
    const afterAccept = await dbQuery<{ status: string; acceptedById: string | null }>(
      `SELECT status::text AS status, "acceptedById" FROM "Invitation" WHERE lower(email) = lower($1) ORDER BY "createdAt" DESC LIMIT 1`,
      [inviteeEmail],
    );
    expect(afterAccept[0]?.status).toBe('ACCEPTED');
    expect(afterAccept[0]?.acceptedById).toBeTruthy();

    // Audit trail: the team activity feed shows the invitation and acceptance events.
    await page.getByTestId('nav-activity').click();
    await expect(page.getByTestId('activity-page')).toBeVisible();
    await expect(page.getByTestId('activity-item').filter({ hasText: 'Invitation accepted' })).toBeVisible();
    await expect(page.getByTestId('activity-item').filter({ hasText: 'Invitation sent' })).toBeVisible();

    // The owner promotes the teammate to Designer through the inline role selector.
    await page.getByTestId('nav-team').click();
    await expect(page.getByTestId(`role-select-${inviteeEmail}`)).toHaveValue('EDITOR');
    await page.getByTestId(`role-select-${inviteeEmail}`).selectOption('DESIGNER');
    await expect
      .poll(async () => {
        const rows = await dbQuery<{ role: string }>(
          `SELECT m.role::text AS role FROM "OrganizationMember" m JOIN "User" u ON u.id = m."userId" WHERE u.email = $1`,
          [inviteeEmail],
        );
        return rows[0]?.role;
      })
      .toBe('DESIGNER');
    await expect(page.getByTestId(`role-select-${inviteeEmail}`)).toHaveValue('DESIGNER');
    const roleAudit = await dbQuery<{ metadata: { from?: string; to?: string }; targetId: string | null }>(
      `SELECT a.metadata, a."targetId" FROM "AuditLog" a JOIN "Organization" o ON o.id = a."organizationId"
       WHERE a.action = 'member.role_changed' AND o.name = 'Nimbus Studio' ORDER BY a."createdAt" DESC LIMIT 1`,
    );
    expect(roleAudit).toHaveLength(1);
    expect(roleAudit[0]?.metadata).toEqual({ from: 'EDITOR', to: 'DESIGNER' });
    const invitee = await dbQuery<{ id: string }>(`SELECT id FROM "User" WHERE email = $1`, [inviteeEmail]);
    expect(roleAudit[0]?.targetId).toBe(invitee[0]?.id);

    // The teammate's next visit reflects the new role: the Team page now shows a Designer badge
    // (still read-only), and the owner's activity log records the change.
    await inviteePage.goto('/team');
    await expect(inviteePage.getByTestId('team-page')).toBeVisible();
    await expect(inviteePage.getByTestId(`member-row-${inviteeEmail}`)).toContainText('Designer');
    await expect(inviteePage.getByTestId(`role-select-${inviteeEmail}`)).toHaveCount(0);
    await inviteePage.getByTestId('nav-activity').click();
    await expect(inviteePage.getByTestId('activity-item').filter({ hasText: 'Member role changed' })).toBeVisible();

    // Removing the teammate revokes access immediately.
    await page.getByRole('button', { name: 'Remove Theo Teammate from the organization' }).click();
    await expect(page.getByRole('heading', { name: 'Remove Theo Teammate?' })).toBeVisible();
    await page.getByRole('button', { name: 'Remove member', exact: true }).click();
    await expect(page.getByTestId(`member-row-${inviteeEmail}`)).toHaveCount(0);

    // The removed user's session stays valid, but they no longer belong to any organization, so
    // tenant pages send them to onboarding.
    await inviteePage.goto('/team');
    await expect(inviteePage).toHaveURL(/\/onboarding$/, { timeout: 20_000 });
    await inviteeContext.close();

    // Cleanup check: the owner remains, no dangling session access for the removed member.
    const members = await dbQuery<{ email: string }>(
      `SELECT u.email FROM "OrganizationMember" m JOIN "User" u ON u.id = m."userId" JOIN "Organization" o ON o.id = m."organizationId" WHERE o.name = 'Nimbus Studio'`,
    );
    expect(members.map((row) => row.email)).toEqual([ownerEmail]);
  });

  test('an owner can cancel a pending invitation, rename the organization and see both in the activity log', async ({
    page,
    browser,
  }) => {
    const email = uniqueEmail('cancel-owner');
    await registerVerifyAndOnboard(page, {
      prefix: 'cancel-owner',
      name: 'Vera Vertex',
      email,
      organizationName: 'Vertex Agency',
      workspaceName: 'Main',
    });

    // Invite someone, then cancel the invitation from the pending list.
    const cancelledEmail = uniqueEmail('cancelled');
    await page.getByTestId('nav-team').click();
    await page.locator('#invite-email').fill(cancelledEmail);
    await page.getByTestId('invite-submit').click();
    const cancelRow = page.locator('li', { hasText: cancelledEmail }).first();
    await expect(cancelRow).toBeVisible();
    const inviteLink = await emailLink(cancelledEmail, 'invitation');

    await cancelRow.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Cancel this invitation?' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel invitation', exact: true }).click();
    await expect(page.getByText('No pending invitations')).toBeVisible();
    await expect(page.getByText('0 pending')).toBeVisible();

    // The cancelled link is refused in a clean browser.
    const visitorContext = await browser.newContext();
    const visitorPage = await visitorContext.newPage();
    await visitorPage.goto(inviteLink);
    await expect(visitorPage.getByTestId('invitation-invalid')).toBeVisible();
    await expect(visitorPage.getByText("This invitation isn't available")).toBeVisible();
    await expect(visitorPage.getByTestId('accept-invitation')).toHaveCount(0);
    await visitorContext.close();

    // Rename the organization in settings; the shell reflects the new name.
    await page.goto('/settings/organization');
    await expect(page.getByTestId('settings-organization')).toBeVisible();
    await expect(page.getByTestId('org-name-input')).toHaveValue('Vertex Agency');
    await page.getByTestId('org-name-input').fill('Vertex Agency Group');
    await page.getByTestId('org-save').click();
    await expect(page.getByText('Organization updated.')).toBeVisible();
    await expect(page.locator('header')).toContainText('Vertex Agency Group');
    const org = await dbQuery<{ name: string; slug: string }>(`SELECT name, slug FROM "Organization" WHERE slug = 'vertex-agency'`);
    expect(org[0]?.name).toBe('Vertex Agency Group');

    // Activity log records the real, persisted events (newest first).
    await page.getByTestId('nav-activity').click();
    await expect(page.getByTestId('activity-page')).toBeVisible();
    const items = page.getByTestId('activity-item');
    await expect(items.filter({ hasText: 'Organization updated' })).toBeVisible();
    await expect(items.filter({ hasText: 'Invitation cancelled' })).toBeVisible();
    await expect(items.filter({ hasText: 'Invitation sent' })).toBeVisible();
    await expect(items.filter({ hasText: 'Organization created' })).toBeVisible();

    // The persisted audit log contains matching rows with the owner as actor.
    const audits = await dbQuery<{ action: string; actorEmail: string }>(
      `SELECT a.action, a."actorEmail" FROM "AuditLog" a JOIN "Organization" o ON o.id = a."organizationId" WHERE o.slug = 'vertex-agency' ORDER BY a."createdAt" ASC`,
    );
    const actions = audits.map((row) => row.action);
    expect(actions).toEqual(
      expect.arrayContaining(['organization.created', 'workspace.created', 'invitation.created', 'invitation.cancelled', 'organization.updated']),
    );
    expect(audits.every((row) => row.actorEmail === email)).toBe(true);

    // Sign out works from the settings area too (shared shell).
    await signOutViaUi(page);
    await expect(page).toHaveURL(/\/login$/);
  });
});
