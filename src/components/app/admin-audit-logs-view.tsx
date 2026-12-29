'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, ScrollText, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input, Select } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { ACTION_LABELS, auditActionLabel } from '@/lib/audit-labels';
import { useApi } from '@/lib/client/hooks';
import { formatDateTime, timeAgo } from '@/lib/utils';

interface AuditRow {
  id: string;
  action: string;
  actorName: string;
  actorEmail: string | null;
  organizationId: string | null;
  organizationName: string | null;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

interface AuditResponse {
  items: AuditRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const ACTION_OPTIONS = Object.keys(ACTION_LABELS).sort();

function summarize(metadata: Record<string, unknown> | null): string | null {
  if (!metadata) return null;
  const parts = Object.entries(metadata)
    .filter(([, value]) => typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
    .slice(0, 4)
    .map(([key, value]) => `${key}: ${String(value)}`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function AdminAuditLogsView() {
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), limit: '25' });
  if (query) params.set('query', query);
  if (action) params.set('action', action);
  const { data, error, loading, reload } = useApi<AuditResponse>(`/api/admin/audit-logs?${params.toString()}`);
  const items = data?.items ?? [];

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    setQuery(searchInput.trim());
  }

  return (
    <div className="space-y-6" data-testid="admin-audit-logs">
      <PageHeader
        title="Audit logs"
        description="Every recorded action across all organizations and accounts, newest first. Audit entries are append-only through the application."
        actions={
          <Button variant="secondary" size="sm" onClick={reload} loading={loading && Boolean(data)}>
            {!(loading && Boolean(data)) ? <RefreshCw aria-hidden="true" /> : null}
            Refresh
          </Button>
        }
      />

      <Card>
        <CardHeader className="gap-4">
          <div className="space-y-1">
            <CardTitle>Platform audit trail</CardTitle>
            <CardDescription>
              {data ? `${data.total.toLocaleString('en-US')} matching event${data.total === 1 ? '' : 's'}` : 'Loading events…'}
            </CardDescription>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <form onSubmit={submitSearch} className="flex min-w-0 flex-1 gap-2 sm:max-w-md" role="search">
              <label htmlFor="admin-audit-search" className="sr-only">
                Search audit logs by action or actor email
              </label>
              <Input
                id="admin-audit-search"
                type="search"
                placeholder="Search action or actor email…"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                data-testid="admin-audit-search"
              />
              <Button type="submit" variant="secondary">
                <Search aria-hidden="true" />
                Search
              </Button>
            </form>
            <div className="sm:w-72">
              <label htmlFor="admin-audit-action" className="sr-only">
                Filter by action
              </label>
              <Select
                id="admin-audit-action"
                value={action}
                onChange={(event) => {
                  setAction(event.target.value);
                  setPage(1);
                }}
                data-testid="admin-audit-action"
              >
                <option value="">All actions</option>
                {ACTION_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {ACTION_LABELS[value]} ({value})
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading && !data ? (
            <div className="space-y-3" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5].map((index) => (
                <div key={index} className="skeleton h-16 rounded-card" />
              ))}
            </div>
          ) : error && !data ? (
            <EmptyState
              icon={RefreshCw}
              title="We couldn't load audit logs"
              description={error}
              action={
                <Button variant="secondary" size="sm" onClick={reload}>
                  Try again
                </Button>
              }
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={ScrollText}
              title="No audit events found"
              description={
                query || action ? 'No events match the current search and filter. Try clearing them.' : 'Audited actions will appear here as users work in Weblance.'
              }
            />
          ) : (
            <>
              <ol className="divide-y divide-border">
                {items.map((row) => {
                  const summary = summarize(row.metadata);
                  return (
                    <li key={row.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0 lg:flex-row lg:items-start lg:justify-between lg:gap-6" data-testid="admin-audit-row">
                      <div className="min-w-0 space-y-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                          {auditActionLabel(row.action)}
                          <Badge tone="outline" className="font-mono">
                            {row.action}
                          </Badge>
                          {row.organizationName ? <Badge tone="primary">{row.organizationName}</Badge> : <Badge tone="neutral">Platform</Badge>}
                        </p>
                        <p className="text-[13px] text-muted-foreground">
                          {row.actorName}
                          {row.actorEmail && row.actorEmail !== row.actorName ? ` (${row.actorEmail})` : ''}
                          {row.ipAddress ? ` · IP ${row.ipAddress}` : ''}
                          {row.targetType ? ` · target ${row.targetType}` : ''}
                        </p>
                        {summary ? <p className="break-words font-mono text-xs text-subtle-foreground">{summary}</p> : null}
                      </div>
                      <time
                        dateTime={row.createdAt}
                        title={formatDateTime(row.createdAt)}
                        className="shrink-0 text-xs text-muted-foreground lg:text-right"
                      >
                        {timeAgo(row.createdAt)}
                      </time>
                    </li>
                  );
                })}
              </ol>

              {data && data.totalPages > 1 ? (
                <nav aria-label="Audit log pagination" className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
                  <Button variant="secondary" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))}>
                    <ChevronLeft aria-hidden="true" /> Previous
                  </Button>
                  <span className="text-[13px] text-muted-foreground">
                    Page {data.page} of {data.totalPages}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page >= data.totalPages || loading}
                    onClick={() => setPage((value) => Math.min(data.totalPages, value + 1))}
                  >
                    Next <ChevronRight aria-hidden="true" />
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
