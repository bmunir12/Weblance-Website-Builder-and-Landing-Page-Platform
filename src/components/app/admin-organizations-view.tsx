'use client';

import { useState } from 'react';
import { Building2, ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { Badge, statusTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { useApi } from '@/lib/client/hooks';
import { formatDate } from '@/lib/utils';

interface AdminOrganization {
  id: string;
  name: string;
  slug: string;
  status: string;
  createdAt: string;
  owner: { id: string; name: string; email: string };
  planName: string;
  planSlug: string;
  members: number;
  workspaces: number;
  websites: number;
}

interface OrganizationsResponse {
  items: AdminOrganization[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function AdminOrganizationsView() {
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), limit: '20' });
  if (query) params.set('query', query);
  const { data, error, loading, reload } = useApi<OrganizationsResponse>(`/api/admin/organizations?${params.toString()}`);
  const items = data?.items ?? [];

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    setQuery(searchInput.trim());
  }

  return (
    <div className="space-y-6" data-testid="admin-organizations">
      <PageHeader
        title="Organizations"
        description="Every active organization on the platform with its owner, plan and resource counts. Read-only directory."
        actions={
          <Button variant="secondary" size="sm" onClick={reload} loading={loading && Boolean(data)}>
            {!(loading && Boolean(data)) ? <RefreshCw aria-hidden="true" /> : null}
            Refresh
          </Button>
        }
      />

      <Card>
        <CardHeader className="gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1">
              <CardTitle>All organizations</CardTitle>
              <CardDescription>
                {data ? `${data.total.toLocaleString('en-US')} organization${data.total === 1 ? '' : 's'}${query ? ` matching “${query}”` : ''}` : 'Loading organizations…'}
              </CardDescription>
            </div>
            <form onSubmit={submitSearch} className="flex w-full max-w-sm gap-2" role="search">
              <label htmlFor="admin-org-search" className="sr-only">
                Search organizations by name or slug
              </label>
              <Input
                id="admin-org-search"
                type="search"
                placeholder="Search name or slug…"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                data-testid="admin-org-search"
              />
              <Button type="submit" variant="secondary">
                <Search aria-hidden="true" />
                Search
              </Button>
            </form>
          </div>
        </CardHeader>
        <CardContent>
          {loading && !data ? (
            <div className="space-y-3" aria-hidden="true">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="skeleton h-16 rounded-card" />
              ))}
            </div>
          ) : error && !data ? (
            <EmptyState
              icon={RefreshCw}
              title="We couldn't load organizations"
              description={error}
              action={
                <Button variant="secondary" size="sm" onClick={reload}>
                  Try again
                </Button>
              }
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No organizations found"
              description={query ? 'Try a different name or slug.' : 'Organizations created by users will appear here.'}
            />
          ) : (
            <>
              <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                <table className="w-full min-w-[860px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs uppercase tracking-wide text-subtle-foreground">
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Organization</th>
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Owner</th>
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Plan</th>
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Members</th>
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Workspaces</th>
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Websites</th>
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Status</th>
                      <th scope="col" className="py-2.5 font-semibold">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {items.map((org) => (
                      <tr key={org.id} data-testid={`admin-org-row-${org.slug}`}>
                        <td className="py-3 pr-4">
                          <p className="font-semibold text-foreground">{org.name}</p>
                          <p className="font-mono text-xs text-muted-foreground">/{org.slug}</p>
                        </td>
                        <td className="py-3 pr-4">
                          <p className="font-medium text-foreground">{org.owner.name}</p>
                          <p className="text-[13px] text-muted-foreground">{org.owner.email}</p>
                        </td>
                        <td className="py-3 pr-4">
                          <Badge tone={org.planSlug === 'free' ? 'neutral' : 'primary'}>{org.planName}</Badge>
                        </td>
                        <td className="py-3 pr-4 text-foreground">{org.members}</td>
                        <td className="py-3 pr-4 text-foreground">{org.workspaces}</td>
                        <td className="py-3 pr-4 text-foreground">{org.websites}</td>
                        <td className="py-3 pr-4">
                          <Badge tone={statusTone(org.status)}>{org.status.toLowerCase()}</Badge>
                        </td>
                        <td className="whitespace-nowrap py-3 text-muted-foreground">{formatDate(org.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {data && data.totalPages > 1 ? (
                <nav aria-label="Organizations pagination" className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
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
