import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE } from '@/lib/constants';

/**
 * Lightweight edge middleware: cookie-presence redirects only.
 * Real session validation and authorization always happen server-side in
 * layouts, server components, services and API routes.
 *
 * Guest-only redirects (signed-in users leaving /login, /register or
 * /forgot-password) are deliberately NOT done here from cookie presence:
 * a cookie can outlive its session (revoked by an admin, "sign out
 * everywhere", password reset, expiry). Bouncing /login back to /dashboard on
 * the cookie alone and then /dashboard back to /login on the server-side
 * validation would create an infinite redirect loop. Each auth page instead
 * validates the session server-side with `getOptionalSessionContext()` and
 * redirects only when the session is genuinely valid.
 */
const PROTECTED_PREFIXES = ['/dashboard', '/onboarding', '/team', '/activity', '/notifications', '/settings', '/admin'];

export function middleware(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const hasSessionCookie = Boolean(request.cookies.get(SESSION_COOKIE)?.value);

  const isProtected = PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  if (isProtected && !hasSessionCookie) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = '';
    loginUrl.searchParams.set('next', `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|icon.svg|robots.txt|sitemap.xml).*)'],
};
