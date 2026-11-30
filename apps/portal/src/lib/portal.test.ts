import { describe, expect, it } from 'vitest';
import { OrganizerModule, type AuthMembership } from '@latike/types';
import {
  ADMIN_NAV,
  canOpenAdminItem,
  canOpenOrganizerItem,
  navItemFor,
  ORGANIZER_NAV,
} from './navigation';
import { decide, safeNext } from './routing';

const now = 1_800_000_000_000;
const token = (role: string, exp = now / 1000 + 600, ctx = 'portal') =>
  `h.${Buffer.from(JSON.stringify({ role, ctx, exp })).toString('base64url')}.s`;

describe('portal routing', () => {
  it('sends / to the dashboard for the role, or to sign-in', () => {
    expect(decide('/', { access: token('PLATFORM_ADMIN') }, now)).toEqual({
      type: 'redirect',
      to: '/admin',
    });
    expect(decide('/', { access: token('ORGANIZER_STAFF') }, now)).toEqual({
      type: 'redirect',
      to: '/organizer',
    });
    expect(decide('/', {}, now)).toEqual({ type: 'redirect', to: '/login' });
  });

  it('lets / and dashboards through on a refresh cookie alone, so the page can renew', () => {
    const expired = token('ORGANIZER_OWNER', now / 1000 - 1);
    expect(decide('/', { access: expired, refresh: 'r' }, now)).toEqual({ type: 'next' });
    expect(decide('/organizer/tickets', { refresh: 'r' }, now)).toEqual({ type: 'next' });
  });

  it('sends visitors without a session to sign-in, remembering the page', () => {
    expect(decide('/organizer/orders', {}, now)).toEqual({
      type: 'redirect',
      to: '/login?next=%2Forganizer%2Forders',
    });
  });

  it('keeps each role in its own dashboard', () => {
    expect(decide('/admin', { access: token('ORGANIZER_OWNER') }, now)).toEqual({
      type: 'redirect',
      to: '/organizer',
    });
    expect(decide('/organizer', { access: token('SUPPORT') }, now)).toEqual({
      type: 'redirect',
      to: '/admin',
    });
    expect(decide('/organizers-like-path', { access: token('SUPPORT') }, now)).toEqual({
      type: 'next',
    });
  });

  it('clears an attendee or web token found in portal cookies', () => {
    expect(decide('/organizer', { access: token('ATTENDEE') }, now)).toEqual({
      type: 'redirect',
      to: '/login',
      clear: true,
    });
    expect(decide('/admin', { access: token('SUPPORT', undefined, 'web') }, now)).toMatchObject({
      clear: true,
    });
  });

  it('sends signed-in people from sign-in to their dashboard', () => {
    expect(decide('/login', { access: token('ORGANIZER_OWNER') }, now)).toEqual({
      type: 'redirect',
      to: '/organizer',
    });
    expect(decide('/activate', { access: token('ORGANIZER_OWNER') }, now)).toEqual({
      type: 'next',
    });
  });

  it('only returns to same-site paths after sign-in', () => {
    expect(safeNext('/organizer/team')).toBe('/organizer/team');
    expect(safeNext('//evil.example')).toBeNull();
  });
});

const staff = (modules: string[], organizerId = 'org-1'): AuthMembership[] => [
  {
    role: 'ORGANIZER_STAFF',
    organizerId,
    organizerName: null,
    modules: modules as never,
    title: 'Door staff',
  },
];

describe('organizer sidebar', () => {
  const visible = (memberships: AuthMembership[], organizerId: string | null = 'org-1') =>
    ORGANIZER_NAV.filter((i) => canOpenOrganizerItem(i, memberships, organizerId)).map(
      (i) => i.name,
    );

  it('shows door staff the base pages plus check-in, nothing else', () => {
    expect(visible(staff(['CHECK_IN']))).toEqual(['Overview', 'Events', 'Check-in']);
  });

  it('shows owners everything, and nothing in another organizer', () => {
    const owner: AuthMembership[] = [
      {
        role: 'ORGANIZER_OWNER',
        organizerId: 'org-1',
        organizerName: null,
        modules: [],
        title: null,
      },
    ];
    expect(visible(owner)).toHaveLength(ORGANIZER_NAV.length);
    expect(visible(owner, 'org-2')).toEqual([]);
    expect(visible(owner, null)).toEqual([]);
  });

  it('guards a page by the item it sits under, so nested pages inherit the rule', () => {
    expect(navItemFor('/organizer/tickets/new', ORGANIZER_NAV)?.access).toBe('TICKETING');
    expect(navItemFor('/organizer', ORGANIZER_NAV)?.access).toBe('BASE');
    expect(navItemFor('/organizer/team/invite', ORGANIZER_NAV)?.access).toBe('TEAM');
  });

  // EVENTS has no page of its own: everyone on the team can read the Events
  // page, and editing inside it needs the EVENTS module (checked by the server).
  it('uses only real modules or BASE, and gives every other module its page', () => {
    const modules = ORGANIZER_NAV.map((i) => i.access).filter((a) => a !== 'BASE');
    expect([...modules].sort()).toEqual(
      Object.values(OrganizerModule)
        .filter((m) => m !== 'EVENTS')
        .sort(),
    );
  });
});

describe('admin sidebar', () => {
  it('hides user management from support staff; super admins see everything', () => {
    const support: AuthMembership[] = [
      { role: 'SUPPORT', organizerId: null, organizerName: null, modules: [], title: null },
    ];
    const superAdmin: AuthMembership[] = [
      { role: 'SUPER_ADMIN', organizerId: null, organizerName: null, modules: [], title: null },
    ];
    expect(ADMIN_NAV.filter((i) => canOpenAdminItem(i, support)).map((i) => i.name)).not.toContain(
      'Users',
    );
    expect(ADMIN_NAV.filter((i) => canOpenAdminItem(i, superAdmin))).toHaveLength(ADMIN_NAV.length);
  });
});
