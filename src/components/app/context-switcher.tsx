'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Building2, Check, ChevronsUpDown, FolderKanban, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field, FormAlert } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { apiFetch, errorMessage } from '@/lib/client/api';
import { ROLE_LABELS } from '@/lib/constants';
import { useSession } from './session-provider';

/** Organization + workspace switcher. Every switch is re-validated on the server. */
export function ContextSwitcher({ onNavigate }: { onNavigate?: () => void }) {
  const { context } = useSession();
  const router = useRouter();
  const [switching, setSwitching] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newOrgName, setNewOrgName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const activeOrg = context.activeOrganization;
  const activeWorkspace = context.activeWorkspace;

  async function switchTo(body: { organizationId?: string; workspaceId?: string }) {
    if (switching) return;
    if (body.organizationId && body.organizationId === context.activeOrganizationId) return;
    if (body.workspaceId && body.workspaceId === context.activeWorkspaceId) return;
    setSwitching(true);
    try {
      await apiFetch('/api/context/switch', { method: 'POST', body });
      onNavigate?.();
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSwitching(false);
    }
  }

  async function createOrganization(event: React.FormEvent) {
    event.preventDefault();
    setCreateError(null);
    const name = newOrgName.trim();
    if (name.length < 2) {
      setCreateError('Organization name must be at least 2 characters.');
      return;
    }
    setCreating(true);
    try {
      await apiFetch('/api/organizations', { method: 'POST', body: { name } });
      toast.success(`Organization “${name}” created on the Free plan.`);
      setCreateOpen(false);
      setNewOrgName('');
      onNavigate?.();
      router.push('/dashboard');
      router.refresh();
    } catch (error) {
      setCreateError(errorMessage(error, 'We could not create the organization.'));
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-2">
      {/* Organization */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={switching}
            className="flex w-full items-center gap-2.5 rounded-card border border-border bg-background px-2.5 py-2 text-left transition-colors hover:bg-surface-hover disabled:opacity-60"
            aria-label={`Organization: ${activeOrg?.name ?? 'none'}. Switch organization`}
            data-testid="org-switcher"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-control bg-navy text-white">
              <Building2 className="size-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-subtle-foreground">Organization</span>
              <span className="block truncate text-sm font-semibold text-foreground">{activeOrg?.name ?? 'No organization'}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-[260px]">
          <DropdownMenuLabel>Your organizations</DropdownMenuLabel>
          {context.organizations.map((org) => {
            const active = org.organizationId === context.activeOrganizationId;
            return (
              <DropdownMenuItem
                key={org.organizationId}
                onSelect={() => void switchTo({ organizationId: org.organizationId })}
                className="flex-col items-start gap-0.5"
              >
                <span className="flex w-full items-center gap-2">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-control bg-primary-soft text-[11px] font-bold text-primary-soft-foreground">
                    {org.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{org.name}</span>
                  {active ? <Check className="size-4 text-primary" aria-hidden="true" /> : null}
                </span>
                <span className="pl-8 text-xs font-normal text-muted-foreground">Your role: {ROLE_LABELS[org.role] ?? org.role}</span>
              </DropdownMenuItem>
            );
          })}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              setCreateError(null);
              setCreateOpen(true);
            }}
            data-testid="create-org-trigger"
          >
            <Plus aria-hidden="true" />
            Create organization
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Workspace */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={switching}
            className="flex w-full items-center gap-2.5 rounded-card border border-border bg-background px-2.5 py-2 text-left transition-colors hover:bg-surface-hover disabled:opacity-60"
            aria-label={`Workspace: ${activeWorkspace?.name ?? 'none'}. Switch workspace`}
            data-testid="workspace-switcher"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary-soft-foreground">
              <FolderKanban className="size-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-subtle-foreground">Workspace</span>
              <span className="block truncate text-sm font-semibold text-foreground">
                {activeWorkspace?.name ?? 'No workspace access'}
              </span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-[260px]">
          <DropdownMenuLabel>Workspaces you can access</DropdownMenuLabel>
          {context.workspaces.length === 0 ? (
            <p className="px-2.5 py-2 text-[13px] leading-relaxed text-muted-foreground">
              You don&apos;t have access to any workspace in this organization yet. Ask an administrator to add you.
            </p>
          ) : (
            context.workspaces.map((workspace) => {
              const active = workspace.id === context.activeWorkspaceId;
              return (
                <DropdownMenuItem key={workspace.id} onSelect={() => void switchTo({ workspaceId: workspace.id })}>
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-control bg-surface-hover text-[11px] font-bold text-muted-foreground">
                    {workspace.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{workspace.name}</span>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {ROLE_LABELS[workspace.role] ?? workspace.role}
                      {workspace.isDefault ? ' · Default' : ''}
                    </span>
                  </span>
                  {active ? <Check className="size-4 text-primary" aria-hidden="true" /> : null}
                </DropdownMenuItem>
              );
            })
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          if (!creating) setCreateOpen(open);
        }}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Create a new organization</DialogTitle>
            <DialogDescription>
              Organizations keep members, billing and workspaces separate. New organizations start on the Free plan with a
              default workspace.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={createOrganization} className="space-y-4" noValidate>
            {createError ? <FormAlert>{createError}</FormAlert> : null}
            <Field label="Organization name" htmlFor="new-org-name" required>
              <Input
                id="new-org-name"
                value={newOrgName}
                onChange={(event) => setNewOrgName(event.target.value)}
                placeholder="Acme Inc."
                autoFocus
                maxLength={60}
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)} disabled={creating}>
                Cancel
              </Button>
              <Button type="submit" loading={creating}>
                Create organization
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
