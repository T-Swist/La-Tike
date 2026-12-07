import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ORGANIZER_MODULE_LABELS,
  PlatformRole,
  type OrganizerModule,
  type TeamInviteInput,
} from '@latike/types';
import { AuditService } from '../audit/audit.service';
import { ActivationService } from '../auth/services/activation.service';
import type { UserContext } from '../common/interfaces/user-context';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

const MEMBER_SELECT = {
  id: true,
  role: true,
  modules: true,
  title: true,
  isActive: true,
  assignedAt: true,
  user: { select: { id: true, firstName: true, lastName: true, email: true, passwordHash: true } },
} as const;

/** Organizer team members (owners and staff). Needs the TEAM module or ownership. */
@Injectable()
export class TeamService {
  private readonly portalUrl: string;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ActivationService) private readonly activation: ActivationService,
    @Inject(ConfigService) config: ConfigService<Env, true>,
  ) {
    this.portalUrl = config.get('PORTAL_URL', { infer: true });
  }

  async list(organizerId: string) {
    const members = await this.prisma.membership.findMany({
      where: {
        organizerId,
        role: { in: [PlatformRole.ORGANIZER_OWNER, PlatformRole.ORGANIZER_STAFF] },
      },
      orderBy: [{ isActive: 'desc' }, { assignedAt: 'asc' }],
      select: MEMBER_SELECT,
    });
    // Whether they have set a password yet; never the hash itself.
    return members.map(({ user: { passwordHash, ...user }, ...m }) => ({
      ...m,
      user: { ...user, activated: passwordHash !== null },
    }));
  }

  /**
   * Adds someone to the team as staff. A new person (or one who never set a
   * password) gets an activation link, returned for the inviter to pass on
   * until email delivery exists.
   */
  async invite(actor: UserContext, organizerId: string, input: TeamInviteInput) {
    this.assertCanGrant(actor, organizerId, input.modules);
    const data = { modules: input.modules, title: input.title, isActive: true };

    let user = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (user) {
      const existing = await this.prisma.membership.findFirst({
        where: {
          userId: user.id,
          organizerId,
          role: { in: [PlatformRole.ORGANIZER_OWNER, PlatformRole.ORGANIZER_STAFF] },
        },
      });
      if (existing?.isActive) throw new ConflictException('This person is already on your team.');
      if (existing) {
        await this.prisma.membership.update({ where: { id: existing.id }, data });
      } else {
        await this.prisma.membership.create({
          data: { ...data, userId: user.id, organizerId, role: PlatformRole.ORGANIZER_STAFF },
        });
      }
    } else {
      user = await this.prisma.user.create({
        data: {
          email: input.email,
          firstName: input.firstName,
          lastName: input.lastName,
          memberships: { create: { ...data, organizerId, role: PlatformRole.ORGANIZER_STAFF } },
        },
      });
    }

    await this.audit.log({
      userId: actor.userId,
      actorLabel: actor.email,
      action: 'MEMBERSHIP_GRANTED',
      entityType: 'User',
      entityId: user.id,
      changes: { organizerId, role: PlatformRole.ORGANIZER_STAFF, modules: input.modules },
    });
    const activationUrl = user.passwordHash
      ? null
      : `${this.portalUrl}/activate?token=${await this.activation.issue(user.id)}`;
    return { userId: user.id, activationUrl };
  }

  async update(
    actor: UserContext,
    organizerId: string,
    membershipId: string,
    input: { title?: string | null; modules?: OrganizerModule[] },
  ) {
    const member = await this.staffMember(actor, organizerId, membershipId);
    if (input.modules) this.assertCanGrant(actor, organizerId, input.modules);
    await this.prisma.membership.update({ where: { id: member.id }, data: input });
    await this.audit.log({
      userId: actor.userId,
      actorLabel: actor.email,
      action: 'MEMBERSHIP_CHANGED',
      entityType: 'User',
      entityId: member.userId,
      changes: { organizerId, from: { modules: member.modules, title: member.title }, to: input },
    });
  }

  /** Removal takes effect on their next request: the guard reloads memberships every time. */
  async deactivate(actor: UserContext, organizerId: string, membershipId: string) {
    const member = await this.staffMember(actor, organizerId, membershipId);
    await this.prisma.membership.update({ where: { id: member.id }, data: { isActive: false } });
    await this.audit.log({
      userId: actor.userId,
      actorLabel: actor.email,
      action: 'MEMBERSHIP_REVOKED',
      entityType: 'User',
      entityId: member.userId,
      changes: { organizerId, role: member.role },
    });
  }

  /** Only staff rows can be changed here (owners can't be edited or removed), and never your own. */
  private async staffMember(actor: UserContext, organizerId: string, membershipId: string) {
    const member = await this.prisma.membership.findFirst({
      where: { id: membershipId, organizerId, role: PlatformRole.ORGANIZER_STAFF },
    });
    if (!member) throw new NotFoundException('This team member no longer exists.');
    if (member.userId === actor.userId) {
      throw new ForbiddenException("You can't change your own access. Ask the organizer's owner.");
    }
    return member;
  }

  /** Staff with the TEAM module may hand out only modules they hold themselves; owners and admins any. */
  private assertCanGrant(
    actor: UserContext,
    organizerId: string,
    modules: readonly OrganizerModule[],
  ) {
    const mine = actor.memberships.find((m) => m.organizerId === organizerId);
    if (!mine || mine.role !== PlatformRole.ORGANIZER_STAFF) return;
    const missing = modules.filter((m) => !mine.modules.includes(m));
    if (missing.length > 0) {
      throw new ForbiddenException(
        `You can only give access you have yourself. You don't have: ${missing.map((m) => ORGANIZER_MODULE_LABELS[m]).join(', ')}.`,
      );
    }
  }
}
