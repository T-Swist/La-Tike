import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import type { AuthedRequest } from '../../common/interfaces/user-context';
import { PrismaService } from '../../prisma/prisma.service';
import { SessionService } from '../services/session.service';
import { TokenService } from '../services/token.service';
import { cookieNames, parseAppContext } from '../sign-in-rules';

const SESSION_ENDED = 'Your session has ended. Please sign in again.';

/**
 * Global guard 1. Reads the access token from the app's cookie, else from
 * `Authorization: Bearer`, checks the session still exists (so logout is
 * immediate) and reloads the user with active memberships on every request.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const appContext = parseAppContext(req.headers['x-app-context']);
    const names = appContext ? cookieNames(appContext) : null;
    const cookieToken: unknown = names ? req.cookies?.[names.access] : undefined;
    const header = req.headers.authorization;
    const bearer = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;

    const token = typeof cookieToken === 'string' && cookieToken ? cookieToken : bearer;
    if (!token) throw new UnauthorizedException('Please sign in to continue.');
    req.authVia = token === bearer ? 'bearer' : 'cookie';

    const claims = await this.tokens.verify(token);
    if (!claims) throw new UnauthorizedException(SESSION_ENDED);
    const session = await this.sessions.get(claims.sid);
    if (!session || session.uid !== claims.sub) throw new UnauthorizedException(SESSION_ENDED);

    const user = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      include: { memberships: { where: { isActive: true }, orderBy: { assignedAt: 'desc' } } },
    });
    if (!user || !user.isActive) throw new UnauthorizedException(SESSION_ENDED);

    // The session's organizer counts only while the user is still a member there.
    const organizerId =
      session.organizerId && user.memberships.some((m) => m.organizerId === session.organizerId)
        ? session.organizerId
        : null;

    req.user = {
      userId: user.id,
      sid: claims.sid,
      email: user.email,
      phone: user.phone,
      firstName: user.firstName,
      lastName: user.lastName,
      role: session.role,
      organizerId,
      memberships: user.memberships.map((m) => ({
        role: m.role,
        organizerId: m.organizerId,
        modules: m.modules,
        title: m.title,
      })),
      appContext: session.ctx,
    };
    return true;
  }
}
