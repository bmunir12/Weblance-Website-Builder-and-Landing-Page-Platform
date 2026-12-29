import { requireUserFromRequest } from '@/lib/auth/guards';
import { searchParamsOf } from '@/lib/api-helpers';
import { db } from '@/lib/db';
import { api, jsonResponse } from '@/lib/http';
import { parseWithSchema } from '@/lib/http';
import { paginationSchema } from '@/lib/validation/common';

/** Recent sign-in attempts for the current user (successful and failed). */
export async function GET(req: Request): Promise<Response> {
  return api(req, async (ctx) => {
    const actor = await requireUserFromRequest(ctx);
    const params = searchParamsOf(req);
    const { page, limit } = parseWithSchema(paginationSchema, {
      page: params.get('page') ?? undefined,
      limit: params.get('limit') ?? undefined,
    });
    const [total, rows] = await Promise.all([
      db.loginHistory.count({ where: { userId: actor.user.id } }),
      db.loginHistory.findMany({
        where: { userId: actor.user.id },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return jsonResponse({
      items: rows.map((row) => ({
        id: row.id,
        success: row.success,
        method: row.method,
        ipAddress: row.ipAddress,
        userAgent: row.userAgent,
        failureReason: row.failureReason,
        createdAt: row.createdAt.toISOString(),
      })),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  });
}
