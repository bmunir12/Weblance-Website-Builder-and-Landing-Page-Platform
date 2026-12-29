/**
 * URL-safe slug generation shared by organizations, workspaces and websites.
 * Lowercase ASCII letters, digits and single hyphens, max 60 characters.
 */
export function slugify(input: string, maxLength = 60): string {
  const slug = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
  return slug;
}

export function slugifyOrFallback(input: string, fallback = 'item'): string {
  return slugify(input) || fallback;
}

/** Finds a unique slug using an async existence check (appends -2, -3, ...). */
export async function uniqueSlug(
  base: string,
  exists: (candidate: string) => Promise<boolean>,
  fallback = 'item',
): Promise<string> {
  const root = slugifyOrFallback(base, fallback);
  if (!(await exists(root))) return root;
  for (let i = 2; i < 500; i += 1) {
    const candidate = `${root}-${i}`;
    if (!(await exists(candidate))) return candidate;
  }
  return `${root}-${Date.now().toString(36)}`;
}

/** Reserved route segments that cannot be used for page slugs (used from Phase 2). */
export const RESERVED_PAGE_SLUGS = new Set([
  'admin',
  'api',
  'assets',
  'blog',
  'cms',
  'dashboard',
  'login',
  'logout',
  'register',
  'settings',
  'sitemap.xml',
  'robots.txt',
  '_next',
]);
