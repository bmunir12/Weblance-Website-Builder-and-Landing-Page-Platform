'use client';

import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  Eye,
  Globe,
  LayoutTemplate,
  MousePointerClick,
  Percent,
  RefreshCw,
  UserPlus,
  Users,
} from 'lucide-react';
import { useSession } from '@/components/app/session-provider';
import { EmptyState } from '@/components/ui/empty-state';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { UsageMeter } from '@/components/ui/usage-meter';
import { Badge, statusTone } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { auditActionLabel } from '@/lib/audit-labels';
import { useApi } from '@/lib/client/hooks';
import type { PlanLimits } from '@/lib/plans';
import { cn, formatBytes, formatDate, timeAgo } from '@/lib/utils';

interface DashboardResponse {
  workspace: { id: string; name: string; role: string } | null;
  role: string;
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
    series: Array<{ date: string; visitors: number; pageViews: number; conversions: number }>;
    trafficSources: Array<{ source: string; visits: number }>;
    topPages: Array<{ path: string; views: number }>;
    websitePerformance: Array<{ websiteId: string; name: string; views: number }>;
  };
  recentActivity: Array<{ id: string; action: string; actorName: string; createdAt: string; targetType: string | null }>;
  billing: {
    plan: { slug: string; name: string; priceMonthly: number; currency: string };
    subscription: { status: string; interval: string; currentPeriodEnd: string; cancelAtPeriodEnd: boolean } | null;
    limits: PlanLimits;
    usage: { workspaces: number; members: number; websites: number; storageBytes: number; forms: number; leads: number; domains: number };
  };
}

function LoadingSkeleton() {
  return (
    <div className="space-y-6" aria-hidden="true">
      <div className="skeleton h-9 w-56 rounded-field" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="skeleton h-[116px] rounded-card" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="skeleton h-72 rounded-card lg:col-span-2" />
        <div className="skeleton h-72 rounded-card" />
      </div>
    </div>
  );
}

function TrafficBars({ series }: { series: DashboardResponse['analytics']['series'] }) {
  const max = Math.max(1, ...series.map((point) => Math.max(point.pageViews, point.visitors)));
  return (
    <div>
      <div className="flex h-40 items-end gap-[3px]" role="img" aria-label="Daily page views and visitors over the selected period">
        {series.map((point) => {
          const height = Math.round((point.pageViews / max) * 100);
          const visitorHeight = Math.round((point.visitors / max) * 100);
          return (
            <div
              key={point.date}
              className="group relative flex h-full min-w-0 flex-1 items-end justify-center"
              title={`${point.date}: ${point.pageViews} page views, ${point.visitors} visitors`}
            >
              <div className="relative flex h-full w-full max-w-[18px] items-end">
                <div className="absolute bottom-0 w-full rounded-t-[3px] bg-primary/20" style={{ height: `${Math.max(height, point.pageViews > 0 ? 4 : 0)}%` }} />
                <div className="absolute bottom-0 w-full rounded-t-[3px] bg-primary" style={{ height: `${Math.max(visitorHeight, point.visitors > 0 ? 4 : 0)}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-subtle-foreground">
        <span>{formatDate(series[0]?.date ?? null, { month: 'short', day: 'numeric' })}</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-primary" aria-hidden="true" /> Visitors
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-primary/20" aria-hidden="true" /> Page views
          </span>
        </span>
        <span>{formatDate(series[series.length - 1]?.date ?? null, { month: 'short', day: 'numeric' })}</span>
      </div>
    </div>
  );
}

export function DashboardView() {
  const { context } = useSession();
  const orgId = context.activeOrganizationId;
  const workspaceId = context.activeWorkspaceId;
  const path = orgId ? `/api/organizations/${orgId}/dashboard${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}` : null;
  const { data, error, loading, reload } = useApi<DashboardResponse>(path);

  if (loading && !data) return <LoadingSkeleton />;

  if (error && !data) {
    return (
      <div className="space-y-4">
        <PageHeader title="Dashboard" description="Overview of your workspace." />
        <EmptyState
          icon={RefreshCw}
          title="We couldn't load your dashboard"
          description={error}
          action={
            <Button variant="secondary" onClick={reload}>
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  if (!data) return null;

  const { analytics, websites, billing, counts, recentActivity } = data;
  const hasTraffic = analytics.totalEvents > 0;
  const firstName = context.user.name.split(' ')[0];
  const periodLabel = `Last ${data.periodDays} days`;

  return (
    <div className="space-y-6" data-testid="dashboard">
      <PageHeader
        eyebrow={context.activeOrganization?.name}
        title={`Welcome back, ${firstName}`}
        description={
          data.workspace
            ? `Here is what is happening in the ${data.workspace.name} workspace — every number below is computed live from your data.`
            : 'Here is an overview of your organization. You do not have access to a workspace in this organization yet.'
        }
        actions={
          <>
            <Link href="/team" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
              <Users aria-hidden="true" />
              Invite your team
            </Link>
            <Link href="/activity" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
              View activity
              <ArrowRight aria-hidden="true" />
            </Link>
          </>
        }
      />

      {websites.total === 0 ? (
        <div className="flex flex-col gap-4 rounded-section border border-primary/25 bg-primary-soft/60 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-card bg-surface text-primary shadow-card">
              <LayoutTemplate className="size-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <p className="font-display text-[15px] font-bold text-foreground">Your workspace is ready for its first website</p>
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                The visual builder, AI generation and template gallery arrive in Phase 2. Until then, invite your team,
                review your plan and secure your account with two-factor authentication.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link href="/settings/security" className={buttonVariants({ size: 'sm' })}>
              Secure your account
            </Link>
            <Link href="/settings/billing" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
              View plan
            </Link>
          </div>
        </div>
      ) : null}

      {/* Headline metrics */}
      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Unique visitors"
          value={analytics.visitors.toLocaleString('en-US')}
          hint={hasTraffic ? periodLabel : 'No traffic recorded yet'}
          icon={Users}
          tone="primary"
        />
        <StatCard
          label="Page views"
          value={analytics.pageViews.toLocaleString('en-US')}
          hint={hasTraffic ? periodLabel : 'No traffic recorded yet'}
          icon={Eye}
          tone="cyan"
        />
        <StatCard
          label="Leads"
          value={analytics.leads.toLocaleString('en-US')}
          hint={analytics.formSubmissions > 0 ? `${analytics.formSubmissions} form submissions` : 'Captured from forms and popups'}
          icon={UserPlus}
          tone="success"
        />
        <StatCard
          label="Conversion rate"
          value={hasTraffic ? `${analytics.conversionRate.toFixed(1)}%` : '—'}
          hint={hasTraffic ? 'Visitors who converted' : 'Available once traffic is recorded'}
          icon={Percent}
          tone="info"
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Traffic */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-start justify-between gap-4">
            <div className="space-y-1">
              <CardTitle>Traffic</CardTitle>
              <CardDescription>{periodLabel} · page views and unique visitors per day</CardDescription>
            </div>
            <Badge tone={hasTraffic ? 'primary' : 'neutral'}>{hasTraffic ? `${analytics.totalEvents.toLocaleString('en-US')} events` : 'No data yet'}</Badge>
          </CardHeader>
          <CardContent>
            {hasTraffic ? (
              <div className="space-y-6">
                <TrafficBars series={analytics.series} />
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <h3 className="text-[13px] font-semibold text-foreground">Top pages</h3>
                    {analytics.topPages.length === 0 ? (
                      <p className="mt-2 text-[13px] text-muted-foreground">No page views recorded yet.</p>
                    ) : (
                      <ul className="mt-2 space-y-1.5">
                        {analytics.topPages.map((page) => (
                          <li key={page.path} className="flex items-center justify-between gap-3 text-[13px]">
                            <span className="truncate font-mono text-muted-foreground">{page.path}</span>
                            <span className="font-semibold text-foreground">{page.views.toLocaleString('en-US')}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <h3 className="text-[13px] font-semibold text-foreground">Traffic sources</h3>
                    {analytics.trafficSources.length === 0 ? (
                      <p className="mt-2 text-[13px] text-muted-foreground">No traffic sources recorded yet.</p>
                    ) : (
                      <ul className="mt-2 space-y-1.5">
                        {analytics.trafficSources.map((source) => (
                          <li key={source.source} className="flex items-center justify-between gap-3 text-[13px]">
                            <span className="truncate text-muted-foreground">{source.source}</span>
                            <span className="font-semibold text-foreground">{source.visits.toLocaleString('en-US')}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={BarChart3}
                title="No analytics data yet"
                description="Traffic, conversions, top pages and sources will appear here as soon as one of your published websites starts receiving visitors."
              />
            )}
          </CardContent>
        </Card>

        {/* Plan & usage */}
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Plan &amp; usage</CardTitle>
              <CardDescription>Live counters for your organization.</CardDescription>
            </div>
            <Badge tone="primary">{billing.plan.name}</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <UsageMeter label="Workspaces" used={billing.usage.workspaces} limit={billing.limits.maxWorkspaces} />
            <UsageMeter label="Team members" used={billing.usage.members} limit={billing.limits.maxMembers} />
            <UsageMeter label="Websites" used={billing.usage.websites} limit={billing.limits.maxWebsites} />
            <UsageMeter
              label="Storage"
              used={billing.usage.storageBytes}
              limit={billing.limits.maxStorageMb * 1024 * 1024}
              formatValue={(value) => formatBytes(value)}
            />
            <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
              <p className="text-xs text-muted-foreground">
                {billing.subscription ? `Subscription status: ${billing.subscription.status.toLowerCase()}` : 'No paid subscription on file'}
              </p>
              <Link href="/settings/billing" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'shrink-0')}>
                Details
                <ArrowRight aria-hidden="true" />
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Websites */}
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Websites</CardTitle>
              <CardDescription>
                {data.workspace
                  ? `Sites in the ${data.workspace.name} workspace.`
                  : 'Websites are counted per workspace. You do not have a workspace yet.'}
              </CardDescription>
            </div>
            <Badge tone="neutral">
              {websites.total} total
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-card bg-success-soft px-3 py-2.5">
                <p className="text-xs font-medium text-success-foreground">Published</p>
                <p className="mt-0.5 font-display text-xl font-extrabold text-success-foreground">{websites.published}</p>
              </div>
              <div className="rounded-card bg-warning-soft px-3 py-2.5">
                <p className="text-xs font-medium text-warning-foreground">Drafts</p>
                <p className="mt-0.5 font-display text-xl font-extrabold text-warning-foreground">{websites.draft}</p>
              </div>
              <div className="rounded-card bg-surface-hover px-3 py-2.5">
                <p className="text-xs font-medium text-muted-foreground">Archived</p>
                <p className="mt-0.5 font-display text-xl font-extrabold text-foreground">{websites.archived}</p>
              </div>
            </div>

            {websites.recent.length === 0 ? (
              <EmptyState
                compact
                icon={Globe}
                title="No websites yet"
                description="Once the website builder lands in Phase 2, your sites will be listed here with status and page counts."
              />
            ) : (
              <ul className="divide-y divide-border rounded-card border border-border">
                {websites.recent.map((site) => (
                  <li key={site.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">{site.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        /{site.slug} · {site.pages} page{site.pages === 1 ? '' : 's'} · updated {timeAgo(site.updatedAt)}
                      </p>
                    </div>
                    <Badge tone={statusTone(site.status)}>{site.status.toLowerCase()}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Recent activity */}
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Recent activity</CardTitle>
              <CardDescription>Latest events recorded in the organization audit log.</CardDescription>
            </div>
            <Link href="/activity" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'shrink-0')}>
              All activity
              <ArrowRight aria-hidden="true" />
            </Link>
          </CardHeader>
          <CardContent>
            {recentActivity.length === 0 ? (
              <EmptyState
                compact
                icon={Activity}
                title="No activity yet"
                description="Invitations, role changes, workspace updates and security events will show up here."
              />
            ) : (
              <ul className="space-y-3">
                {recentActivity.map((item) => (
                  <li key={item.id} className="flex items-start gap-3">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-hover text-muted-foreground">
                      {item.action.startsWith('workspace.') ? (
                        <Building2 className="size-4" aria-hidden="true" />
                      ) : item.action.startsWith('invitation.') || item.action.startsWith('member.') ? (
                        <Users className="size-4" aria-hidden="true" />
                      ) : (
                        <Activity className="size-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground">{auditActionLabel(item.action)}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.actorName} · {timeAgo(item.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Organization snapshot */}
      <section aria-label="Organization snapshot" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Team members" value={counts.members} hint={`of ${billing.limits.maxMembers === -1 ? 'unlimited' : billing.limits.maxMembers} seats on ${billing.plan.name}`} icon={Users} tone="primary" />
        <StatCard label="Workspaces" value={counts.workspaces} hint={`of ${billing.limits.maxWorkspaces === -1 ? 'unlimited' : billing.limits.maxWorkspaces} on ${billing.plan.name}`} icon={Building2} tone="cyan" />
        <StatCard label="Forms" value={counts.forms} hint="Native forms across the organization" icon={MousePointerClick} tone="info" />
        <StatCard label="Custom domains" value={counts.domains} hint="Connected to published websites" icon={Globe} tone="warning" />
      </section>
    </div>
  );
}
