import {
  ADMIN_ROLES,
  AppContext,
  ORGANIZER_ROLES,
  PlatformRole,
} from '@latike/types';

const CONTEXTS = new Set<string>(Object.values(AppContext));

/** The `x-app-context` header, or null when it is missing or unknown. */
export function parseAppContext(header: unknown): AppContext | null {
  return typeof header === 'string' && CONTEXTS.has(header) ? (header as AppContext) : null;
}

export interface CookieNames {
  access: string;
  sid: string;
  refresh: string;
}

/** web uses att_-prefixed cookies, portal unprefixed ones; mobile and scanner use none (tokens in the body). */
export function cookieNames(context: AppContext): CookieNames | null {
  if (context === AppContext.WEB) {
    return { access: 'att_access_token', sid: 'att_sid', refresh: 'att_refresh_token' };
  }
  if (context === AppContext.PORTAL) {
    return { access: 'access_token', sid: 'sid', refresh: 'refresh_token' };
  }
  return null;
}

/** Highest first: the role a portal or scanner session acts as when the user holds several. */
const ADMIN_ORDER: readonly PlatformRole[] = ADMIN_ROLES;

interface DatedMembership {
  role: PlatformRole;
  organizerId: string | null;
  assignedAt: Date;
}

export interface SessionIdentity {
  role: PlatformRole;
  organizerId: string | null;
}

/**
 * Which role and organizer a new session in `context` acts as, or null when the
 * user may not sign in there at all. Pass active memberships only.
 *
 * - web, mobile: everyone, as ATTENDEE (the caller adds the membership if missing).
 *   Mobile also carries the latest organizer so the organizer screens work.
 * - portal: the highest admin role, else the most recently assigned organizer membership.
 * - scanner: like portal, but only organizer memberships and admins.
 */
export function sessionIdentity(
  memberships: readonly DatedMembership[],
  context: AppContext,
): SessionIdentity | null {
  const latestOrganizer = [...memberships]
    .filter((m) => ORGANIZER_ROLES.includes(m.role) && m.organizerId)
    .sort((a, b) => b.assignedAt.getTime() - a.assignedAt.getTime())[0];

  if (context === AppContext.WEB) return { role: PlatformRole.ATTENDEE, organizerId: null };
  if (context === AppContext.MOBILE) {
    return { role: PlatformRole.ATTENDEE, organizerId: latestOrganizer?.organizerId ?? null };
  }

  const admin = ADMIN_ORDER.find((role) => memberships.some((m) => m.role === role));
  if (admin && !(context === AppContext.SCANNER && admin === PlatformRole.SUPPORT)) {
    return { role: admin, organizerId: null };
  }
  if (latestOrganizer) {
    return { role: latestOrganizer.role, organizerId: latestOrganizer.organizerId };
  }
  return null;
}

/**
 * The memberships that count for this session: platform-wide ones (no
 * organizer) plus those for the organizer the session works in. A user who
 * owns organizer A but is door staff at B, working in B, is staff, not owner.
 */
export function effectiveMemberships<T extends { organizerId: string | null }>(
  memberships: readonly T[],
  organizerId: string | null,
): T[] {
  return memberships.filter((m) => m.organizerId === null || m.organizerId === organizerId);
}
