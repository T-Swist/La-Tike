import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type OrganizerStatus } from '@prisma/client';
import {
  PlatformRole,
  type OrganizerApplicationInput,
  type OrganizerProfileInput,
} from '@latike/types';
import { normalizePhone } from '@latike/utils';
import { AuditService } from '../audit/audit.service';
import { ActivationService } from '../auth/services/activation.service';
import type { UserContext } from '../common/interfaces/user-context';
import { makeSlug } from '../common/utils/slug';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

const PENDING_EXISTS =
  'You already have an application waiting for review. We’ll let you know when it’s checked.';

const ADMIN_DETAIL = {
  createdBy: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
  _count: { select: { events: true, memberships: true } },
} satisfies Prisma.OrganizerInclude;

function phoneOrThrow(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const phone = normalizePhone(raw);
  if (!phone) {
    const message = 'Enter a valid phone number, like 0770 123 456.';
    throw new BadRequestException({ message, errors: [{ field: 'contactPhone', message }] });
  }
  return phone;
}

function wrongStatus(action: string, status: OrganizerStatus): ConflictException {
  return new ConflictException(
    `This organizer can't be ${action} while it is ${status.toLowerCase()}.`,
  );
}

/** Applications, admin review and the organizer's own profile. */
@Injectable()
export class OrganizersService {
  private readonly portalUrl: string;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ActivationService) private readonly activation: ActivationService,
    @Inject(ConfigService) config: ConfigService<Env, true>,
  ) {
    this.portalUrl = config.get('PORTAL_URL', { infer: true });
  }

  async apply(user: UserContext, input: OrganizerApplicationInput) {
    const pending = await this.prisma.organizer.count({
      where: { createdById: user.userId, status: 'PENDING' },
    });
    if (pending > 0) throw new ConflictException(PENDING_EXISTS);
    try {
      const organizer = await this.prisma.organizer.create({
        data: {
          slug: makeSlug(input.name),
          name: input.name,
          description: input.description,
          contactPhone: phoneOrThrow(input.contactPhone)!,
          contactEmail: input.contactEmail,
          city: input.city,
          createdById: user.userId,
        },
      });
      await this.audit.log({
        userId: user.userId,
        actorLabel: user.email ?? user.phone,
        action: 'ORGANIZER_APPLIED',
        entityType: 'Organizer',
        entityId: organizer.id,
      });
      return organizer;
    } catch (error) {
      // The partial unique index catches two applications sent at once.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(PENDING_EXISTS);
      }
      throw error;
    }
  }

  mine(user: UserContext) {
    return this.prisma.organizer.findMany({
      where: { createdById: user.userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        slug: true,
        name: true,
        status: true,
        reviewNote: true,
        createdAt: true,
        reviewedAt: true,
      },
    });
  }

  async list(status: OrganizerStatus | undefined, page: number, limit: number) {
    const where = status ? { status } : {};
    const [items, total] = await this.prisma.$transaction([
      this.prisma.organizer.findMany({
        where,
        orderBy: { createdAt: status === 'PENDING' ? 'asc' : 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: ADMIN_DETAIL,
      }),
      this.prisma.organizer.count({ where }),
    ]);
    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async get(id: string) {
    const organizer = await this.prisma.organizer.findUnique({
      where: { id },
      include: ADMIN_DETAIL,
    });
    if (!organizer) throw new NotFoundException('This organizer no longer exists.');
    return organizer;
  }

  /**
   * Approves an application (or reinstates a suspended organizer) and makes
   * the applicant its owner. Staff sign in with email and password (D4): an
   * applicant without them gets an activation link, returned here for the
   * admin to pass on until email delivery exists.
   */
  async approve(admin: UserContext, id: string, note: string | null) {
    const organizer = await this.get(id);
    if (organizer.status !== 'PENDING' && organizer.status !== 'SUSPENDED')
      throw wrongStatus('approved', organizer.status);

    const applicant = await this.prisma.user.findUniqueOrThrow({
      where: { id: organizer.createdById },
    });
    if (!applicant.email) {
      const taken = await this.prisma.user.findUnique({ where: { email: organizer.contactEmail } });
      if (taken) {
        throw new ConflictException(
          'The applicant signs in by phone, and the contact email on the application belongs to another account. Ask them to apply with their own email.',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.organizer.update({
        where: { id },
        data: {
          status: 'APPROVED',
          reviewedById: admin.userId,
          reviewedAt: new Date(),
          reviewNote: note,
        },
      });
      if (!applicant.email) {
        await tx.user.update({
          where: { id: applicant.id },
          data: { email: organizer.contactEmail },
        });
      }
      const existing = await tx.membership.findFirst({
        where: { userId: applicant.id, organizerId: id, role: PlatformRole.ORGANIZER_OWNER },
      });
      if (existing) {
        await tx.membership.update({ where: { id: existing.id }, data: { isActive: true } });
      } else {
        await tx.membership.create({
          data: { userId: applicant.id, organizerId: id, role: PlatformRole.ORGANIZER_OWNER },
        });
      }
    });
    await this.audit.log({
      userId: admin.userId,
      actorLabel: admin.email,
      action: 'ORGANIZER_APPROVED',
      entityType: 'Organizer',
      entityId: id,
      changes: { from: organizer.status, to: 'APPROVED' },
    });

    const needsPassword = !applicant.passwordHash;
    const activationUrl = needsPassword
      ? `${this.portalUrl}/activate?token=${await this.activation.issue(applicant.id)}`
      : null;
    return { organizer: await this.get(id), activationUrl };
  }

  async reject(admin: UserContext, id: string, note: string) {
    const organizer = await this.get(id);
    if (organizer.status !== 'PENDING') throw wrongStatus('rejected', organizer.status);
    await this.prisma.organizer.update({
      where: { id },
      data: {
        status: 'REJECTED',
        reviewedById: admin.userId,
        reviewedAt: new Date(),
        reviewNote: note,
      },
    });
    await this.audit.log({
      userId: admin.userId,
      actorLabel: admin.email,
      action: 'ORGANIZER_REJECTED',
      entityType: 'Organizer',
      entityId: id,
      metadata: { note },
    });
    return this.get(id);
  }

  /** Its team loses access on their next request, and its events leave the public site. */
  async suspend(admin: UserContext, id: string, note: string) {
    const organizer = await this.get(id);
    if (organizer.status !== 'APPROVED') throw wrongStatus('suspended', organizer.status);
    await this.prisma.organizer.update({
      where: { id },
      data: {
        status: 'SUSPENDED',
        reviewedById: admin.userId,
        reviewedAt: new Date(),
        reviewNote: note,
      },
    });
    await this.audit.log({
      userId: admin.userId,
      actorLabel: admin.email,
      action: 'ORGANIZER_SUSPENDED',
      entityType: 'Organizer',
      entityId: id,
      metadata: { note },
    });
    return this.get(id);
  }

  async setTrusted(admin: UserContext, id: string, trusted: boolean) {
    const organizer = await this.get(id);
    if (organizer.status !== 'APPROVED')
      throw wrongStatus(trusted ? 'trusted' : 'changed', organizer.status);
    await this.prisma.organizer.update({ where: { id }, data: { isTrusted: trusted } });
    await this.audit.log({
      userId: admin.userId,
      actorLabel: admin.email,
      action: 'ORGANIZER_TRUST_CHANGED',
      entityType: 'Organizer',
      entityId: id,
      changes: { isTrusted: { from: organizer.isTrusted, to: trusted } },
    });
    return this.get(id);
  }

  profile(organizerId: string) {
    return this.prisma.organizer.findUniqueOrThrow({
      where: { id: organizerId },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        contactPhone: true,
        contactEmail: true,
        city: true,
        status: true,
        isTrusted: true,
      },
    });
  }

  async updateProfile(organizerId: string, input: OrganizerProfileInput) {
    await this.prisma.organizer.update({
      where: { id: organizerId },
      data: { ...input, contactPhone: phoneOrThrow(input.contactPhone) },
    });
    return this.profile(organizerId);
  }
}
