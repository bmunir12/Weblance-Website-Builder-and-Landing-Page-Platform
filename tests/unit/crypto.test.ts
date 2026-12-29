import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  randomToken,
  safeEqual,
  sha256,
  signPayload,
  verifyPayload,
} from '@/lib/crypto';

describe('crypto helpers', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('generates URL-safe random tokens with the requested entropy', () => {
    const token = randomToken(32);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    // 32 random bytes -> 43 base64url characters without padding.
    expect(token).toHaveLength(43);
    const set = new Set(Array.from({ length: 50 }, () => randomToken(16)));
    expect(set.size).toBe(50);
  });

  it('computes the standard SHA-256 digest', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('compares strings in constant time without throwing on length mismatch', () => {
    expect(safeEqual('secret-value', 'secret-value')).toBe(true);
    expect(safeEqual('secret-value', 'secret-valuE')).toBe(false);
    expect(safeEqual('short', 'much-longer-value')).toBe(false);
    expect(safeEqual('', '')).toBe(true);
  });

  it('encrypts and decrypts secrets with AES-256-GCM', () => {
    const plaintext = 'JBSWY3DPEHPK3PXP';
    const first = encryptSecret(plaintext);
    const second = encryptSecret(plaintext);

    expect(first).not.toBe(second); // random IV per call
    expect(first.split('.')).toHaveLength(4);
    expect(first.startsWith('v1.')).toBe(true);
    expect(first).not.toContain(plaintext);
    expect(decryptSecret(first)).toBe(plaintext);
    expect(decryptSecret(second)).toBe(plaintext);
  });

  it('rejects tampered ciphertext, tags and formats', () => {
    const payload = encryptSecret('super-secret');
    const [version, iv, tag, data] = payload.split('.') as [string, string, string, string];

    const flipped = Buffer.from(data, 'base64url');
    flipped[0] = flipped[0]! ^ 0xff;
    expect(() => decryptSecret([version, iv, tag, flipped.toString('base64url')].join('.'))).toThrow();

    const badTag = Buffer.from(tag, 'base64url');
    badTag[0] = badTag[0]! ^ 0xff;
    expect(() => decryptSecret([version, iv, badTag.toString('base64url'), data].join('.'))).toThrow();

    expect(() => decryptSecret('v2.a.b.c')).toThrow('Unsupported encrypted payload format.');
    expect(() => decryptSecret('not-a-payload')).toThrow();
  });

  it('signs payloads and verifies them until they expire', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));

    const token = signPayload({ purpose: 'test', userId: 'user-1' }, 60);
    const verified = verifyPayload<{ purpose: string; userId: string }>(token);
    expect(verified).toMatchObject({ purpose: 'test', userId: 'user-1' });
    expect(verified?.exp).toBe(Math.floor(Date.now() / 1000) + 60);

    vi.setSystemTime(new Date('2026-01-01T00:01:01Z'));
    expect(verifyPayload(token)).toBeNull();
  });

  it('rejects tampered or malformed signed payloads', () => {
    const token = signPayload({ purpose: 'oauth_state', state: 'abc' }, 600);
    const [version, data, signature] = token.split('.') as [string, string, string];

    const forged = Buffer.from(JSON.stringify({ purpose: 'oauth_state', state: 'evil', exp: 9_999_999_999 })).toString('base64url');
    expect(verifyPayload([version, forged, signature].join('.'))).toBeNull();
    expect(verifyPayload([version, data, `${signature.slice(0, -2)}xx`].join('.'))).toBeNull();
    expect(verifyPayload('v1.only-two')).toBeNull();
    expect(verifyPayload('v2.a.b')).toBeNull();
    expect(verifyPayload('garbage')).toBeNull();
  });
});
