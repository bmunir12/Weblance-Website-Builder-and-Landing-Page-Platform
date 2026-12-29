import { requireUserFromRequest } from '@/lib/auth/guards';
import { ALLOWED_AVATAR_TYPES, MAX_AVATAR_BYTES } from '@/lib/constants';
import { randomToken } from '@/lib/crypto';
import { Errors } from '@/lib/errors';
import { api, jsonResponse } from '@/lib/http';
import { updateAvatar } from '@/lib/services/auth-service';
import { getStorage, sniffImageMimeType } from '@/lib/storage';
import { metaOf } from '@/lib/api-helpers';

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

/** Uploads a profile picture. Content is sniffed, never trusted from the filename. */
export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw Errors.badRequest('Upload the image as multipart form data.', 'INVALID_UPLOAD');
    }
    const file = form.get('file');
    if (!file || typeof file === 'string') {
      throw Errors.badRequest('Choose an image file to upload.', 'FILE_REQUIRED');
    }
    if (file.size > MAX_AVATAR_BYTES) {
      throw Errors.badRequest('Profile pictures must be 2 MB or smaller.', 'FILE_TOO_LARGE');
    }
    const data = Buffer.from(await file.arrayBuffer());
    if (data.length === 0) throw Errors.badRequest('The uploaded file is empty.', 'EMPTY_FILE');

    const mime = sniffImageMimeType(data);
    if (!mime || !(ALLOWED_AVATAR_TYPES as readonly string[]).includes(mime)) {
      throw Errors.badRequest('Upload a PNG, JPG or WebP image.', 'UNSUPPORTED_TYPE');
    }

    const key = `avatars/${actor.user.id}/${Date.now().toString(36)}-${randomToken(6)}.${EXTENSION_BY_MIME[mime]}`;
    await getStorage().put(key, data);

    // Remove the previous avatar object if it lives in our storage.
    const previous = actor.user.avatarUrl;
    if (previous?.startsWith('/api/media/avatars/')) {
      await getStorage()
        .delete(previous.replace('/api/media/', ''))
        .catch(() => undefined);
    }

    const avatarUrl = `/api/media/${key}`;
    await updateAvatar(actor.user.id, avatarUrl, metaOf(ctx));
    return jsonResponse({ avatarUrl });
  });
}

/** Removes the profile picture and falls back to generated initials. */
export async function DELETE(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const previous = actor.user.avatarUrl;
    if (previous?.startsWith('/api/media/avatars/')) {
      await getStorage()
        .delete(previous.replace('/api/media/', ''))
        .catch(() => undefined);
    }
    await updateAvatar(actor.user.id, null, metaOf(ctx));
    return jsonResponse({ avatarUrl: null });
  });
}
