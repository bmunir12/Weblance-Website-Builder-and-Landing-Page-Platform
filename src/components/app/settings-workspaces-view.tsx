'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, FolderKanban, FolderPlus, Globe, Plus, RefreshCw, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useSession } from '@/components/app/session-provider';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, FormAlert } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { ApiClientError, apiFetch, errorMessage } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { ROLE_LABELS } from '@/lib/constants';
import { formatDate } from '@/lib/utils';

interface WorkspaceRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isDefault: boolean;
  memberCount: number;
  websiteCount: number;
  createdAt: string;
  role: string;
}

export function WorkspacesSettingsView() {
  const { context, can } = useSession();
  const orgId = context.activeOrganizationId;
  const workspacesApi = useApi<{ workspaces: WorkspaceRow[] }>(orgId ? `/api/organizations/${orgId}/workspaces` : null);
  const workspaces = workspacesApi.data?.workspaces ?? [];

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const canCreate = can('workspace:create');

  async function createWorkspace(event: React.FormEvent) {
    event.preventDefault();
    if (!orgId || creating) return;
    setCreateError(null);
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setCreateError('Workspace name must be at least 2 characters.');
      return;
    }
    setCreating(true);
    try {
      const body: { name: string; description?: string } = { name: trimmed };
      if (description.trim()) body.description = description.trim();
      const result = await apiFetch<{ workspace: { id: string; name: string } }>(`/api/organizations/${orgId}/workspaces`, {
        method: 'POST',
        body,
      });
      toast.success(`Workspace “${result.workspace.name}” created.`);
      setName('');
      setDescription('');
      workspacesApi.reload();
    } catch (error) {
      if (error instanceof ApiClientError && error.code === 'PLAN_LIMIT_REACHED') {
        setCreateError(error.message);
      } else {
        setCreateError(errorMessage(error, 'We could not create the workspace.'));
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6" data-testid="settings-workspaces">
      <PageHeader
        title="Workspaces"
        description="Workspaces keep brands, clients or campaigns separate inside your organization. Each has its own members, roles and websites."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Workspaces in {context.activeOrganization?.name}</CardTitle>
              <CardDescription>
                {workspaces.length} workspace{workspaces.length === 1 ? '' : 's'}
                {context.activeWorkspace ? ` · active: ${context.activeWorkspace.name}` : ''}
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="iconSm"
              onClick={workspacesApi.reload}
              aria-label="Refresh workspaces"
              loading={workspacesApi.loading && workspaces.length > 0}
            >
              {!(workspacesApi.loading && workspaces.length > 0) ? <RefreshCw aria-hidden="true" /> : null}
            </Button>
          </CardHeader>
          <CardContent>
            {workspacesApi.loading && workspaces.length === 0 ? (
              <div className="space-y-3" aria-hidden="true">
                {[0, 1].map((index) => (
                  <div key={index} className="skeleton h-24 rounded-card" />
                ))}
              </div>
            ) : workspacesApi.error && workspaces.length === 0 ? (
              <EmptyState
                icon={RefreshCw}
                title="We couldn't load workspaces"
                description={workspacesApi.error}
                action={
                  <Button variant="secondary" size="sm" onClick={workspacesApi.reload}>
                    Try again
                  </Button>
                }
              />
            ) : workspaces.length === 0 ? (
              <EmptyState
                icon={FolderKanban}
                title="No workspaces you can access"
                description="You are a member of this organization but no workspace has been shared with you yet. Ask an administrator to grant access."
              />
            ) : (
              <ul className="space-y-3">
                {workspaces.map((workspace) => (
                  <li
                    key={workspace.id}
                    className="rounded-card border border-border bg-background p-4 transition-colors hover:border-primary/40"
                    data-testid={`workspace-row-${workspace.slug}`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary-soft-foreground">
                            <FolderKanban className="size-4" aria-hidden="true" />
                          </span>
                          {workspace.name}
                          {workspace.isDefault ? <Badge tone="primary">Default</Badge> : null}
                          <Badge tone="neutral">{ROLE_LABELS[workspace.role] ?? workspace.role}</Badge>
                        </p>
                        <p className="break-words text-[13px] leading-relaxed text-muted-foreground">
                          {workspace.description || 'No description yet.'}
                        </p>
                        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle-foreground">
                          <span className="font-mono">/{workspace.slug}</span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="size-3" aria-hidden="true" /> {workspace.memberCount} member{workspace.memberCount === 1 ? '' : 's'}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Globe className="size-3" aria-hidden="true" /> {workspace.websiteCount} website{workspace.websiteCount === 1 ? '' : 's'}
                          </span>
                          <span>Created {formatDate(workspace.createdAt)}</span>
                        </p>
                      </div>
                      <Link
                        href={`/settings/workspaces/${workspace.id}`}
                        className={`${buttonVariants({ variant: 'secondary', size: 'sm' })} shrink-0 self-start`}
                        data-testid={`workspace-open-${workspace.slug}`}
                      >
                        Manage
                        <ArrowRight aria-hidden="true" />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {canCreate ? (
          <Card className="self-start">
            <CardHeader>
              <CardTitle>Create a workspace</CardTitle>
              <CardDescription>New workspaces are private to you until you add other members.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={createWorkspace} className="space-y-4" noValidate>
                {createError ? <FormAlert>{createError}</FormAlert> : null}
                <Field label="Workspace name" htmlFor="new-workspace-name" required>
                  <Input
                    id="new-workspace-name"
                    placeholder="Client website"
                    maxLength={60}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    data-testid="new-workspace-name"
                  />
                </Field>
                <Field label="Description" htmlFor="new-workspace-description" hint="Optional. Up to 200 characters.">
                  <Textarea
                    id="new-workspace-description"
                    placeholder="What is this workspace for?"
                    maxLength={200}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </Field>
                <Button type="submit" className="w-full" loading={creating} data-testid="create-workspace-submit">
                  {!creating ? <Plus aria-hidden="true" /> : null}
                  Create workspace
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : (
          <Card className="self-start">
            <CardHeader>
              <CardTitle>Need another workspace?</CardTitle>
              <CardDescription>
                Your role does not allow creating workspaces. On the Free plan each organization includes one workspace —
                ask an owner or administrator if you need more.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="flex items-start gap-2 text-[13px] leading-relaxed text-muted-foreground">
                <FolderPlus className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                Plans with more workspaces can be selected on the{' '}
                <Link href="/settings/billing" className="font-semibold text-primary hover:underline">
                  Billing &amp; plan
                </Link>{' '}
                page.
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
