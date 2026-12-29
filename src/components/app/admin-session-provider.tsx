'use client';

import { createContext, useContext, type ReactNode } from 'react';

const AdminUserContext = createContext<string | null>(null);

/** Exposes the signed-in platform admin's user id to admin views (to hide self-actions). */
export function AdminSessionProvider({ userId, children }: { userId: string; children: ReactNode }) {
  return <AdminUserContext.Provider value={userId}>{children}</AdminUserContext.Provider>;
}

export function useAdminUserId(): string | null {
  return useContext(AdminUserContext);
}
