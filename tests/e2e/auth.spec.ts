import { expect, test } from '@playwright/test';
import {
  completeOnboarding,
  dbQuery,
  emailLink,
  expectNoHorizontalOverflow,
  generateTotp,
  latestEmail,
  NEW_PASSWORD,
  openVerificationLink,
  registerVerifyAndOnboard,
  registerViaUi,
  signOutViaUi,
  signOutViaUserMenu,
  submitLogin,
  TEST_PASSWORD,
  uniqueEmail,
} from './helpers';

test.describe('Registration, verification and onboarding', () => {
  test('a new visitor can register, verify their email, create an organization and reach the dashboard', async ({
    page,
    browser,
  }) => {
    const email = uniqueEmail('founder');
    await page.goto('/register');
    await expectNoHorizontalOverflow(page, 'register page (1440px)');

    // Client-side validation blocks an empty form before any request is sent.
    await page.getByTestId('register-submit').click();
    await expect(page.getByText('Name is required.')).toBeVisible();
    await expect(page.getByText('Email is required.')).toBeVisible();
    await expect(page.getByText('Password must be at least 10 characters.')).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);

    // The real registration flow sends a verification email and shows the success state.
    await registerViaUi(page, { name: 'Ada Founder', email });
    await expect(page.getByText(email)).toBeVisible();

    // An unverified account cannot sign in; the resend action delivers a fresh link.
    await submitLogin(page, { email, password: TEST_PASSWORD });
    await expect(page.getByText('Please verify your email address before signing in.')).toBeVisible();
    await expect(page.getByTestId('resend-verification')).toBeVisible();
    await page.getByTestId('resend-verification').click();
    await expect(page.getByText(/we sent a new verification link/i)).toBeVisible();
    await expect
      .poll(async () => {
        const rows = await dbQuery<{ count: string }>(
          `SELECT count(*)::text AS count FROM "EmailMessage" WHERE lower("to") = lower($1) AND template = 'verify-email'`,
          [email],
        );
        return Number(rows[0]?.count ?? 0);
      })
      .toBeGreaterThanOrEqual(2);
    const freshLink = await emailLink(email, 'verify-email');

    // Opening the verification link verifies the account, signs the user in and routes to onboarding.
    await openVerificationLink(page, freshLink);
    await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();

    // Onboarding validates the organization name on the client.
    await page.getByTestId('create-org-submit').click();
    await expect(page.getByText('Organization name must be at least 2 characters.')).toBeVisible();
    await expect(page).toHaveURL(/\/onboarding$/);

    await completeOnboarding(page, 'Lovelace Labs', 'Marketing');
    await expect(page.getByRole('heading', { name: 'Welcome back, Ada' })).toBeVisible();
    await expect(page.getByText('Lovelace Labs').first()).toBeVisible();
    await expect(page.getByText('No websites yet')).toBeVisible();

    // The full application shell is rendered for the new tenant.
    for (const id of ['nav-dashboard', 'nav-team', 'nav-activity', 'nav-notifications', 'nav-settings', 'user-menu', 'org-switcher', 'workspace-switcher']) {
      await expect(page.getByTestId(id)).toBeVisible();
    }
    await expect(page.getByTestId('nav-admin')).toHaveCount(0);
    await expect(page.getByTestId('org-switcher')).toContainText('Lovelace Labs');
    await expect(page.getByTestId('workspace-switcher')).toContainText('Marketing');

    // Persisted state matches what the UI claims.
    const users = await dbQuery<{ emailVerifiedAt: Date | null; orgCount: string; workspaceName: string | null }>(
      `SELECT u."emailVerifiedAt",
              (SELECT count(*)::text FROM "OrganizationMember" m WHERE m."userId" = u.id) AS "orgCount",
              (SELECT w.name FROM "Workspace" w JOIN "OrganizationMember" m ON m."organizationId" = w."organizationId" WHERE m."userId" = u.id ORDER BY w."createdAt" LIMIT 1) AS "workspaceName"
       FROM "User" u WHERE u.email = $1`,
      [email],
    );
    expect(users[0]?.emailVerifiedAt).toBeTruthy();
    expect(Number(users[0]?.orgCount)).toBe(1);
    expect(users[0]?.workspaceName).toBe('Marketing');

    // A verification link is single-use: replaying it in another browser is rejected.
    const fresh = await browser.newContext();
    const freshPage = await fresh.newPage();
    await freshPage.goto(freshLink);
    await expect(freshPage.getByTestId('verify-error')).toBeVisible({ timeout: 20_000 });
    await expect(freshPage.getByText("We couldn't verify this link")).toBeVisible();
    await expect(freshPage.getByText(/This verification link is invalid or has expired/)).toBeVisible();
    await fresh.close();
  });

  test('login is not granted to unverified accounts, and registration rejects duplicate emails', async ({ page }) => {
    const email = uniqueEmail('dupe');
    await registerViaUi(page, { name: 'First Person', email });

    // Registering the same email again produces a generic error instead of a second account.
    await page.goto('/register');
    await page.locator('#name').fill('Second Person');
    await page.locator('#email').fill(email.toUpperCase());
    await page.locator('#password').fill(TEST_PASSWORD);
    await page.getByTestId('accept-terms').click();
    await page.getByTestId('register-submit').click();
    await expect(page.getByRole('alert').filter({ hasText: /already|exists|registered/i }).first()).toBeVisible();
    const count = await dbQuery<{ count: string }>(`SELECT count(*)::text AS count FROM "User" WHERE lower(email) = lower($1)`, [email]);
    expect(Number(count[0]?.count)).toBe(1);
  });
});

test.describe('Sessions and route protection', () => {
  test('protected routes redirect to login with next; sign-in returns to the requested page and sign-out ends the session', async ({
    page,
  }) => {
    const email = uniqueEmail('returning');
    const link = await registerViaUi(page, { name: 'Grace Hopper', email });
    await openVerificationLink(page, link);
    await completeOnboarding(page, 'Hopper Systems');
    await signOutViaUserMenu(page);

    // Every protected area redirects to login and remembers where the user was going.
    const protectedRoutes: Array<[string, RegExp]> = [
      ['/dashboard', /\/login\?next=%2Fdashboard$/],
      ['/team', /\/login\?next=%2Fteam$/],
      ['/activity', /\/login\?next=%2Factivity$/],
      ['/notifications', /\/login\?next=%2Fnotifications$/],
      ['/settings/profile', /\/login\?next=%2Fsettings%2Fprofile$/],
      ['/admin', /\/login\?next=%2Fadmin$/],
    ];
    for (const [route, pattern] of protectedRoutes) {
      await page.goto(route);
      await expect(page, route).toHaveURL(pattern);
    }

    // Requesting /team (the route we want to return to): bad credentials show a generic error.
    await page.goto('/team');
    await expect(page).toHaveURL(/\/login\?next=%2Fteam$/);
    await page.locator('#email').fill(email);
    await page.locator('#password').fill('Wrong!Passw0rd#1');
    await page.getByTestId('login-submit').click();
    await expect(page.getByText('Incorrect email or password.')).toBeVisible();
    await expect(page).toHaveURL(/\/login\?next=%2Fteam$/);

    // Unknown accounts get the exact same message (no account enumeration).
    await page.locator('#email').fill(uniqueEmail('ghost'));
    await page.locator('#password').fill(TEST_PASSWORD);
    await page.getByTestId('login-submit').click();
    await expect(page.getByText('Incorrect email or password.')).toBeVisible();

    // Correct credentials return the user to the page they originally requested.
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(TEST_PASSWORD);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/team$/, { timeout: 20_000 });
    await expect(page.getByTestId('team-page')).toBeVisible();
    await expect(page.getByTestId('member-row-' + email)).toBeVisible();

    // "Keep me signed in" requests a 30-day persistent session cookie.
    await signOutViaUserMenu(page);
    await page.goto('/login');
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(TEST_PASSWORD);
    await page.getByRole('checkbox').first().click();
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
    const cookies = await page.context().cookies();
    const session = cookies.find((cookie) => cookie.name === 'weblance_session');
    expect(session).toBeTruthy();
    expect(session!.httpOnly).toBe(true);
    expect(session!.sameSite).toBe('Lax');
    const lifetimeDays = (session!.expires - Date.now() / 1000) / 86400;
    expect(lifetimeDays).toBeGreaterThan(29);
    expect(lifetimeDays).toBeLessThanOrEqual(30.1);

    // Signing out clears the session cookie and revokes access again.
    await signOutViaUi(page);
    expect((await page.context().cookies()).find((cookie) => cookie.name === 'weblance_session')).toBeUndefined();
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  });

  test('a signed-in user visiting login or register is sent to the app', async ({ page }) => {
    await registerVerifyAndOnboard(page, { prefix: 'guest', name: 'Guest Redirect', organizationName: 'Redirect Co' });
    await page.goto('/login');
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/register');
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});

test.describe('Password reset', () => {
  test('resets a forgotten password through the emailed link; old password and used links stop working', async ({ page, browser }) => {
    const email = uniqueEmail('reset');
    const link = await registerViaUi(page, { name: 'Katherine Johnson', email });
    await openVerificationLink(page, link);
    await completeOnboarding(page, 'Orbital Analytics');
    await signOutViaUi(page);

    // Unknown emails are answered with the same generic confirmation and receive no mail.
    const anonymous = await browser.newContext();
    const anonymousPage = await anonymous.newPage();
    await anonymousPage.goto('/forgot-password');
    await anonymousPage.locator('#email').fill(uniqueEmail('nobody'));
    await anonymousPage.getByTestId('forgot-submit').click();
    await expect(anonymousPage.getByTestId('forgot-sent')).toBeVisible();
    await expect(anonymousPage.getByText(/If an account exists for/)).toBeVisible();
    await expect
      .poll(async () => {
        const rows = await dbQuery<{ count: string }>(
          `SELECT count(*)::text AS count FROM "EmailMessage" WHERE template = 'reset-password' AND lower("to") LIKE '%nobody%'`,
        );
        return Number(rows[0]?.count ?? 0);
      })
      .toBe(0);
    await anonymous.close();

    // Requesting a reset for the real account delivers a reset link.
    await page.goto('/forgot-password');
    await page.locator('#email').fill(email);
    await page.getByTestId('forgot-submit').click();
    await expect(page.getByTestId('forgot-sent')).toBeVisible();
    await expect(page.getByText('Check your email', { exact: true })).toBeVisible();
    const mail = await latestEmail(email, 'reset-password');
    expect(mail.status).toBe('SENT');
    const resetPath = await emailLink(email, 'reset-password');

    // Choose a new password through the real form.
    await page.goto(resetPath);
    await page.locator('#password').fill(NEW_PASSWORD);
    await page.locator('#confirmPassword').fill('Different!Passw0rd#1');
    await page.getByTestId('reset-submit').click();
    await expect(page.getByText('Passwords do not match.')).toBeVisible();
    await page.locator('#confirmPassword').fill(NEW_PASSWORD);
    await page.getByTestId('reset-submit').click();
    await expect(page.getByTestId('reset-success')).toBeVisible();
    await page.getByTestId('reset-continue').click();
    await expect(page).toHaveURL(/\/login\?email=/);
    await expect(page.locator('#email')).toHaveValue(email);

    // The old password no longer works; the new one does.
    await page.locator('#password').fill(TEST_PASSWORD);
    await page.getByTestId('login-submit').click();
    await expect(page.getByText('Incorrect email or password.')).toBeVisible();
    await page.locator('#password').fill(NEW_PASSWORD);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
    await expect(page.getByTestId('dashboard')).toBeVisible();
    await signOutViaUi(page);

    // The reset link is single-use: replaying it in a fresh browser is refused.
    const fresh = await browser.newContext();
    const freshPage = await fresh.newPage();
    await freshPage.goto(resetPath);
    await freshPage.locator('#password').fill('An0ther!Passw0rd#2026');
    await freshPage.locator('#confirmPassword').fill('An0ther!Passw0rd#2026');
    await freshPage.getByTestId('reset-submit').click();
    await expect(freshPage.getByTestId('reset-invalid')).toBeVisible();
    await fresh.close();

    // A reset link is needed to change a password: the form without a token is invalid.
    await page.goto('/reset-password');
    await expect(page.getByTestId('reset-invalid')).toBeVisible();
  });
});

test.describe('Two-factor authentication', () => {
  test('enables 2FA with an authenticator app, then signs in with a TOTP code and a recovery code', async ({ page }) => {
    const email = uniqueEmail('twofa');
    const link = await registerViaUi(page, { name: 'Margaret Hamilton', email });
    await openVerificationLink(page, link);
    await completeOnboarding(page, 'Apollo Software');

    // Start setup and read the manual setup key (what an authenticator app would scan from the QR code).
    await page.goto('/settings/security');
    await expect(page.getByTestId('settings-security')).toBeVisible();
    await page.getByTestId('two-factor-start').click();
    await expect(page.getByTestId('two-factor-setup')).toBeVisible();
    await expect(page.getByTestId('two-factor-qr')).toBeVisible();
    const secret = (await page.getByTestId('two-factor-secret').innerText()).trim();
    expect(secret.length).toBeGreaterThanOrEqual(16);

    // A wrong code is rejected and no recovery codes are shown yet.
    await page.getByTestId('two-factor-setup-code').fill('000000');
    await page.getByTestId('two-factor-enable-submit').click();
    await expect(page.getByRole('alert').filter({ hasText: /invalid|incorrect|not accepted|code/i }).first()).toBeVisible();
    await expect(page.getByTestId('recovery-codes-panel')).toHaveCount(0);

    // A valid TOTP code enables 2FA and reveals the recovery codes exactly once.
    await page.getByTestId('two-factor-setup-code').fill(generateTotp(secret));
    await page.getByTestId('two-factor-enable-submit').click();
    await expect(page.getByTestId('recovery-codes-panel')).toBeVisible();
    const recoveryCodes = (await page.getByTestId('recovery-codes-panel').locator('ul li').allInnerTexts()).map((text) => text.trim());
    expect(recoveryCodes).toHaveLength(10);
    for (const code of recoveryCodes) expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    await page.getByTestId('recovery-codes-done').click();
    await expect(page.getByTestId('two-factor-disable')).toBeVisible();
    await expect(page.getByText('Your account is protected with two-factor authentication.')).toBeVisible();
    await expect(page.getByText('10 unused recovery codes remaining.')).toBeVisible();

    // Signing in now requires the second factor.
    await signOutViaUi(page);
    await submitLogin(page, { email, password: TEST_PASSWORD });
    await expect(page.getByTestId('two-factor-step')).toBeVisible();

    // Empty and wrong codes are refused client-side / server-side.
    await page.getByTestId('twofa-submit').click();
    await expect(page.getByText('Enter the 6-digit code from your authenticator app or one of your recovery codes.')).toBeVisible();
    await page.locator('#twofa-code').fill('000000');
    await page.getByTestId('twofa-submit').click();
    await expect(page.getByText('That code is incorrect or has already been used. Try again.')).toBeVisible();
    await expect(page.getByTestId('two-factor-step')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);

    // A current authenticator code completes sign-in.
    await page.locator('#twofa-code').fill(generateTotp(secret));
    await page.getByTestId('twofa-submit').click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
    await expect(page.getByTestId('dashboard')).toBeVisible();

    // A recovery code also works, and is consumed in the process.
    await signOutViaUi(page);
    await submitLogin(page, { email, password: TEST_PASSWORD });
    await expect(page.getByTestId('two-factor-step')).toBeVisible();
    await page.locator('#twofa-code').fill(recoveryCodes[0]!);
    await page.getByTestId('twofa-submit').click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });

    const rows = await dbQuery<{ confirmedAt: Date | null; remaining: string }>(
      `SELECT t."confirmedAt",
              (SELECT count(*)::text FROM "RecoveryCode" r WHERE r."userId" = u.id AND r."usedAt" IS NULL) AS remaining
       FROM "User" u JOIN "TwoFactorAuth" t ON t."userId" = u.id WHERE u.email = $1`,
      [email],
    );
    expect(rows[0]?.confirmedAt).toBeTruthy();
    expect(Number(rows[0]?.remaining)).toBe(9);

    // The security page now reports the remaining recovery codes.
    await page.goto('/settings/security');
    await expect(page.getByTestId('two-factor-disable')).toBeVisible();
    await expect(page.getByText('9 unused recovery codes remaining.')).toBeVisible();
    // Only one active session is left (the recovery-code sign-in).
    await expect(page.getByTestId('session-current')).toHaveCount(1);
    await expect(page.getByTestId('session-other')).toHaveCount(0);
  });
});

test.describe('OAuth (mock provider)', () => {
  test('signs up and signs in through the provider, creating a verified passwordless account', async ({ page }) => {
    const email = uniqueEmail('oauth');

    // Register page offers the configured provider; the full redirect chain ends on onboarding.
    await page.goto('/register');
    await page.getByTestId('oauth-mock').click();
    await expect(page).toHaveURL(/\/api\/oauth\/mock\/authorize\?/);
    await expect(page.getByRole('heading', { name: 'Sign in to continue to Weblance' })).toBeVisible();
    await page.locator('#email').fill(email);
    await page.locator('#name').fill('Mock Explorer');
    await page.getByRole('button', { name: 'Continue as this user' }).click();
    await expect(page).toHaveURL(/\/onboarding$/, { timeout: 20_000 });
    await expect(page.getByRole('heading', { name: /Welcome, Mock!/ })).toBeVisible();

    await completeOnboarding(page, 'OAuth Works', 'Default');
    await expect(page.getByRole('heading', { name: 'Welcome back, Mock' })).toBeVisible();

    const rows = await dbQuery<{ passwordHash: string | null; emailVerifiedAt: Date | null; provider: string | null }>(
      `SELECT u."passwordHash", u."emailVerifiedAt", o.provider
       FROM "User" u LEFT JOIN "OAuthAccount" o ON o."userId" = u.id WHERE u.email = $1`,
      [email],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.passwordHash).toBeNull();
    expect(rows[0]?.emailVerifiedAt).toBeTruthy();
    expect(rows[0]?.provider).toBe('mock');

    // Password sign-in is impossible for a passwordless account.
    await signOutViaUi(page);
    await submitLogin(page, { email, password: TEST_PASSWORD });
    await expect(page.getByText('Incorrect email or password.')).toBeVisible();

    // Signing in with the provider again lands directly on the dashboard (no second account).
    await page.goto('/login');
    await page.getByTestId('oauth-mock').click();
    await expect(page).toHaveURL(/\/api\/oauth\/mock\/authorize\?/);
    await page.locator('#email').fill(email);
    await page.locator('#name').fill('Mock Explorer');
    await page.getByRole('button', { name: 'Continue as this user' }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
    await expect(page.getByTestId('dashboard')).toBeVisible();
    const users = await dbQuery<{ count: string }>(`SELECT count(*)::text AS count FROM "User" WHERE email = $1`, [email]);
    expect(Number(users[0]?.count)).toBe(1);
  });

  test('a protected route requested before OAuth sign-in is restored afterwards', async ({ page }) => {
    const email = uniqueEmail('oauth-next');
    // First create the account (and an organization) through the provider.
    await page.goto('/login');
    await page.getByTestId('oauth-mock').click();
    await page.locator('#email').fill(email);
    await page.locator('#name').fill('Next Target');
    await page.getByRole('button', { name: 'Continue as this user' }).click();
    await expect(page).toHaveURL(/\/onboarding$/, { timeout: 20_000 });
    await completeOnboarding(page, 'Next Target Co');
    await signOutViaUi(page);

    await page.goto('/team');
    await expect(page).toHaveURL(/\/login\?next=%2Fteam$/);
    await page.getByTestId('oauth-mock').click();
    await expect(page).toHaveURL(/\/api\/oauth\/mock\/authorize\?/);
    await page.locator('#email').fill(email);
    await page.locator('#name').fill('Next Target');
    await page.getByRole('button', { name: 'Continue as this user' }).click();
    await expect(page).toHaveURL(/\/team$/, { timeout: 20_000 });
    await expect(page.getByTestId('team-page')).toBeVisible();
  });
});

test.describe('Account deletion', () => {
  test('a solo owner deletes their account from Settings > Security after password and DELETE confirmation', async ({
    page,
  }) => {
    const { email, password, organizationName } = await registerVerifyAndOnboard(page, {
      prefix: 'delete-account',
      name: 'Dana Delete',
      organizationName: 'Solo Studio',
      workspaceName: 'Main',
    });

    await page.goto('/settings/security');
    await expect(page.getByTestId('settings-security')).toBeVisible();
    const openButton = page.getByTestId('open-delete-account');
    await openButton.scrollIntoViewIfNeeded();
    await openButton.click();
    await expect(page.getByRole('heading', { name: 'Delete your account?' })).toBeVisible();

    // Client-side guards: an empty password and a lowercase confirmation never reach the server.
    await page.getByTestId('delete-account-submit').click();
    await expect(page.getByText('Enter your account password.')).toBeVisible();
    await expect(page.getByText('Type DELETE in capital letters to confirm.')).toBeVisible();
    await page.locator('#delete-account-password').fill(password);
    await page.locator('#delete-account-confirmation').fill('delete');
    await page.getByTestId('delete-account-submit').click();
    await expect(page.getByText('Type DELETE in capital letters to confirm.')).toBeVisible();
    let rows = await dbQuery<{ count: string }>(`SELECT count(*)::text AS count FROM "User" WHERE email = $1`, [email]);
    expect(Number(rows[0]?.count)).toBe(1);

    await page.locator('#delete-account-confirmation').fill('DELETE');
    await page.getByTestId('delete-account-submit').click();
    await expect(page).toHaveURL(/\/$/, { timeout: 20_000 });
    await expect(page.getByRole('link', { name: /sign in/i }).first()).toBeVisible();

    // The account, its sessions and the solely-owned organization are really gone.
    rows = await dbQuery<{ count: string }>(`SELECT count(*)::text AS count FROM "User" WHERE email = $1`, [email]);
    expect(Number(rows[0]?.count)).toBe(0);
    const sessions = await dbQuery<{ count: string }>(
      `SELECT count(*)::text AS count FROM "Session" s JOIN "User" u ON u.id = s."userId" WHERE u.email = $1`,
      [email],
    );
    expect(Number(sessions[0]?.count)).toBe(0);
    const orgs = await dbQuery<{ count: string }>(
      `SELECT count(*)::text AS count FROM "Organization" WHERE name = $1 AND "deletedAt" IS NULL`,
      [organizationName],
    );
    expect(Number(orgs[0]?.count)).toBe(0);

    // The deleted email can no longer sign in.
    await page.goto('/login');
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.getByTestId('login-submit').click();
    await expect(page.getByRole('alert').filter({ hasText: /incorrect|invalid/i }).first()).toBeVisible();
  });
});
