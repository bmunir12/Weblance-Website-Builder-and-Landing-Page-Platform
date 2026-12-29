import { describe, expect, it } from 'vitest';
import { RESERVED_PAGE_SLUGS, slugify, slugifyOrFallback, uniqueSlug } from '@/lib/slug';
import {
  absoluteUrl,
  escapeHtml,
  formatBytes,
  formatCurrency,
  getInitials,
  isEmailLike,
  normalizeEmail,
  truncate,
} from '@/lib/utils';

describe('slugify', () => {
  it('produces lowercase, hyphenated ASCII slugs', () => {
    expect(slugify('Acme Inc.')).toBe('acme-inc');
    expect(slugify('  Hello,   World!!  ')).toBe('hello-world');
    // Apostrophes are dropped rather than replaced ("Co's" -> "cos").
    expect(slugify('Café & Co’s')).toBe('cafe-cos');
    expect(slugify('Crème Brûlée 2026')).toBe('creme-brulee-2026');
    expect(slugify('---already---slugged---')).toBe('already-slugged');
  });

  it('returns an empty string when nothing slug-worthy remains', () => {
    expect(slugify('!!!')).toBe('');
    expect(slugifyOrFallback('!!!', 'item')).toBe('item');
    expect(slugifyOrFallback('Valid Name', 'item')).toBe('valid-name');
  });

  it('respects the max length and never ends with a hyphen', () => {
    const slug = slugify('a'.repeat(30) + ' ' + 'b'.repeat(40), 40);
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith('-')).toBe(false);
    expect(slug).toBe(`${'a'.repeat(30)}-${'b'.repeat(9)}`);
  });
});

describe('uniqueSlug', () => {
  it('returns the base slug when it is free', async () => {
    await expect(uniqueSlug('Acme Inc', async () => false)).resolves.toBe('acme-inc');
  });

  it('appends -2, -3 ... until a free slug is found', async () => {
    const taken = new Set(['acme-inc', 'acme-inc-2', 'acme-inc-3']);
    await expect(uniqueSlug('Acme Inc', async (candidate) => taken.has(candidate))).resolves.toBe('acme-inc-4');
  });

  it('uses the fallback when the base slug is empty', async () => {
    await expect(uniqueSlug('!!!', async () => false, 'workspace')).resolves.toBe('workspace');
  });
});

describe('shared utilities', () => {
  it('exposes reserved page slugs', () => {
    expect(RESERVED_PAGE_SLUGS.has('admin')).toBe(true);
    expect(RESERVED_PAGE_SLUGS.has('api')).toBe(true);
    expect(RESERVED_PAGE_SLUGS.has('pricing')).toBe(false);
  });

  it('normalizes emails, initials and HTML escaping', () => {
    expect(normalizeEmail('  Ada@Example.COM ')).toBe('ada@example.com');
    expect(getInitials('Ada Lovelace')).toBe('AL');
    expect(getInitials('Ada Augusta King Lovelace')).toBe('AL');
    expect(getInitials('Prince')).toBe('PR');
    expect(getInitials('   ')).toBe('?');
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  });

  it('formats bytes and currency for the UI', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-5)).toBe('0 B');
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(100 * 1024 * 1024)).toBe('100.0 MB');
    expect(formatCurrency(0)).toBe('$0');
    expect(formatCurrency(2900)).toBe('$29');
    expect(formatCurrency(2950)).toBe('$29.50');
    expect(formatCurrency(123456, 'eur')).toBe('€1,234.56');
  });

  it('truncates long text with an ellipsis and leaves short text alone', () => {
    expect(truncate('hello', 10)).toBe('hello');
    expect(truncate('hello world', 8)).toBe('hello w…');
    expect(truncate('hello world', 8).length).toBeLessThanOrEqual(8);
  });

  it('validates email-like strings and builds absolute URLs', () => {
    expect(isEmailLike('ada@example.com')).toBe(true);
    expect(isEmailLike('ada@example')).toBe(false);
    expect(isEmailLike('not an email')).toBe(false);
    expect(absoluteUrl('/login?next=/dashboard')).toBe('http://localhost:3000/login?next=/dashboard');
    expect(absoluteUrl('/')).toBe('http://localhost:3000/');
  });
});
