import { PlatformRole } from './roles';

/** What an organizer staff member may work on. Owners and platform admins have all of them. */
export const OrganizerModule = {
  EVENTS: 'EVENTS',
  TICKETING: 'TICKETING',
  ORDERS: 'ORDERS',
  CHECK_IN: 'CHECK_IN',
  FINANCE: 'FINANCE',
  MARKETING: 'MARKETING',
  REPORTS: 'REPORTS',
  TEAM: 'TEAM',
} as const;
export type OrganizerModule = (typeof OrganizerModule)[keyof typeof OrganizerModule];

export const ORGANIZER_MODULE_LABELS: Record<OrganizerModule, string> = {
  EVENTS: 'Events and schedule',
  TICKETING: 'Tickets and pricing',
  ORDERS: 'Orders and bookings',
  CHECK_IN: 'Check-in and door sales',
  FINANCE: 'Refunds and payouts',
  MARKETING: 'Messages to attendees',
  REPORTS: 'Reports',
  TEAM: 'Team members',
};

export const ORGANIZER_MODULE_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  modules: OrganizerModule[];
}> = [
  { id: 'DOOR_STAFF', label: 'Door staff', modules: ['CHECK_IN'] },
  { id: 'BOX_OFFICE', label: 'Box office', modules: ['ORDERS', 'CHECK_IN'] },
  { id: 'ACCOUNTANT', label: 'Accountant', modules: ['FINANCE', 'REPORTS'] },
];

/** A module, "BASE" (any staff member may read) or "OWNER" (owners and admins only). */
export type OrganizerAccess = OrganizerModule | 'BASE' | 'OWNER';

export interface MembershipLike {
  role: PlatformRole;
  organizerId?: string | null;
  modules?: readonly string[] | null;
}

const FULL_ACCESS_ROLES: readonly PlatformRole[] = [
  PlatformRole.SUPER_ADMIN,
  PlatformRole.PLATFORM_ADMIN,
];

/**
 * Whether these memberships grant `access` within `organizerId`. The server's
 * ModulesGuard and the portal sidebar both call this, so they never disagree.
 */
export function hasOrganizerAccess(
  memberships: readonly MembershipLike[],
  access: OrganizerAccess,
  organizerId: string,
): boolean {
  return memberships.some((m) => {
    if (FULL_ACCESS_ROLES.includes(m.role)) return true;
    if (m.organizerId !== organizerId) return false;
    if (m.role === PlatformRole.ORGANIZER_OWNER) return true;
    if (m.role !== PlatformRole.ORGANIZER_STAFF) return false;
    if (access === 'BASE') return true;
    if (access === 'OWNER') return false;
    return (m.modules ?? []).includes(access);
  });
}
