import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { AuthMembership } from '@latike/types';
import { BaseAccess, Modules } from '../../common/decorators/modules.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { UserContext } from '../../common/interfaces/user-context';
import { CsrfGuard } from './csrf.guard';
import { ModulesGuard } from './modules.guard';
import { RolesGuard } from './roles.guard';

@Roles('ORGANIZER_OWNER', 'ORGANIZER_STAFF')
class OrganizerController {
  @Modules('TICKETING')
  editTickets() {}

  @BaseAccess()
  listEvents() {}

  unclassified() {}

  @Roles('ORGANIZER_OWNER')
  ownerOnly() {}
}

@Roles('PLATFORM_ADMIN')
class AdminController {
  dashboard() {}
}

class OpenController {
  @Public()
  login() {}

  me() {}
}

function membership(
  role: string,
  organizerId: string | null,
  modules: string[] = [],
): AuthMembership {
  return {
    role: role as never,
    organizerId,
    organizerName: null,
    modules: modules as never,
    title: null,
  };
}

function user(memberships: AuthMembership[], organizerId: string | null): UserContext {
  return {
    userId: 'u1',
    sid: 's1',
    email: null,
    phone: null,
    firstName: 'A',
    lastName: 'B',
    role: memberships[0]?.role ?? 'ATTENDEE',
    organizerId,
    memberships,
    appContext: 'portal',
  };
}

function ctx(
  cls: new () => object,
  method: string,
  request: Record<string, unknown>,
): ExecutionContext {
  const handler = (cls.prototype as Record<string, () => void>)[method]!;
  return {
    getClass: () => cls,
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const reflector = new Reflector();
const roles = new RolesGuard(reflector);
const modules = new ModulesGuard(reflector);
// Both permission guards in order, as the app runs them.
const allowed = (cls: new () => object, method: string, u: UserContext) => {
  const c = ctx(cls, method, { user: u });
  return roles.canActivate(c) && modules.canActivate(c);
};

describe('RolesGuard + ModulesGuard', () => {
  const staff = (mods: string[]) => user([membership('ORGANIZER_STAFF', 'B', mods)], 'B');

  it('lets an owner do everything in their organizer', () => {
    const owner = user([membership('ORGANIZER_OWNER', 'A')], 'A');
    for (const m of ['editTickets', 'listEvents', 'unclassified', 'ownerOnly']) {
      expect(allowed(OrganizerController, m, owner)).toBe(true);
    }
  });

  it('lets staff use their modules and BaseAccess reads', () => {
    expect(allowed(OrganizerController, 'editTickets', staff(['TICKETING']))).toBe(true);
    expect(allowed(OrganizerController, 'listEvents', staff([]))).toBe(true);
  });

  it('refuses staff without the module, naming it by label', () => {
    expect(() => allowed(OrganizerController, 'editTickets', staff(['CHECK_IN']))).toThrow(
      'Tickets and pricing',
    );
  });

  it('fails closed: staff are refused on a handler with neither decorator', () => {
    expect(() => allowed(OrganizerController, 'unclassified', staff(['TICKETING']))).toThrow(
      ForbiddenException,
    );
  });

  it('refuses staff on an owner-only handler', () => {
    expect(() => allowed(OrganizerController, 'ownerOnly', staff(['TEAM']))).toThrow(
      ForbiddenException,
    );
  });

  it('counts an ownership elsewhere for nothing in the active organizer', () => {
    // Owns A, door staff at B, working in B: staff rules apply.
    const mixed = user(
      [membership('ORGANIZER_OWNER', 'A'), membership('ORGANIZER_STAFF', 'B', ['CHECK_IN'])],
      'B',
    );
    expect(() => allowed(OrganizerController, 'ownerOnly', mixed)).toThrow(ForbiddenException);
    expect(() => allowed(OrganizerController, 'editTickets', mixed)).toThrow(ForbiddenException);
  });

  it('lets super admins and platform admins through organizer handlers', () => {
    expect(
      allowed(OrganizerController, 'ownerOnly', user([membership('SUPER_ADMIN', null)], null)),
    ).toBe(true);
    expect(
      allowed(AdminController, 'dashboard', user([membership('PLATFORM_ADMIN', null)], null)),
    ).toBe(true);
  });

  it('refuses attendees on admin and organizer handlers without naming roles', () => {
    const attendee = user([membership('ATTENDEE', null)], null);
    expect(() => allowed(AdminController, 'dashboard', attendee)).toThrow(
      "Your account doesn't have permission to do this.",
    );
    expect(() => allowed(OrganizerController, 'listEvents', attendee)).toThrow(ForbiddenException);
  });

  it('allows any signed-in user where there is no @Roles', () => {
    expect(allowed(OpenController, 'me', user([membership('ATTENDEE', null)], null))).toBe(true);
  });
});

describe('CsrfGuard', () => {
  const config = {
    get: (key: string) =>
      ({
        CORS_ORIGINS: ['http://localhost:3000'],
        CORS_WILDCARD_DOMAINS: ['latike.com'],
        NODE_ENV: 'production',
      })[key],
  } as unknown as ConfigService<never, true>;
  const guard = new CsrfGuard(reflector, config);
  const check = (
    method: string,
    headers: Record<string, string>,
    authVia?: string,
    handler = 'me',
  ) => guard.canActivate(ctx(OpenController, handler, { method, path: '/x', headers, authVia }));

  it('ignores reads', () => {
    expect(check('GET', { origin: 'https://evil.example' })).toBe(true);
  });

  it('allows listed origins, https subdomains and a matching Referer', () => {
    expect(check('POST', { origin: 'http://localhost:3000' }, 'cookie')).toBe(true);
    expect(check('POST', { origin: 'https://app.latike.com' }, 'cookie')).toBe(true);
    expect(check('POST', { referer: 'https://portal.latike.com/organizer' }, 'cookie')).toBe(true);
  });

  it('refuses other origins, plain http subdomains in production, and "null"', () => {
    expect(() => check('POST', { origin: 'https://evil.example' }, 'cookie')).toThrow(
      ForbiddenException,
    );
    expect(() => check('POST', { origin: 'http://app.latike.com' }, 'cookie')).toThrow(
      ForbiddenException,
    );
    expect(() => check('DELETE', { origin: 'null' }, 'cookie')).toThrow(ForbiddenException);
  });

  it('refuses a foreign origin on public routes too (no login CSRF)', () => {
    expect(() => check('POST', { origin: 'https://evil.example' }, undefined, 'login')).toThrow(
      ForbiddenException,
    );
  });

  it('without an origin: allows Bearer and public routes, refuses cookies', () => {
    expect(check('POST', {}, 'bearer')).toBe(true);
    expect(check('POST', {}, undefined, 'login')).toBe(true);
    expect(() => check('POST', {}, 'cookie')).toThrow(ForbiddenException);
  });
});
