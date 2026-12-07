import {
  cookieNames,
  effectiveMemberships,
  parseAppContext,
  sessionIdentity,
} from './sign-in-rules';

const m = (role: string, organizerId: string | null, daysAgo = 0) => ({
  role: role as never,
  organizerId,
  modules: [],
  title: null,
  assignedAt: new Date(Date.now() - daysAgo * 86_400_000),
});

describe('parseAppContext', () => {
  it('accepts the four clients and nothing else', () => {
    expect(['web', 'portal', 'mobile', 'scanner'].map(parseAppContext)).toEqual([
      'web',
      'portal',
      'mobile',
      'scanner',
    ]);
    expect(parseAppContext(undefined)).toBeNull();
    expect(parseAppContext('Portal')).toBeNull();
    expect(parseAppContext(['web'])).toBeNull();
  });
});

describe('cookieNames', () => {
  it('prefixes web cookies, leaves portal unprefixed, and gives mobile none', () => {
    expect(cookieNames('web')).toEqual({
      access: 'att_access_token',
      sid: 'att_sid',
      refresh: 'att_refresh_token',
    });
    expect(cookieNames('portal')).toEqual({
      access: 'access_token',
      sid: 'sid',
      refresh: 'refresh_token',
    });
    expect(cookieNames('mobile')).toBeNull();
    expect(cookieNames('scanner')).toBeNull();
  });
});

describe('sessionIdentity', () => {
  it('lets anyone into web as an attendee', () => {
    expect(sessionIdentity([], 'web')).toEqual({ role: 'ATTENDEE', organizerId: null });
    expect(sessionIdentity([m('SUPER_ADMIN', null)], 'web')).toEqual({
      role: 'ATTENDEE',
      organizerId: null,
    });
  });

  it('refuses an attendee-only account in portal and scanner', () => {
    expect(sessionIdentity([m('ATTENDEE', null)], 'portal')).toBeNull();
    expect(sessionIdentity([m('ATTENDEE', null)], 'scanner')).toBeNull();
  });

  it('picks the highest admin role in portal', () => {
    expect(sessionIdentity([m('SUPPORT', null), m('PLATFORM_ADMIN', null)], 'portal')).toEqual({
      role: 'PLATFORM_ADMIN',
      organizerId: null,
    });
  });

  it('picks the most recently assigned organizer when there is no admin role', () => {
    const memberships = [m('ORGANIZER_OWNER', 'org-old', 30), m('ORGANIZER_STAFF', 'org-new', 1)];
    expect(sessionIdentity(memberships, 'portal')).toEqual({
      role: 'ORGANIZER_STAFF',
      organizerId: 'org-new',
    });
    expect(sessionIdentity(memberships, 'mobile')).toEqual({
      role: 'ATTENDEE',
      organizerId: 'org-new',
    });
  });

  it('keeps support staff out of the scanner but lets organizers in', () => {
    expect(sessionIdentity([m('SUPPORT', null)], 'scanner')).toBeNull();
    expect(sessionIdentity([m('SUPPORT', null), m('ORGANIZER_STAFF', 'org')], 'scanner')).toEqual({
      role: 'ORGANIZER_STAFF',
      organizerId: 'org',
    });
  });
});

describe('effectiveMemberships', () => {
  it('keeps platform roles and the active organizer only', () => {
    const memberships = [m('ORGANIZER_OWNER', 'A'), m('ORGANIZER_STAFF', 'B'), m('ATTENDEE', null)];
    expect(effectiveMemberships(memberships, 'B').map((x) => x.role)).toEqual([
      'ORGANIZER_STAFF',
      'ATTENDEE',
    ]);
    expect(effectiveMemberships(memberships, null).map((x) => x.role)).toEqual(['ATTENDEE']);
  });
});
