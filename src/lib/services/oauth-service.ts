import { createHash } from 'node:crypto';
import { db } from '../db';
import { getEnv } from '../env';
import { Errors } from '../errors';
import type { ValidatedSession } from '../auth/session';
import { recordAudit } from '../audit';
import { createSession } from '../auth/session';
import { signPayload, verifyPayload } from '../crypto';
import { randomToken } from '../crypto';

export interface MockOAuthCodePayload {
  email: string;
  name: string;
}

/** Mints the signed code handed back by the mock authorize endpoint. */
export function createMockOAuthCode(identity: MockOAuthCodePayload): string {
  return signPayload({ purpose: MOCK_OAUTH_CODE_PURPOSE, email: identity.email.trim().toLowerCase(), name: identity.name.trim() }, 300);
}

function verifyMockOAuthCode(code: string): MockOAuthCodePayload | null {
  const payload = verifyPayload<{ purpose?: unknown; email?: unknown; name?: unknown }>(code);
  if (!payload || payload.purpose !== MOCK_OAUTH_CODE_PURPOSE) return null;
  if (typeof payload.email !== 'string' || !payload.email.includes('@')) return null;
  return { email: payload.email, name: typeof payload.name === 'string' ? payload.name : '' };
}

/** Long random opaque value (used for OAuth state and PKCE verifier). */
export function createOpaqueValue(): string {
  return randomToken(32);
}

export type OAuthProviderKey = 'google' | 'microsoft' | 'mock';

export interface OAuthProviderInfo {
  key: OAuthProviderKey;
  name: string;
}

export interface OAuthIdentity {
  provider: OAuthProviderKey;
  providerAccountId: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  emailVerified: boolean;
}

interface ProviderEndpoints {
  authorizeUrl: string;
  tokenUrl: string;
  userinfoUrl: string;
  scopes: string[];
  clientId: string;
  clientSecret: string;
}

function getProviderEndpoints(key: OAuthProviderKey): ProviderEndpoints | null {
  const env = getEnv();
  if (key === 'google') {
    if (!env.OAUTH_GOOGLE_CLIENT_ID || !env.OAUTH_GOOGLE_CLIENT_SECRET) return null;
    return {
      authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      userinfoUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
      scopes: ['openid', 'email', 'profile'],
      clientId: env.OAUTH_GOOGLE_CLIENT_ID,
      clientSecret: env.OAUTH_GOOGLE_CLIENT_SECRET,
    };
  }
  if (key === 'microsoft') {
    if (!env.OAUTH_MICROSOFT_CLIENT_ID || !env.OAUTH_MICROSOFT_CLIENT_SECRET) return null;
    const tenant = env.OAUTH_MICROSOFT_TENANT || 'common';
    return {
      authorizeUrl: `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/authorize`,
      tokenUrl: `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`,
      userinfoUrl: 'https://graph.microsoft.com/oidc/userinfo',
      scopes: ['openid', 'email', 'profile', 'User.Read'],
      clientId: env.OAUTH_MICROSOFT_CLIENT_ID,
      clientSecret: env.OAUTH_MICROSOFT_CLIENT_SECRET,
    };
  }
  // The mock provider is only available when explicitly enabled (dev/test).
  if (key === 'mock' && env.OAUTH_ALLOW_MOCK) {
    return {
      authorizeUrl: `${env.APP_URL}/api/oauth/mock/authorize`,
      tokenUrl: `${env.APP_URL}/api/oauth/mock/token`,
      userinfoUrl: `${env.APP_URL}/api/oauth/mock/userinfo`,
      scopes: ['openid', 'email', 'profile'],
      clientId: 'weblance-mock-client',
      clientSecret: 'weblance-mock-secret',
    };
  }
  return null;
}

/** Providers that are configured and should be shown on the login/register pages. */
export function listEnabledOAuthProviders(): OAuthProviderInfo[] {
  const providers: OAuthProviderInfo[] = [];
  if (getProviderEndpoints('google')) providers.push({ key: 'google', name: 'Google' });
  if (getProviderEndpoints('microsoft')) providers.push({ key: 'microsoft', name: 'Microsoft' });
  if (getProviderEndpoints('mock')) providers.push({ key: 'mock', name: 'Mock SSO (dev)' });
  return providers;
}

export function isOAuthProviderEnabled(key: string): key is OAuthProviderKey {
  return (['google', 'microsoft', 'mock'] as string[]).includes(key) && getProviderEndpoints(key as OAuthProviderKey) !== null;
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = createOpaqueValue();
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export function buildAuthorizationUrl(
  provider: OAuthProviderKey,
  params: { state: string; codeChallenge: string; redirectUri: string; loginHint?: string | null },
): string {
  const endpoints = getProviderEndpoints(provider);
  if (!endpoints) throw Errors.badRequest('This sign-in provider is not configured.', 'OAUTH_NOT_CONFIGURED');

  if (provider === 'mock') {
    const url = new URL(endpoints.authorizeUrl);
    url.searchParams.set('client_id', endpoints.clientId);
    url.searchParams.set('redirect_uri', params.redirectUri);
    url.searchParams.set('state', params.state);
    url.searchParams.set('code_challenge', params.codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    if (params.loginHint) url.searchParams.set('login_hint', params.loginHint);
    return url.toString();
  }

  const url = new URL(endpoints.authorizeUrl);
  url.searchParams.set('client_id', endpoints.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', endpoints.scopes.join(' '));
  url.searchParams.set('state', params.state);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (provider === 'google') {
    url.searchParams.set('access_type', 'online');
    url.searchParams.set('prompt', 'select_account');
  }
  if (params.loginHint) url.searchParams.set('login_hint', params.loginHint);
  return url.toString();
}

export const MOCK_OAUTH_CODE_PURPOSE = 'mock_oauth_code';

/**
 * Exchanges an authorization code for the user's identity.
 *
 * For the mock provider the authorization code is an HMAC-signed payload
 * minted by `/api/oauth/mock/authorize` (only reachable when
 * OAUTH_ALLOW_MOCK=true). It is verified here exactly like a real provider
 * response would be, so the callback flow is identical in tests and dev.
 */
export async function exchangeCodeForIdentity(
  provider: OAuthProviderKey,
  params: { code: string; codeVerifier: string; redirectUri: string },
): Promise<OAuthIdentity> {
  const endpoints = getProviderEndpoints(provider);
  if (!endpoints) throw Errors.badRequest('This sign-in provider is not configured.', 'OAUTH_NOT_CONFIGURED');

  if (provider === 'mock') {
    const payload = verifyMockOAuthCode(params.code);
    if (!payload) throw Errors.badRequest('Mock authorization code is invalid or expired.', 'OAUTH_FAILED');
    return {
      provider: 'mock',
      providerAccountId: `mock:${payload.email.toLowerCase()}`,
      email: payload.email.toLowerCase(),
      name: payload.name || payload.email.split('@')[0]!,
      avatarUrl: null,
      emailVerified: true,
    };
  }

  const tokenResponse = await fetch(endpoints.tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({
      code: params.code,
      client_id: endpoints.clientId,
      client_secret: endpoints.clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: params.codeVerifier,
    }),
  });
  if (!tokenResponse.ok) {
    throw Errors.badRequest('We could not complete sign-in with the provider. Please try again.', 'OAUTH_FAILED');
  }
  const tokenBody = (await tokenResponse.json()) as { access_token?: string };
  if (!tokenBody.access_token) throw Errors.badRequest('The provider did not return an access token.', 'OAUTH_FAILED');

  const userinfoResponse = await fetch(endpoints.userinfoUrl, {
    headers: { authorization: `Bearer ${tokenBody.access_token}`, accept: 'application/json' },
  });
  if (!userinfoResponse.ok) throw Errors.badRequest('We could not load your profile from the provider.', 'OAUTH_FAILED');
  const profile = (await userinfoResponse.json()) as {
    sub?: string;
    email?: string;
    name?: string;
    picture?: string;
    email_verified?: boolean | string;
  };
  const email = profile.email?.trim().toLowerCase();
  if (!profile.sub || !email) throw Errors.badRequest('The provider did not share an email address for this account.', 'OAUTH_NO_EMAIL');

  return {
    provider,
    providerAccountId: String(profile.sub),
    email,
    name: profile.name?.trim() || email.split('@')[0]!,
    avatarUrl: profile.picture ?? null,
    emailVerified: profile.email_verified === true || profile.email_verified === 'true',
  };
}

/**
 * Signs in (or signs up) a user from a verified OAuth identity.
 * - Existing linked account -> sign in.
 * - Existing account with the same verified email -> link the provider.
 * - Otherwise -> create a new verified account (no password).
 */
export async function loginWithOAuthIdentity(
  identity: OAuthIdentity,
  meta: { ip?: string | null; userAgent?: string | null },
  remember = true,
): Promise<{ session: ValidatedSession; token: string; isNewUser: boolean }> {
  if (!identity.email || !identity.emailVerified) {
    throw Errors.badRequest('Your email address could not be verified by the provider.', 'OAUTH_EMAIL_UNVERIFIED');
  }

  const linked = await db.oAuthAccount.findUnique({
    where: { provider_providerAccountId: { provider: identity.provider, providerAccountId: identity.providerAccountId } },
    include: { user: true },
  });

  let user = linked?.user ?? null;
  let isNewUser = false;

  if (user) {
    if (user.deletedAt) throw Errors.invalidCredentials();
    if (user.status === 'SUSPENDED') throw Errors.accountSuspended();
  } else {
    const existing = await db.user.findUnique({ where: { email: identity.email } });
    if (existing) {
      if (existing.deletedAt) throw Errors.invalidCredentials();
      if (existing.status === 'SUSPENDED') throw Errors.accountSuspended();
      await db.oAuthAccount.create({
        data: { userId: existing.id, provider: identity.provider, providerAccountId: identity.providerAccountId, email: identity.email },
      });
      user = existing.emailVerifiedAt
        ? existing
        : await db.user.update({ where: { id: existing.id }, data: { emailVerifiedAt: new Date() } });
    } else {
      isNewUser = true;
      user = await db.user.create({
        data: {
          email: identity.email,
          name: identity.name,
          passwordHash: null,
          emailVerifiedAt: new Date(),
          avatarUrl: identity.avatarUrl ?? null,
          theme: 'light',
          oauthAccounts: {
            create: { provider: identity.provider, providerAccountId: identity.providerAccountId, email: identity.email },
          },
          notificationPrefs: {
            create: [
              { category: 'security', inApp: true, email: true },
              { category: 'team', inApp: true, email: true },
              { category: 'billing', inApp: true, email: true },
              { category: 'websites', inApp: true, email: true },
              { category: 'forms', inApp: true, email: true },
              { category: 'product', inApp: true, email: false },
            ],
          },
        },
      });
    }
  }

  const { token, session } = await createSession(user.id, { ip: meta.ip, userAgent: meta.userAgent, remember });
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), failedLoginAttempts: 0, lockedUntil: null } });
  await db.loginHistory.create({
    data: { userId: user.id, success: true, method: `oauth_${identity.provider}`, ipAddress: meta.ip ?? null, userAgent: meta.userAgent ?? null },
  });
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: 'auth.login',
    targetType: 'session',
    targetId: session.id,
    metadata: { method: `oauth_${identity.provider}`, isNewUser },
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });

  return { session: { session, user }, token, isNewUser };
}
