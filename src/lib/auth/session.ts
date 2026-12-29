import type { Session, User } from '@prisma/client';
import { SESSION_COOKIE, SESSION_REMEMBER_TTL_SECONDS, SESSION_TTL_SECONDS } from '../constants';
import { randomToken, sha256 } from '../crypto';
import { db } from '../db';
import { clearCookie, serializeCookie } from '../http';

export interface SessionMeta {
  ip?: string | null;
  userAgent?: string | null;
  remember?: boolean;
}

export interface ValidatedSession {
  session: Session;
  user: User;
}

export async function createSession(userId: string, meta: SessionMeta = {}): Promise<{ token: string; session: Session }> {
  const token = randomToken(32);
  const ttlSeconds = meta.remember ? SESSION_REMEMBER_TTL_SECONDS : SESSION_TTL_SECONDS;
  const session = await db.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      ipAddress: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000),
    },
  });
  return { token, session };
}

/**
 * Resolves a raw session token to an active session + user.
 * Returns null for unknown, revoked, expired sessions and non-active users.
 */
export async function validateSessionToken(token: string | undefined | null): Promise<ValidatedSession | null> {
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!session) return null;
  if (session.revokedAt) return null;
  if (session.expiresAt.getTime() <= Date.now()) return null;
  const { user, ...sessionRow } = session;
  if (user.status !== 'ACTIVE' || user.deletedAt) return null;

  if (Date.now() - sessionRow.lastSeenAt.getTime() > 5 * 60 * 1000) {
    await db.session
      .update({ where: { id: sessionRow.id }, data: { lastSeenAt: new Date() } })
      .catch(() => undefined);
  }
  return { session: sessionRow, user };
}

export function buildSessionCookie(token: string, expiresAt: Date): string {
  return serializeCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
    maxAge: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
  });
}

export function buildClearSessionCookie(): string {
  return clearCookie(SESSION_COOKIE);
}

export async function revokeSession(sessionId: string, userId: string): Promise<boolean> {
  const result = await db.session.updateMany({
    where: { id: sessionId, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count > 0;
}

/** Revokes every active session of a user, optionally keeping one (the current) session. */
export async function revokeAllSessions(userId: string, exceptSessionId?: string): Promise<number> {
  const result = await db.session.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
    },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

export async function listActiveSessions(userId: string) {
  return db.session.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: 'desc' },
    select: {
      id: true,
      ipAddress: true,
      userAgent: true,
      createdAt: true,
      lastSeenAt: true,
      expiresAt: true,
    },
  });
}
