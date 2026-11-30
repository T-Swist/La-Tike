import {
  BarChart3,
  Building2,
  CalendarDays,
  LayoutDashboard,
  Megaphone,
  Receipt,
  ScanLine,
  ScrollText,
  Ticket,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import {
  hasOrganizerAccess,
  PlatformRole,
  type AuthMembership,
  type OrganizerAccess,
} from '@latike/types';

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  /** What the page is for, shown while the page is still being built. */
  purpose: string;
}

export interface OrganizerNavItem extends NavItem {
  /** The same rule the server's ModulesGuard applies to the page's endpoints. */
  access: OrganizerAccess;
}

export interface AdminNavItem extends NavItem {
  /** Admin roles that may open it. SUPER_ADMIN always may. */
  roles: readonly PlatformRole[];
}

/**
 * The organizer dashboard. This list drives both the sidebar and the page
 * guard (DashboardLayout), so a hidden link and a refused page always agree.
 * List reads are BASE, matching the server's @BaseAccess list endpoints.
 */
export const ORGANIZER_NAV: readonly OrganizerNavItem[] = [
  {
    name: 'Overview',
    href: '/organizer',
    icon: LayoutDashboard,
    access: 'BASE',
    purpose: 'see sales and check-ins at a glance',
  },
  {
    name: 'Events',
    href: '/organizer/events',
    icon: CalendarDays,
    access: 'BASE',
    purpose: 'create and manage your events and sessions',
  },
  {
    name: 'Tickets',
    href: '/organizer/tickets',
    icon: Ticket,
    access: 'TICKETING',
    purpose: 'set ticket types, prices and promo codes',
  },
  {
    name: 'Orders',
    href: '/organizer/orders',
    icon: Receipt,
    access: 'ORDERS',
    purpose: 'look up orders and resend tickets',
  },
  {
    name: 'Check-in',
    href: '/organizer/check-in',
    icon: ScanLine,
    access: 'CHECK_IN',
    purpose: 'scan tickets and sell at the door',
  },
  {
    name: 'Money',
    href: '/organizer/finance',
    icon: Wallet,
    access: 'FINANCE',
    purpose: 'handle refunds and payouts',
  },
  {
    name: 'Messages',
    href: '/organizer/messages',
    icon: Megaphone,
    access: 'MARKETING',
    purpose: 'send updates to your attendees',
  },
  {
    name: 'Reports',
    href: '/organizer/reports',
    icon: BarChart3,
    access: 'REPORTS',
    purpose: 'download sales and attendance reports',
  },
  {
    name: 'Team',
    href: '/organizer/team',
    icon: Users,
    access: 'TEAM',
    purpose: 'invite team members and choose what they can do',
  },
];

const ALL_ADMINS = [
  PlatformRole.SUPER_ADMIN,
  PlatformRole.PLATFORM_ADMIN,
  PlatformRole.SUPPORT,
] as const;

export const ADMIN_NAV: readonly AdminNavItem[] = [
  {
    name: 'Overview',
    href: '/admin',
    icon: LayoutDashboard,
    roles: ALL_ADMINS,
    purpose: 'see platform activity at a glance',
  },
  {
    name: 'Organizers',
    href: '/admin/organizers',
    icon: Building2,
    roles: ALL_ADMINS,
    purpose: 'review and approve organizers',
  },
  {
    name: 'Events',
    href: '/admin/events',
    icon: CalendarDays,
    roles: ALL_ADMINS,
    purpose: 'review events before they go live',
  },
  {
    name: 'Users',
    href: '/admin/users',
    icon: UserCog,
    roles: [PlatformRole.PLATFORM_ADMIN],
    purpose: 'manage accounts and admin roles',
  },
  {
    name: 'Audit log',
    href: '/admin/audit',
    icon: ScrollText,
    roles: ALL_ADMINS,
    purpose: 'see who changed what, and when',
  },
];

/** The item a path belongs to: the longest href that is the path or a parent of it. */
export function navItemFor<T extends NavItem>(
  pathname: string,
  items: readonly T[],
): T | undefined {
  return [...items]
    .sort((a, b) => b.href.length - a.href.length)
    .find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
}

export function canOpenOrganizerItem(
  item: OrganizerNavItem,
  memberships: readonly AuthMembership[],
  organizerId: string | null,
): boolean {
  return organizerId !== null && hasOrganizerAccess(memberships, item.access, organizerId);
}

export function canOpenAdminItem(
  item: AdminNavItem,
  memberships: readonly AuthMembership[],
): boolean {
  return memberships.some(
    (m) => m.role === PlatformRole.SUPER_ADMIN || item.roles.includes(m.role),
  );
}
