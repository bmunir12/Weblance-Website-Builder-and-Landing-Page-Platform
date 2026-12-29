'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Search, ShieldBan, ShieldCheck, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useAdminUserId } from '@/components/app/admin-session-provider';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
import { Badge, statusTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { apiFetch, errorMessage } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { ROLE_LABELS } from '@/lib/constants';
import { formatDate, formatDateTime, timeAgo } from '@/lib/utils';

interface AdminUser {
  id: string;
  name: string;
  email: string;
  status: string;
  isPlatformAdmin: boolean;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  locked: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  sessionCount: number;
  organizations: Array<{ id: string; name: string; role: string }>;
}

interface UsersResponse {
  items: AdminUser[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function AdminUsersView() {
  const adminUserId = useAdminUserId();
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), limit: '20' });
  if (query) params.set('query', query);
  const { data, error, loading, reload } = useApi<UsersResponse>(`/api/admin/users?${params.toString()}`);

  const [suspendTarget, setSuspendTarget] = useState<AdminUser | null>(null);
  const [activateTarget, setActivateTarget] = useState<AdminUser | null>(null);
  const [busy, setBusy] = useState(false);

  const items = data?.items ?? [];

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    setQuery(searchInput.trim());
  }

  async function changeStatus() {
    const target = suspendTarget ?? activateTarget;
    if (!target) return;
    setBusy(true);
    try {
      const action = suspendTarget ? 'suspend' : 'activate';
      const result = await apiFetch<{ message: string }>(`/api/admin/users/${target.id}/${action}`, { method: 'POST' });
      toast.success(result.message);
      setSuspendTarget(null);
      setActivateTarget(null);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6" data-testid="admin-users">
      <PageHeader
        title="Users"
        description="Search every account on the platform. Suspending a user signs them out everywhere and blocks new sign-ins until reactivated."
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
              <CardTitle>All accounts</CardTitle>
              <CardDescription>
                {data ? `${data.total.toLocaleString('en-US')} user${data.total === 1 ? '' : 's'}${query ? ` matching “${query}”` : ''}` : 'Loading users…'}
              </CardDescription>
            </div>
            <form onSubmit={submitSearch} className="flex w-full max-w-sm gap-2" role="search">
              <label htmlFor="admin-user-search" className="sr-only">
                Search users by name or email
              </label>
              <Input
                id="admin-user-search"
                type="search"
                placeholder="Search name or email…"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                data-testid="admin-user-search"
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
              {[0, 1, 2, 3, 4].map((index) => (
                <div key={index} className="skeleton h-16 rounded-card" />
              ))}
            </div>
          ) : error && !data ? (
            <EmptyState
              icon={RefreshCw}
              title="We couldn't load users"
              description={error}
              action={
                <Button variant="secondary" size="sm" onClick={reload}>
                  Try again
                </Button>
              }
            />
          ) : items.length === 0 ? (
            <EmptyState icon={Users} title="No users found" description={query ? 'Try a different name or email.' : 'Registered users will appear here.'} />
          ) : (
            <>
              <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                <table className="w-full min-w-[960px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs uppercase tracking-wide text-subtle-foreground">
                      <th scope="col" className="py-2.5 pr-4 font-semibold">User</th>
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Status</th>
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Organizations</th>
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Security</th>
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Last sign-in</th>
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Joined</th>
                      <th scope="col" className="py-2.5 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {items.map((user) => {
                      const protectedUser = user.isPlatformAdmin || user.id === adminUserId;
                      return (
                        <tr key={user.id} data-testid={`admin-user-row-${user.email}`}>
                          <td className="py-3 pr-4">
                            <p className="flex items-center gap-1.5 font-semibold text-foreground">
                              {user.name}
                              {user.isPlatformAdmin ? <Badge tone="cyan">Platform admin</Badge> : null}
                              {user.id === adminUserId ? <Badge tone="neutral">You</Badge> : null}
                            </p>
                            <p className="text-[13px] text-muted-foreground">{user.email}</p>
                          </td>
                          <td className="py-3 pr-4">
                            <div className="flex flex-col items-start gap-1">
                              <Badge tone={statusTone(user.status)}>
                                {user.status === 'ACTIVE' ? 'Active' : user.status === 'SUSPENDED' ? 'Suspended' : user.status}
                              </Badge>
                              {user.locked ? <Badge tone="warning">Locked out</Badge> : null}
                            </div>
                          </td>
                          <td className="max-w-[220px] py-3 pr-4">
                            {user.organizations.length === 0 ? (
                              <span className="text-muted-foreground">None</span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {user.organizations.slice(0, 3).map((org) => (
                                  <Badge key={org.id} tone="outline" title={`${org.name} · ${ROLE_LABELS[org.role] ?? org.role}`}>
                                    {org.name}
                                  </Badge>
                                ))}
                                {user.organizations.length > 3 ? <Badge tone="neutral">+{user.organizations.length - 3}</Badge> : null}
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-4">
                            <div className="flex flex-wrap gap-1">
                              {user.emailVerified ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Unverified</Badge>}
                              {user.twoFactorEnabled ? <Badge tone="primary">2FA</Badge> : null}
                              <Badge tone="neutral">
                                {user.sessionCount} {user.sessionCount === 1 ? 'session' : 'sessions'}
                              </Badge>
                            </div>
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4 text-muted-foreground">
                            {user.lastLoginAt ? (
                              <span title={formatDateTime(user.lastLoginAt)}>{timeAgo(user.lastLoginAt)}</span>
                            ) : (
                              'Never'
                            )}
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4 text-muted-foreground">{formatDate(user.createdAt)}</td>
                          <td className="py-3 text-right">
                            {protectedUser ? (
                              <span className="text-xs text-subtle-foreground">Protected</span>
                            ) : user.status === 'SUSPENDED' ? (
                              <Button variant="secondary" size="sm" onClick={() => setActivateTarget(user)} data-testid={`admin-activate-${user.email}`}>
                                <ShieldCheck aria-hidden="true" />
                                Activate
                              </Button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setSuspendTarget(user)}
                                className="text-muted-foreground hover:bg-error-soft hover:text-error-foreground"
                                data-testid={`admin-suspend-${user.email}`}
                              >
                                <ShieldBan aria-hidden="true" />
                                Suspend
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {data && data.totalPages > 1 ? (
                <nav aria-label="Users pagination" className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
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

      <ConfirmDialog
        open={Boolean(suspendTarget)}
        onOpenChange={(_open) => {
          if (!busy) setSuspendTarget(null);
        }}
        title={`Suspend ${suspendTarget?.name ?? 'this user'}?`}
        description={
          <>
            <span className="font-medium text-foreground">{suspendTarget?.email}</span> will be signed out of every session
            immediately and will not be able to sign in until reactivated. Their organizations and data stay intact.
          </>
        }
        confirmLabel="Suspend user"
        loading={busy}
        onConfirm={changeStatus}
      />

      <ConfirmDialog
        open={Boolean(activateTarget)}
        onOpenChange={(_open) => {
          if (!busy) setActivateTarget(null);
        }}
        title={`Reactivate ${activateTarget?.name ?? 'this user'}?`}
        description={
          <>
            <span className="font-medium text-foreground">{activateTarget?.email}</span> will be able to sign in again and any
            login lockout will be cleared.
          </>
        }
        confirmLabel="Activate user"
        destructive={false}
        loading={busy}
        onConfirm={changeStatus}
      />
    </div>
  );
}
