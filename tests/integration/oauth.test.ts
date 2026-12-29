import { beforeEach, describe, expect, it } from 'vitest';
import { GET as getSession } from '@/app/api/auth/session/route';
import { GET as oauthCallbackRoute } from '@/app/api/auth/oauth/[provider]/callback/route';
import { GET as oauthStartRoute } from '@/app/api/auth/oauth/[provider]/route';
import { GET as mockAuthorizeGet, POST as mockAuthorizePost } from '@/app/api/oauth/mock/authorize/route';
import { POST as mockTokenRoute } from '@/app/api/oauth/mock/token/route';
import { OAUTH_STATE_COOKIE, SESSION_COOKIE } from '@/lib/constants';
import { createMockOAuthCode } from '@/lib/services/oauth-service';
import { db, resetDatabase } from '@tests/helpers/db';
import { createOrgFor, createTestUser, DEFAULT_PASSWORD, uniqueEmail } from '@tests/helpers/factories';
import { call, callRoute, cookieHeaderFor, cookieValue } from '@tests/helpers/http';

const APP_URL = 'http://localhost:3000';
const MOCK_REDIRECT_URI = `${APP_URL}/api/auth/oauth/mock/callback`;

beforeEach(async () => {
  await resetDatabase();
});

/** Kicks off the mock OAuth flow and returns everything the browser would receive. */
async function startMock(query = '') {
  const res = await callRoute(oauthStartRoute, `/api/auth/oauth/mock${query}`);
  const location = new URL(res.headers.get('location')!);
  const stateCookie = cookieValue(res, OAUTH_STATE_COOKIE);
  const setCookie = cookieHeaderFor(res, OAUTH_STATE_COOKIE);
  return { res, location, state: location.searchParams.get('state')!, stateCookie, setCookie };
}

/** Submits the mock provider's identity form for a started flow. */
async function authorize(email: string, name: string, flow: Awaited<ReturnType<typeof startMock>>) {
  const form = new FormData();
  form.append('redirect_uri', MOCK_REDIRECT_URI);
  form.append('state', flow.state);
  form.append('client_id', 'weblance-mock-client');
  form.append('email', email);
  form.append('name', name);
  return call(mockAuthorizePost, '/api/oauth/mock/authorize', { method: 'POST', form });
}

/** Runs authorize -> callback and returns the callback response plus the minted code/state. */
async function completeMockFlow(
  email: string,
  name: string,
  options: { startQuery?: string; callbackHeaders?: Record<string, string> } = {},
) {
  const flow = await startMock(options.startQuery ?? '');
  const authorized = await authorize(email, name, flow);
  expect(authorized.status).toBe(302);
  const callbackUrl = new URL(authorized.headers.get('location')!);
  const code = callbackUrl.searchParams.get('code')!;
  const state = callbackUrl.searchParams.get('state')!;
  const callback = await callbackWith(flow.stateCookie!, code, state, options.callbackHeaders);
  return { flow, authorized, callbackUrl, code, state, callback };
}

async function callbackWith(stateCookie: string | null, code: string | null, state: string | null, headers?: Record<string, string>) {
  const params = new URLSearchParams();
  if (code !== null) params.set('code', code);
  if (state !== null) params.set('state', state);
  const cookie = stateCookie ? `${OAUTH_STATE_COOKIE}=${stateCookie}` : undefined;
  return callRoute(oauthCallbackRoute, `/api/auth/oauth/mock/callback?${params.toString()}`, { cookie, headers });
}

// ---------------------------------------------------------------------------
// Flow start
// ---------------------------------------------------------------------------

describe('oauth flow start', () => {
  it('redirects to the mock provider with PKCE + state and sets a short-lived HttpOnly state cookie', async () => {
    const flow = await startMock();
    expect(flow.res.status).toBe(302);
    expect(flow.res.headers.get('cache-control')).toBe('no-store');
    expect(flow.location.origin).toBe(APP_URL);
    expect(flow.location.pathname).toBe('/api/oauth/mock/authorize');
    expect(flow.location.searchParams.get('client_id')).toBe('weblance-mock-client');
    expect(flow.location.searchParams.get('redirect_uri')).toBe(MOCK_REDIRECT_URI);
    expect(flow.location.searchParams.get('state')).toBe(flow.state);
    expect(flow.state.length).toBeGreaterThanOrEqual(40);
    expect(flow.location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(flow.location.searchParams.get('code_challenge')!.length).toBeGreaterThanOrEqual(40);
    expect(flow.location.searchParams.get('login_hint')).toBeNull();

    // The cookie holds a signed payload (not the raw state) with strict attributes.
    expect(flow.stateCookie).toBeTruthy();
    expect(flow.stateCookie).not.toBe(flow.state);
    expect(flow.stateCookie!.length).toBeGreaterThan(flow.state.length);
    expect(flow.setCookie).toMatch(/HttpOnly/i);
    expect(flow.setCookie).toMatch(/SameSite=Lax/i);
    expect(flow.setCookie).toMatch(/Path=\//i);
    expect(flow.setCookie).toMatch(/Max-Age=600/i);
    expect(flow.setCookie).not.toMatch(/Secure/i);

    // Every start uses fresh, unguessable state and PKCE challenge values.
    const next = await startMock();
    expect(next.state).not.toBe(flow.state);
    expect(next.stateCookie).not.toBe(flow.stateCookie);
    expect(next.location.searchParams.get('code_challenge')).not.toBe(flow.location.searchParams.get('code_challenge'));

    // Email / login hint is forwarded and validated `next` is embedded in the signed state.
    const hinted = await startMock('?email=ada%40example.test&next=%2Fteam');
    expect(hinted.location.searchParams.get('login_hint')).toBe('ada@example.test');
    expect(await db.user.count()).toBe(0);
  });

  it('redirects to the login page with oauth_not_configured for unconfigured or unknown providers', async () => {
    const seen: AuthCodeResult[] = [];
    for (const provider of ['google', 'microsoft', 'github', 'GITHUB', 'mock/extra']) {
      const res = await call(oauthStartRoute, `/api/auth/oauth/${provider}`, { params: { provider } });
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe(`${APP_URL}/login?error=oauth_not_configured`);
      expect(cookieHeaderFor(res, OAUTH_STATE_COOKIE)).toBeUndefined();
      seen.push({ provider, status: res.status });
    }
    expect(seen).toHaveLength(5);
  });
});

type AuthCodeResult = { provider: string; status: number };

// ---------------------------------------------------------------------------
// Mock identity provider
// ---------------------------------------------------------------------------

describe('mock identity provider', () => {
  it('renders the identity form only for its registered client and redirect URI', async () => {
    const flow = await startMock();
    const page = await call(mockAuthorizeGet, `${flow.location.pathname}${flow.location.search}`);
    expect(page.status).toBe(200);
    expect(page.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(page.headers.get('cache-control')).toBe('no-store');
    expect(page.text).toContain('Sign in to continue to Weblance');
    expect(page.text).toContain(`action="/api/oauth/mock/authorize"`);
    expect(page.text).toContain(`name="state" value="${flow.state}"`);
    expect(page.text).toContain(`name="redirect_uri" value="${MOCK_REDIRECT_URI}"`);
    expect(page.text).toContain('name="email"');
    expect(page.text).toContain('name="name"');

    const badClient = await call(mockAuthorizeGet, `${flow.location.pathname}?client_id=someone-else&redirect_uri=${encodeURIComponent(MOCK_REDIRECT_URI)}&state=x`);
    expect(badClient.status).toBe(400);
    expect(badClient.text).toContain('Unknown client_id.');
    const evilRedirect = await call(
      mockAuthorizeGet,
      `${flow.location.pathname}?client_id=weblance-mock-client&redirect_uri=${encodeURIComponent('https://evil.example/api/auth/oauth/mock/callback')}&state=x`,
    );
    expect(evilRedirect.status).toBe(400);
    expect(evilRedirect.text).toContain('redirect_uri is not registered for this client.');
    const wrongPath = await call(
      mockAuthorizeGet,
      `${flow.location.pathname}?client_id=weblance-mock-client&redirect_uri=${encodeURIComponent(`${APP_URL}/api/auth/callback/mock`)}&state=x`,
    );
    expect(wrongPath.status).toBe(400);
    expect(wrongPath.text).toContain('redirect_uri is not registered for this client.');
    const missingRedirect = await call(mockAuthorizeGet, `${flow.location.pathname}?client_id=weblance-mock-client&state=x`);
    expect(missingRedirect.status).toBe(400);
  });

  it('redirects back to the callback with a signed code and validates the submitted identity', async () => {
    const flow = await startMock();

    const ok = await authorize('  Ada.Lovelace@Example.TEST ', 'Ada Lovelace', flow);
    expect(ok.status).toBe(302);
    expect(ok.headers.get('cache-control')).toBe('no-store');
    const back = new URL(ok.headers.get('location')!);
    expect(back.origin).toBe(APP_URL);
    expect(back.pathname).toBe('/api/auth/oauth/mock/callback');
    expect(back.searchParams.get('state')).toBe(flow.state);
    const code = back.searchParams.get('code')!;
    expect(code.length).toBeGreaterThan(40);
    expect(code).not.toContain('ada.lovelace@example.test');

    // Bad email never redirects; the form is re-rendered with an error and the entered values preserved.
    const badEmail = await authorize('not-an-email', 'Someone', flow);
    expect(badEmail.status).toBe(422);
    expect(badEmail.headers.get('location')).toBeNull();
    expect(badEmail.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(badEmail.text).toContain('Enter a valid email address.');
    expect(badEmail.text).toContain(`name="state" value="${flow.state}"`);

    // Client / redirect checks are enforced on POST too.
    const wrongClient = new FormData();
    wrongClient.append('redirect_uri', MOCK_REDIRECT_URI);
    wrongClient.append('state', flow.state);
    wrongClient.append('client_id', 'other-client');
    wrongClient.append('email', 'ada@example.test');
    const wrongClientRes = await call(mockAuthorizePost, '/api/oauth/mock/authorize', { method: 'POST', form: wrongClient });
    expect(wrongClientRes.status).toBe(400);
    expect(wrongClientRes.text).toContain('Unknown client_id.');

    const evilForm = new FormData();
    evilForm.append('redirect_uri', 'https://evil.example/api/auth/oauth/mock/callback');
    evilForm.append('state', flow.state);
    evilForm.append('client_id', 'weblance-mock-client');
    evilForm.append('email', 'ada@example.test');
    const evilRes = await call(mockAuthorizePost, '/api/oauth/mock/authorize', { method: 'POST', form: evilForm });
    expect(evilRes.status).toBe(400);
    expect(evilRes.headers.get('location')).toBeNull();
    expect(evilRes.text).toContain('redirect_uri is not registered for this client.');

    const missingForm = new FormData();
    missingForm.append('redirect_uri', MOCK_REDIRECT_URI);
    missingForm.append('state', flow.state);
    missingForm.append('client_id', 'weblance-mock-client');
    const missingEmail = await call(mockAuthorizePost, '/api/oauth/mock/authorize', { method: 'POST', form: missingForm });
    expect(missingEmail.status).toBe(422);
  });

  it('token endpoint answers with OAuth-style errors and never issues tokens', async () => {
    const invalid = new FormData();
    invalid.append('code', 'not-a-real-code');
    invalid.append('grant_type', 'authorization_code');
    const invalidRes = await call(mockTokenRoute, '/api/oauth/mock/token', { method: 'POST', form: invalid });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body).toEqual({ error: 'invalid_grant' });

    const valid = new FormData();
    valid.append('code', createMockOAuthCode({ email: 'token@example.test', name: 'Token User' }));
    const validRes = await call(mockTokenRoute, '/api/oauth/mock/token', { method: 'POST', form: valid });
    expect(validRes.status).toBe(400);
    expect(validRes.body).toEqual({ error: 'unsupported_grant_type' });

    const empty = await call(mockTokenRoute, '/api/oauth/mock/token', { method: 'POST' });
    expect(empty.status).toBe(400);
    expect(empty.body).toEqual({ error: 'invalid_grant' });
  });
});

// ---------------------------------------------------------------------------
// Callback, account creation and linking
// ---------------------------------------------------------------------------

describe('oauth callback and account lifecycle', () => {
  it('creates a verified, passwordless account on first sign-in, starts a session and routes to onboarding', async () => {
    const flow = await startMock();
    const authorized = await authorize('  Ada.Lovelace@Example.TEST ', 'Ada Lovelace', flow);
    const back = new URL(authorized.headers.get('location')!);
    const code = back.searchParams.get('code')!;
    const state = back.searchParams.get('state')!;

    const callback = await callbackWith(flow.stateCookie!, code, state, { 'x-forwarded-for': '198.51.100.77', 'user-agent': 'OAuth Test Browser/1.0' });
    expect(callback.status).toBe(302);
    expect(callback.headers.get('cache-control')).toBe('no-store');
    expect(callback.headers.get('location')).toBe(`${APP_URL}/onboarding`);

    // A session cookie is issued and the state cookie is cleared.
    const sessionToken = cookieValue(callback, SESSION_COOKIE);
    expect(sessionToken).toBeTruthy();
    expect(sessionToken).not.toBe('');
    const sessionHeader = cookieHeaderFor(callback, SESSION_COOKIE)!;
    expect(sessionHeader).toMatch(/HttpOnly/i);
    expect(sessionHeader).toMatch(/SameSite=Lax/i);
    expect(cookieValue(callback, OAUTH_STATE_COOKIE)).toBe('');
    expect(cookieHeaderFor(callback, OAUTH_STATE_COOKIE)).toMatch(/Max-Age=0/i);

    // The account exists, is verified, normalized and has no password.
    const user = await db.user.findUniqueOrThrow({ where: { email: 'ada.lovelace@example.test' }, include: { oauthAccounts: true, sessions: true } });
    expect(user.name).toBe('Ada Lovelace');
    expect(user.passwordHash).toBeNull();
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(user.status).toBe('ACTIVE');
    expect(user.theme).toBe('light');
    expect(user.avatarUrl).toBeNull();
    expect(user.oauthAccounts).toHaveLength(1);
    expect(user.oauthAccounts[0]).toMatchObject({ provider: 'mock', providerAccountId: 'mock:ada.lovelace@example.test', email: 'ada.lovelace@example.test' });

    // Exactly one session was created, tracked with the callback request metadata and remember-me lifetime.
    expect(user.sessions).toHaveLength(1);
    const session = user.sessions[0]!;
    expect(session.ipAddress).toBe('198.51.100.77');
    expect(session.userAgent).toBe('OAuth Test Browser/1.0');
    expect(session.revokedAt).toBeNull();
    const ttlDays = (session.expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    expect(ttlDays).toBeGreaterThan(29.9);
    expect(ttlDays).toBeLessThanOrEqual(30.01);

    // Login history and audit trail.
    const history = await db.loginHistory.findMany({ where: { userId: user.id } });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ success: true, method: 'oauth_mock', ipAddress: '198.51.100.77', userAgent: 'OAuth Test Browser/1.0' });
    const audit = await db.auditLog.findFirstOrThrow({ where: { actorId: user.id, action: 'auth.login' } });
    expect(audit).toMatchObject({ targetType: 'session', targetId: session.id });
    expect(audit.metadata).toEqual({ method: 'oauth_mock', isNewUser: true });

    // The cookie authenticates real requests; the new user has no organization yet.
    const ctx = await callRoute(getSession, '/api/auth/session', { cookie: `${SESSION_COOKIE}=${sessionToken}` });
    expect(ctx.status).toBe(200);
    expect(ctx.body.authenticated).toBe(true);
    expect(ctx.body.context.user.email).toBe('ada.lovelace@example.test');
    expect(ctx.body.context.activeOrganizationId).toBeNull();
    expect(ctx.body.context.organizations).toEqual([]);
  });

  it('signs in an existing OAuth user without duplicating accounts and routes to dashboard once they have an organization', async () => {
    const first = await completeMockFlow('returning@example.test', 'Returning User');
    expect(first.callback.headers.get('location')).toBe(`${APP_URL}/onboarding`);
    const user = await db.user.findUniqueOrThrow({ where: { email: 'returning@example.test' } });

    // Second sign-in with different casing still maps to the same user and has no organization yet.
    const second = await completeMockFlow('RETURNING@example.test', 'Returning User');
    expect(second.callback.status).toBe(302);
    expect(second.callback.headers.get('location')).toBe(`${APP_URL}/onboarding`);
    expect(await db.user.count({ where: { email: 'returning@example.test' } })).toBe(1);
    expect(await db.oAuthAccount.count({ where: { userId: user.id } })).toBe(1);
    expect(await db.session.count({ where: { userId: user.id } })).toBe(2);
    const secondAudit = await db.auditLog.findMany({ where: { actorId: user.id, action: 'auth.login' }, orderBy: { createdAt: 'asc' } });
    expect(secondAudit).toHaveLength(2);
    expect(secondAudit[0]!.metadata).toEqual({ method: 'oauth_mock', isNewUser: true });
    expect(secondAudit[1]!.metadata).toEqual({ method: 'oauth_mock', isNewUser: false });

    // Once the user belongs to an organization, OAuth sign-in lands on the dashboard.
    await createOrgFor(user, 'Returning Co');
    const third = await completeMockFlow('returning@example.test', 'Returning User');
    expect(third.callback.headers.get('location')).toBe(`${APP_URL}/dashboard`);
    expect(await db.user.count()).toBe(1);

    // A safe `next` target supplied at flow start wins; unsafe targets are ignored.
    const preset = await completeMockFlow('returning@example.test', 'Returning User', { startQuery: '?next=%2Fteam' });
    expect(preset.callback.headers.get('location')).toBe(`${APP_URL}/team`);
    for (const unsafe of ['//evil.example', 'https://evil.example/phish', '/\\evil.example']) {
      const safe = await completeMockFlow('returning@example.test', 'Returning User', { startQuery: `?next=${encodeURIComponent(unsafe)}` });
      expect(safe.callback.headers.get('location'), unsafe).toBe(`${APP_URL}/dashboard`);
    }
  });

  it('links by verified email to existing password accounts, verifying unverified ones and preserving credentials', async () => {
    const email = uniqueEmail('linkme');
    const existing = await createTestUser({ email, name: 'Existing Name', password: DEFAULT_PASSWORD, verified: true });

    const linked = await completeMockFlow(email.toUpperCase(), 'Provider Name');
    expect(linked.callback.headers.get('location')).toBe(`${APP_URL}/onboarding`);
    expect(await db.user.count({ where: { email } })).toBe(1);
    const stored = await db.user.findUniqueOrThrow({ where: { id: existing.id }, include: { oauthAccounts: true } });
    expect(stored.id).toBe(existing.id);
    expect(stored.name).toBe('Existing Name'); // provider does not overwrite the profile name
    expect(stored.passwordHash).toBe(existing.passwordHash); // password sign-in keeps working
    expect(stored.oauthAccounts).toHaveLength(1);
    expect(stored.oauthAccounts[0]).toMatchObject({ provider: 'mock', providerAccountId: `mock:${email}` });
    const audit = await db.auditLog.findFirstOrThrow({ where: { actorId: existing.id, action: 'auth.login', targetType: 'session' } });
    expect(audit.metadata).toEqual({ method: 'oauth_mock', isNewUser: false });
    // The session cookie belongs to the existing account.
    const ctx = await callRoute(getSession, '/api/auth/session', { cookie: `${SESSION_COOKIE}=${cookieValue(linked.callback)}` });
    expect(ctx.body.context.user.id).toBe(existing.id);

    // An unverified existing account is verified when the provider vouches for the email.
    const unverifiedEmail = uniqueEmail('unverified');
    const unverified = await createTestUser({ email: unverifiedEmail, name: 'Pending Person', verified: false });
    expect(unverified.emailVerifiedAt).toBeNull();
    const verified = await completeMockFlow(unverifiedEmail, 'Pending Person');
    expect(verified.callback.headers.get('location')).toBe(`${APP_URL}/onboarding`);
    const upgraded = await db.user.findUniqueOrThrow({ where: { id: unverified.id }, include: { oauthAccounts: true } });
    expect(upgraded.emailVerifiedAt).not.toBeNull();
    expect(upgraded.oauthAccounts).toHaveLength(1);
    expect(await db.user.count({ where: { email: unverifiedEmail } })).toBe(1);
  });

  it('refuses suspended accounts, both when linking by email and when already linked', async () => {
    // Linked account that is suspended later.
    const linked = await completeMockFlow('linked-suspended@example.test', 'Linked Suspended');
    expect(linked.callback.headers.get('location')).toBe(`${APP_URL}/onboarding`);
    const linkedUser = await db.user.findUniqueOrThrow({ where: { email: 'linked-suspended@example.test' } });
    await db.user.update({ where: { id: linkedUser.id }, data: { status: 'SUSPENDED' } });

    const linkedAgain = await completeMockFlow('linked-suspended@example.test', 'Linked Suspended');
    expect(linkedAgain.callback.status).toBe(302);
    expect(linkedAgain.callback.headers.get('location')).toBe(`${APP_URL}/login?error=account_suspended`);
    // No session is issued; the temporary OAuth state cookie is cleared.
    expect(cookieHeaderFor(linkedAgain.callback, SESSION_COOKIE)).toBeUndefined();
    expect(cookieValue(linkedAgain.callback, OAUTH_STATE_COOKIE)).toBe('');
    expect(await db.session.count({ where: { userId: linkedUser.id } })).toBe(1);
    expect(await db.loginHistory.count({ where: { userId: linkedUser.id, success: true } })).toBe(1);

    // Existing password account with the same email that is suspended: no linking, no session.
    const suspendedEmail = uniqueEmail('suspended-link');
    const suspended = await createTestUser({ email: suspendedEmail, status: 'SUSPENDED' });
    const attempt = await completeMockFlow(suspendedEmail, 'Suspended Person');
    expect(attempt.callback.headers.get('location')).toBe(`${APP_URL}/login?error=account_suspended`);
    expect(cookieHeaderFor(attempt.callback, SESSION_COOKIE)).toBeUndefined();
    expect(cookieValue(attempt.callback, OAUTH_STATE_COOKIE)).toBe('');
    expect(await db.oAuthAccount.count({ where: { userId: suspended.id } })).toBe(0);
    expect(await db.session.count({ where: { userId: suspended.id } })).toBe(0);
    expect(await db.auditLog.count({ where: { actorId: suspended.id } })).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Failure paths
// ---------------------------------------------------------------------------

describe('oauth callback failures', () => {
  it('rejects missing, malformed and mismatched state before touching the provider', async () => {
    const flow = await startMock();

    const noCookie = await callbackWith(null, 'some-code', flow.state);
    expect(noCookie.headers.get('location')).toBe(`${APP_URL}/login?error=oauth_state_invalid`);

    const malformed = await callbackWith('not-a-valid-signed-value', 'some-code', flow.state);
    expect(malformed.headers.get('location')).toBe(`${APP_URL}/login?error=oauth_state_invalid`);

    const wrongState = await callbackWith(flow.stateCookie!, 'some-code', 'different-state');
    expect(wrongState.headers.get('location')).toBe(`${APP_URL}/login?error=oauth_state_invalid`);

    const missingStateParam = await callbackWith(flow.stateCookie!, 'some-code', null);
    expect(missingStateParam.headers.get('location')).toBe(`${APP_URL}/login?error=oauth_failed`);

    // A state cookie minted for one flow cannot complete another flow's callback.
    const otherFlow = await startMock();
    const otherAuthorized = await authorize('mismatch@example.test', 'Mismatch', otherFlow);
    const otherBack = new URL(otherAuthorized.headers.get('location')!);
    const crossed = await callbackWith(flow.stateCookie!, otherBack.searchParams.get('code')!, otherFlow.state);
    expect(crossed.headers.get('location')).toBe(`${APP_URL}/login?error=oauth_state_invalid`);
    expect(cookieHeaderFor(crossed, SESSION_COOKIE)).toBeUndefined();
    expect(cookieValue(crossed, OAUTH_STATE_COOKIE)).toBe('');

    // None of these paths created an account or session.
    expect(await db.user.count()).toBe(0);
    expect(await db.session.count()).toBe(0);
  });

  it('maps provider errors, missing codes, tampered codes and disabled providers to login error codes', async () => {
    const flow = await startMock();

    // Provider-reported denial.
    const denied = await callRoute(oauthCallbackRoute, '/api/auth/oauth/mock/callback?error=access_denied', {
      cookie: `${OAUTH_STATE_COOKIE}=${flow.stateCookie}`,
    });
    expect(denied.status).toBe(302);
    expect(denied.headers.get('location')).toBe(`${APP_URL}/login?error=oauth_denied`);
    expect(cookieValue(denied, OAUTH_STATE_COOKIE)).toBe('');

    // Missing code with a valid state cookie.
    const noCode = await callbackWith(flow.stateCookie!, null, flow.state);
    expect(noCode.headers.get('location')).toBe(`${APP_URL}/login?error=oauth_failed`);

    // Tampered code fails code verification.
    const tampered = await callbackWith(flow.stateCookie!, 'tampered.code', flow.state);
    expect(tampered.headers.get('location')).toBe(`${APP_URL}/login?error=oauth_failed`);
    expect(cookieHeaderFor(tampered, SESSION_COOKIE)).toBeUndefined();
    expect(cookieValue(tampered, OAUTH_STATE_COOKIE)).toBe('');
    expect(await db.user.count()).toBe(0);
    expect(await db.session.count()).toBe(0);

    // A code minted for a different purpose is refused.
    const foreign = await callbackWith(flow.stateCookie!, 'eyJwdXJwb3NlIjoib3RoZXIifQ.invalid', flow.state);
    expect(foreign.headers.get('location')).toBe(`${APP_URL}/login?error=oauth_failed`);

    // Unconfigured providers on the callback route are refused before any state handling.
    for (const provider of ['google', 'microsoft', 'github']) {
      const res = await call(oauthCallbackRoute, `/api/auth/oauth/${provider}/callback?code=abc&state=def`, { params: { provider } });
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe(`${APP_URL}/login?error=oauth_not_configured`);
      expect(cookieHeaderFor(res, SESSION_COOKIE)).toBeUndefined();
    }

    // Nothing persisted from any failed path.
    expect(await db.user.count()).toBe(0);
    expect(await db.oAuthAccount.count()).toBe(0);
    expect(await db.loginHistory.count()).toBe(0);
  });
});
