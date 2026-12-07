import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { EventStatus, Prisma } from '@prisma/client';
import type {
  EventCreateInput,
  EventUpdateInput,
  FieldError,
  SessionInput,
  TicketTypeInput,
} from '@latike/types';
import { AuditService } from '../audit/audit.service';
import type { UserContext } from '../common/interfaces/user-context';
import { makeSlug } from '../common/utils/slug';
import { PrismaService } from '../prisma/prisma.service';

const DETAIL = {
  category: { select: { id: true, slug: true, name: true } },
  venue: true,
  sessions: { orderBy: { startsAt: 'asc' } },
  ticketTypes: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
  organizer: { select: { id: true, slug: true, name: true, isTrusted: true, status: true } },
} satisfies Prisma.EventInclude;

/** Statuses whose details, dates and tickets organizers may still change. */
const EDITABLE: readonly EventStatus[] = ['DRAFT', 'PUBLISHED', 'SALES_CLOSED'];

function notEditable(status: EventStatus): ConflictException {
  if (status === 'PENDING_REVIEW') {
    return new ConflictException(
      'This event is waiting for review. Withdraw it from review to make changes.',
    );
  }
  return new ConflictException(
    `This event is ${status.toLowerCase().replace('_', ' ')} and can no longer be changed.`,
  );
}

const toDate = (iso: string | null | undefined) =>
  iso ? new Date(iso) : iso === null ? null : undefined;

/**
 * Events, their dates (sessions) and ticket types. Organizer methods take the
 * session's organizerId and look rows up through it, so another organizer's
 * ids are "not found". Admin methods review the queue.
 */
@Injectable()
export class EventsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------- organizer

  list(organizerId: string) {
    return this.prisma.event.findMany({
      where: { organizerId },
      orderBy: { createdAt: 'desc' },
      include: {
        category: { select: { slug: true, name: true } },
        venue: { select: { name: true, city: true } },
        sessions: { orderBy: { startsAt: 'asc' }, take: 1, select: { startsAt: true } },
        _count: { select: { sessions: true, ticketTypes: true } },
      },
    });
  }

  async get(organizerId: string, id: string) {
    const event = await this.prisma.event.findFirst({
      where: { id, organizerId },
      include: DETAIL,
    });
    if (!event) throw new NotFoundException('This event no longer exists.');
    return event;
  }

  async create(user: UserContext, organizerId: string, input: EventCreateInput) {
    await this.checkReferences(organizerId, input);
    const event = await this.prisma.event.create({
      data: { ...input, slug: makeSlug(input.title), organizerId, createdById: user.userId },
    });
    return this.get(organizerId, event.id);
  }

  async update(organizerId: string, id: string, input: EventUpdateInput) {
    const event = await this.editable(organizerId, id);
    if (input.currency && input.currency !== event.currency && event.status !== 'DRAFT') {
      throw new ConflictException('The currency can only be changed while the event is a draft.');
    }
    await this.checkReferences(organizerId, input);
    await this.prisma.event.update({ where: { id }, data: input });
    return this.get(organizerId, id);
  }

  /** Trusted organizers publish straight away; everyone else goes to the admin review queue. */
  async submit(user: UserContext, organizerId: string, id: string) {
    const event = await this.get(organizerId, id);
    if (event.status !== 'DRAFT')
      throw new ConflictException('Only a draft can be sent for review.');

    const errors: FieldError[] = [];
    if (!event.isOnline && !event.venueId)
      errors.push({ field: 'venueId', message: 'Choose a venue, or mark the event as online.' });
    if (!event.sessions.some((s) => s.endsAt > new Date()))
      errors.push({ field: 'sessions', message: 'Add at least one date that hasn’t passed.' });
    if (event.ticketTypes.length === 0)
      errors.push({
        field: 'ticketTypes',
        message: 'Add at least one ticket type (it can be free).',
      });
    if (errors.length > 0) {
      throw new BadRequestException({ message: 'This event isn’t ready to publish yet.', errors });
    }

    const publish = event.organizer.isTrusted;
    const now = new Date();
    await this.prisma.event.update({
      where: { id },
      data: publish
        ? { status: 'PUBLISHED', submittedAt: now, publishedAt: now, reviewNote: null }
        : { status: 'PENDING_REVIEW', submittedAt: now, reviewNote: null },
    });
    await this.log(user, publish ? 'EVENT_PUBLISHED' : 'EVENT_SUBMITTED', id, {
      trustedOrganizer: publish,
    });
    return this.get(organizerId, id);
  }

  async withdraw(organizerId: string, id: string) {
    const event = await this.get(organizerId, id);
    if (event.status !== 'PENDING_REVIEW')
      throw new ConflictException('This event isn’t waiting for review.');
    await this.prisma.event.update({ where: { id }, data: { status: 'DRAFT' } });
    return this.get(organizerId, id);
  }

  async cancel(user: UserContext, organizerId: string, id: string, reason: string) {
    const event = await this.get(organizerId, id);
    if (!['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'SALES_CLOSED'].includes(event.status)) {
      throw new ConflictException('This event can’t be cancelled any more.');
    }
    await this.prisma.event.update({
      where: { id },
      data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason },
    });
    await this.log(user, 'EVENT_CANCELLED', id, { reason, from: event.status });
    return this.get(organizerId, id);
  }

  async archive(user: UserContext, organizerId: string, id: string) {
    const event = await this.get(organizerId, id);
    if (event.status !== 'ENDED' && event.status !== 'CANCELLED') {
      throw new ConflictException('Only ended or cancelled events can be archived.');
    }
    await this.prisma.event.update({ where: { id }, data: { status: 'ARCHIVED' } });
    await this.log(user, 'EVENT_ARCHIVED', id, { from: event.status });
    return this.get(organizerId, id);
  }

  async addSessions(organizerId: string, eventId: string, sessions: SessionInput[]) {
    await this.editable(organizerId, eventId);
    await this.prisma.eventSession.createMany({
      data: sessions.map((s) => ({
        eventId,
        startsAt: new Date(s.startsAt),
        endsAt: new Date(s.endsAt),
        label: s.label,
      })),
    });
    return this.get(organizerId, eventId);
  }

  async updateSession(
    organizerId: string,
    eventId: string,
    sessionId: string,
    input: Partial<SessionInput>,
  ) {
    await this.editable(organizerId, eventId);
    const session = await this.prisma.eventSession.findFirst({ where: { id: sessionId, eventId } });
    if (!session) throw new NotFoundException('This date no longer exists.');
    const startsAt = toDate(input.startsAt) ?? session.startsAt;
    const endsAt = toDate(input.endsAt) ?? session.endsAt;
    if (endsAt <= startsAt) {
      const message = 'The end must be after the start.';
      throw new BadRequestException({ message, errors: [{ field: 'endsAt', message }] });
    }
    await this.prisma.eventSession.update({
      where: { id: sessionId },
      data: { startsAt, endsAt, label: input.label },
    });
    return this.get(organizerId, eventId);
  }

  async removeSession(organizerId: string, eventId: string, sessionId: string) {
    await this.editable(organizerId, eventId);
    const session = await this.prisma.eventSession.findFirst({
      where: { id: sessionId, eventId },
      include: { _count: { select: { ticketTypes: true } } },
    });
    if (!session) throw new NotFoundException('This date no longer exists.');
    if (session._count.ticketTypes > 0) {
      throw new ConflictException(
        'Some ticket types are only for this date. Remove or move them first.',
      );
    }
    await this.prisma.eventSession.delete({ where: { id: sessionId } });
    return this.get(organizerId, eventId);
  }

  async addTicketTypes(organizerId: string, eventId: string, ticketTypes: TicketTypeInput[]) {
    const event = await this.editable(organizerId, eventId);
    this.checkSessions(event.sessions, ticketTypes);
    const start = event.ticketTypes.length;
    await this.prisma.ticketType.createMany({
      data: ticketTypes.map((t, i) => ({
        ...t,
        eventId,
        salesStartAt: toDate(t.salesStartAt),
        salesEndAt: toDate(t.salesEndAt),
        sortOrder: start + i,
      })),
    });
    return this.get(organizerId, eventId);
  }

  async updateTicketType(
    organizerId: string,
    eventId: string,
    ticketTypeId: string,
    input: Partial<TicketTypeInput>,
  ) {
    const event = await this.editable(organizerId, eventId);
    const current = event.ticketTypes.find((t) => t.id === ticketTypeId);
    if (!current) throw new NotFoundException('This ticket type no longer exists.');
    if (input.sessionId !== undefined)
      this.checkSessions(event.sessions, [{ sessionId: input.sessionId }]);
    const next = { ...current, ...input };
    if (next.maxPerOrder < next.minPerOrder) {
      const message = 'The most per order must be at least the fewest per order.';
      throw new BadRequestException({ message, errors: [{ field: 'maxPerOrder', message }] });
    }
    await this.prisma.ticketType.update({
      where: { id: ticketTypeId },
      data: {
        ...input,
        salesStartAt: toDate(input.salesStartAt),
        salesEndAt: toDate(input.salesEndAt),
      },
    });
    return this.get(organizerId, eventId);
  }

  async removeTicketType(organizerId: string, eventId: string, ticketTypeId: string) {
    const event = await this.editable(organizerId, eventId);
    if (!event.ticketTypes.some((t) => t.id === ticketTypeId)) {
      throw new NotFoundException('This ticket type no longer exists.');
    }
    await this.prisma.ticketType.delete({ where: { id: ticketTypeId } });
    return this.get(organizerId, eventId);
  }

  // ----------------------------------------------------------------- admin

  async adminList(status: EventStatus, page: number, limit: number) {
    const where = { status };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.event.findMany({
        where,
        orderBy: { submittedAt: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          organizer: { select: { id: true, name: true, isTrusted: true } },
          category: { select: { name: true } },
          sessions: { orderBy: { startsAt: 'asc' }, take: 1, select: { startsAt: true } },
        },
      }),
      this.prisma.event.count({ where }),
    ]);
    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async adminGet(id: string) {
    const event = await this.prisma.event.findUnique({ where: { id }, include: DETAIL });
    if (!event) throw new NotFoundException('This event no longer exists.');
    return event;
  }

  async approve(admin: UserContext, id: string, note: string | null) {
    const event = await this.adminGet(id);
    if (event.status !== 'PENDING_REVIEW')
      throw new ConflictException('This event isn’t waiting for review.');
    const now = new Date();
    await this.prisma.event.update({
      where: { id },
      data: {
        status: 'PUBLISHED',
        publishedAt: now,
        reviewedById: admin.userId,
        reviewedAt: now,
        reviewNote: note,
      },
    });
    await this.log(admin, 'EVENT_PUBLISHED', id, { reviewed: true });
    return this.adminGet(id);
  }

  /** Back to draft with the reason, so the organizer can fix it and submit again. */
  async reject(admin: UserContext, id: string, note: string) {
    const event = await this.adminGet(id);
    if (event.status !== 'PENDING_REVIEW')
      throw new ConflictException('This event isn’t waiting for review.');
    await this.prisma.event.update({
      where: { id },
      data: {
        status: 'DRAFT',
        reviewedById: admin.userId,
        reviewedAt: new Date(),
        reviewNote: note,
      },
    });
    await this.log(admin, 'EVENT_REJECTED', id, { note });
    return this.adminGet(id);
  }

  // --------------------------------------------------------------- helpers

  private async editable(organizerId: string, id: string) {
    const event = await this.get(organizerId, id);
    if (!EDITABLE.includes(event.status)) throw notEditable(event.status);
    return event;
  }

  /** The category must exist and the venue must be this organizer's. */
  private async checkReferences(
    organizerId: string,
    input: { categoryId?: string; venueId?: string | null },
  ) {
    const errors: FieldError[] = [];
    if (
      input.categoryId &&
      !(await this.prisma.category.findUnique({ where: { id: input.categoryId } }))
    ) {
      errors.push({ field: 'categoryId', message: 'Choose a category from the list.' });
    }
    if (
      input.venueId &&
      !(await this.prisma.venue.findFirst({ where: { id: input.venueId, organizerId } }))
    ) {
      errors.push({ field: 'venueId', message: 'Choose one of your venues.' });
    }
    if (errors.length > 0) throw new BadRequestException({ message: errors[0]!.message, errors });
  }

  private checkSessions(
    sessions: Array<{ id: string }>,
    ticketTypes: Array<{ sessionId?: string | null }>,
  ) {
    const ids = new Set(sessions.map((s) => s.id));
    if (ticketTypes.some((t) => t.sessionId && !ids.has(t.sessionId))) {
      const message = 'Choose one of this event’s dates, or "All dates".';
      throw new BadRequestException({ message, errors: [{ field: 'sessionId', message }] });
    }
  }

  private log(
    user: UserContext,
    action:
      | 'EVENT_SUBMITTED'
      | 'EVENT_PUBLISHED'
      | 'EVENT_REJECTED'
      | 'EVENT_CANCELLED'
      | 'EVENT_ARCHIVED',
    id: string,
    metadata: Prisma.InputJsonValue,
  ) {
    return this.audit.log({
      userId: user.userId,
      actorLabel: user.email,
      action,
      entityType: 'Event',
      entityId: id,
      metadata,
    });
  }
}
