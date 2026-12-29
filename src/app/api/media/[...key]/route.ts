import { requireUserFromRequest } from '@/lib/auth/guards';
import { api } from '@/lib/http';
import { contentTypeForKey, getStorage } from '@/lib/storage';

/**
 * Serves stored media by key. Only the `avatars/` namespace is exposed in
 * Phase 1, and only to signed-in users. Keys are validated by the storage
 * adapter so path traversal is impossible.
 */
export async function GET(req: Request, routeCtx: { params: Promise<{ key: string[] }> }): Promise<Response> {
  const { key: segments } = await routeCtx.params;
  return api(req, async (ctx) => {
    await requireUserFromRequest(ctx);
    const key = segments.join('/');
    if (!key.startsWith('avatars/')) {
      return new Response('Not found', { status: 404 });
    }
    let data: Buffer | null;
    try {
      data = await getStorage().get(key);
    } catch {
      return new Response('Not found', { status: 404 });
    }
    if (!data) return new Response('Not found', { status: 404 });

    return new Response(new Uint8Array(data), {
      status: 200,
      headers: {
        'content-type': contentTypeForKey(key),
        'content-length': String(data.length),
        'cache-control': 'private, max-age=300',
        'x-content-type-options': 'nosniff',
      },
    });
  });
}
