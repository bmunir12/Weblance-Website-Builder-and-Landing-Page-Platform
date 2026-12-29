'use client';

import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Building2,
  CircleDollarSign,
  Clock,
  Globe,
  Mail,
  RefreshCw,
  ScrollText,
  Server,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { useApi } from '@/lib/client/hooks';
import { cn, formatCurrency } from '@/lib/utils';

interface AdminOverview {
  users: { total: number; active: number; suspended: number; newLast30Days: number };
  organizations: { total: number; suspended: number };
  workspacesTotal: number;
  websites: { total: number; published: number };
  activeSessions: number;
  billing: { paidSubscriptions: number; mrrCents: number; revenueCents: number; failedPayments: number };
  operations: { emailsQueued: number; emailsFailed: number; jobsDead: number; auditEvents24h: number };
}

export function AdminOverviewView() {
  const { data, error, loading, reload } = useApi<{ overview: AdminOverview }>('/api/admin/overview');

  if (loading && !data) {
    return (
      <div className="space-y-6" aria-hidden="true">
        <div className="skeleton h-10 w-64 rounded-field" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="skeleton h-[116px] rounded-card" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Admin overview" description="Platform-wide metrics computed from persisted records." />
        <EmptyState
          icon={RefreshCw}
          title="We couldn't load the overview"
          description={error ?? 'Please try again.'}
          action={
            <Button variant="secondary" onClick={reload}>
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  const { overview } = data;

  return (
    <div className="space-y-6" data-testid="admin-overview">
      <PageHeader
        title="Platform overview"
        description="Live metrics across every organization, user and background operation. Every figure is queried from the database — nothing is simulated."
        actions={
          <Button variant="secondary" size="sm" onClick={reload} loading={loading}>
            {!loading ? <RefreshCw aria-hidden="true" /> : null}
            Refresh
          </Button>
        }
      />

      <section aria-label="People and organizations" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Users"
          value={overview.users.total.toLocaleString('en-US')}
          hint={`${overview.users.active} active · ${overview.users.suspended} suspended · ${overview.users.newLast30Days} new in 30 days`}
          icon={Users}
          tone="primary"
        />
        <StatCard
          label="Organizations"
          value={overview.organizations.total.toLocaleString('en-US')}
          hint={`${overview.organizations.suspended} suspended · ${overview.workspacesTotal} workspaces`}
          icon={Building2}
          tone="cyan"
        />
        <StatCard
          label="Websites"
          value={overview.websites.total.toLocaleString('en-US')}
          hint={`${overview.websites.published} published · ${overview.websites.total - overview.websites.published} draft or archived`}
          icon={Globe}
          tone="success"
        />
        <StatCard
          label="Active sessions"
          value={overview.activeSessions.toLocaleString('en-US')}
          hint="Signed-in sessions that have not expired or been revoked"
          icon={UserCheck}
          tone="info"
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Billing</CardTitle>
              <CardDescription>Derived from subscriptions and payment records.</CardDescription>
            </div>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-card bg-success-soft text-success-foreground">
              <CircleDollarSign className="size-4" aria-hidden="true" />
            </span>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4">
              <div className="rounded-card border border-border bg-background p-3.5">
                <dt className="text-xs font-medium text-muted-foreground">Paid subscriptions</dt>
                <dd className="mt-1 font-display text-2xl font-extrabold text-foreground">{overview.billing.paidSubscriptions}</dd>
              </div>
              <div className="rounded-card border border-border bg-background p-3.5">
                <dt className="text-xs font-medium text-muted-foreground">Monthly recurring revenue</dt>
                <dd className="mt-1 font-display text-2xl font-extrabold text-foreground">{formatCurrency(overview.billing.mrrCents)}</dd>
              </div>
              <div className="rounded-card border border-border bg-background p-3.5">
                <dt className="text-xs font-medium text-muted-foreground">Collected revenue</dt>
                <dd className="mt-1 font-display text-2xl font-extrabold text-foreground">{formatCurrency(overview.billing.revenueCents)}</dd>
              </div>
              <div className="rounded-card border border-border bg-background p-3.5">
                <dt className="text-xs font-medium text-muted-foreground">Failed payments</dt>
                <dd className="mt-1 font-display text-2xl font-extrabold text-foreground">{overview.billing.failedPayments}</dd>
              </div>
            </dl>
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              Paid plans cannot be purchased in this build, so these figures are zero unless payment records exist in the
              database. No revenue is simulated.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Operations</CardTitle>
              <CardDescription>Background jobs, the email queue and recent audit volume.</CardDescription>
            </div>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-card bg-warning-soft text-warning-foreground">
              <Server className="size-4" aria-hidden="true" />
            </span>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4">
              <div className="rounded-card border border-border bg-background p-3.5">
                <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Mail className="size-3.5" aria-hidden="true" /> Emails queued
                </dt>
                <dd className="mt-1 font-display text-2xl font-extrabold text-foreground">{overview.operations.emailsQueued}</dd>
              </div>
              <div className="rounded-card border border-border bg-background p-3.5">
                <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <UserX className="size-3.5" aria-hidden="true" /> Emails failed
                </dt>
                <dd className="mt-1 font-display text-2xl font-extrabold text-foreground">{overview.operations.emailsFailed}</dd>
              </div>
              <div className="rounded-card border border-border bg-background p-3.5">
                <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Clock className="size-3.5" aria-hidden="true" /> Dead jobs
                </dt>
                <dd className="mt-1 font-display text-2xl font-extrabold text-foreground">{overview.operations.jobsDead}</dd>
              </div>
              <div className="rounded-card border border-border bg-background p-3.5">
                <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Activity className="size-3.5" aria-hidden="true" /> Audit events (24h)
                </dt>
                <dd className="mt-1 font-display text-2xl font-extrabold text-foreground">{overview.operations.auditEvents24h}</dd>
              </div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/admin/audit-logs" className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }))}>
                <ScrollText aria-hidden="true" />
                Open audit logs
              </Link>
              <Link href="/admin/users" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                Manage users
                <ArrowRight aria-hidden="true" />
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
        <Badge tone="neutral">Internal tool</Badge>
        Suspending a user revokes all of their sessions immediately and blocks new sign-ins until reactivated.
      </div>
    </div>
  );
}
