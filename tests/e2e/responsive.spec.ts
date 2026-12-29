import { expect, test, type Page } from '@playwright/test';
import {
  E2E_ADMIN_EMAIL,
  E2E_ADMIN_PASSWORD,
  expectNoHorizontalOverflow,
  registerVerifyAndOnboard,
  submitLogin,
  uniqueEmail,
} from './helpers';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'laptop', width: 1024, height: 768 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 480, height: 800 },
  { name: 'small-mobile', width: 360, height: 740 },
] as const;

const PUBLIC_PAGES = ['/', '/pricing', '/features', '/login', '/register'] as const;

const APP_PAGES: ReadonlyArray<{ route: string; testId: string }> = [
  { route: '/dashboard', testId: 'dashboard' },
  { route: '/team', testId: 'team-page' },
  { route: '/activity', testId: 'activity-page' },
  { route: '/notifications', testId: 'notifications-page' },
  { route: '/settings/profile', testId: 'settings-profile' },
  { route: '/settings/security', testId: 'settings-security' },
  { route: '/settings/organization', testId: 'settings-organization' },
  { route: '/settings/workspaces', testId: 'settings-workspaces' },
  { route: '/settings/billing', testId: 'settings-billing' },
];

const ADMIN_PAGES: ReadonlyArray<{ route: string; testId: string }> = [
  { route: '/admin', testId: 'admin-overview' },
  { route: '/admin/users', testId: 'admin-users' },
  { route: '/admin/organizations', testId: 'admin-organizations' },
  { route: '/admin/audit-logs', testId: 'admin-audit-logs' },
];

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
}

test.describe('Responsive layout', () => {
  for (const viewport of VIEWPORTS) {
    test(`public pages fit ${viewport.width}x${viewport.height} without horizontal scrolling`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
      const page = await context.newPage();
      for (const route of PUBLIC_PAGES) {
        await page.goto(route);
        await expect(page.locator('h1').first(), `${route} heading`).toBeVisible();
        await settle(page);
        await expectNoHorizontalOverflow(page, `${route} at ${viewport.width}x${viewport.height}`);
      }
      await context.close();
    });
  }

  test('the marketing navigation collapses into a working drawer on small screens', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();

    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('heading', { name: 'Menu' })).toBeVisible();
    for (const label of ['Features', 'Pricing', 'About', 'FAQ', 'Get started free', 'Sign in']) {
      await expect(drawer.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
    await expectNoHorizontalOverflow(page, 'home with the marketing drawer open at 360px');

    await drawer.getByRole('link', { name: 'Pricing', exact: true }).click();
    await expect(page).toHaveURL(/\/pricing$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /pricing/i }).first()).toBeVisible();
  });

  test('authenticated tenant pages fit every viewport and the app drawer navigates on mobile', async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const email = uniqueEmail('responsive');
    await registerVerifyAndOnboard(page, {
      prefix: 'responsive',
      name: 'Riley Responsive',
      email,
      organizationName: 'Viewport Studio',
      workspaceName: 'Main',
    });

    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      for (const { route, testId } of APP_PAGES) {
        await page.goto(route);
        await expect(page.getByTestId(testId), `${route} root at ${viewport.width}px`).toBeVisible({ timeout: 20_000 });
        await settle(page);
        await expectNoHorizontalOverflow(page, `${route} at ${viewport.width}x${viewport.height}`);
      }
    }

    // At phone width the desktop sidebar is hidden and navigation happens through the drawer.
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/dashboard');
    await expect(page.getByTestId('dashboard')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('aside')).toBeHidden();
    await page.getByTestId('mobile-menu-button').click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByTestId('org-switcher')).toContainText('Viewport Studio');
    await expect(drawer.getByTestId('nav-team')).toBeVisible();
    await expect(drawer.getByTestId('nav-activity')).toBeVisible();
    await expect(drawer.getByTestId('nav-settings')).toBeVisible();
    await expect(drawer.getByTestId('sidebar-signout')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'dashboard with the app drawer open at 360px');

    await drawer.getByTestId('nav-team').click();
    await expect(page).toHaveURL(/\/team$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('team-page')).toBeVisible({ timeout: 20_000 });
    await settle(page);
    await expectNoHorizontalOverflow(page, '/team reached through the mobile drawer at 360px');

    // The user menu is reachable at the smallest width and opens without overflowing.
    await page.getByTestId('user-menu').click();
    await expect(page.getByTestId('user-menu-signout')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'team page with the account menu open at 360px');
  });

  test('the admin console fits every viewport', async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await submitLogin(page, { email: E2E_ADMIN_EMAIL, password: E2E_ADMIN_PASSWORD });
    await expect(page).toHaveURL(/\/admin$/, { timeout: 20_000 });
    await expect(page.getByTestId('admin-overview')).toBeVisible({ timeout: 20_000 });

    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      for (const { route, testId } of ADMIN_PAGES) {
        await page.goto(route);
        await expect(page.getByTestId(testId), `${route} root at ${viewport.width}px`).toBeVisible({ timeout: 20_000 });
        await settle(page);
        await expectNoHorizontalOverflow(page, `${route} at ${viewport.width}x${viewport.height}`);
        await expect(page.getByTestId('admin-signout')).toBeVisible();
      }
    }
    await context.close();
  });
});
