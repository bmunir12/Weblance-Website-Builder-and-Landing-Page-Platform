import { requireUserFromRequest } from '@/lib/auth/guards';
import { api, jsonResponse } from '@/lib/http';
import { changePassword } from '@/lib/services/auth-service';
import { changePasswordSchema } from '@/lib/validation/auth';
import { metaOf, readBody } from '@/lib/api-helpers';

/** Changes the password and revokes every other session. */
export async function POST(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const input = await readBody(req, changePasswordSchema);
    const result = await changePassword(actor.user.id, actor.session.id, input, metaOf(ctx));
    return jsonResponse({
      success: true,
      revokedSessions: result.revokedSessions,
      message:
        result.revokedSessions > 0
          ? `Password updated. ${result.revokedSessions} other session${result.revokedSessions === 1 ? ' was' : 's were'} signed out.`
          : 'Password updated.',
    });
  });
}
