import { compare, hash } from 'bcryptjs';
import { BCRYPT_ROUNDS } from '../constants';

export async function hashPassword(password: string): Promise<string> {
  return hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  try {
    return await compare(password, passwordHash);
  } catch {
    return false;
  }
}

let dummyHashPromise: Promise<string> | null = null;

/**
 * Runs a bcrypt comparison against a throwaway hash so that logins for unknown
 * email addresses take roughly the same time as logins for existing accounts.
 */
export async function fakeVerifyPassword(password: string): Promise<void> {
  if (!dummyHashPromise) {
    dummyHashPromise = hash('weblance-timing-equalisation-placeholder', BCRYPT_ROUNDS);
  }
  const dummyHash = await dummyHashPromise;
  await compare(password, dummyHash);
}
