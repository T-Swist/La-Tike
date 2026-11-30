import { ADMIN_ROLES, ORGANIZER_ROLES, type PlatformRole } from '@latike/types';
import { readAccessToken } from '@latike/utils/session';

export const COOKIES = { access: 'access_token', sid: 'sid', refresh: 'refresh_token' } as const;

export type Dashboard = '/admin' | '/organizer';

export type Decision =
  | { type: 'next' }
  /** `clear`: drop this app's auth cookies on the way (a token that has no business here). */
  | { type: 'redirect'; to: string; clear?: boolean };

/** Where a session's role works. Null for roles that don't belong in the portal. */
export function dashboardFor(role: string | null | undefined): Dashboard | null {
  if (ADMIN_ROLES.includes(role as PlatformRole)) return '/admin';
  if (ORGANIZER_ROLES.includes(role as PlatformRole)) return '/organizer';
  return null;
}

/** A same-site path to return to after sign-in, or null. Blocks "//evil.com" and "/\evil.com". */
export function safeNext(next: string | null | undefined): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')
    ? next
    : null;
}

const inArea = (pathname: string, area: Dashboard) =>
  pathname === area || pathname.startsWith(`${area}/`);

/**
 * Routing only: the server decides what anyone may see. The access token is
 * read without checking its signature. An expired one with a refresh cookie
 * is let through, so the page can renew the session and route itself.
 */
export function decide(
  pathname: string,
  cookies: { access?: string; refresh?: string },
  now = Date.now(),
): Decision {
  const token = readAccessToken(cookies.access, now);
  const home = token ? dashboardFor(token.role) : null;
  if (token && (!home || token.ctx !== 'portal'))
    return { type: 'redirect', to: '/login', clear: true };
  const mightBeSignedIn = Boolean(token || cookies.refresh);

  if (pathname === '/') {
    if (home) return { type: 'redirect', to: home };
    return mightBeSignedIn ? { type: 'next' } : { type: 'redirect', to: '/login' };
  }
  for (const area of ['/organizer', '/admin'] as const) {
    if (!inArea(pathname, area)) continue;
    if (!mightBeSignedIn)
      return { type: 'redirect', to: `/login?next=${encodeURIComponent(pathname)}` };
    if (home && home !== area) return { type: 'redirect', to: home };
    return { type: 'next' };
  }
  if (pathname === '/login' && home) return { type: 'redirect', to: home };
  return { type: 'next' };
}
