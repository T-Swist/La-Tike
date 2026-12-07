import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { isAllowedOrigin, type OriginPolicy } from '../../common/http/origin';
import type { AuthedRequest } from '../../common/interfaces/user-context';
import type { Env } from '../../config/env';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function requestOrigin(req: AuthedRequest): string | null {
  if (typeof req.headers.origin === 'string') return req.headers.origin;
  const referer = req.headers.referer;
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return 'invalid';
  }
}

/**
 * Global guard 4. For POST/PUT/PATCH/DELETE:
 * - an Origin (or Referer) header must pass the same check as CORS;
 * - with no origin at all, the request may not be signed in by cookie. Native
 *   apps and the scanner send no Origin and authenticate with a Bearer token.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly logger = new Logger(CsrfGuard.name);
  private readonly policy: OriginPolicy;

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(ConfigService) config: ConfigService<Env, true>,
  ) {
    this.policy = {
      exact: config.get('CORS_ORIGINS', { infer: true }),
      wildcardDomains: config.get('CORS_WILDCARD_DOMAINS', { infer: true }),
      isProduction: config.get('NODE_ENV', { infer: true }) === 'production',
    };
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    if (!MUTATING.has(req.method.toUpperCase())) return true;

    const origin = requestOrigin(req);
    if (origin) {
      if (isAllowedOrigin(origin, this.policy)) return true;
      this.logger.warn(`Refused ${req.method} ${req.path}: origin ${origin}`);
      throw new ForbiddenException(
        "This request came from a site that isn't allowed to use La-Tike.",
      );
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic || req.authVia === 'bearer') return true;
    this.logger.warn(
      `Refused ${req.method} ${req.path}: cookie-authenticated request without an origin`,
    );
    throw new ForbiddenException(
      "This request couldn't be verified. Refresh the page and try again.",
    );
  }
}
