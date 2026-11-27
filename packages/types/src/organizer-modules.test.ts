import { describe, expect, it } from 'vitest';
import { hasOrganizerAccess, type MembershipLike } from './organizer-modules';

const ORG = 'org-1';

describe('hasOrganizerAccess', () => {
  it('gives platform admins every access in every organizer', () => {
    const m: MembershipLike[] = [{ role: 'PLATFORM_ADMIN' }];
    expect(hasOrganizerAccess(m, 'FINANCE', ORG)).toBe(true);
    expect(hasOrganizerAccess(m, 'OWNER', 'other')).toBe(true);
  });

  it('gives an owner everything in their own organizer only', () => {
    const m: MembershipLike[] = [{ role: 'ORGANIZER_OWNER', organizerId: ORG }];
    expect(hasOrganizerAccess(m, 'OWNER', ORG)).toBe(true);
    expect(hasOrganizerAccess(m, 'TEAM', ORG)).toBe(true);
    expect(hasOrganizerAccess(m, 'BASE', 'other')).toBe(false);
  });

  it('limits staff to BASE plus their own modules', () => {
    const m: MembershipLike[] = [
      { role: 'ORGANIZER_STAFF', organizerId: ORG, modules: ['CHECK_IN'] },
    ];
    expect(hasOrganizerAccess(m, 'BASE', ORG)).toBe(true);
    expect(hasOrganizerAccess(m, 'CHECK_IN', ORG)).toBe(true);
    expect(hasOrganizerAccess(m, 'FINANCE', ORG)).toBe(false);
    expect(hasOrganizerAccess(m, 'OWNER', ORG)).toBe(false);
    expect(hasOrganizerAccess(m, 'CHECK_IN', 'other')).toBe(false);
  });

  it('gives attendees and support nothing on the organizer side', () => {
    const m: MembershipLike[] = [{ role: 'ATTENDEE' }, { role: 'SUPPORT' }];
    expect(hasOrganizerAccess(m, 'BASE', ORG)).toBe(false);
  });
});
