import { requireUserFromRequest } from '@/lib/auth/guards';
import { buildClearSessionCookie } from '@/lib/auth/session';
import { api, jsonResponse } from '@/lib/http';
import { deleteAccount, sanitizeUser, updateProfile } from '@/lib/services/auth-service';
import { deleteAccountSchema, updateProfileSchema } from '@/lib/validation/auth';
import { metaOf, readBody } from '@/lib/api-helpers';
import { db } from '@/lib/db';

export async function GET(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const user = await db.user.findUnique({
      where: { id: actor.user.id },
      select: { twoFactor: { select: { confirmedAt: true } }, passwordHash: true },
    });
    return jsonResponse({
      user: {
        ...sanitizeUser(actor.user),
        twoFactorEnabled: user?.twoFactor?.confirmedAt != null,
        hasPassword: Boolean(user?.passwordHash),
      },
    });
  });
}

export async function PATCH(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, updateProfileSchema);
    const user = await updateProfile(actor.user.id, input, metaOf(ctx));
    return jsonResponse({ user });
  });
}

export async function DELETE(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, deleteAccountSchema);
    const result = await deleteAccount(actor.user.id, input, metaOf(ctx));
    return jsonResponse(
      { deleted: true, deletedOrganizations: result.deletedOrganizations },
      { cookies: [buildClearSessionCookie()] },
    );
  });
}
