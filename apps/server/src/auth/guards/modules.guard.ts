import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  hasOrganizerAccess,
  ORGANIZER_MODULE_LABELS,
  PlatformRole,
  type OrganizerModule,
} from '@latike/types';
import { BASE_ACCESS_KEY, MODULES_KEY } from '../../common/decorators/modules.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import type { AuthedRequest } from '../../common/interfaces/user-context';
import { effectiveMemberships } from '../sign-in-rules';

/** How a handler is classified for organizer staff: handler metadata first, then class; @Modules beats @BaseAccess. */
export function classify(
  reflector: Reflector,
  targets: ReadonlyArray<object>,
): { modules: OrganizerModule[] } | 'base' | 'unclassified' {
  for (const target of targets) {
    const modules = reflector.get<OrganizerModule[] | undefined>(MODULES_KEY, target as never);
    if (modules !== undefined) return modules.length > 0 ? { modules } : 'unclassified';
    if (reflector.get<boolean | undefined>(BASE_ACCESS_KEY, target as never)) return 'base';
  }
  return 'unclassified';
}

/**
 * Global guard 3. Limits organizer staff to the modules on their membership
 * in the session's organizer, using the same `hasOrganizerAccess` as the
 * portal sidebar. Runs only on handlers whose @Roles lists ORGANIZER_STAFF.
 * Fails closed: a handler with neither @Modules nor @BaseAccess refuses staff.
 */
@Injectable()
export class ModulesGuard implements CanActivate {
  private readonly logger = new Logger(ModulesGuard.name);

  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const roles = this.reflector.getAllAndOverride<PlatformRole[] | undefined>(ROLES_KEY, targets);
    if (!roles?.includes(PlatformRole.ORGANIZER_STAFF)) return true;

    const { user } = context.switchToHttp().getRequest<AuthedRequest>();
    const counted = effectiveMemberships(user.memberships, user.organizerId);
    // Admitted through another listed role (admin, owner here): RolesGuard's decision stands.
    if (counted.some((m) => m.role === PlatformRole.SUPER_ADMIN)) return true;
    if (counted.some((m) => m.role !== PlatformRole.ORGANIZER_STAFF && roles.includes(m.role)))
      return true;
    if (!counted.some((m) => m.role === PlatformRole.ORGANIZER_STAFF) || !user.organizerId)
      return true;

    const handler = `${context.getClass().name}.${context.getHandler().name}`;
    const rule = classify(this.reflector, targets);
    if (rule === 'base') return true;
    if (rule !== 'unclassified') {
      if (rule.modules.some((m) => hasOrganizerAccess(counted, m, user.organizerId!))) return true;
      this.logger.warn(
        `Refused user=${user.userId} on ${handler}: missing ${rule.modules.join(' or ')}`,
      );
      const labels = rule.modules.map((m) => ORGANIZER_MODULE_LABELS[m]).join(' or ');
      throw new ForbiddenException(
        `Your team role doesn't include ${labels}. Ask the organizer's owner to add it.`,
      );
    }
    this.logger.warn(`Refused user=${user.userId} on ${handler}: unclassified`);
    throw new ForbiddenException('Only the organizer owner can do this.');
  }
}
