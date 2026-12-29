import { db } from '@/lib/db';

/** Reference tables seeded once by prisma/seed.ts and preserved across tests. */
const PRESERVED_TABLES = ['_prisma_migrations', 'Plan', 'TemplateCategory', 'PlatformSetting'];

/**
 * Empties every mutable table (users, organizations, sessions, audit logs,
 * rate-limit buckets, email outbox, jobs...) while keeping seeded catalogue
 * data intact. Called before each integration test for isolation.
 */
export async function resetDatabase(): Promise<void> {
  const rows = await db.$queryRawUnsafe<Array<{ tablename: string }>>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN (${PRESERVED_TABLES.map(
      (name) => `'${name}'`,
    ).join(', ')})`,
  );
  if (rows.length === 0) return;
  const list = rows.map((row) => `"public"."${row.tablename}"`).join(', ');
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

export { db };
