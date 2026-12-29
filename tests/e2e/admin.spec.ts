import { expect, test } from '@playwright/test';
import {
  dbQuery,
  E2E_ADMIN_EMAIL,
  E2E_ADMIN_PASSWORD,
  registerVerifyAndOnboard,
  submitLogin,
  TEST_PASSWORD,
  uniqueEmail,
} from './helpers';

test.describe('Platform administration', () => {
  test('the seeded platform admin lands on the admin console after sign-in and is not sent to tenant onboarding', async ({
    page,
  }) => {
    await submitLogin(page, { email: E2E_ADMIN_EMAIL, password: E2E_ADMIN_PASSWORD });
    await expect(page).toHaveURL(/\/admin$/, { timeout: 20_000 });
    await expect(page.getByTestId('admin-overview')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Platform overview' })).toBeVisible();

    for (const id of ['admin-nav-overview', 'admin-nav-users', 'admin-nav-organizations', 'admin-nav-audit-logs']) {
      await expect(page.getByTestId(id)).toBeVisible();
    }
    // Platform metrics are rendered from persisted data.
    await expect(page.getByText('Active sessions').first()).toBeVisible();
    await expect(page.getByText('Organizations').first()).toBeVisible();
    await expect(page.getByText('Websites').first()).toBeVisible();
    await expect(page.getByText('Paid subscriptions').first()).toBeVisible();
    await expect(page.getByText('Monthly recurring revenue').first()).toBeVisible();

    // Each admin section loads its real data.
    await page.getByTestId('admin-nav-organizations').click();
    await expect(page).toHaveURL(/\/admin\/organizations$/);
    await expect(page.getByTestId('admin-organizations')).toBeVisible();
    await expect(page.getByTestId('admin-org-search')).toBeVisible();

    await page.getByTestId('admin-nav-audit-logs').click();
    await expect(page).toHaveURL(/\/admin\/audit-logs$/);
    await expect(page.getByTestId('admin-audit-logs')).toBeVisible();
    await expect(page.getByTestId('admin-audit-action')).toBeVisible();

    // Signing out from the admin console ends the session and returns to login.
    await page.getByTestId('admin-signout').click();
    await expect(page).toHaveURL(/\/login$/, { timeout: 20_000 });
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin$/);
  });

  test('the admin console is invisible to tenant users and its routes return 404 for them', async ({ page }) => {
    await registerVerifyAndOnboard(page, {
      prefix: 'tenant',
      name: 'Tina Tenant',
      organizationName: 'Tenant Co',
    });
    await expect(page.getByTestId('nav-admin')).toHaveCount(0);
    // Direct navigation is not found (not a redirect, not a permission page that leaks existence).
    const response = await page.goto('/admin');
    expect(response?.status()).toBe(404);
    const usersResponse = await page.goto('/admin/users');
    expect(usersResponse?.status()).toBe(404);
  });

  test('an admin can suspend and reactivate a user; suspension revokes the live session and blocks sign-in', async ({
    page,
    browser,
  }) => {
    // A real tenant user signed in on another device.
    const targetContext = await browser.newContext();
    const targetPage = await targetContext.newPage();
    const targetEmail = uniqueEmail('suspect');
    await registerVerifyAndOnboard(targetPage, {
      prefix: 'suspect',
      name: 'Sam Suspect',
      email: targetEmail,
      organizationName: 'Suspect Labs',
    });
    await expect(targetPage.getByTestId('dashboard')).toBeVisible();

    // Platform admin signs in and finds the user through the directory search.
    await submitLogin(page, { email: E2E_ADMIN_EMAIL, password: E2E_ADMIN_PASSWORD });
    await expect(page).toHaveURL(/\/admin$/, { timeout: 20_000 });
    await page.getByTestId('admin-nav-users').click();
    await expect(page).toHaveURL(/\/admin\/users$/);
    await expect(page.getByTestId('admin-users')).toBeVisible();
    await page.getByTestId('admin-user-search').fill(targetEmail);
    await page.getByTestId('admin-user-search').press('Enter');

    const row = page.getByTestId(`admin-user-row-${targetEmail}`);
    await expect(row).toBeVisible();
    await expect(row).toContainText('Sam Suspect');
    await expect(row).toContainText('Suspect Labs');
    await expect(row.getByTestId(`admin-suspend-${targetEmail}`)).toBeVisible();

    // Self-protection: the admin's own row has no suspend/activate control.
    await page.getByTestId('admin-user-search').fill(E2E_ADMIN_EMAIL);
    await page.getByTestId('admin-user-search').press('Enter');
    await expect(page.getByTestId(`admin-user-row-${E2E_ADMIN_EMAIL}`)).toBeVisible();
    await expect(page.getByTestId(`admin-suspend-${E2E_ADMIN_EMAIL}`)).toHaveCount(0);
    await expect(page.getByTestId(`admin-activate-${E2E_ADMIN_EMAIL}`)).toHaveCount(0);

    // Back to the target user: suspend via the confirmation dialog.
    await page.getByTestId('admin-user-search').fill(targetEmail);
    await page.getByTestId('admin-user-search').press('Enter');
    await expect(row).toBeVisible();
    await row.getByTestId(`admin-suspend-${targetEmail}`).click();
    await expect(page.getByRole('heading', { name: 'Suspend Sam Suspect?' })).toBeVisible();
    await page.getByRole('button', { name: 'Suspend user', exact: true }).click();
    await expect(page.getByText('User suspended and signed out of all sessions.')).toBeVisible();
    await expect(row.getByTestId(`admin-activate-${targetEmail}`)).toBeVisible();
    await expect(row).toContainText('Suspended');

    const suspended = await dbQuery<{ status: string; revoked: string }>(
      `SELECT u.status::text AS status,
              (SELECT count(*)::text FROM "Session" s WHERE s."userId" = u.id AND s."revokedAt" IS NULL) AS revoked
       FROM "User" u WHERE u.email = $1`,
      [targetEmail],
    );
    expect(suspended[0]?.status).toBe('SUSPENDED');
    expect(Number(suspended[0]?.revoked)).toBe(0);

    // The target's existing browser session is dead: the stale cookie no longer grants access and the
    // server-side session check sends the browser to the login page (no redirect loop).
    await targetPage.goto('/dashboard');
    await expect(targetPage).toHaveURL(/\/login(\?next=%2Fdashboard)?$/, { timeout: 20_000 });
    await expect(targetPage.locator('#email')).toBeVisible();
    // Signing in again is refused with a clear suspension message.
    await targetPage.locator('#email').fill(targetEmail);
    await targetPage.locator('#password').fill(TEST_PASSWORD);
    await targetPage.getByTestId('login-submit').click();
    await expect(targetPage.getByText('This account has been suspended. Please contact support.')).toBeVisible();
    await expect(targetPage).toHaveURL(/\/login/);

    // The audit log records the suspension with the acting admin as actor.
    await page.getByTestId('admin-nav-audit-logs').click();
    await page.getByTestId('admin-audit-action').selectOption('admin.user_suspended');
    const auditRow = page.getByTestId('admin-audit-row').filter({ hasText: 'User suspended' }).first();
    await expect(auditRow).toBeVisible();
    await expect(auditRow).toContainText(E2E_ADMIN_EMAIL);
    await expect(auditRow).toContainText(targetEmail);

    // Reactivate the user: access is restored immediately.
    await page.getByTestId('admin-nav-users').click();
    await page.getByTestId('admin-user-search').fill(targetEmail);
    await page.getByTestId('admin-user-search').press('Enter');
    await expect(row).toBeVisible();
    await row.getByTestId(`admin-activate-${targetEmail}`).click();
    await expect(page.getByRole('heading', { name: 'Reactivate Sam Suspect?' })).toBeVisible();
    await page.getByRole('button', { name: 'Activate user', exact: true }).click();
    await expect(page.getByText('User reactivated.')).toBeVisible();
    await expect(row.getByTestId(`admin-suspend-${targetEmail}`)).toBeVisible();
    await expect(row).not.toContainText('Suspended');

    const activated = await dbQuery<{ status: string }>(`SELECT status::text AS status FROM "User" WHERE email = $1`, [targetEmail]);
    expect(activated[0]?.status).toBe('ACTIVE');
    const auditActions = await dbQuery<{ action: string; actorEmail: string | null }>(
      `SELECT a.action, a."actorEmail" FROM "AuditLog" a JOIN "User" u ON u.id = a."targetId"
       WHERE u.email = $1 AND a.action LIKE 'admin.%' ORDER BY a."createdAt" ASC`,
      [targetEmail],
    );
    expect(auditActions.map((row) => row.action)).toEqual(['admin.user_suspended', 'admin.user_activated']);
    expect(auditActions.every((row) => row.actorEmail === E2E_ADMIN_EMAIL)).toBe(true);

    // The user can sign in again and lands on their dashboard.
    await targetPage.locator('#password').fill(TEST_PASSWORD);
    await targetPage.getByTestId('login-submit').click();
    await expect(targetPage).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
    await expect(targetPage.getByTestId('dashboard')).toBeVisible();
    await expect(targetPage.getByRole('heading', { name: 'Welcome back, Sam' })).toBeVisible();

    await targetContext.close();
  });

  test('admin directories search organizations and audit logs', async ({ page, browser }) => {
    // Create an organization to search for.
    const context = await browser.newContext();
    const tenantPage = await context.newPage();
    const ownerEmail = uniqueEmail('directory');
    await registerVerifyAndOnboard(tenantPage, {
      prefix: 'directory',
      name: 'Dana Directory',
      email: ownerEmail,
      organizationName: 'Zephyr Robotics',
    });
    await tenantPage.goto('/settings/organization');
    await expect(tenantPage.getByTestId('settings-organization')).toBeVisible();
    await context.close();

    await submitLogin(page, { email: E2E_ADMIN_EMAIL, password: E2E_ADMIN_PASSWORD });
    await expect(page).toHaveURL(/\/admin$/, { timeout: 20_000 });

    // Organizations directory with live search.
    await page.getByTestId('admin-nav-organizations').click();
    await page.getByTestId('admin-org-search').fill('Zephyr');
    await page.getByTestId('admin-org-search').press('Enter');
    const orgRow = page.getByTestId('admin-org-row-zephyr-robotics');
    await expect(orgRow).toBeVisible();
    await expect(orgRow).toContainText('Zephyr Robotics');
    await expect(orgRow).toContainText('Dana Directory');
    await page.getByTestId('admin-org-search').fill('no-such-organization-xyz');
    await page.getByTestId('admin-org-search').press('Enter');
    await expect(page.getByText('No organizations found')).toBeVisible();
    await expect(page.getByTestId('admin-org-row-zephyr-robotics')).toHaveCount(0);

    // Audit logs: free-text search by the actor's email returns the tenant's real events.
    await page.getByTestId('admin-nav-audit-logs').click();
    await expect(page.getByTestId('admin-audit-logs')).toBeVisible();
    await page.getByTestId('admin-audit-search').fill(ownerEmail);
    await page.getByTestId('admin-audit-search').press('Enter');
    const createdRow = page.getByTestId('admin-audit-row').filter({ hasText: 'Organization created' }).first();
    await expect(createdRow).toBeVisible();
    await expect(createdRow).toContainText('Zephyr Robotics');
    await expect(createdRow).toContainText('Dana Directory');
    // Unrelated actions from other actors are excluded by the search.
    await expect(page.getByTestId('admin-audit-row').filter({ hasText: 'User suspended' })).toHaveCount(0);

    // The action filter narrows to a single event type.
    await page.getByTestId('admin-audit-search').fill('');
    await page.getByTestId('admin-audit-search').press('Enter');
    await page.getByTestId('admin-audit-action').selectOption('organization.created');
    await expect(page.getByTestId('admin-audit-row').filter({ hasText: 'Organization created' }).first()).toBeVisible();
    for (const rowText of await page.getByTestId('admin-audit-row').allInnerTexts()) {
      expect(rowText).toContain('organization.created');
    }

    // The admin console signs out cleanly back to the login page.
    await page.getByTestId('admin-signout').click();
    await expect(page).toHaveURL(/\/login$/, { timeout: 20_000 });
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin$/);
  });
});
