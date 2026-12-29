import { beforeEach, describe, expect, it } from 'vitest';
import { GET as getSession } from '@/app/api/auth/session/route';
import { POST as forgotPassword } from '@/app/api/auth/forgot-password/route';
import { POST as loginRoute } from '@/app/api/auth/login/route';
import { POST as logoutRoute } from '@/app/api/auth/logout/route';
import { POST as registerRoute } from '@/app/api/auth/register/route';
import { POST as resetPasswordRoute } from '@/app/api/auth/reset-password/route';
import { POST as verifyEmailRoute } from '@/app/api/auth/verify-email/route';
import { POST as twoFactorVerifyRoute } from '@/app/api/auth/2fa/verify/route';
import { POST as changePasswordRoute } from '@/app/api/users/me/password/route';
import { GET as securityRoute } from '@/app/api/users/me/security/route';
import { POST as disable2faRoute } from '@/app/api/users/me/2fa/disable/route';
import { POST as enable2faRoute } from '@/app/api/users/me/2fa/enable/route';
import { POST as recoveryCodesRoute } from '@/app/api/users/me/2fa/recovery-codes/route';
import { POST as setup2faRoute } from '@/app/api/users/me/2fa/setup/route';
import { SESSION_COOKIE, SESSION_REMEMBER_TTL_SECONDS, SESSION_TTL_SECONDS } from '@/lib/constants';
import { generateTotp } from '@/lib/totp';
import { db, resetDatabase } from '@tests/helpers/db';
import { DEFAULT_PASSWORD, createTestUser, sessionFor, uniqueEmail } from '@tests/helpers/factories';
import { call, cookieHeaderFor, cookieValue, sessionCookie } from '@tests/helpers/http';
import { extractToken, latestEmail, latestToken } from '@tests/helpers/mail';

const NEW_PASSWORD = 'N3w!Passw0rd#2026';

beforeEach(async () => {
  await resetDatabase();
});

describe('registration and email verification', () => {
  it('registers an unverified user, stores a bcrypt hash and queues a verification email', async () => {
    const email = uniqueEmail('ada');
    const res = await call(registerRoute, '/api/auth/register', {
      method: 'POST',
      headers: { 'x-forwarded-for': '10.0.0.1' },
      body: { name: 'Ada Lovelace', email: email.toUpperCase(), password: DEFAULT_PASSWORD, acceptTerms: true },
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ email, message: expect.stringContaining('verification') });
    expect(res.body.userId).toBeTruthy();

    const user = await db.user.findUniqueOrThrow({ where: { email } });
    expect(user.emailVerifiedAt).toBeNull();
    expect(user.passwordHash).not.toBeNull();
    expect(user.passwordHash).not.toContain(DEFAULT_PASSWORD);
    expect(user.passwordHash?.startsWith('$2')).toBe(true);
    expect(user.lastLoginAt).toBeNull();

    const mail = await latestEmail(email);
    expect(mail.template).toBe('verify-email');
    expect(mail.status).toBe('SENT');
    expect(mail.subject).toContain('Weblance');
    const link = mail.html.match(/href="([^"]*verify-email[^"]*)"/);
    expect(link?.[1]).toContain('/verify-email?token=');
    expect(extractToken(mail)).toBeTruthy();
    // Tokens are stored hashed, never in plain text.
    const tokenRow = await db.verificationToken.findFirstOrThrow({ where: { userId: user.id } });
    expect(tokenRow.tokenHash).not.toBe(extractToken(mail));
    expect(tokenRow.tokenHash).toHaveLength(64);
  });

  it('rejects duplicate emails, invalid payloads and missing terms', async () => {
    const email = uniqueEmail('dupe');
    const base = { name: 'Dupe User', email, password: DEFAULT_PASSWORD, acceptTerms: true };
    expect((await call(registerRoute, '/api/auth/register', { method: 'POST', body: base })).status).toBe(201);

    const duplicate = await call(registerRoute, '/api/auth/register', { method: 'POST', body: base });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('EMAIL_IN_USE');

    const weak = await call(registerRoute, '/api/auth/register', {
      method: 'POST',
      body: { ...base, email: uniqueEmail('weak'), password: 'password' },
    });
    expect(weak.status).toBe(422);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
    expect(weak.body.error.details.some((detail: { path: string }) => detail.path === 'password')).toBe(true);

    const noTerms = await call(registerRoute, '/api/auth/register', {
      method: 'POST',
      body: { ...base, email: uniqueEmail('terms'), acceptTerms: false },
    });
    expect(noTerms.status).toBe(422);
  });

  it('verifies the email, signs the new user in and routes them to onboarding', async () => {
    const email = uniqueEmail('verify');
    await call(registerRoute, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Verify Me', email, password: DEFAULT_PASSWORD, acceptTerms: true },
    });
    const token = await latestToken(email, 'verify-email');

    const verified = await call(verifyEmailRoute, '/api/auth/verify-email', { method: 'POST', body: { token } });
    expect(verified.status).toBe(200);
    expect(verified.body).toMatchObject({ verified: true, alreadyVerified: false, next: '/onboarding' });
    const session = cookieValue(verified);
    expect(session).toBeTruthy();
    expect(cookieHeaderFor(verified)).toContain('HttpOnly');

    const sessionRes = await call(getSession, '/api/auth/session', { cookie: sessionCookie(session!) });
    expect(sessionRes.body.authenticated).toBe(true);
    expect(sessionRes.body.context.user.email).toBe(email);
    expect(sessionRes.body.context.user.emailVerified).toBe(true);
    expect(sessionRes.body.context.organizations).toEqual([]);

    // Verification links are single-use: replaying one never mints a new session.
    const replay = await call(verifyEmailRoute, '/api/auth/verify-email', { method: 'POST', body: { token } });
    expect(replay.status).toBe(400);
    expect(replay.body.error.code).toBe('INVALID_TOKEN');
    expect(cookieValue(replay)).toBeNull();

    const bogus = await call(verifyEmailRoute, '/api/auth/verify-email', { method: 'POST', body: { token: 'x'.repeat(40) } });
    expect(bogus.status).toBe(400);
    expect(bogus.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rejects an expired verification token', async () => {
    const email = uniqueEmail('expired');
    await call(registerRoute, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Expired Link', email, password: DEFAULT_PASSWORD, acceptTerms: true },
    });
    const token = await latestToken(email, 'verify-email');
    await db.verificationToken.updateMany({ where: { tokenHash: { not: '' } }, data: { expiresAt: new Date(Date.now() - 1000) } });

    const res = await call(verifyEmailRoute, '/api/auth/verify-email', { method: 'POST', body: { token } });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });
});

describe('login, sessions and logout', () => {
  it('rejects wrong passwords, unknown accounts and unverified emails with the documented codes', async () => {
    const email = uniqueEmail('login');
    await call(registerRoute, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Login User', email, password: DEFAULT_PASSWORD, acceptTerms: true },
    });

    const unverified = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email, password: DEFAULT_PASSWORD },
      headers: { 'x-forwarded-for': '10.0.0.2' },
    });
    expect(unverified.status).toBe(403);
    expect(unverified.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    const other = uniqueEmail('other');
    const verifiedUser = await createTestUser({ email: other });
    const wrong = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: verifiedUser.email, password: 'Wrong!Password123' },
      headers: { 'x-forwarded-for': '10.0.0.3' },
    });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(cookieValue(wrong)).toBeNull();

    const unknown = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: uniqueEmail('ghost'), password: 'Wrong!Password123' },
      headers: { 'x-forwarded-for': '10.0.0.3' },
    });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error.code).toBe('INVALID_CREDENTIALS');
    // Same generic message for both so accounts cannot be enumerated.
    expect(unknown.body.error.message).toBe(wrong.body.error.message);
  });

  it('signs in with email + password, applies the remember-me lifetime and records login history', async () => {
    const user = await createTestUser({ email: uniqueEmail('remember'), name: 'Grace Hopper' });

    const normal = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: user.email, password: DEFAULT_PASSWORD, remember: false },
      headers: { 'x-forwarded-for': '10.0.0.4', 'user-agent': 'Vitest Agent' },
    });
    expect(normal.status).toBe(200);
    expect(normal.body.twoFactorRequired).toBe(false);
    expect(normal.body.user).toMatchObject({ email: user.email, name: 'Grace Hopper' });
    expect(normal.body.user).not.toHaveProperty('passwordHash');
    const normalToken = cookieValue(normal)!;
    expect(cookieHeaderFor(normal)).toContain('HttpOnly');
    expect(cookieHeaderFor(normal)).toContain('SameSite=Lax');

    const sessions = await db.session.findMany({ where: { userId: user.id } });
    expect(sessions).toHaveLength(1);
    const ttl = (sessions[0]!.expiresAt.getTime() - Date.now()) / 1000;
    expect(ttl).toBeGreaterThan(SESSION_TTL_SECONDS - 60);
    expect(ttl).toBeLessThanOrEqual(SESSION_TTL_SECONDS + 5);

    const remembered = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: user.email, password: DEFAULT_PASSWORD, remember: true },
      headers: { 'x-forwarded-for': '10.0.0.4' },
    });
    const rememberSessions = await db.session.findMany({ where: { userId: user.id }, orderBy: { expiresAt: 'desc' } });
    const rememberTtl = (rememberSessions[0]!.expiresAt.getTime() - Date.now()) / 1000;
    expect(rememberTtl).toBeGreaterThan(SESSION_REMEMBER_TTL_SECONDS - 120);
    expect(rememberTtl).toBeLessThanOrEqual(SESSION_REMEMBER_TTL_SECONDS + 5);
    expect(cookieValue(remembered)).toBeTruthy();

    // Session value in the cookie is the raw token; only its hash is stored.
    const stored = await db.session.findFirstOrThrow({ where: { userId: user.id } });
    expect(stored.tokenHash).not.toBe(normalToken);
    expect(stored.tokenHash).toHaveLength(64);

    const history = await db.loginHistory.findMany({ where: { userId: user.id, success: true } });
    expect(history.length).toBeGreaterThanOrEqual(2);
    expect(history.some((entry) => entry.ipAddress === '10.0.0.4' && entry.userAgent === 'Vitest Agent')).toBe(true);

    const refreshed = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(refreshed.lastLoginAt).not.toBeNull();
    expect(refreshed.failedLoginAttempts).toBe(0);
  });

  it('locks the account after five failed attempts and unlocks after the lockout expires', async () => {
    const user = await createTestUser({ email: uniqueEmail('lockout') });
    const ip = '10.0.0.5';
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const res = await call(loginRoute, '/api/auth/login', {
        method: 'POST',
        body: { email: user.email, password: 'Wrong!Password123' },
        headers: { 'x-forwarded-for': ip },
      });
      expect(res.status, `attempt ${attempt}`).toBe(401);
    }

    const fifth = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: user.email, password: 'Wrong!Password123' },
      headers: { 'x-forwarded-for': ip },
    });
    expect(fifth.status).toBe(423);
    expect(fifth.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(Number(fifth.headers.get('retry-after'))).toBeGreaterThan(0);

    // Even the correct password is refused while locked.
    const duringLock = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: user.email, password: DEFAULT_PASSWORD },
      headers: { 'x-forwarded-for': ip },
    });
    expect(duringLock.status).toBe(423);
    expect(duringLock.body.error.code).toBe('ACCOUNT_LOCKED');

    const failedHistory = await db.loginHistory.count({ where: { userId: user.id, success: false } });
    expect(failedHistory).toBe(5);

    await db.user.update({ where: { id: user.id }, data: { lockedUntil: new Date(Date.now() - 1000) } });
    const afterLock = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: user.email, password: DEFAULT_PASSWORD },
      headers: { 'x-forwarded-for': ip },
    });
    expect(afterLock.status).toBe(200);
    const unlocked = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(unlocked.lockedUntil).toBeNull();
    expect(unlocked.failedLoginAttempts).toBe(0);
  });

  it('rejects a suspended account with ACCOUNT_SUSPENDED', async () => {
    const user = await createTestUser({ email: uniqueEmail('suspended'), status: 'SUSPENDED' });
    const res = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: user.email, password: DEFAULT_PASSWORD },
      headers: { 'x-forwarded-for': '10.0.0.6' },
    });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('logs out by revoking the session and clearing the cookie, and rejects expired sessions', async () => {
    const user = await createTestUser({ email: uniqueEmail('logout') });
    const session = await sessionFor(user);

    expect((await call(getSession, '/api/auth/session', { cookie: session.cookie })).body.authenticated).toBe(true);

    const logout = await call(logoutRoute, '/api/auth/logout', { method: 'POST', cookie: session.cookie });
    expect(logout.status).toBe(200);
    expect(logout.body).toEqual({ success: true });
    expect(cookieHeaderFor(logout)).toMatch(new RegExp(`${SESSION_COOKIE}=;`));

    const stored = await db.session.findUniqueOrThrow({ where: { id: session.sessionId } });
    expect(stored.revokedAt).not.toBeNull();
    expect((await call(getSession, '/api/auth/session', { cookie: session.cookie })).body.authenticated).toBe(false);

    // An expired session is treated as signed out.
    const expiring = await sessionFor(user);
    await db.session.update({ where: { id: expiring.sessionId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await call(getSession, '/api/auth/session', { cookie: expiring.cookie })).body.authenticated).toBe(false);

    // Logging out without a cookie is harmless.
    expect((await call(logoutRoute, '/api/auth/logout', { method: 'POST' })).status).toBe(200);
  });

  it('rejects state-changing requests from a foreign origin', async () => {
    const user = await createTestUser({ email: uniqueEmail('csrf') });
    const res = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      headers: { origin: 'https://evil.example' },
      body: { email: user.email, password: DEFAULT_PASSWORD },
    });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toContain('Cross-origin');
  });
});

describe('password reset and change', () => {
  it('completes the forgot/reset password flow, revokes old sessions and invalidates the token', async () => {
    const user = await createTestUser({ email: uniqueEmail('reset') });
    const existingSession = await sessionFor(user);

    // Unknown emails receive the same generic response and no email is sent.
    const unknown = await call(forgotPassword, '/api/auth/forgot-password', {
      method: 'POST',
      body: { email: uniqueEmail('nobody') },
      headers: { 'x-forwarded-for': '10.1.0.1' },
    });
    expect(unknown.status).toBe(200);
    expect(unknown.body.message).toContain('If an account exists');

    const forgot = await call(forgotPassword, '/api/auth/forgot-password', {
      method: 'POST',
      body: { email: user.email },
      headers: { 'x-forwarded-for': '10.1.0.1' },
    });
    expect(forgot.status).toBe(200);
    expect(forgot.body.message).toBe(unknown.body.message);

    const mail = await latestEmail(user.email, 'reset-password');
    expect(mail.html).toContain('/reset-password?token=');
    const token = extractToken(mail);

    // A weak password is rejected before the token is consumed.
    const weak = await call(resetPasswordRoute, '/api/auth/reset-password', {
      method: 'POST',
      body: { token, password: 'weak' },
    });
    expect(weak.status).toBe(422);

    const reset = await call(resetPasswordRoute, '/api/auth/reset-password', {
      method: 'POST',
      body: { token, password: NEW_PASSWORD },
    });
    expect(reset.status).toBe(200);
    expect(reset.body.email).toBe(user.email);

    // Old sessions are revoked and the token is single-use.
    expect((await call(getSession, '/api/auth/session', { cookie: existingSession.cookie })).body.authenticated).toBe(false);
    expect((await db.session.findUniqueOrThrow({ where: { id: existingSession.sessionId } })).revokedAt).not.toBeNull();

    const reused = await call(resetPasswordRoute, '/api/auth/reset-password', {
      method: 'POST',
      body: { token, password: 'An0ther!Passw0rd#2026' },
    });
    expect(reused.status).toBe(400);
    expect(reused.body.error.code).toBe('INVALID_TOKEN');

    const oldLogin = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: user.email, password: DEFAULT_PASSWORD },
      headers: { 'x-forwarded-for': '10.1.0.2' },
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: user.email, password: NEW_PASSWORD },
      headers: { 'x-forwarded-for': '10.1.0.2' },
    });
    expect(newLogin.status).toBe(200);
  });

  it('changes the password, keeps the current session and revokes all others', async () => {
    const user = await createTestUser({ email: uniqueEmail('change') });
    const current = await sessionFor(user);
    const other = await sessionFor(user);

    const wrong = await call(changePasswordRoute, '/api/users/me/password', {
      method: 'POST',
      cookie: current.cookie,
      body: { currentPassword: 'Not!MyPassword1', newPassword: NEW_PASSWORD },
    });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('INVALID_PASSWORD');

    const same = await call(changePasswordRoute, '/api/users/me/password', {
      method: 'POST',
      cookie: current.cookie,
      body: { currentPassword: DEFAULT_PASSWORD, newPassword: DEFAULT_PASSWORD },
    });
    expect(same.status).toBe(400);
    expect(same.body.error.code).toBe('PASSWORD_UNCHANGED');

    const ok = await call(changePasswordRoute, '/api/users/me/password', {
      method: 'POST',
      cookie: current.cookie,
      body: { currentPassword: DEFAULT_PASSWORD, newPassword: NEW_PASSWORD },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.revokedSessions).toBe(1);
    expect(ok.body.success).toBe(true);

    expect((await call(getSession, '/api/auth/session', { cookie: current.cookie })).body.authenticated).toBe(true);
    expect((await call(getSession, '/api/auth/session', { cookie: other.cookie })).body.authenticated).toBe(false);

    const unauth = await call(changePasswordRoute, '/api/users/me/password', {
      method: 'POST',
      body: { currentPassword: DEFAULT_PASSWORD, newPassword: NEW_PASSWORD },
    });
    expect(unauth.status).toBe(401);
  });
});

describe('two-factor authentication', () => {
  it('enables 2FA with a live TOTP code, returns single-use recovery codes and gates login behind a challenge', async () => {
    const user = await createTestUser({ email: uniqueEmail('2fa') });
    const session = await sessionFor(user);

    const setup = await call(setup2faRoute, '/api/users/me/2fa/setup', { method: 'POST', cookie: session.cookie });
    expect(setup.status).toBe(200);
    expect(setup.body.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(setup.body.otpauthUri).toContain(`secret=${setup.body.secret}`);
    expect(setup.body.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    const secret: string = setup.body.secret;

    // Stored encrypted, not as plain text.
    const stored = await db.twoFactorAuth.findUniqueOrThrow({ where: { userId: user.id } });
    expect(stored.confirmedAt).toBeNull();
    expect(stored.secretEncrypted).not.toContain(secret);

    // Login is not challenged until 2FA is confirmed.
    const beforeEnable = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: user.email, password: DEFAULT_PASSWORD },
      headers: { 'x-forwarded-for': '10.2.0.1' },
    });
    expect(beforeEnable.body.twoFactorRequired).toBe(false);

    const badEnable = await call(enable2faRoute, '/api/users/me/2fa/enable', {
      method: 'POST',
      cookie: session.cookie,
      body: { code: '000000' },
    });
    expect(badEnable.status).toBe(400);
    expect(badEnable.body.error.code).toBe('INVALID_CODE');

    const enable = await call(enable2faRoute, '/api/users/me/2fa/enable', {
      method: 'POST',
      cookie: session.cookie,
      body: { code: generateTotp(secret) },
    });
    expect(enable.status).toBe(200);
    expect(enable.body.enabled).toBe(true);
    const recoveryCodes: string[] = enable.body.recoveryCodes;
    expect(recoveryCodes).toHaveLength(10);
    for (const code of recoveryCodes) expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(new Set(recoveryCodes).size).toBe(10);

    // Recovery codes are hashed at rest.
    const storedCodes = await db.recoveryCode.findMany({ where: { userId: user.id } });
    expect(storedCodes).toHaveLength(10);
    expect(storedCodes.every((row) => row.codeHash.length === 64 && !recoveryCodes.includes(row.codeHash))).toBe(true);

    const security = await call(securityRoute, '/api/users/me/security', { cookie: session.cookie });
    expect(security.body.twoFactorEnabled).toBe(true);
    expect(security.body.remainingRecoveryCodes).toBe(10);
    expect(security.body.hasPassword).toBe(true);

    // Login step 1 returns a challenge instead of a session.
    const first = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: user.email, password: DEFAULT_PASSWORD },
      headers: { 'x-forwarded-for': '10.2.0.1' },
    });
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ twoFactorRequired: true, challengeToken: expect.any(String) });
    expect(cookieValue(first)).toBeNull();
    expect(first.body.challengeToken.split('.')).toHaveLength(3);

    const wrongCode = await call(twoFactorVerifyRoute, '/api/auth/2fa/verify', {
      method: 'POST',
      body: { challengeToken: first.body.challengeToken, code: '000000' },
      headers: { 'x-forwarded-for': '10.2.0.1' },
    });
    expect(wrongCode.status).toBe(400);
    expect(wrongCode.body.error.code).toBe('INVALID_CODE');
    expect(cookieValue(wrongCode)).toBeNull();

    const tampered = await call(twoFactorVerifyRoute, '/api/auth/2fa/verify', {
      method: 'POST',
      body: { challengeToken: `${first.body.challengeToken}x`, code: generateTotp(secret) },
      headers: { 'x-forwarded-for': '10.2.0.1' },
    });
    expect(tampered.status).toBe(400);
    expect(tampered.body.error.code).toBe('INVALID_TOKEN');

    const totpVerify = await call(twoFactorVerifyRoute, '/api/auth/2fa/verify', {
      method: 'POST',
      body: { challengeToken: first.body.challengeToken, code: generateTotp(secret) },
      headers: { 'x-forwarded-for': '10.2.0.1' },
    });
    expect(totpVerify.status).toBe(200);
    expect(totpVerify.body.user.email).toBe(user.email);
    const totpSession = cookieValue(totpVerify);
    expect(totpSession).toBeTruthy();
    expect((await call(getSession, '/api/auth/session', { cookie: sessionCookie(totpSession!) })).body.authenticated).toBe(true);

    // Recovery code login works exactly once per code.
    const secondLogin = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: user.email, password: DEFAULT_PASSWORD },
      headers: { 'x-forwarded-for': '10.2.0.1' },
    });
    const recoveryVerify = await call(twoFactorVerifyRoute, '/api/auth/2fa/verify', {
      method: 'POST',
      body: { challengeToken: secondLogin.body.challengeToken, code: recoveryCodes[0] },
      headers: { 'x-forwarded-for': '10.2.0.1' },
    });
    expect(recoveryVerify.status).toBe(200);
    expect(cookieValue(recoveryVerify)).toBeTruthy();

    const reuseCode = await call(twoFactorVerifyRoute, '/api/auth/2fa/verify', {
      method: 'POST',
      body: { challengeToken: secondLogin.body.challengeToken, code: recoveryCodes[0].toLowerCase().replace('-', ' ') },
      headers: { 'x-forwarded-for': '10.2.0.1' },
    });
    expect(reuseCode.status).toBe(400);
    expect(reuseCode.body.error.code).toBe('INVALID_CODE');

    const remaining = await call(securityRoute, '/api/users/me/security', { cookie: session.cookie });
    expect(remaining.body.remainingRecoveryCodes).toBe(9);

    // Regenerating invalidates every previous recovery code.
    const regenerate = await call(recoveryCodesRoute, '/api/users/me/2fa/recovery-codes', {
      method: 'POST',
      cookie: session.cookie,
      body: { password: DEFAULT_PASSWORD, code: generateTotp(secret) },
    });
    expect(regenerate.status).toBe(200);
    const freshCodes: string[] = regenerate.body.recoveryCodes;
    expect(freshCodes).toHaveLength(10);
    expect(freshCodes).not.toContain(recoveryCodes[1]);

    const staleCode = await call(twoFactorVerifyRoute, '/api/auth/2fa/verify', {
      method: 'POST',
      body: { challengeToken: secondLogin.body.challengeToken, code: recoveryCodes[1] },
      headers: { 'x-forwarded-for': '10.2.0.1' },
    });
    expect(staleCode.status).toBe(400);

    // Disabling requires the password and a valid code.
    const badPassword = await call(disable2faRoute, '/api/users/me/2fa/disable', {
      method: 'POST',
      cookie: session.cookie,
      body: { password: 'Wrong!Password1', code: generateTotp(secret) },
    });
    expect(badPassword.status).toBe(400);
    expect(badPassword.body.error.code).toBe('INVALID_PASSWORD');

    const disable = await call(disable2faRoute, '/api/users/me/2fa/disable', {
      method: 'POST',
      cookie: session.cookie,
      body: { password: DEFAULT_PASSWORD, code: generateTotp(secret) },
    });
    expect(disable.status).toBe(200);
    expect(disable.body.enabled).toBe(false);
    expect(await db.twoFactorAuth.findUnique({ where: { userId: user.id } })).toBeNull();
    expect(await db.recoveryCode.count({ where: { userId: user.id } })).toBe(0);

    const afterDisable = await call(loginRoute, '/api/auth/login', {
      method: 'POST',
      body: { email: user.email, password: DEFAULT_PASSWORD },
      headers: { 'x-forwarded-for': '10.2.0.1' },
    });
    expect(afterDisable.body.twoFactorRequired).toBe(false);
    expect(cookieValue(afterDisable)).toBeTruthy();
  });
});
