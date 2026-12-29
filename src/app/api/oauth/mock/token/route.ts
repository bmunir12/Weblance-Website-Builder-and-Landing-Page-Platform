import { api, jsonResponse } from '@/lib/http';
import { getEnv } from '@/lib/env';
import { verifyPayload } from '@/lib/crypto';

/**
 * In the mock provider the authorization code is verified locally inside
 * `exchangeCodeForIdentity`. This endpoint exists only so the mock's
 * discovery shape mirrors a real provider; it never issues tokens.
 */
export async function POST(req: Request): Promise<Response> {
  return api(req, async () => {
    let enabled = false;
    try {
      enabled = getEnv().OAUTH_ALLOW_MOCK;
    } catch {
      enabled = false;
    }
    if (!enabled) return jsonResponse({ error: 'not_found' }, { status: 404 });
    const form = await req.formData().catch(() => null);
    const code = form ? String(form.get('code') ?? '') : '';
    const payload = verifyPayload<{ purpose?: unknown }>(code);
    if (!payload || payload.purpose !== 'mock_oauth_code') {
      return jsonResponse({ error: 'invalid_grant' }, { status: 400 });
    }
    return jsonResponse({ error: 'unsupported_grant_type' }, { status: 400 });
  });
}
