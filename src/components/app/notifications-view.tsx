'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Bell, BellOff, CheckCheck, ChevronLeft, ChevronRight, ExternalLink, RefreshCw, Settings, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiFetch, errorMessage } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { cn, formatDateTime, timeAgo } from '@/lib/utils';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
  organizationId: string | null;
}

interface NotificationsResponse {
  items: NotificationItem[];
  total: number;
  unread: number;
  page: number;
  limit: number;
  totalPages: number;
}

type Filter = 'all' | 'unread';

export function NotificationsView({ initialUnread }: { initialUnread: number }) {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<Filter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NotificationItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const { data, error, loading, reload, setData } = useApi<NotificationsResponse>(
    `/api/notifications?page=${page}&limit=15`,
  );

  const allItems = data?.items ?? [];
  const items = filter === 'unread' ? allItems.filter((item) => !item.read) : allItems;
  const unread = data?.unread ?? initialUnread;

  function syncShellUnread() {
    router.refresh();
  }

  async function setRead(item: NotificationItem, read: boolean) {
    setBusyId(item.id);
    try {
      await apiFetch(`/api/notifications/${item.id}`, { method: 'PATCH', body: { read } });
      setData((current) =>
        current
          ? {
              ...current,
              items: current.items.map((row) => (row.id === item.id ? { ...row, read } : row)),
              unread: Math.max(0, current.unread + (read ? -1 : 1)),
            }
          : current,
      );
      syncShellUnread();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead() {
    setMarkingAll(true);
    try {
      const result = await apiFetch<{ updated: number }>('/api/notifications/read-all', { method: 'POST' });
      toast.success(result.updated > 0 ? `Marked ${result.updated} notification${result.updated === 1 ? '' : 's'} as read.` : 'Everything is already read.');
      reload();
      syncShellUnread();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setMarkingAll(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/notifications/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Notification deleted.');
      setDeleteTarget(null);
      reload();
      syncShellUnread();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6" data-testid="notifications-page">
      <PageHeader
        title="Notifications"
        description="Invitations, role changes, security alerts and billing updates that need your attention."
        actions={
          <>
            <Link href="/settings/notifications" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
              <Settings aria-hidden="true" />
              Preferences
            </Link>
            <Button size="sm" onClick={() => void markAllRead()} loading={markingAll} disabled={unread === 0} data-testid="mark-all-read">
              {!markingAll ? <CheckCheck aria-hidden="true" /> : null}
              Mark all as read
            </Button>
          </>
        }
      />

      <Card>
        <CardHeader className="flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <CardTitle>Your notifications</CardTitle>
            <CardDescription>
              {data ? `${unread} unread of ${data.total.toLocaleString('en-US')} total` : 'Loading notifications…'}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)}>
              <TabsList aria-label="Filter notifications">
                <TabsTrigger value="all">All</TabsTrigger>
                <TabsTrigger value="unread">Unread{unread > 0 ? ` (${unread})` : ''}</TabsTrigger>
              </TabsList>
            </Tabs>
            <Button variant="ghost" size="iconSm" onClick={reload} aria-label="Refresh notifications" loading={loading && Boolean(data)}>
              {!(loading && Boolean(data)) ? <RefreshCw aria-hidden="true" /> : null}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading && !data ? (
            <div className="space-y-3" aria-hidden="true">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="skeleton h-[76px] rounded-card" />
              ))}
            </div>
          ) : error && !data ? (
            <EmptyState
              icon={RefreshCw}
              title="We couldn't load your notifications"
              description={error}
              action={
                <Button variant="secondary" size="sm" onClick={reload}>
                  Try again
                </Button>
              }
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={filter === 'unread' ? BellOff : Bell}
              title={filter === 'unread' ? 'You are all caught up' : 'No notifications yet'}
              description={
                filter === 'unread'
                  ? 'Unread notifications will show up here. Switch to “All” to see everything.'
                  : 'When teammates invite you, change your role or something important happens on your account, you will see it here.'
              }
              action={
                filter === 'unread' && allItems.length > 0 ? (
                  <Button variant="secondary" size="sm" onClick={() => setFilter('all')}>
                    Show all notifications
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <ul className="divide-y divide-border" data-testid="notifications-list">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className={cn(
                      'flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6',
                      !item.read && 'relative',
                    )}
                    data-testid="notification-item"
                    data-read={item.read ? 'true' : 'false'}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={cn(
                          'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-card',
                          item.read ? 'bg-surface-hover text-muted-foreground' : 'bg-primary-soft text-primary-soft-foreground',
                        )}
                      >
                        <Bell className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 space-y-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                          {item.title}
                          {!item.read ? <Badge tone="primary">New</Badge> : null}
                        </p>
                        <p className="text-[13px] leading-relaxed text-muted-foreground">{item.body}</p>
                        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle-foreground">
                          <time dateTime={item.createdAt} title={formatDateTime(item.createdAt)}>
                            {timeAgo(item.createdAt)}
                          </time>
                          {item.link ? (
                            <Link
                              href={item.link}
                              className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                              onClick={() => {
                                if (!item.read) void setRead(item, true);
                              }}
                            >
                              Open <ExternalLink className="size-3" aria-hidden="true" />
                            </Link>
                          ) : null}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-12 sm:pl-0">
                      {!item.read ? (
                        <Button variant="secondary" size="sm" disabled={busyId === item.id} onClick={() => void setRead(item, true)}>
                          Mark read
                        </Button>
                      ) : (
                        <Button variant="ghost" size="sm" disabled={busyId === item.id} onClick={() => void setRead(item, false)}>
                          Mark unread
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="iconSm"
                        onClick={() => setDeleteTarget(item)}
                        aria-label={`Delete notification: ${item.title}`}
                        className="text-muted-foreground hover:bg-error-soft hover:text-error-foreground"
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>

              {data && data.totalPages > 1 ? (
                <nav aria-label="Notification pagination" className="mt-6 flex items-center justify-between gap-3 border-t border-border pt-4">
                  <Button variant="secondary" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))}>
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
                    onClick={() => setPage((value) => Math.min(data.totalPages, value + 1))}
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete this notification?"
        description={`“${deleteTarget?.title ?? ''}” will be removed from your notification center permanently.`}
        confirmLabel="Delete notification"
        loading={deleting}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
