import type { Prisma, User } from '@prisma/client';
import QRCode from 'qrcode';
import { APP_NAME, EMAIL_VERIFICATION_TTL_SECONDS, LOGIN_LOCKOUT_SECONDS, LOGIN_MAX_FAILED_ATTEMPTS, PASSWORD_RESET_TTL_SECONDS, RECOVERY_CODE_COUNT, TWO_FACTOR_CHALLENGE_TTL_SECONDS } from '../constants';
import { recordAudit } from '../audit';
import { fakeVerifyPassword, hashPassword, verifyPassword } from '../auth/password';
import { createSession, listActiveSessions, revokeAllSessions } from '../auth/session';
import { decryptSecret, encryptSecret, randomToken, sha256, signPayload, verifyPayload } from '../crypto';
import { db } from '../db';
import { resetPasswordTemplate, verifyEmailTemplate } from '../email/templates';
import { AppError, Errors } from '../errors';
import { sendTransactionalEmail } from '../mailer';
import { createNotification } from '../notifications';
import { buildOtpauthUri, generateTotpSecret, verifyTotp } from '../totp';
import { absoluteUrl } from '../utils';
import type { ChangePasswordInput, LoginInput, RegisterInput, TwoFactorChallengeInput, UpdateProfileInput } from '../validation/auth';

export interface RequestMeta {
  ip?: string | null;
  userAgent?: string | null;
}

export function sanitizeUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    emailVerified: user.emailVerifiedAt !== null,
    isPlatformAdmin: user.isPlatformAdmin,
    theme: user.theme,
    timezone: user.timezone,
    createdAt: user.createdAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Registration & email verification
// ---------------------------------------------------------------------------

async function issueVerificationToken(userId: string): Promise<string> {
  const token = randomToken(32);
  await db.$transaction([
    db.verificationToken.updateMany({
      where: { userId, type: 'EMAIL_VERIFICATION', usedAt: null },
      data: { usedAt: new Date() },
    }),
    db.verificationToken.create({
      data: {
        userId,
        type: 'EMAIL_VERIFICATION',
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + EMAIL_VERIFICATION_TTL_SECONDS * 1000),
      },
    }),
  ]);
  return token;
}

async function sendVerificationEmail(user: Pick<User, 'id' | 'email' | 'name'>, next?: string): Promise<void> {
  const token = await issueVerificationToken(user.id);
  // `next` is an already-validated, app-relative destination (e.g. an invitation link)
  // that the user should land on right after verifying their email.
  const nextQuery = next ? `&next=${encodeURIComponent(next)}` : '';
  const rendered = verifyEmailTemplate({
    name: user.name,
    url: absoluteUrl(`/verify-email?token=${encodeURIComponent(token)}${nextQuery}`),
  });
  await sendTransactionalEmail({
    to: user.email,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    template: 'verify-email',
  });
}

export async function registerUser(input: RegisterInput, meta: RequestMeta): Promise<{ userId: string; email: string }> {
  const existing = await db.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) {
    throw Errors.conflict('An account with this email already exists. Try signing in instead.', 'EMAIL_IN_USE');
  }

  const passwordHash = await hashPassword(input.password);
  const user = await db.user.create({
    data: { email: input.email, name: input.name, passwordHash, theme: 'light' },
  });

  await db.notificationPreference.createMany({
    data: [
      { userId: user.id, category: 'security', inApp: true, email: true },
      { userId: user.id, category: 'team', inApp: true, email: true },
      { userId: user.id, category: 'billing', inApp: true, email: true },
      { userId: user.id, category: 'websites', inApp: true, email: true },
      { userId: user.id, category: 'forms', inApp: true, email: true },
      { userId: user.id, category: 'product', inApp: true, email: false },
    ],
  }).catch(() => undefined);

  await sendVerificationEmail(user, input.next || undefined);
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: 'auth.registered',
    targetType: 'user',
    targetId: user.id,
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });

  return { userId: user.id, email: user.email };
}

export async function verifyEmail(token: string, meta: RequestMeta): Promise<{ email: string; alreadyVerified: boolean }> {
  const record = await db.verificationToken.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (
    !record ||
    record.type !== 'EMAIL_VERIFICATION' ||
    record.usedAt ||
    record.expiresAt.getTime() <= Date.now() ||
    record.user.deletedAt
  ) {
    throw Errors.invalidToken('This verification link is invalid or has expired. Request a new one below.');
  }

  if (record.user.emailVerifiedAt) {
    await db.verificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } });
    return { email: record.user.email, alreadyVerified: true };
  }

  await db.$transaction([
    db.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } }),
    db.verificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
  ]);

  await recordAudit({
    actorId: record.userId,
    actorEmail: record.user.email,
    action: 'auth.email_verified',
    targetType: 'user',
    targetId: record.userId,
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });

  return { email: record.user.email, alreadyVerified: false };
}

/** Always resolves successfully to avoid leaking which emails have accounts. */
export async function resendVerificationEmail(email: string, meta: RequestMeta): Promise<void> {
  const user = await db.user.findUnique({ where: { email } });
  if (!user || user.deletedAt || user.status !== 'ACTIVE' || user.emailVerifiedAt) return;
  await sendVerificationEmail(user);
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: 'auth.verification_resent',
    targetType: 'user',
    targetId: user.id,
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });
}

// ---------------------------------------------------------------------------
// Login / logout
// ---------------------------------------------------------------------------

async function recordFailedLogin(
  user: User,
  meta: RequestMeta,
  method: string,
  failureReason: string,
  countTowardsLock = true,
): Promise<Date | null> {
  let lockedUntil: Date | null = null;
  if (countTowardsLock) {
    const attempts = user.failedLoginAttempts + 1;
    if (attempts >= LOGIN_MAX_FAILED_ATTEMPTS) {
      lockedUntil = new Date(Date.now() + LOGIN_LOCKOUT_SECONDS * 1000);
      await db.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil } });
    } else {
      await db.user.update({ where: { id: user.id }, data: { failedLoginAttempts: attempts } });
    }
  }
  await db.loginHistory.create({
    data: {
      userId: user.id,
      success: false,
      method,
      ipAddress: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
      failureReason,
    },
  });
  return lockedUntil;
}

function assertNotLocked(user: User): void {
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const seconds = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000);
    throw new AppError(
      'ACCOUNT_LOCKED',
      `Too many failed attempts. Please try again in ${Math.ceil(seconds / 60)} minute${Math.ceil(seconds / 60) === 1 ? '' : 's'}.`,
      423,
    ).withRetryAfter(seconds);
  }
}

async function recordSuccessfulLogin(user: User, method: string, meta: RequestMeta, remember: boolean) {
  const { token, session } = await createSession(user.id, { ip: meta.ip, userAgent: meta.userAgent, remember });
  await db.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
  });
  await db.loginHistory.create({
    data: {
      userId: user.id,
      success: true,
      method,
      ipAddress: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    },
  });
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: 'auth.login',
    targetType: 'session',
    targetId: session.id,
    metadata: { method },
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });
  return { token, session };
}

export type LoginResult =
  | { twoFactorRequired: true; challengeToken: string }
  | { twoFactorRequired: false; token: string; sessionId: string; expiresAt: string; user: ReturnType<typeof sanitizeUser> };

export async function loginUser(input: LoginInput, meta: RequestMeta): Promise<LoginResult> {
  const user = await db.user.findUnique({ where: { email: input.email } });
  if (!user || !user.passwordHash || user.deletedAt) {
    // Equalise timing so unknown emails cannot be distinguished from wrong passwords.
    await fakeVerifyPassword(input.password);
    throw Errors.invalidCredentials();
  }

  if (user.status === 'SUSPENDED') {
    await recordFailedLogin(user, meta, 'password', 'account_suspended', false);
    throw Errors.accountSuspended();
  }

  assertNotLocked(user);

  const passwordValid = await verifyPassword(input.password, user.passwordHash);
  if (!passwordValid) {
    const lockedUntil = await recordFailedLogin(user, meta, 'password', 'invalid_password');
    if (lockedUntil) {
      throw new AppError(
        'ACCOUNT_LOCKED',
        `Too many failed attempts. Please try again in ${Math.ceil(LOGIN_LOCKOUT_SECONDS / 60)} minutes.`,
        423,
      ).withRetryAfter(LOGIN_LOCKOUT_SECONDS);
    }
    throw Errors.invalidCredentials();
  }

  if (!user.emailVerifiedAt) {
    await recordFailedLogin(user, meta, 'password', 'email_not_verified', false);
    throw Errors.emailNotVerified();
  }

  const twoFactor = await db.twoFactorAuth.findUnique({ where: { userId: user.id }, select: { confirmedAt: true } });
  if (twoFactor?.confirmedAt) {
    const challengeToken = signPayload({ sub: user.id, purpose: '2fa' }, TWO_FACTOR_CHALLENGE_TTL_SECONDS);
    return { twoFactorRequired: true, challengeToken };
  }

  const { token, session } = await recordSuccessfulLogin(user, 'password', meta, input.remember === true);
  return {
    twoFactorRequired: false,
    token,
    sessionId: session.id,
    expiresAt: session.expiresAt.toISOString(),
    user: sanitizeUser({ ...user, lastLoginAt: new Date() }),
  };
}

export type TwoFactorVerifyOutcome = 'totp' | 'recovery_code' | null;

async function verifySecondFactor(userId: string, code: string): Promise<TwoFactorVerifyOutcome> {
  const twoFactor = await db.twoFactorAuth.findUnique({ where: { userId } });
  if (!twoFactor || !twoFactor.confirmedAt) return null;

  const trimmed = code.trim();

  if (/^\d{6}$/.test(trimmed)) {
    let secret: string;
    try {
      secret = decryptSecret(twoFactor.secretEncrypted);
    } catch {
      return null;
    }
    const matchedStep = verifyTotp(secret, trimmed);
    if (matchedStep !== null) {
      await db.twoFactorAuth.update({ where: { id: twoFactor.id }, data: { lastUsedAt: new Date() } });
      return 'totp';
    }
    return null;
  }

  // Recovery code: XXXX-XXXX (case-insensitive, dash/space tolerant)
  const normalized = trimmed.toUpperCase().replace(/[\s-]/g, '');
  if (normalized.length !== 8) return null;
  const formatted = `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
  const hashed = sha256(formatted);
  const recoveryCode = await db.recoveryCode.findFirst({
    where: { userId, codeHash: hashed, usedAt: null },
  });
  if (!recoveryCode) return null;
  await db.recoveryCode.update({ where: { id: recoveryCode.id }, data: { usedAt: new Date() } });
  await db.twoFactorAuth.update({ where: { id: twoFactor.id }, data: { lastUsedAt: new Date() } });
  return 'recovery_code';
}

export async function completeTwoFactorLogin(input: TwoFactorChallengeInput, meta: RequestMeta): Promise<{
  token: string;
  sessionId: string;
  expiresAt: string;
  user: ReturnType<typeof sanitizeUser>;
}> {
  const payload = verifyPayload<{ sub?: unknown; purpose?: unknown }>(input.challengeToken);
  if (!payload || payload.purpose !== '2fa' || typeof payload.sub !== 'string') {
    throw Errors.invalidToken('Your verification session has expired. Please sign in again.');
  }

  const user = await db.user.findUnique({ where: { id: payload.sub } });
  if (!user || user.deletedAt) throw Errors.invalidToken('Your verification session has expired. Please sign in again.');
  if (user.status === 'SUSPENDED') throw Errors.accountSuspended();
  assertNotLocked(user);

  const outcome = await verifySecondFactor(user.id, input.code);
  if (!outcome) {
    const lockedUntil = await recordFailedLogin(user, meta, 'two_factor', 'invalid_two_factor_code');
    if (lockedUntil) {
      throw new AppError(
        'ACCOUNT_LOCKED',
        `Too many failed attempts. Please try again in ${Math.ceil(LOGIN_LOCKOUT_SECONDS / 60)} minutes.`,
        423,
      ).withRetryAfter(LOGIN_LOCKOUT_SECONDS);
    }
    throw new AppError('INVALID_CODE', 'That code is incorrect or has already been used. Try again.', 400);
  }

  const { token, session } = await recordSuccessfulLogin(user, outcome, meta, input.remember === true);
  return {
    token,
    sessionId: session.id,
    expiresAt: session.expiresAt.toISOString(),
    user: sanitizeUser({ ...user, lastLoginAt: new Date() }),
  };
}

export async function logoutSession(token: string | undefined, meta: RequestMeta): Promise<void> {
  if (!token) return;
  const session = await db.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { select: { id: true, email: true } } } });
  if (!session) return;
  if (!session.revokedAt) {
    await db.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
  }
  await recordAudit({
    actorId: session.user.id,
    actorEmail: session.user.email,
    action: 'auth.logout',
    targetType: 'session',
    targetId: session.id,
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });
}

// ---------------------------------------------------------------------------
// Password reset & change
// ---------------------------------------------------------------------------

/** Always resolves successfully to avoid leaking which emails have accounts. */
export async function requestPasswordReset(email: string, meta: RequestMeta): Promise<void> {
  const user = await db.user.findUnique({ where: { email } });
  if (!user || user.deletedAt || user.status !== 'ACTIVE') return;

  const token = randomToken(32);
  await db.$transaction([
    db.verificationToken.updateMany({
      where: { userId: user.id, type: 'PASSWORD_RESET', usedAt: null },
      data: { usedAt: new Date() },
    }),
    db.verificationToken.create({
      data: {
        userId: user.id,
        type: 'PASSWORD_RESET',
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_SECONDS * 1000),
      },
    }),
  ]);

  const rendered = resetPasswordTemplate({ name: user.name, url: absoluteUrl(`/reset-password?token=${encodeURIComponent(token)}`) });
  await sendTransactionalEmail({ to: user.email, subject: rendered.subject, html: rendered.html, text: rendered.text, template: 'reset-password' });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: 'auth.password_reset_requested',
    targetType: 'user',
    targetId: user.id,
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });
}

export async function resetPassword(token: string, newPassword: string, meta: RequestMeta): Promise<{ email: string }> {
  const record = await db.verificationToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!record || record.type !== 'PASSWORD_RESET' || record.usedAt || record.expiresAt.getTime() <= Date.now() || record.user.deletedAt) {
    throw Errors.invalidToken('This password reset link is invalid or has expired. Request a new one.');
  }

  const passwordHash = await hashPassword(newPassword);
  await db.$transaction([
    db.user.update({
      where: { id: record.userId },
      data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
    }),
    db.verificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    db.session.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);

  await recordAudit({
    actorId: record.userId,
    actorEmail: record.user.email,
    action: 'auth.password_reset',
    targetType: 'user',
    targetId: record.userId,
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });

  await createNotification({
    userId: record.userId,
    category: 'security',
    type: 'security.password_reset',
    title: 'Your password was reset',
    body: 'Your Weblance password was changed using a password reset link. All other sessions were signed out.',
    link: '/settings/security',
    email: { to: record.user.email },
  }).catch(() => undefined);

  return { email: record.user.email };
}

export async function changePassword(
  userId: string,
  currentSessionId: string,
  input: ChangePasswordInput,
  meta: RequestMeta,
): Promise<{ revokedSessions: number }> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.deletedAt) throw Errors.unauthorized();

  if (user.passwordHash) {
    const valid = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!valid) throw new AppError('INVALID_PASSWORD', 'Your current password is incorrect.', 400);
    if (await verifyPassword(input.newPassword, user.passwordHash)) {
      throw Errors.badRequest('Your new password must be different from your current password.', 'PASSWORD_UNCHANGED');
    }
  }

  const passwordHash = await hashPassword(input.newPassword);
  await db.user.update({ where: { id: userId }, data: { passwordHash } });
  const revokedSessions = await revokeAllSessions(userId, currentSessionId);

  await recordAudit({
    actorId: userId,
    actorEmail: user.email,
    action: 'auth.password_changed',
    targetType: 'user',
    targetId: userId,
    metadata: { revokedSessions },
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });
  await createNotification({
    userId,
    category: 'security',
    type: 'security.password_changed',
    title: 'Your password was changed',
    body: 'Your password was updated and other sessions were signed out. If this wasn’t you, reset your password immediately.',
    link: '/settings/security',
    email: { to: user.email },
  }).catch(() => undefined);

  return { revokedSessions };
}

// ---------------------------------------------------------------------------
// Two-factor authentication
// ---------------------------------------------------------------------------

export async function startTwoFactorSetup(userId: string): Promise<{ secret: string; otpauthUri: string; qrDataUrl: string }> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.deletedAt) throw Errors.unauthorized();

  const existing = await db.twoFactorAuth.findUnique({ where: { userId } });
  if (existing?.confirmedAt) {
    throw Errors.conflict('Two-factor authentication is already enabled.', 'TWO_FACTOR_ALREADY_ENABLED');
  }

  const secret = generateTotpSecret();
  await db.twoFactorAuth.upsert({
    where: { userId },
    create: { userId, secretEncrypted: encryptSecret(secret) },
    update: { secretEncrypted: encryptSecret(secret), confirmedAt: null },
  });

  const otpauthUri = buildOtpauthUri({ secret, accountName: user.email, issuer: APP_NAME });
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, { margin: 1, width: 220, errorCorrectionLevel: 'M' });
  return { secret, otpauthUri, qrDataUrl };
}

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRecoveryCode(): string {
  const bytes = Buffer.from(randomToken(8), 'base64url');
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += RECOVERY_ALPHABET[(bytes[i % bytes.length] ?? 0) % RECOVERY_ALPHABET.length];
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export async function enableTwoFactor(userId: string, code: string, meta: RequestMeta): Promise<{ recoveryCodes: string[] }> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.deletedAt) throw Errors.unauthorized();

  const twoFactor = await db.twoFactorAuth.findUnique({ where: { userId } });
  if (!twoFactor) throw Errors.badRequest('Start two-factor setup before enabling it.', 'TWO_FACTOR_NOT_STARTED');
  if (twoFactor.confirmedAt) throw Errors.conflict('Two-factor authentication is already enabled.', 'TWO_FACTOR_ALREADY_ENABLED');

  const secret = decryptSecret(twoFactor.secretEncrypted);
  const matched = verifyTotp(secret, code.trim());
  if (matched === null) {
    throw new AppError('INVALID_CODE', 'That code is incorrect. Check your authenticator app and try again.', 400);
  }

  const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, () => generateRecoveryCode());
  const now = new Date();
  await db.$transaction([
    db.recoveryCode.deleteMany({ where: { userId } }),
    db.recoveryCode.createMany({ data: recoveryCodes.map((value) => ({ userId, codeHash: sha256(value) })) }),
    db.twoFactorAuth.update({ where: { userId }, data: { confirmedAt: now, lastUsedAt: now } }),
  ]);

  await recordAudit({
    actorId: userId,
    actorEmail: user.email,
    action: 'auth.two_factor_enabled',
    targetType: 'user',
    targetId: userId,
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });
  await createNotification({
    userId,
    category: 'security',
    type: 'security.two_factor_enabled',
    title: 'Two-factor authentication enabled',
    body: 'Two-factor authentication is now protecting your account. Store your recovery codes somewhere safe.',
    link: '/settings/security',
    email: { to: user.email },
  }).catch(() => undefined);

  return { recoveryCodes };
}

export async function disableTwoFactor(
  userId: string,
  input: { password?: string; code: string },
  meta: RequestMeta,
): Promise<void> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.deletedAt) throw Errors.unauthorized();

  if (user.passwordHash) {
    const valid = await verifyPassword(input.password ?? '', user.passwordHash);
    if (!valid) throw new AppError('INVALID_PASSWORD', 'Your password is incorrect.', 400);
  }

  const twoFactor = await db.twoFactorAuth.findUnique({ where: { userId } });
  if (!twoFactor?.confirmedAt) throw Errors.badRequest('Two-factor authentication is not enabled.', 'TWO_FACTOR_NOT_ENABLED');

  const outcome = await verifySecondFactor(userId, input.code);
  if (!outcome) throw new AppError('INVALID_CODE', 'That code is incorrect or has already been used.', 400);

  await db.$transaction([
    db.twoFactorAuth.delete({ where: { userId } }),
    db.recoveryCode.deleteMany({ where: { userId } }),
  ]);

  await recordAudit({
    actorId: userId,
    actorEmail: user.email,
    action: 'auth.two_factor_disabled',
    targetType: 'user',
    targetId: userId,
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });
  await createNotification({
    userId,
    category: 'security',
    type: 'security.two_factor_disabled',
    title: 'Two-factor authentication disabled',
    body: 'Two-factor authentication was turned off for your account. If this wasn’t you, change your password immediately.',
    link: '/settings/security',
    email: { to: user.email },
  }).catch(() => undefined);
}

export async function regenerateRecoveryCodes(
  userId: string,
  input: { password?: string; code: string },
  meta: RequestMeta,
): Promise<{ recoveryCodes: string[] }> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.deletedAt) throw Errors.unauthorized();
  if (user.passwordHash) {
    const valid = await verifyPassword(input.password ?? '', user.passwordHash);
    if (!valid) throw new AppError('INVALID_PASSWORD', 'Your password is incorrect.', 400);
  }
  const outcome = await verifySecondFactor(userId, input.code);
  if (!outcome) throw new AppError('INVALID_CODE', 'That code is incorrect or has already been used.', 400);

  const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, () => generateRecoveryCode());
  await db.$transaction([
    db.recoveryCode.deleteMany({ where: { userId } }),
    db.recoveryCode.createMany({ data: recoveryCodes.map((value) => ({ userId, codeHash: sha256(value) })) }),
  ]);
  await recordAudit({
    actorId: userId,
    actorEmail: user.email,
    action: 'auth.recovery_codes_regenerated',
    targetType: 'user',
    targetId: userId,
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });
  return { recoveryCodes };
}

// ---------------------------------------------------------------------------
// Security overview (sessions, login history)
// ---------------------------------------------------------------------------

export async function getSecurityOverview(userId: string, currentSessionId: string) {
  const [sessions, history, twoFactor, remainingRecoveryCodes] = await Promise.all([
    listActiveSessions(userId),
    db.loginHistory.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 20 }),
    db.twoFactorAuth.findUnique({ where: { userId }, select: { confirmedAt: true } }),
    db.recoveryCode.count({ where: { userId, usedAt: null } }),
  ]);

  return {
    sessions: sessions.map((session) => ({
      id: session.id,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      createdAt: session.createdAt.toISOString(),
      lastSeenAt: session.lastSeenAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
      isCurrent: session.id === currentSessionId,
    })),
    loginHistory: history.map((entry) => ({
      id: entry.id,
      success: entry.success,
      method: entry.method,
      ipAddress: entry.ipAddress,
      userAgent: entry.userAgent,
      failureReason: entry.failureReason,
      createdAt: entry.createdAt.toISOString(),
    })),
    twoFactorEnabled: twoFactor?.confirmedAt != null,
    remainingRecoveryCodes,
  };
}

// ---------------------------------------------------------------------------
// Profile & account lifecycle
// ---------------------------------------------------------------------------

export async function updateProfile(userId: string, input: UpdateProfileInput, meta: RequestMeta) {
  const data: Prisma.UserUpdateInput = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.timezone !== undefined) data.timezone = input.timezone;
  if (input.theme !== undefined) data.theme = input.theme;

  const user = await db.user.update({ where: { id: userId }, data });
  await recordAudit({
    actorId: userId,
    actorEmail: user.email,
    action: 'user.profile_updated',
    targetType: 'user',
    targetId: userId,
    metadata: { fields: Object.keys(data) },
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });
  return sanitizeUser(user);
}

export async function updateAvatar(userId: string, avatarUrl: string | null, meta: RequestMeta): Promise<{ avatarUrl: string | null }> {
  const user = await db.user.update({ where: { id: userId }, data: { avatarUrl }, select: { email: true } });
  await recordAudit({
    actorId: userId,
    actorEmail: user.email,
    action: 'user.avatar_updated',
    targetType: 'user',
    targetId: userId,
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });
  return { avatarUrl };
}

/**
 * Permanently deletes an account.
 * Organizations where the user is the only member are deleted with it.
 * If the user owns an organization that still has other members, deletion is
 * blocked until ownership is transferred (prevents orphaning client websites).
 */
export async function deleteAccount(
  userId: string,
  input: { password?: string; confirmation: string },
  meta: RequestMeta,
): Promise<{ deletedOrganizations: number }> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.deletedAt) throw Errors.unauthorized();

  if (user.passwordHash) {
    const valid = await verifyPassword(input.password ?? '', user.passwordHash);
    if (!valid) throw new AppError('INVALID_PASSWORD', 'Your password is incorrect.', 400);
  }

  const owned = await db.organization.findMany({
    where: { ownerId: userId, deletedAt: null },
    include: { _count: { select: { members: true } } },
  });
  const blocking = owned.filter((org) => org._count.members > 1);
  if (blocking.length > 0) {
    throw Errors.ownershipRequired(
      `You own ${blocking.map((org) => org.name).join(', ')} which still ${blocking.length === 1 ? 'has' : 'have'} other members. Transfer ownership or remove members before deleting your account.`,
    );
  }

  const soleOwnedIds = owned.map((org) => org.id);

  await db.$transaction(async (tx) => {
    if (soleOwnedIds.length > 0) {
      await tx.organization.deleteMany({ where: { id: { in: soleOwnedIds } } });
    }
    await tx.user.delete({ where: { id: userId } });
  });

  await recordAudit({
    actorId: null,
    actorEmail: user.email,
    action: 'user.account_deleted',
    targetType: 'user',
    targetId: userId,
    metadata: { deletedOrganizations: soleOwnedIds.length },
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });

  return { deletedOrganizations: soleOwnedIds.length };
}
