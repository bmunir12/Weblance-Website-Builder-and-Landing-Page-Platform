import { createHmac, randomBytes } from 'node:crypto';

/**
 * RFC 4648 base32 (no padding) - used by authenticator apps for TOTP secrets.
 */
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[=\s-]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of cleaned) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error('Invalid base32 character.');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export interface TotpOptions {
  /** Time step in seconds (default 30). */
  step?: number;
  /** Number of digits (default 6). */
  digits?: number;
  /** Hash algorithm (default sha1 - what authenticator apps support universally). */
  algorithm?: 'sha1' | 'sha256' | 'sha512';
  /** Unix time in milliseconds (default Date.now()). */
  now?: number;
}

/** Generate the TOTP code for a given counter step (RFC 6238 / RFC 4226). */
export function generateTotpAtStep(secret: string, counter: number, digits = 6, algorithm: 'sha1' | 'sha256' | 'sha512' = 'sha1'): string {
  const key = base32Decode(secret);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac(algorithm, key).update(counterBuffer).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);
  const code = binary % 10 ** digits;
  return code.toString().padStart(digits, '0');
}

export function generateTotp(secret: string, options: TotpOptions = {}): string {
  const step = options.step ?? 30;
  const now = options.now ?? Date.now();
  const counter = Math.floor(now / 1000 / step);
  return generateTotpAtStep(secret, counter, options.digits ?? 6, options.algorithm ?? 'sha1');
}

/**
 * Verifies a TOTP code allowing +/- `window` time steps to tolerate clock drift.
 * Returns the matched step counter (useful to prevent code replay) or null.
 */
export function verifyTotp(secret: string, token: string, options: TotpOptions & { window?: number } = {}): number | null {
  const normalized = token.replace(/\s/g, '');
  const digits = options.digits ?? 6;
  if (!/^\d+$/.test(normalized) || normalized.length !== digits) return null;
  const step = options.step ?? 30;
  const now = options.now ?? Date.now();
  const currentCounter = Math.floor(now / 1000 / step);
  const window = options.window ?? 1;
  for (let offset = -window; offset <= window; offset += 1) {
    const counter = currentCounter + offset;
    if (counter < 0) continue;
    const candidate = generateTotpAtStep(secret, counter, digits, options.algorithm ?? 'sha1');
    // Constant-time-ish comparison; TOTP codes are short-lived and rate limited.
    let diff = 0;
    for (let i = 0; i < digits; i += 1) diff |= candidate.charCodeAt(i) ^ normalized.charCodeAt(i);
    if (diff === 0) return counter;
  }
  return null;
}

/** 160-bit random secret, base32 encoded (32 characters, no padding). */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function buildOtpauthUri(params: { secret: string; accountName: string; issuer?: string }): string {
  const issuer = params.issuer ?? 'Weblance';
  const label = encodeURIComponent(`${issuer}:${params.accountName}`);
  const query = new URLSearchParams({
    secret: params.secret,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}
