import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import {
  ATTENDEE_CONTEXTS,
  ErrorCode,
  ORGANIZER_ROLES,
  PlatformRole,
  type AppContext,
  type AuthResult,
  type AuthUser,
  type LoginInput,
  type OtpVerifyInput,
  type RegisterInput,
} from '@latike/types';
import { normalizePhone } from '@latike/utils';
import { AuditService } from '../audit/audit.service';
import type { UserContext } from '../common/interfaces/user-context';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { OtpService } from './services/otp.service';
import { hashPassword, verifyPassword } from './services/password';
import { RateLimitService, tooManyRequests } from './services/rate-limit.service';
import { SessionService } from './services/session.service';
import { ACCESS_TOKEN_TTL_SECONDS, TokenService } from './services/token.service';
import { ACTIVE_MEMBERSHIPS, toAuthMembership, type UserWithMemberships } from './memberships';
import { cookieNames, sessionIdentity } from './sign-in-rules';

const WRONG_CREDENTIALS = 'Email or password is incorrect.';
const LOCK_SECONDS = 15 * 60;
const MAX_WRONG_PASSWORDS = 5;

/** Thrown where a sign-in comes through an app the account (or method) can't use. */
function wrongApp(message: string): ForbiddenException {
  return new ForbiddenException({ errorCode: ErrorCode.WRONG_APP, message });
}

function disabled(): ForbiddenException {
  return new ForbiddenException(
    'This account has been turned off. Contact La-Tike support for help.',
  );
}

function invalidPhone(): BadRequestException {
  return new BadRequestException({
    message: 'Enter a valid phone number, like 0770 123 456.',
    errors: [{ field: 'phone', message: 'Enter a valid phone number, like 0770 123 456.' }],
  });
}

export function toAuthUser(
  user: Omit<UserContext, 'sid' | 'appContext'> & { userId: string },
): AuthUser {
  return {
    id: user.userId,
    email: user.email,
    phone: user.phone,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    organizerId: user.organizerId,
    memberships: user.memberships,
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly isProduction: boolean;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(RateLimitService) private readonly rateLimit: RateLimitService,
    @Inject(OtpService) private readonly otp: OtpService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ConfigService) config: ConfigService<Env, true>,
  ) {
    this.isProduction = config.get('NODE_ENV', { infer: true }) === 'production';
  }

  async login(input: LoginInput, ctx: AppContext, ip: string, res: Response): Promise<AuthResult> {
    await this.rateLimit.enforce(
      `rl:login:ip:${ip}`,
      10,
      15 * 60,
      'Too many sign-in attempts from this network. Wait 15 minutes and try again.',
    );
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      include: ACTIVE_MEMBERSHIPS,
    });
    if (!user) {
      await verifyPassword(null, input.password);
      throw new UnauthorizedException(WRONG_CREDENTIALS);
    }

    const lockKey = `lock:user:${user.id}`;
    const failKey = `rl:login:fail:${user.id}`;
    if (await this.rateLimit.isLocked(lockKey)) {
      throw tooManyRequests('Too many wrong passwords. This account is locked for 15 minutes.');
    }
    if (!(await verifyPassword(user.passwordHash, input.password))) {
      const fails = await this.rateLimit.hit(failKey, MAX_WRONG_PASSWORDS, LOCK_SECONDS);
      if (fails.count >= MAX_WRONG_PASSWORDS) {
        await this.rateLimit.lock(lockKey, LOCK_SECONDS);
        await this.rateLimit.reset(failKey);
        this.logger.warn(
          `Locked user=${user.id} after ${MAX_WRONG_PASSWORDS} wrong passwords (ip=${ip})`,
        );
      }
      throw new UnauthorizedException(WRONG_CREDENTIALS);
    }
    await this.rateLimit.reset(failKey);
    if (!user.isActive) throw disabled();
    return this.startSession(user, ctx, res, 'password');
  }

  async register(
    input: RegisterInput,
    ctx: AppContext,
    ip: string,
    res: Response,
  ): Promise<AuthResult> {
    if (!ATTENDEE_CONTEXTS.includes(ctx)) {
      throw wrongApp(
        'Create your account on the La-Tike website or app. Team members are invited by their organizer.',
      );
    }
    await this.rateLimit.enforce(
      `rl:register:ip:${ip}`,
      10,
      60 * 60,
      'Too many accounts created from this network. Try again in an hour.',
    );
    const passwordHash = await hashPassword(input.password);
    let user: UserWithMemberships;
    try {
      user = await this.prisma.user.create({
        data: {
          email: input.email,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
          memberships: { create: { role: PlatformRole.ATTENDEE } },
        },
        include: ACTIVE_MEMBERSHIPS,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          message: 'An account with this email already exists. Sign in instead.',
          errors: [
            {
              field: 'email',
              message: 'An account with this email already exists. Sign in instead.',
            },
          ],
        });
      }
      throw error;
    }
    await this.audit.log({
      userId: user.id,
      actorLabel: user.email,
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: user.id,
      metadata: { via: 'email sign-up' },
    });
    return this.startSession(user, ctx, res, 'register');
  }

  async requestOtp(rawPhone: string, ctx: AppContext, ip: string): Promise<{ sent: true }> {
    if (!ATTENDEE_CONTEXTS.includes(ctx))
      throw wrongApp('Team members sign in with their email and password.');
    const phone = normalizePhone(rawPhone);
    if (!phone) throw invalidPhone();
    await this.otp.send(phone, ip);
    return { sent: true };
  }

  async verifyOtp(input: OtpVerifyInput, ctx: AppContext, res: Response): Promise<AuthResult> {
    if (!ATTENDEE_CONTEXTS.includes(ctx))
      throw wrongApp('Team members sign in with their email and password.');
    const phone = normalizePhone(input.phone);
    if (!phone) throw invalidPhone();

    let user = await this.prisma.user.findUnique({ where: { phone }, include: ACTIVE_MEMBERSHIPS });
    // A new number without a name: check the code but keep it, and ask for the name.
    const needsName = !user && !(input.firstName && input.lastName);
    const check = await this.otp.check(phone, input.code, !needsName);
    if (check === 'invalid') {
      throw new BadRequestException({
        errorCode: ErrorCode.OTP_INVALID,
        message: "That code isn't right. Check the text message and try again.",
      });
    }
    if (check !== 'ok') {
      throw new BadRequestException({
        errorCode: ErrorCode.OTP_EXPIRED,
        message:
          check === 'exhausted'
            ? 'Too many wrong codes. Request a new code.'
            : 'This code has expired. Request a new code.',
      });
    }
    if (needsName) {
      throw new BadRequestException({
        message: 'Tell us your name to create your account.',
        errors: [
          ...(input.firstName ? [] : [{ field: 'firstName', message: 'Enter your first name.' }]),
          ...(input.lastName ? [] : [{ field: 'lastName', message: 'Enter your last name.' }]),
        ],
      });
    }

    if (!user) {
      user = await this.createPhoneUser(phone, input.firstName!, input.lastName!);
    } else if (!user.phoneVerifiedAt) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { phoneVerifiedAt: new Date() },
      });
    }
    if (!user.isActive) throw disabled();
    return this.startSession(user, ctx, res, 'phone code');
  }

  /** Mobile and scanner pass the body tokens; web and portal pass their cookies. */
  async refresh(
    ctx: AppContext,
    sid: string | undefined,
    refreshToken: string | undefined,
    ip: string,
    res: Response,
  ): Promise<{ renewed: true; tokens?: AuthResult['tokens'] }> {
    await this.rateLimit.enforce(
      `rl:refresh:ip:${ip}`,
      20,
      60,
      'Too many requests. Wait a minute and try again.',
    );
    if (!sid || !refreshToken)
      throw new UnauthorizedException('Your session has ended. Please sign in again.');

    const outcome = await this.sessions.rotate(sid, refreshToken, ctx);
    if (outcome.status !== 'ok') {
      if (outcome.status === 'revoked') {
        this.logger.warn(
          `Refresh token reuse on session ${sid.slice(0, 8)}…; session ended (ip=${ip})`,
        );
      }
      this.clearCookies(res, ctx);
      throw new UnauthorizedException('Your session has ended. Please sign in again.');
    }
    const { session } = outcome;
    const user = await this.prisma.user.findUnique({
      where: { id: session.uid },
      select: { isActive: true },
    });
    if (!user?.isActive) {
      await this.sessions.delete(sid);
      this.clearCookies(res, ctx);
      throw new UnauthorizedException('Your session has ended. Please sign in again.');
    }

    const accessToken = await this.tokens.sign({ sub: session.uid, sid, role: session.role, ctx });
    if (cookieNames(ctx)) {
      this.setCookies(res, ctx, accessToken, sid, outcome.refreshToken);
      return { renewed: true };
    }
    return {
      renewed: true,
      tokens: { accessToken, refreshToken: outcome.refreshToken, sessionId: sid },
    };
  }

  async logout(user: UserContext, res: Response): Promise<{ signedOut: true }> {
    await this.sessions.delete(user.sid);
    this.clearCookies(res, user.appContext);
    return { signedOut: true };
  }

  async logoutAll(user: UserContext, res: Response): Promise<{ signedOut: true }> {
    await this.sessions.deleteAllForUser(user.userId);
    this.clearCookies(res, user.appContext);
    this.logger.log(`Signed out everywhere: user=${user.userId}`);
    return { signedOut: true };
  }

  /**
   * Moves the session to another organizer the user belongs to. The session
   * takes the role the user holds there; a fresh access token carries it.
   */
  async switchOrganizer(
    user: UserContext,
    organizerId: string,
    res: Response,
  ): Promise<{ user: AuthUser; accessToken?: string }> {
    const target = user.memberships.find(
      (m) => m.organizerId === organizerId && ORGANIZER_ROLES.includes(m.role),
    );
    if (!target) throw new ForbiddenException("You aren't on that organizer's team.");

    const identity = { role: target.role, organizerId };
    if (!(await this.sessions.setIdentity(user.sid, identity))) {
      throw new UnauthorizedException('Your session has ended. Please sign in again.');
    }
    const accessToken = await this.tokens.sign({
      sub: user.userId,
      sid: user.sid,
      ...identity,
      ctx: user.appContext,
    });
    const names = cookieNames(user.appContext);
    if (names) {
      res.cookie(names.access, accessToken, {
        ...this.cookieOptions(),
        maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
      });
    }
    this.logger.log(`Switched organizer: user=${user.userId} organizer=${organizerId}`);
    return { user: toAuthUser({ ...user, ...identity }), ...(names ? {} : { accessToken }) };
  }

  private async createPhoneUser(
    phone: string,
    firstName: string,
    lastName: string,
  ): Promise<UserWithMemberships> {
    try {
      const user = await this.prisma.user.create({
        data: {
          phone,
          firstName,
          lastName,
          phoneVerifiedAt: new Date(),
          memberships: { create: { role: PlatformRole.ATTENDEE } },
        },
        include: ACTIVE_MEMBERSHIPS,
      });
      await this.audit.log({
        userId: user.id,
        actorLabel: phone,
        action: 'USER_CREATED',
        entityType: 'User',
        entityId: user.id,
        metadata: { via: 'phone code' },
      });
      return user;
    } catch (error) {
      // Two verifications for the same new number at once: the other one created it.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.prisma.user.findUniqueOrThrow({
          where: { phone },
          include: ACTIVE_MEMBERSHIPS,
        });
      }
      throw error;
    }
  }

  /** Decides the session's role and organizer, refuses the wrong app, then issues tokens. */
  private async startSession(
    user: UserWithMemberships,
    ctx: AppContext,
    res: Response,
    method: string,
  ): Promise<AuthResult> {
    const identity = sessionIdentity(user.memberships, ctx);
    if (!identity) {
      this.logger.warn(`Wrong app: user=${user.id} context=${ctx}`);
      throw wrongApp(
        ctx === 'scanner'
          ? "This account can't use the scanner. Ask the organizer to add you to their team."
          : 'This account is for buying tickets. Sign in on the La-Tike website or app instead.',
      );
    }

    let memberships = user.memberships;
    if (
      identity.role === PlatformRole.ATTENDEE &&
      !memberships.some((m) => m.role === PlatformRole.ATTENDEE)
    ) {
      // Organizer staff and admins may also buy tickets; they get the attendee role on first use.
      await this.prisma.membership.createMany({
        data: [{ userId: user.id, role: PlatformRole.ATTENDEE }],
        skipDuplicates: true,
      });
      memberships = (
        await this.prisma.user.findUniqueOrThrow({
          where: { id: user.id },
          include: ACTIVE_MEMBERSHIPS,
        })
      ).memberships;
    }

    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const { sid, refreshToken } = await this.sessions.create(user.id, identity, ctx);
    const accessToken = await this.tokens.sign({ sub: user.id, sid, role: identity.role, ctx });
    this.logger.log(
      `Signed in: user=${user.id} role=${identity.role} context=${ctx} via=${method}`,
    );

    const authUser = toAuthUser({
      userId: user.id,
      email: user.email,
      phone: user.phone,
      firstName: user.firstName,
      lastName: user.lastName,
      role: identity.role,
      organizerId: identity.organizerId,
      memberships: memberships.map(toAuthMembership),
    });
    if (cookieNames(ctx)) {
      this.setCookies(res, ctx, accessToken, sid, refreshToken);
      return { user: authUser };
    }
    return { user: authUser, tokens: { accessToken, refreshToken, sessionId: sid } };
  }

  private cookieOptions() {
    // Lax is enough: the web and portal apps proxy /api, so these cookies are first-party.
    return { httpOnly: true, secure: this.isProduction, sameSite: 'lax' as const, path: '/' };
  }

  private setCookies(
    res: Response,
    ctx: AppContext,
    accessToken: string,
    sid: string,
    refreshToken: string,
  ) {
    const names = cookieNames(ctx);
    if (!names) return;
    const base = this.cookieOptions();
    const sessionMs = this.sessions.ttlSeconds * 1000;
    res.cookie(names.access, accessToken, { ...base, maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000 });
    res.cookie(names.sid, sid, { ...base, maxAge: sessionMs });
    res.cookie(names.refresh, refreshToken, { ...base, maxAge: sessionMs });
  }

  private clearCookies(res: Response, ctx: AppContext) {
    const names = cookieNames(ctx);
    if (!names) return;
    const base = this.cookieOptions();
    for (const name of [names.access, names.sid, names.refresh]) res.clearCookie(name, base);
  }
}
