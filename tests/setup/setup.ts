import 'dotenv/config';

// Safety net: tests must never talk to the development database even if a
// particular Vitest entry point did not apply `test.env`.
const testDb = process.env.TEST_DATABASE_URL;
if (testDb) process.env.DATABASE_URL = testDb;
if (!process.env.NODE_ENV) Object.assign(process.env, { NODE_ENV: 'test' });
process.env.STORAGE_LOCAL_DIR = process.env.STORAGE_LOCAL_DIR ?? '.data/test-storage';
