import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { weblancePrisma?: PrismaClient };

export const db: PrismaClient =
  globalForPrisma.weblancePrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.weblancePrisma = db;
}
