import { parse as parseCookieHeader } from 'cookie';
import { redirectResponse, searchParamsOf } from '@/lib/api-helpers';
import { buildSessionCookie } from '@/lib/auth/session';
import { OAUTH_STATE_COOKIE } from '@/lib/constants';
import { verifyPayload } from '@/lib/crypto';
import { db } from '@/lib/db';
import { isAppError } from '@/lib/errors';
import { clearCookie } from '@/lib/http';
import {
  exchangeCodeForIdentity,
  isOAuthProviderEnabled,
  loginWithOAuthIdentity,
} from '@/lib/services/oauth-service';
import { absoluteUrl } from '@/lib/utils';

type OAuthStatePayload = {
  purpose?: unknown;
  provider?: unknown;
  state?: unknown;
  verifier?: unknown;
  next?: unknown;
};

function loginError(code: string): Response {
  return redirectResponse(absoluteUrl(`/login?error=${encodeURIComponent(code)}`), [clearCookie(OAUTH_STATE_COOKIE)]);
}

/**
 * Completes the OAuth flow: validates the signed state cookie against the
 * `state` query parameter, exchanges the code, then creates a Weblance session.
 */
export async function GET(req: Request, routeCtx: { params: Promise<{ provider: string }> }): Promise<Response> {
  const { provider } = await routeCtx.params;
  const params = searchParamsOf(req);
  const code = params.get('code');
  const state = params.get('state');
  const providerError = params.get('error');

  if (providerError) return loginError('oauth_denied');
  if (!isOAuthProviderEnabled(provider)) return loginError('oauth_not_configured');
  if (!code || !state) return loginError('oauth_failed');

  const rawCookie = req.headers.get('cookie');
  const cookieValue = rawCookie ? parseCookieHeader(rawCookie)[OAUTH_STATE_COOKIE] : undefined;
  const payload = cookieValue ? verifyPayload<OAuthStatePayload>(cookieValue) : null;

  if (
    !payload ||
    payload.purpose !== 'oauth_state' ||
    payload.provider !== provider ||
    typeof payload.state !== 'string' ||
    payload.state !== state ||
    typeof payload.verifier !== 'string'
  ) {
    return loginError('oauth_state_invalid');
  }

  try {
    const redirectUri = absoluteUrl(`/api/auth/oauth/${provider}/callback`);
    const identity = await exchangeCodeForIdentity(provider, {
      code,
      codeVerifier: payload.verifier,
      redirectUri,
    });

    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? req.headers.get('x-real-ip') ?? '127.0.0.1';
    const userAgent = (req.headers.get('user-agent') ?? 'unknown').slice(0, 500);
    const result = await loginWithOAuthIdentity(identity, { ip, userAgent });

    const hasOrg =
      (await db.organizationMember.count({
        where: { userId: result.session.user.id, organization: { deletedAt: null, status: 'ACTIVE' } },
      })) > 0;

    const requestedNext = typeof payload.next === 'string' && payload.next.startsWith('/') ? payload.next : '';
    const next = requestedNext || (result.isNewUser || !hasOrg ? '/onboarding' : '/dashboard');

    return redirectResponse(absoluteUrl(next), [
      buildSessionCookie(result.token, result.session.session.expiresAt),
      clearCookie(OAUTH_STATE_COOKIE),
    ]);
  } catch (error) {
    if (isAppError(error)) {
      if (error.code === 'ACCOUNT_SUSPENDED') return loginError('account_suspended');
      if (error.code === 'OAUTH_EMAIL_UNVERIFIED' || error.code === 'OAUTH_NO_EMAIL') return loginError('oauth_email');
      return loginError('oauth_failed');
    }
    console.error('[oauth] callback failed', error);
    return loginError('oauth_failed');
  }
}
