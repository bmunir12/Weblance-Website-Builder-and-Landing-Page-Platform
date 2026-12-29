import { Prisma, type OrgRole, type WorkspaceRole } from '@prisma/client';
import { db } from '../db';
import { getOrgBilling, type OrgBilling } from '../plans';
import { requireOrgAccess } from '../tenancy/access';
import { roleHasPermission } from '../tenancy/permissions';

export interface DashboardSeriesPoint {
  date: string;
  visitors: number;
  pageViews: number;
  conversions: number;
}

export interface DashboardData {
  workspace: { id: string; name: string; role: WorkspaceRole } | null;
  role: OrgRole;
  periodDays: number;
  websites: {
    total: number;
    published: number;
    draft: number;
    archived: number;
    recent: Array<{ id: string; name: string; slug: string; status: string; updatedAt: string; pages: number }>;
  };
  counts: { members: number; workspaces: number; forms: number; leads: number; domains: number };
  analytics: {
    totalEvents: number;
    visitors: number;
    pageViews: number;
    leads: number;
    formSubmissions: number;
    conversionRate: number;
    series: DashboardSeriesPoint[];
    trafficSources: Array<{ source: string; visits: number }>;
    topPages: Array<{ path: string; views: number }>;
    websitePerformance: Array<{ websiteId: string; name: string; views: number }>;
  };
  recentActivity: Array<{
    id: string;
    action: string;
    actorName: string;
    createdAt: string;
    targetType: string | null;
  }>;
  billing: OrgBilling;
}

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Builds the dashboard from persisted data only. Every metric is a real query:
 * when an organization has no traffic, all analytics values are genuinely zero
 * and the UI renders an onboarding/empty state instead of placeholder numbers.
 */
export async function getDashboardData(
  userId: string,
  organizationId: string,
  requestedWorkspaceId: string | null,
  periodDays = 30,
): Promise<DashboardData> {
  const access = await requireOrgAccess(userId, organizationId, 'org:read');
  const role = access.role;
  const isOrgAdmin = role === 'OWNER' || role === 'ADMIN';

  // Resolve the workspace to display, enforcing visibility for non-admin members.
  const workspaceFilter = requestedWorkspaceId
    ? {
        organizationId,
        deletedAt: null,
        id: requestedWorkspaceId,
        ...(isOrgAdmin ? {} : { members: { some: { userId } } }),
      }
    : {
        organizationId,
        deletedAt: null,
        ...(isOrgAdmin ? {} : { members: { some: { userId } } }),
      };

  const workspaceRow = await db.workspace.findFirst({
    where: workspaceFilter,
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    include: { members: { where: { userId }, select: { role: true } } },
  });

  const workspace = workspaceRow
    ? {
        id: workspaceRow.id,
        name: workspaceRow.name,
        role: (isOrgAdmin ? 'ADMIN' : (workspaceRow.members[0]?.role ?? 'VIEWER')) as WorkspaceRole,
      }
    : null;

  const since = new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000);

  const [websites, recentWebsites, members, workspaces, forms, leads, domains, billing] = await Promise.all([
    workspace
      ? Promise.all([
          db.website.count({ where: { workspaceId: workspace.id, deletedAt: null } }),
          db.website.count({ where: { workspaceId: workspace.id, deletedAt: null, status: 'PUBLISHED' } }),
          db.website.count({ where: { workspaceId: workspace.id, deletedAt: null, status: 'DRAFT' } }),
          db.website.count({ where: { workspaceId: workspace.id, deletedAt: null, status: 'ARCHIVED' } }),
        ])
      : Promise.resolve([0, 0, 0, 0] as const),
    workspace
      ? db.website.findMany({
          where: { workspaceId: workspace.id, deletedAt: null },
          orderBy: { updatedAt: 'desc' },
          take: 5,
          select: { id: true, name: true, slug: true, status: true, updatedAt: true, _count: { select: { pages: { where: { deletedAt: null } } } } },
        })
      : Promise.resolve([]),
    db.organizationMember.count({ where: { organizationId } }),
    db.workspace.count({ where: { organizationId, deletedAt: null } }),
    db.form.count({ where: { organizationId, deletedAt: null } }),
    db.lead.count({ where: { organizationId } }),
    db.domain.count({ where: { organizationId } }),
    getOrgBilling(organizationId),
  ]);

  const [total, published, draft, archived] = websites;

  const recentActivityRows = await db.auditLog.findMany({
    where: { organizationId },
    orderBy: { createdAt: 'desc' },
    take: 8,
    include: { actor: { select: { name: true } } },
  });

  // ---- Analytics (scoped to websites in the active workspace) ----
  const workspaceWebsites = workspace
    ? await db.website.findMany({ where: { workspaceId: workspace.id, deletedAt: null }, select: { id: true, name: true } })
    : [];
  const websiteIds = workspaceWebsites.map((site) => site.id);

  let visitors = 0;
  let pageViews = 0;
  let formSubmissions = 0;
  let leadsInPeriod = 0;
  let eventsTotal = 0;
  let series: DashboardSeriesPoint[] = [];
  let trafficSources: Array<{ source: string; visits: number }> = [];
  let topPages: Array<{ path: string; views: number }> = [];
  let websitePerformance: Array<{ websiteId: string; name: string; views: number }> = [];

  if (websiteIds.length > 0) {
    const whereEvents: Prisma.AnalyticsEventWhereInput = {
      organizationId,
      websiteId: { in: websiteIds },
      createdAt: { gte: since },
    };

    const [leadCount, eventsCount, visitorRows, pageViewCount, submissionCount, dailyRows, sourceRows, pageRows, perfRows] = await Promise.all([
      db.lead.count({ where: { organizationId, websiteId: { in: websiteIds }, createdAt: { gte: since } } }),
      db.analyticsEvent.count({ where: whereEvents }),
      db.analyticsEvent.findMany({
        where: { ...whereEvents, name: 'page_view', visitorId: { not: null } },
        distinct: ['visitorId'],
        select: { visitorId: true },
      }),
      db.analyticsEvent.count({ where: { ...whereEvents, name: 'page_view' } }),
      db.analyticsEvent.count({ where: { ...whereEvents, name: 'form_submit' } }),
      db.$queryRaw<Array<{ day: string; page_views: bigint; visitors: bigint; conversions: bigint }>>(Prisma.sql`
        SELECT to_char(date_trunc('day', "createdAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
               COUNT(*) FILTER (WHERE "name" = 'page_view') AS page_views,
               COUNT(DISTINCT "visitorId") FILTER (WHERE "name" = 'page_view') AS visitors,
               COUNT(*) FILTER (WHERE "name" = 'form_submit') AS conversions
        FROM "AnalyticsEvent"
        WHERE "organizationId" = ${organizationId}
          AND "websiteId" = ANY(${websiteIds}::text[])
          AND "createdAt" >= ${since}
        GROUP BY 1
        ORDER BY 1
      `),
      db.analyticsEvent.groupBy({
        by: ['source'],
        where: { ...whereEvents, name: 'page_view' },
        _count: { _all: true },
        orderBy: { _count: { source: 'desc' } },
        take: 5,
      }),
      db.analyticsEvent.groupBy({
        by: ['path'],
        where: { ...whereEvents, name: 'page_view' },
        _count: { _all: true },
        orderBy: { _count: { path: 'desc' } },
        take: 5,
      }),
      db.analyticsEvent.groupBy({
        by: ['websiteId'],
        where: { ...whereEvents, name: 'page_view' },
        _count: { _all: true },
      }),
    ]);

    visitors = visitorRows.length;
    pageViews = pageViewCount;
    formSubmissions = submissionCount;
    leadsInPeriod = leadCount;
    eventsTotal = eventsCount;

    const byDay = new Map(dailyRows.map((row) => [row.day, row]));
    const today = startOfUtcDay(new Date());
    series = [];
    for (let i = periodDays - 1; i >= 0; i -= 1) {
      const key = toDateKey(new Date(today.getTime() - i * 24 * 60 * 60 * 1000));
      const row = byDay.get(key);
      series.push({
        date: key,
        pageViews: row ? Number(row.page_views) : 0,
        visitors: row ? Number(row.visitors) : 0,
        conversions: row ? Number(row.conversions) : 0,
      });
    }

    trafficSources = sourceRows.map((row) => ({ source: row.source?.trim() || 'Direct', visits: row._count._all }));
    topPages = pageRows.map((row) => ({ path: row.path, views: row._count._all }));
    websitePerformance = workspaceWebsites
      .map((site) => ({
        websiteId: site.id,
        name: site.name,
        views: perfRows.find((row) => row.websiteId === site.id)?._count._all ?? 0,
      }))
      .sort((a, b) => b.views - a.views);
  } else {
    // Still return a zero-filled series so chart components have a stable shape.
    const today = startOfUtcDay(new Date());
    series = Array.from({ length: periodDays }, (_, index) => ({
      date: toDateKey(new Date(today.getTime() - (periodDays - 1 - index) * 24 * 60 * 60 * 1000)),
      pageViews: 0,
      visitors: 0,
      conversions: 0,
    }));
  }

  return {
    workspace,
    role,
    periodDays,
    websites: {
      total,
      published,
      draft,
      archived,
      recent: recentWebsites.map((site) => ({
        id: site.id,
        name: site.name,
        slug: site.slug,
        status: site.status,
        updatedAt: site.updatedAt.toISOString(),
        pages: site._count.pages,
      })),
    },
    counts: { members, workspaces, forms, leads, domains },
    analytics: {
      totalEvents: eventsTotal,
      visitors,
      pageViews,
      leads: leadsInPeriod,
      formSubmissions,
      conversionRate: visitors > 0 ? Math.round((formSubmissions / visitors) * 1000) / 10 : 0,
      series,
      trafficSources,
      topPages,
      websitePerformance,
    },
    recentActivity: recentActivityRows.map((row) => ({
      id: row.id,
      action: row.action,
      actorName: row.actor?.name ?? row.actorEmail ?? 'System',
      createdAt: row.createdAt.toISOString(),
      targetType: row.targetType,
    })),
    billing,
  };
}

/** Whether the given role can view lead counts on the dashboard. */
export function canViewLeads(role: OrgRole): boolean {
  return roleHasPermission(role, 'lead:read');
}
