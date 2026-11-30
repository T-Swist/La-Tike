import { readAccessToken } from '@latike/utils/session';

export const COOKIES = {
  access: 'att_access_token',
  sid: 'att_sid',
  refresh: 'att_refresh_token',
} as const;

export type Decision = { type: 'next' } | { type: 'redirect'; to: string };

/** A same-site path to return to after sign-in, or null. Blocks "//evil.com" and "/\evil.com". */
export function safeNext(next: string | null | undefined): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')
    ? next
    : null;
}

/**
 * Routing only: the server decides what anyone may see. The access token is
 * read without checking its signature. An expired one with a refresh cookie
 * is let through, so the page can renew the session.
 */
export function decide(
  pathname: string,
  cookies: { access?: string; refresh?: string },
  now = Date.now(),
): Decision {
  const signedIn = readAccessToken(cookies.access, now) !== null;
  const mightBeSignedIn = signedIn || Boolean(cookies.refresh);

  if (pathname === '/account' || pathname.startsWith('/account/')) {
    return mightBeSignedIn
      ? { type: 'next' }
      : { type: 'redirect', to: `/login?next=${encodeURIComponent(pathname)}` };
  }
  if ((pathname === '/login' || pathname === '/register') && signedIn) {
    return { type: 'redirect', to: '/account' };
  }
  return { type: 'next' };
}
