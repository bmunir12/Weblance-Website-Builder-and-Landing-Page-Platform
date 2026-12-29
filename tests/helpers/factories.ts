import type { OrgRole, User } from '@prisma/client';
import { hashPassword } from '@/lib/auth/password';
import { createSession } from '@/lib/auth/session';
import { NOTIFICATION_CATEGORIES, SESSION_COOKIE } from '@/lib/constants';
import { db } from '@/lib/db';
import { createOrganization } from '@/lib/services/organization-service';
import type { ServiceActor, ServiceMeta } from '@/lib/services/types';

export const DEFAULT_PASSWORD = 'Str0ng!Passw0rd#2026';
export const TEST_META: ServiceMeta = { ip: '127.0.0.1', userAgent: 'vitest-integration' };

let counter = 0;

/** Unique-per-test email address that is still readable in failure output. */
export function uniqueEmail(prefix = 'user'): string {
  counter += 1;
  return `${prefix}.${Date.now().toString(36)}.${counter}@example.test`;
}

export interface CreateUserOptions {
  email?: string;
  name?: string;
  password?: string | null;
  verified?: boolean;
  isPlatformAdmin?: boolean;
  status?: 'ACTIVE' | 'SUSPENDED';
  theme?: 'light' | 'dark' | 'system';
}

/** Inserts a user directly with a real bcrypt hash and default notification prefs. */
export async function createTestUser(options: CreateUserOptions = {}): Promise<User> {
  const email = (options.email ?? uniqueEmail()).toLowerCase();
  const password = options.password === undefined ? DEFAULT_PASSWORD : options.password;
  const passwordHash = password ? await hashPassword(password) : null;
  const verified = options.verified ?? true;

  return db.user.create({
    data: {
      email,
      name: options.name ?? 'Test User',
      passwordHash,
      emailVerifiedAt: verified ? new Date() : null,
      isPlatformAdmin: options.isPlatformAdmin ?? false,
      status: options.status ?? 'ACTIVE',
      theme: options.theme ?? 'light',
      notificationPrefs: {
        create: NOTIFICATION_CATEGORIES.map((category) => ({
          category: category.key,
          inApp: true,
          email: category.defaultEmail,
        })),
      },
    },
  });
}

export interface TestSession {
  token: string;
  sessionId: string;
  cookie: string;
}

/** Creates a real database session and returns the Cookie header value. */
export async function sessionFor(user: Pick<User, 'id'>, meta: { ip?: string; userAgent?: string; remember?: boolean } = {}): Promise<TestSession> {
  const { token, session } = await createSession(user.id, {
    ip: meta.ip ?? TEST_META.ip ?? undefined,
    userAgent: meta.userAgent ?? TEST_META.userAgent ?? undefined,
    remember: meta.remember ?? false,
  });
  return { token, sessionId: session.id, cookie: `${SESSION_COOKIE}=${token}` };
}

export function actorFor(user: Pick<User, 'id' | 'email' | 'name'>): ServiceActor {
  return { id: user.id, email: user.email, name: user.name };
}

export interface TestOrganization {
  organizationId: string;
  workspaceId: string;
  organizationName: string;
  workspaceName: string;
}

/** Creates an organization with its first workspace (owner membership, Free plan). */
export async function createOrgFor(
  user: Pick<User, 'id' | 'email' | 'name'>,
  name = 'Acme Inc',
  workspaceName?: string,
): Promise<TestOrganization> {
  const { organization, workspace } = await createOrganization(actorFor(user), { name, workspaceName }, TEST_META);
  return {
    organizationId: organization.id,
    workspaceId: workspace.id,
    organizationName: organization.name,
    workspaceName: workspace.name,
  };
}

/** Adds a user to an organization with the given role (and optionally a workspace role). */
export async function addOrgMember(
  organizationId: string,
  user: Pick<User, 'id'>,
  role: OrgRole,
  workspace?: { id: string; role?: OrgRole },
): Promise<{ memberId: string }> {
  const member = await db.organizationMember.create({ data: { organizationId, userId: user.id, role } });
  if (workspace) {
    await db.workspaceMember.create({
      data: { workspaceId: workspace.id, userId: user.id, role: (workspace.role ?? role) as any },
    });
  }
  return { memberId: member.id };
}
