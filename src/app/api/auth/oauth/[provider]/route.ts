import { redirectResponse, safeNextPath, searchParamsOf } from '@/lib/api-helpers';
import { OAUTH_STATE_COOKIE } from '@/lib/constants';
import { signPayload } from '@/lib/crypto';
import { serializeCookie } from '@/lib/http';
import { buildAuthorizationUrl, createOpaqueValue, createPkcePair, isOAuthProviderEnabled } from '@/lib/services/oauth-service';
import { absoluteUrl } from '@/lib/utils';

const STATE_TTL_SECONDS = 10 * 60;

/** Starts the OAuth authorization-code + PKCE flow for a provider. */
export async function GET(req: Request, routeCtx: { params: Promise<{ provider: string }> }): Promise<Response> {
  const { provider } = await routeCtx.params;
  const params = searchParamsOf(req);

  if (!isOAuthProviderEnabled(provider)) {
    return redirectResponse(absoluteUrl('/login?error=oauth_not_configured'));
  }

  const state = createOpaqueValue();
  const pkce = createPkcePair();
  const next = safeNextPath(params.get('next'), '');
  const stateCookie = signPayload(
    { purpose: 'oauth_state', provider, state, verifier: pkce.verifier, next },
    STATE_TTL_SECONDS,
  );

  const redirectUri = absoluteUrl(`/api/auth/oauth/${provider}/callback`);
  const authorizeUrl = buildAuthorizationUrl(provider, {
    state,
    codeChallenge: pkce.challenge,
    redirectUri,
    loginHint: params.get('login_hint') || params.get('email'),
  });

  return redirectResponse(authorizeUrl, [
    serializeCookie(OAUTH_STATE_COOKIE, stateCookie, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: STATE_TTL_SECONDS,
    }),
  ]);
}
