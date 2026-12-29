import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  buildOtpauthUri,
  generateTotp,
  generateTotpAtStep,
  generateTotpSecret,
  verifyTotp,
} from '@/lib/totp';

// RFC 4226 / RFC 6238 test secret: ASCII "12345678901234567890".
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('TOTP (RFC 6238 / RFC 4226)', () => {
  it('base32 encodes and decodes losslessly', () => {
    expect(base32Encode(Buffer.from('12345678901234567890', 'ascii'))).toBe(RFC_SECRET);
    expect(base32Decode(RFC_SECRET).toString('ascii')).toBe('12345678901234567890');
    expect(base32Decode('gezd gnbv-gy3t qojq')).toBeDefined();
    expect(() => base32Decode('INVALID!')).toThrow();
  });

  it('matches every RFC 4226 HOTP test vector (6 digits, counters 0-9)', () => {
    const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
    expected.forEach((code, counter) => {
      expect(generateTotpAtStep(RFC_SECRET, counter, 6, 'sha1')).toBe(code);
    });
  });

  it('matches every RFC 6238 TOTP test vector (8 digits, SHA-1)', () => {
    const vectors: Array<[number, string]> = [
      [59, '94287082'],
      [1111111109, '07081804'],
      [1111111111, '14050471'],
      [1234567890, '89005924'],
      [2000000000, '69279037'],
      [20000000000, '65353130'],
    ];
    for (const [time, code] of vectors) {
      const counter = Math.floor(time / 30);
      expect(generateTotpAtStep(RFC_SECRET, counter, 8, 'sha1')).toBe(code);
    }
  });

  it('generates a 6-digit code for the current time', () => {
    const now = 1_700_000_000_000;
    const code = generateTotp(RFC_SECRET, { now });
    expect(code).toMatch(/^\d{6}$/);
    expect(code).toBe(generateTotpAtStep(RFC_SECRET, Math.floor(now / 1000 / 30)));
  });

  it('verifies codes within a +/- 1 step window and rejects stale codes', () => {
    const now = 1_700_000_000_000;
    const step = Math.floor(now / 1000 / 30);

    expect(verifyTotp(RFC_SECRET, generateTotpAtStep(RFC_SECRET, step), { now })).toBe(step);
    expect(verifyTotp(RFC_SECRET, generateTotpAtStep(RFC_SECRET, step - 1), { now })).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, generateTotpAtStep(RFC_SECRET, step + 1), { now })).toBe(step + 1);
    expect(verifyTotp(RFC_SECRET, generateTotpAtStep(RFC_SECRET, step - 2), { now })).toBeNull();
    expect(verifyTotp(RFC_SECRET, generateTotpAtStep(RFC_SECRET, step + 2), { now })).toBeNull();
  });

  it('rejects malformed tokens', () => {
    const now = 1_700_000_000_000;
    const code = generateTotp(RFC_SECRET, { now });
    expect(verifyTotp(RFC_SECRET, '', { now })).toBeNull();
    expect(verifyTotp(RFC_SECRET, '12345', { now })).toBeNull();
    expect(verifyTotp(RFC_SECRET, 'abcdef', { now })).toBeNull();
    expect(verifyTotp(RFC_SECRET, `${code}0`, { now })).toBeNull();
    // Whitespace inside the code is tolerated (users often paste "123 456").
    expect(verifyTotp(RFC_SECRET, `${code.slice(0, 3)} ${code.slice(3)}`, { now })).toBe(code.length === 6 ? stepOf(now) : null);
  });

  it('creates 160-bit base32 secrets for authenticator apps', () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(generateTotpSecret()).not.toBe(secret);
  });

  it('builds a standard otpauth:// URI', () => {
    const uri = buildOtpauthUri({ secret: RFC_SECRET, accountName: 'ada@example.test' });
    expect(uri.startsWith('otpauth://totp/Weblance%3Aada%40example.test?')).toBe(true);
    expect(decodeURIComponent(new URL(uri).pathname)).toBe('/Weblance:ada@example.test');
    const query = new URL(uri).searchParams;
    expect(query.get('secret')).toBe(RFC_SECRET);
    expect(query.get('issuer')).toBe('Weblance');
    expect(query.get('algorithm')).toBe('SHA1');
    expect(query.get('digits')).toBe('6');
    expect(query.get('period')).toBe('30');
  });
});

function stepOf(now: number): number {
  return Math.floor(now / 1000 / 30);
}
