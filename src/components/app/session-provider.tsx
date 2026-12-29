'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { OrgRole, WorkspaceRole } from '@prisma/client';
import type { SessionContext } from '@/lib/auth/context';
import { roleHasPermission, type Permission } from '@/lib/tenancy/permissions';

interface SessionContextValue {
  context: SessionContext;
  /** True when the active organization role grants `permission`. */
  can: (permission: Permission) => boolean;
  /** True when the role in the active workspace (or org role when no workspace) grants `permission`. */
  canInWorkspace: (permission: Permission) => boolean;
  role: OrgRole;
  workspaceRole: WorkspaceRole | null;
}

const SessionReactContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ context, children }: { context: SessionContext; children: ReactNode }) {
  const value = useMemo<SessionContextValue>(() => {
    const role: OrgRole = context.role ?? 'VIEWER';
    return {
      context,
      role,
      workspaceRole: context.workspaceRole,
      can: (permission) => roleHasPermission(role, permission),
      canInWorkspace: (permission) => {
        if (context.workspaceRole) return roleHasPermission(context.workspaceRole, permission);
        return roleHasPermission(role, permission);
      },
    };
  }, [context]);

  return <SessionReactContext.Provider value={value}>{children}</SessionReactContext.Provider>;
}

/** Access the signed-in user's context inside authenticated pages. */
export function useSession(): SessionContextValue {
  const value = useContext(SessionReactContext);
  if (!value) throw new Error('useSession must be used inside <SessionProvider>.');
  return value;
}
