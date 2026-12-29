import crypto from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { Client } from 'pg';
import { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD, E2E_DATABASE_URL } from './env';

export { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD };

export const TEST_PASSWORD = 'E2e!Passw0rd#2026';
export const NEW_PASSWORD = 'N3w!Passw0rd#2026';

/** Unique, valid email address for a test account. */
export function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now().toString(36)}.${crypto.randomBytes(3).toString('hex')}@example.test`;
}

interface QueryResultRow {
  [column: string]: unknown;
}

/** Runs a single SQL statement against the dedicated E2E database. */
export async function dbQuery<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  const client = new Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    const result = await client.query<T>(sql, params);
    return result.rows;
  } finally {
    await client.end();
  }
}

/** Executes a statement and returns the number of affected rows. */
export async function dbExecute(sql: string, params: unknown[] = []): Promise<number> {
  const client = new Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    const result = await client.query(sql, params);
    return result.rowCount ?? 0;
  } finally {
    await client.end();
  }
}

interface StoredEmailRow {
  [column: string]: unknown;
  subject: string;
  html: string;
  text: string | null;
  template: string | null;
  status: string;
}

async function findEmail(to: string, template?: string): Promise<StoredEmailRow | undefined> {
  const rows = await dbQuery<StoredEmailRow>(
    `SELECT subject, html, text, template, status FROM "EmailMessage"
     WHERE lower("to") = lower($1) ${template ? 'AND template = $2' : ''}
     ORDER BY "createdAt" DESC LIMIT 1`,
    template ? [to, template] : [to],
  );
  return rows[0];
}

/** Extracts the token from the newest stored email for a recipient (`?token=...`). */
export async function latestEmailToken(to: string, template: string): Promise<string> {
  const email = await waitForEmail(to, template);
  if (email.status !== 'SENT') throw new Error(`Email "${template}" to ${to} was not delivered (status ${email.status})`);
  const source = `${email.html}\n${email.text ?? ''}`;
  const match = source.match(/[?&](?:amp;)?token=([A-Za-z0-9_\-%]+)/);
  if (!match?.[1]) throw new Error(`No token found in "${template}" email to ${to}: ${email.subject}`);
  return decodeURIComponent(match[1]);
}

/**
 * Builds the app-relative link carried by a transactional email, preserving every
 * query parameter (e.g. the `next` destination carried through a sign-up invitation).
 */
export async function emailLink(to: string, template: 'verify-email' | 'reset-password' | 'invitation'): Promise<string> {
  const email = await waitForEmail(to, template);
  if (email.status !== 'SENT') throw new Error(`Email "${template}" to ${to} was not delivered (status ${email.status})`);
  const path = template === 'verify-email' ? '/verify-email' : template === 'reset-password' ? '/reset-password' : '/accept-invitation';
  const source = `${email.text ?? ''}\n${email.html ?? ''}`.replace(/&amp;/g, '&');
  const match = source.match(new RegExp(`${path.replace(/\//g, '\\/')}\\?[^\\s"'<>]+`));
  if (!match?.[0]) throw new Error(`No ${path} link found in "${template}" email to ${to}: ${email.subject}`);
  const link = match[0];
  if (!/[?&]token=/.test(link)) throw new Error(`Link in "${template}" email has no token: ${link}`);
  return link;
}

async function waitForEmail(to: string, template: string): Promise<StoredEmailRow> {
  let email: StoredEmailRow | undefined;
  for (let attempt = 0; attempt < 20 && !email; attempt += 1) {
    email = await findEmail(to, template);
    if (!email) await new Promise((resolve) => setTimeout(resolve, 150));
  }
  if (!email) throw new Error(`No stored "${template}" email found for ${to}`);
  return email;
}

export async function latestEmail(to: string, template: string) {
  return waitForEmail(to, template);
}

// ---------------------------------------------------------------------------
// TOTP (RFC 6238) – used by the 2FA tests to act as the authenticator app.
// ---------------------------------------------------------------------------

function base32Decode(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = input.toUpperCase().replace(/=+$/g, '').replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = alphabet.indexOf(char);
    if (index === -1) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Generates a 6-digit TOTP code for a Base32 secret (SHA-1, 30s step, 6 digits). */
export function generateTotp(secret: string, at: number = Date.now()): string {
  const key = base32Decode(secret);
  const counter = BigInt(Math.floor(at / 1000 / 30));
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(counter);
  const digest = crypto.createHmac('sha1', key).update(buffer).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary = ((digest[offset]! & 0x7f) << 24) | ((digest[offset + 1]! & 0xff) << 16) | ((digest[offset + 2]! & 0xff) << 8) | (digest[offset + 3]! & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

// ---------------------------------------------------------------------------
// UI flow helpers
// ---------------------------------------------------------------------------

/** Fills and submits the registration form, then waits for the "check your inbox" state. */
export async function submitRegistration(
  page: Page,
  input: { name: string; email: string; password?: string; acceptTerms?: boolean },
): Promise<void> {
  await page.goto('/register');
  await page.locator('#name').fill(input.name);
  await page.locator('#email').fill(input.email);
  await page.locator('#password').fill(input.password ?? TEST_PASSWORD);
  if (input.acceptTerms !== false) await page.getByTestId('accept-terms').click();
  await page.getByTestId('register-submit').click();
}

/** Registers a brand-new account through the UI and asserts the verification email was delivered. */
export async function registerViaUi(
  page: Page,
  input: { name: string; email: string; password?: string; acceptTerms?: boolean },
): Promise<string> {
  await submitRegistration(page, input);
  await expect(page.getByTestId('register-success')).toBeVisible();
  await expect(page.getByText('Check your inbox', { exact: true })).toBeVisible();
  await latestEmail(input.email, 'verify-email');
  return emailLink(input.email, 'verify-email');
}

/** Opens a verification link (auto-verifies, signs in) and waits for the onboarding page. */
export async function openVerificationLink(page: Page, link: string): Promise<void> {
  await page.goto(link);
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 20_000 });
  await expect(page.getByRole('heading', { name: /Let's set up your workspace|set up your workspace/i })).toBeVisible();
}

/** Fills the onboarding form and asserts the user lands on a loaded dashboard. */
export async function completeOnboarding(page: Page, organizationName: string, workspaceName?: string): Promise<void> {
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.locator('#name').fill(organizationName);
  if (workspaceName) await page.locator('#workspaceName').fill(workspaceName);
  await page.getByTestId('create-org-submit').click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
  await expect(page.getByTestId('dashboard')).toBeVisible();
}

/** Full happy path: register → verify email → create organization → dashboard. */
export async function registerVerifyAndOnboard(
  page: Page,
  input: { prefix: string; name: string; organizationName: string; workspaceName?: string; email?: string; password?: string },
): Promise<{ email: string; password: string; organizationName: string }> {
  const email = input.email ?? uniqueEmail(input.prefix);
  const password = input.password ?? TEST_PASSWORD;
  const link = await registerViaUi(page, { name: input.name, email, password });
  await openVerificationLink(page, link);
  await completeOnboarding(page, input.organizationName, input.workspaceName);
  return { email, password, organizationName: input.organizationName };
}

/** Fills and submits the sign-in form (does not wait for the destination). */
export async function submitLogin(
  page: Page,
  input: { email: string; password: string; next?: string; remember?: boolean },
): Promise<void> {
  const query = new URLSearchParams();
  if (input.next) query.set('next', input.next);
  await page.goto(query.size > 0 ? `/login?${query.toString()}` : '/login');
  await page.locator('#email').fill(input.email);
  await page.locator('#password').fill(input.password);
  if (input.remember) {
    await page.getByRole('checkbox').first().click();
  }
  await page.getByTestId('login-submit').click();
}

/** Signs in through the UI and waits for the dashboard to load. */
export async function loginViaUi(page: Page, email: string, password: string): Promise<void> {
  await submitLogin(page, { email, password });
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
  await expect(page.getByTestId('dashboard')).toBeVisible();
}

/** Signs out through the app shell (desktop sidebar or the mobile drawer). */
export async function signOutViaUi(page: Page): Promise<void> {
  // On small viewports the desktop sidebar stays in the DOM but is hidden; the drawer
  // renders a second copy of the sidebar once opened, so only click the visible one.
  const visibleSignOut = page.locator('[data-testid="sidebar-signout"]:visible');
  if ((await visibleSignOut.count()) === 0) {
    await page.getByTestId('mobile-menu-button').click();
    await expect(page.getByRole('dialog')).toBeVisible();
  }
  await visibleSignOut.first().click();
  await expect(page).toHaveURL(/\/login$/, { timeout: 20_000 });
}

/** Signs out through the user menu in the top header. */
export async function signOutViaUserMenu(page: Page): Promise<void> {
  await page.getByTestId('user-menu').click();
  await page.getByTestId('user-menu-signout').click();
  await expect(page).toHaveURL(/\/login$/, { timeout: 20_000 });
}

/**
 * Asserts the page has no horizontal overflow: the document must not be wider
 * than the viewport and the main content must fit on screen.
 */
export async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  // Layout metrics are only meaningful once webfonts have loaded and settled.
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const offenders: Array<{ tag: string; id: string; cls: string; right: number; width: number }> = [];
    const viewport = doc.clientWidth;
    for (const element of Array.from(body.querySelectorAll<HTMLElement>('*'))) {
      const style = window.getComputedStyle(element);
      if (style.position === 'fixed' || style.display === 'none' || style.visibility === 'hidden') continue;
      // Skip descendants of closed/offscreen overlays (Radix dialogs, dropdowns, hidden drawers).
      if (element.closest('[role="dialog"][data-state="closed"], [data-radix-popper-content-wrapper], [aria-hidden="true"][data-state="closed"]')) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right > viewport + 1 || rect.left < -1) {
        // Decorative absolutely positioned blobs that are clipped by an overflow-hidden ancestor are harmless.
        let clipped = false;
        let ancestor: HTMLElement | null = element.parentElement;
        while (ancestor) {
          const ancestorStyle = window.getComputedStyle(ancestor);
          if (/(hidden|clip|auto|scroll)/.test(ancestorStyle.overflowX)) {
            clipped = true;
            break;
          }
          ancestor = ancestor.parentElement;
        }
        if (clipped) continue;
        offenders.push({
          tag: element.tagName.toLowerCase(),
          id: element.id,
          cls: typeof element.className === 'string' ? element.className.slice(0, 120) : '',
          right: Math.round(rect.right),
          width: Math.round(rect.width),
        });
      }
      if (offenders.length >= 8) break;
    }
    return {
      viewport,
      scrollWidth: doc.scrollWidth,
      bodyScrollWidth: body.scrollWidth,
      innerWidth: window.innerWidth,
      offenders,
    };
  });

  expect(
    metrics.scrollWidth <= metrics.innerWidth,
    `${label}: document overflows horizontally (scrollWidth ${metrics.scrollWidth} > viewport ${metrics.innerWidth}). Offenders: ${JSON.stringify(metrics.offenders)}`,
  ).toBe(true);
  expect(
    metrics.bodyScrollWidth <= metrics.innerWidth,
    `${label}: body overflows horizontally (scrollWidth ${metrics.bodyScrollWidth} > viewport ${metrics.innerWidth}). Offenders: ${JSON.stringify(metrics.offenders)}`,
  ).toBe(true);
}
