import { createMockOAuthCode } from '@/lib/services/oauth-service';
import { getEnv } from '@/lib/env';
import { escapeHtml } from '@/lib/utils';

/**
 * Local mock identity provider used for automated tests and development when
 * OAUTH_ALLOW_MOCK=true. It mimics a provider's hosted login page: the user
 * chooses an email/name, the route mints an HMAC-signed authorization code and
 * redirects back to the Weblance callback, which then runs the same code
 * exchange path as real providers.
 */
function isEnabled(): boolean {
  try {
    return getEnv().OAUTH_ALLOW_MOCK;
  } catch {
    return false;
  }
}

function validateClient(redirectUri: string, clientId: string): string | null {
  if (!isEnabled()) return 'Mock OAuth is disabled.';
  if (clientId !== 'weblance-mock-client') return 'Unknown client_id.';
  try {
    const app = new URL(process.env.APP_URL ?? 'http://localhost:3000');
    const target = new URL(redirectUri);
    if (target.origin !== app.origin || target.pathname !== '/api/auth/oauth/mock/callback') {
      return 'redirect_uri is not registered for this client.';
    }
    return null;
  } catch {
    return 'redirect_uri is invalid.';
  }
}

function page(options: { redirectUri: string; state: string; email: string; name: string; error?: string }): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Mock SSO · Weblance</title>
    <style>
      body { margin: 0; font-family: Inter, system-ui, sans-serif; background: #F5F7FC; color: #172033; display: grid; place-items: center; min-height: 100vh; padding: 24px; }
      .card { width: 100%; max-width: 420px; background: #fff; border: 1px solid #E5EAF2; border-radius: 12px; padding: 28px; box-shadow: 0 12px 32px rgba(16,23,42,.08); }
      .badge { display: inline-block; font-size: 12px; font-weight: 600; color: #5145CD; background: #EFECFF; border-radius: 6px; padding: 4px 8px; }
      h1 { font-family: Manrope, Inter, sans-serif; font-size: 22px; margin: 14px 0 6px; }
      p { color: #68758B; font-size: 14px; line-height: 1.5; margin: 0 0 18px; }
      label { display: block; font-size: 13px; font-weight: 600; margin: 12px 0 6px; }
      input { width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #E5EAF2; border-radius: 8px; font-size: 14px; }
      input:focus { outline: 2px solid #7657F6; border-color: #7657F6; }
      button { margin-top: 20px; width: 100%; padding: 11px 16px; border: 0; border-radius: 8px; background: #7657F6; color: #fff; font-size: 15px; font-weight: 600; cursor: pointer; }
      button:hover { background: #6243E8; }
      .error { background: #FDECEC; color: #B42323; border-radius: 8px; padding: 10px 12px; font-size: 13px; margin-bottom: 12px; }
      .hint { margin-top: 16px; font-size: 12px; color: #8B96A8; }
    </style>
  </head>
  <body>
    <main class="card">
      <span class="badge">Mock identity provider · development</span>
      <h1>Sign in to continue to Weblance</h1>
      <p>This simulated provider exists so OAuth can be tested end-to-end without external credentials. It is disabled unless OAUTH_ALLOW_MOCK=true.</p>
      ${options.error ? `<div class="error" role="alert">${escapeHtml(options.error)}</div>` : ''}
      <form method="post" action="/api/oauth/mock/authorize">
        <input type="hidden" name="redirect_uri" value="${escapeHtml(options.redirectUri)}" />
        <input type="hidden" name="state" value="${escapeHtml(options.state)}" />
        <input type="hidden" name="client_id" value="weblance-mock-client" />
        <label for="email">Email address</label>
        <input id="email" name="email" type="email" autocomplete="off" required value="${escapeHtml(options.email)}" placeholder="you@example.com" />
        <label for="name">Full name</label>
        <input id="name" name="name" type="text" autocomplete="off" value="${escapeHtml(options.name)}" placeholder="Alex Morgan" />
        <button type="submit">Continue as this user</button>
      </form>
      <p class="hint">No real authentication happens on this page.</p>
    </main>
  </body>
</html>`;
}

function htmlResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export async function GET(req: Request): Promise<Response> {
  const params = new URL(req.url, process.env.APP_URL ?? 'http://localhost:3000').searchParams;
  const redirectUri = params.get('redirect_uri') ?? '';
  const state = params.get('state') ?? '';
  const clientId = params.get('client_id') ?? '';
  const error = validateClient(redirectUri, clientId);
  if (error) return htmlResponse(error, 400);
  const email = params.get('login_hint') ?? '';
  const name = params.get('name') ?? '';
  return htmlResponse(page({ redirectUri, state, email, name: name || (email ? email.split('@')[0]!.replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '') }));
}

export async function POST(req: Request): Promise<Response> {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return htmlResponse('Invalid form submission.', 400);
  }
  const redirectUri = String(form.get('redirect_uri') ?? '');
  const state = String(form.get('state') ?? '');
  const clientId = String(form.get('client_id') ?? '');
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const name = String(form.get('name') ?? '').trim();

  const clientError = validateClient(redirectUri, clientId);
  if (clientError) return htmlResponse(clientError, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return htmlResponse(
      page({ redirectUri, state, email, name, error: 'Enter a valid email address.' }),
      422,
    );
  }

  const code = createMockOAuthCode({ email, name: name || email.split('@')[0]! });
  const target = new URL(redirectUri);
  target.searchParams.set('code', code);
  target.searchParams.set('state', state);
  return new Response(null, { status: 302, headers: { location: target.toString(), 'cache-control': 'no-store' } });
}
