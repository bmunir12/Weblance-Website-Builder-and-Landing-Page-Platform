import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { getEnv } from './env';

/** URL-safe random token (default 256 bits of entropy). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Deterministic SHA-256 hash used to store tokens at rest. */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Constant-time comparison for two strings. */
export function safeEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) return false;
  return timingSafeEqual(bufferA, bufferB);
}

function encryptionKey(): Buffer {
  const hex = getEnv().APP_ENCRYPTION_KEY;
  return Buffer.from(hex, 'hex');
}

/**
 * AES-256-GCM encryption for secrets that must be recoverable by the server
 * (TOTP secrets, integration credentials). Output format: v1.<iv>.<tag>.<ciphertext>.
 */
export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), encrypted.toString('base64url')].join('.');
}

export function decryptSecret(payload: string): string {
  const [version, ivPart, tagPart, dataPart] = payload.split('.');
  if (version !== 'v1' || !ivPart || !tagPart || !dataPart) {
    throw new Error('Unsupported encrypted payload format.');
  }
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivPart, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(dataPart, 'base64url')), decipher.final()]).toString('utf8');
}

/**
 * Signs a JSON payload with HMAC-SHA256 and an expiry (used for the short-lived
 * two-factor login challenge and OAuth state). Format: v1.<payload>.<signature>.
 */
export function signPayload(payload: Record<string, unknown>, ttlSeconds: number): string {
  const body = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds };
  const data = Buffer.from(JSON.stringify(body)).toString('base64url');
  const signature = createHmac('sha256', getEnv().AUTH_SECRET).update(data).digest('base64url');
  return `v1.${data}.${signature}`;
}

export function verifyPayload<T extends Record<string, unknown> = Record<string, unknown>>(
  token: string,
): (T & { exp: number }) | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const [, data, signature] = parts;
  if (!data || !signature) return null;
  const expected = createHmac('sha256', getEnv().AUTH_SECRET).update(data).digest('base64url');
  if (!safeEqual(signature, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as T & { exp?: number };
    if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload as T & { exp: number };
  } catch {
    return null;
  }
}
