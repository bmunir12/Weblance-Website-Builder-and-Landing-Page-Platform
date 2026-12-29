'use client';

import { useState } from 'react';
import { Activity, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { useSession } from '@/components/app/session-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { auditActionLabel } from '@/lib/audit-labels';
import { useApi } from '@/lib/client/hooks';
import { formatDateTime, timeAgo } from '@/lib/utils';

interface ActivityItem {
  id: string;
  action: string;
  actorName: string;
  actorEmail: string | null;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

interface ActivityResponse {
  items: ActivityItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function categoryTone(action: string): 'primary' | 'success' | 'warning' | 'error' | 'cyan' | 'neutral' {
  if (action.startsWith('auth.') || action.startsWith('user.')) return 'cyan';
  if (action.startsWith('member.') || action.startsWith('invitation.')) return 'primary';
  if (action.startsWith('workspace.') || action.startsWith('organization.')) return 'success';
  if (action.includes('failed') || action.includes('removed') || action.includes('cancelled') || action.includes('deleted')) return 'warning';
  return 'neutral';
}

function summarizeMetadata(metadata: Record<string, unknown> | null): string | null {
  if (!metadata) return null;
  const parts = Object.entries(metadata)
    .filter(([, value]) => typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
    .slice(0, 3)
    .map(([key, value]) => `${key.replace(/([A-Z])/g, ' $1').toLowerCase()}: ${String(value)}`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function ActivityView() {
  const { context } = useSession();
  const orgId = context.activeOrganizationId;
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<ActivityResponse>(
    orgId ? `/api/organizations/${orgId}/activity?page=${page}&limit=20` : null,
  );

  const items = data?.items ?? [];

  return (
    <div className="space-y-6" data-testid="activity-page">
      <PageHeader
        title="Activity"
        description="A complete, tamper-evident record of what happened in this organization — sign-ins, invitations, role changes, workspace updates and more."
        actions={
          <Button variant="secondary" size="sm" onClick={reload} loading={loading && items.length > 0}>
            {!(loading && items.length > 0) ? <RefreshCw aria-hidden="true" /> : null}
            Refresh
          </Button>
        }
      />

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>Audit log</CardTitle>
            <CardDescription>
              {data ? `${data.total.toLocaleString('en-US')} event${data.total === 1 ? '' : 's'} recorded` : 'Loading events…'}
            </CardDescription>
          </div>
          {data && data.totalPages > 1 ? (
            <Badge tone="neutral">
              Page {data.page} of {data.totalPages}
            </Badge>
          ) : null}
        </CardHeader>
        <CardContent>
          {loading && !data ? (
            <div className="space-y-3" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((index) => (
                <div key={index} className="skeleton h-16 rounded-card" />
              ))}
            </div>
          ) : error && !data ? (
            <EmptyState
              icon={RefreshCw}
              title="We couldn't load the activity log"
              description={error}
              action={
                <Button variant="secondary" size="sm" onClick={reload}>
                  Try again
                </Button>
              }
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="No activity recorded yet"
              description="Actions like inviting a teammate, changing a role or updating the organization will appear here."
            />
          ) : (
            <>
              <ol className="divide-y divide-border">
                {items.map((item) => {
                  const summary = summarizeMetadata(item.metadata);
                  return (
                    <li key={item.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6" data-testid="activity-item">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-card bg-surface-hover text-muted-foreground">
                          <Activity className="size-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 space-y-1">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                            {auditActionLabel(item.action)}
                            <Badge tone={categoryTone(item.action)}>{item.action.split('.')[0]}</Badge>
                          </p>
                          {/* Long, unbroken values such as email addresses must wrap on narrow screens. */}
                          <p className="break-words text-[13px] text-muted-foreground">
                            {item.actorName}
                            {item.actorEmail && item.actorEmail !== item.actorName ? (
                              <span className="text-subtle-foreground"> ({item.actorEmail})</span>
                            ) : null}
                            {item.targetType ? (
                              <>
                                {' '}
                                · target: <span className="font-medium text-foreground">{item.targetType}</span>
                              </>
                            ) : null}
                          </p>
                          {summary ? <p className="break-words font-mono text-xs text-subtle-foreground">{summary}</p> : null}
                        </div>
                      </div>
                      <time
                        dateTime={item.createdAt}
                        title={formatDateTime(item.createdAt)}
                        className="shrink-0 pl-12 text-xs text-muted-foreground sm:pl-0 sm:text-right"
                      >
                        {timeAgo(item.createdAt)}
                      </time>
                    </li>
                  );
                })}
              </ol>

              {data && data.totalPages > 1 ? (
                <nav aria-label="Activity pagination" className="mt-6 flex items-center justify-between gap-3 border-t border-border pt-4">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage((value) => Math.max(1, value - 1))}
                  >
                    <ChevronLeft aria-hidden="true" />
                    Previous
                  </Button>
                  <span className="text-[13px] text-muted-foreground">
                    Page {data.page} of {data.totalPages}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page >= data.totalPages || loading}
                    onClick={() => setPage((value) => value + 1)}
                  >
                    Next
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </nav>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
