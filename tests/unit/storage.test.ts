import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalStorageAdapter, assertSafeStorageKey, contentTypeForKey, sniffImageMimeType } from '@/lib/storage';

function pad(buffer: Buffer, size = 32): Buffer {
  return Buffer.concat([buffer, Buffer.alloc(Math.max(0, size - buffer.length))]);
}

describe('storage key safety', () => {
  it('accepts nested avatar keys', () => {
    expect(assertSafeStorageKey('avatars/user_1/abc-123.png')).toBe('avatars/user_1/abc-123.png');
    expect(assertSafeStorageKey('avatars\\user_1\\abc.png')).toBe('avatars/user_1/abc.png');
  });

  it('rejects traversal, absolute paths, empty segments and unexpected characters', () => {
    for (const bad of ['', '../secret', 'avatars/../../etc/passwd', '/etc/passwd', 'avatars//x.png', 'avatars/a b.png', 'avatars/a?x=1', 'avatars/a%2Fb', '.hidden/x.png']) {
      expect(() => assertSafeStorageKey(bad), bad).toThrow('Invalid storage key.');
    }
  });
});

describe('image content sniffing', () => {
  it('detects supported image formats from magic bytes', () => {
    expect(sniffImageMimeType(pad(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))).toBe('image/png');
    expect(sniffImageMimeType(pad(Buffer.from([0xff, 0xd8, 0xff, 0xe0])))).toBe('image/jpeg');
    expect(sniffImageMimeType(pad(Buffer.from('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ', 'latin1')))).toBe('image/webp');
    expect(sniffImageMimeType(pad(Buffer.from('GIF89a', 'ascii')))).toBe('image/gif');
  });

  it('never trusts file extensions: HTML/JS/SVG/text payloads are not images', () => {
    const payloads = [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      '<html><body>not an image</body></html>',
      '<script>alert(1)</script>',
      '%PDF-1.7 fake pdf',
      '',
      'short',
    ];
    for (const payload of payloads) {
      expect(sniffImageMimeType(Buffer.from(payload, 'utf8'))).toBeNull();
    }
  });
});

describe('LocalStorageAdapter', () => {
  let root: string;
  let adapter: LocalStorageAdapter;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'weblance-storage-'));
    adapter = new LocalStorageAdapter(root);
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('stores, reads and deletes objects under the storage root', async () => {
    const data = Buffer.from('binary-image-bytes');
    await adapter.put('avatars/u1/a.png', data);

    const stored = await adapter.get('avatars/u1/a.png');
    expect(stored?.equals(data)).toBe(true);
    expect((await fs.readFile(path.join(root, 'avatars', 'u1', 'a.png'))).equals(data)).toBe(true);

    await adapter.delete('avatars/u1/a.png');
    expect(await adapter.get('avatars/u1/a.png')).toBeNull();
    // Deleting a missing object is a no-op.
    await expect(adapter.delete('avatars/u1/a.png')).resolves.toBeUndefined();
  });

  it('refuses to read or write outside the root through unsafe keys', async () => {
    await expect(adapter.put('../escape.txt', Buffer.from('x'))).rejects.toThrow('Invalid storage key.');
    await expect(adapter.get('avatars/../../escape.txt')).rejects.toThrow('Invalid storage key.');
  });

  it('maps known extensions to content types', () => {
    expect(contentTypeForKey('avatars/u/a.png')).toBe('image/png');
    expect(contentTypeForKey('avatars/u/a.JPG')).toBe('image/jpeg');
    expect(contentTypeForKey('avatars/u/a.webp')).toBe('image/webp');
    expect(contentTypeForKey('avatars/u/a.bin')).toBe('application/octet-stream');
  });
});
