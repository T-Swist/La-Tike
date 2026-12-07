import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PlatformRole } from '@latike/types';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import type { AuthedRequest } from '../../common/interfaces/user-context';
import { effectiveMemberships } from '../sign-in-rules';

/**
 * Global guard 2. `@Roles(...)`: the caller needs one of the roles in a
 * membership that counts for this session (platform-wide, or in the session's
 * organizer). SUPER_ADMIN always passes. No `@Roles` means any signed-in user.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger(RolesGuard.name);

  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<PlatformRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) return true;

    const { user } = context.switchToHttp().getRequest<AuthedRequest>();
    if (!user) throw new ForbiddenException();
    const held = effectiveMemberships(user.memberships, user.organizerId).map((m) => m.role);
    if (held.includes(PlatformRole.SUPER_ADMIN) || required.some((role) => held.includes(role)))
      return true;

    // Role names go to the log, never to the person.
    this.logger.warn(
      `Refused user=${user.userId} on ${context.getClass().name}.${context.getHandler().name}: holds [${held.join(',')}], needs one of [${required.join(',')}]`,
    );
    throw new ForbiddenException("Your account doesn't have permission to do this.");
  }
}
