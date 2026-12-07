import {
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import {
  publicEventsQuerySchema,
  type PaginatedResponse,
  type CategoryOption,
  type PublicEventCard,
  type PublicEventDetail,
  type PublicEventsQuery,
  type AvailabilityRow,
  type PublicOrganizer,
} from '@latike/types';
import { Public } from '../common/decorators/public.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { remainingOnDate } from '../orders/availability';
import { PrismaService } from '../prisma/prisma.service';

/** What the public may see: published (or sales-closed) events of approved organizers. */
const VISIBLE = {
  status: { in: ['PUBLISHED', 'SALES_CLOSED'] },
  organizer: { status: 'APPROVED' },
} satisfies Prisma.EventWhereInput;

const CARD = {
  category: { select: { slug: true, name: true } },
  organizer: { select: { slug: true, name: true } },
  venue: { select: { name: true, address: true, city: true, mapUrl: true } },
  sessions: { orderBy: { startsAt: 'asc' } },
  ticketTypes: {
    where: { isHidden: false },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.EventInclude;

type CardEvent = Prisma.EventGetPayload<{ include: typeof CARD }>;

/** "50%_off" -> "50\%\_off", so a search is matched literally. */
const likeEscape = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

function toCard(event: CardEvent, now: Date): PublicEventCard {
  const upcoming = event.sessions.filter((s) => s.endsAt > now);
  const next = upcoming[0] ?? event.sessions[event.sessions.length - 1];
  const prices = event.ticketTypes.map((t) => t.priceMinor);
  return {
    slug: event.slug,
    title: event.title,
    summary: event.summary,
    category: event.category,
    organizer: event.organizer,
    venueName: event.venue?.name ?? null,
    city: event.venue?.city ?? null,
    isOnline: event.isOnline,
    nextSessionAt: (next?.startsAt ?? event.createdAt).toISOString(),
    currency: event.currency,
    minPriceMinor: prices.length > 0 ? Math.min(...prices) : null,
    maxPriceMinor: prices.length > 0 ? Math.max(...prices) : null,
  };
}

@Injectable()
export class PublicService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** With ids, which the organizer event form submits. */
  categories(): Promise<CategoryOption[]> {
    return this.prisma.category.findMany({
      orderBy: { sortOrder: 'asc' },
      select: { id: true, slug: true, name: true },
    });
  }

  /**
   * Upcoming public events, soonest first. One query finds the matching ids
   * ordered by each event's next date (so pagination is right); a second
   * loads their cards.
   */
  async events(query: PublicEventsQuery): Promise<PaginatedResponse<PublicEventCard>> {
    const now = new Date();
    const filters: Prisma.Sql[] = [Prisma.sql`s."endsAt" > ${now}`];
    if (query.from) filters.push(Prisma.sql`s."startsAt" >= ${new Date(query.from)}`);
    if (query.to) filters.push(Prisma.sql`s."startsAt" < ${new Date(query.to)}`);
    if (query.category) filters.push(Prisma.sql`c."slug" = ${query.category}`);
    if (query.city) filters.push(Prisma.sql`v."city" ILIKE ${likeEscape(query.city)}`);
    if (query.q) {
      const like = `%${likeEscape(query.q)}%`;
      filters.push(Prisma.sql`(e."title" ILIKE ${like} OR e."summary" ILIKE ${like})`);
    }
    if (query.free) {
      filters.push(
        Prisma.sql`EXISTS (SELECT 1 FROM "ticket_types" t WHERE t."eventId" = e."id" AND NOT t."isHidden" AND t."priceMinor" = 0)`,
      );
    }

    const rows = await this.prisma.$queryRaw<Array<{ id: string; total: bigint }>>`
      SELECT e."id", COUNT(*) OVER () AS total
      FROM "events" e
      JOIN "organizers" o ON o."id" = e."organizerId" AND o."status" = 'APPROVED'
      JOIN "categories" c ON c."id" = e."categoryId"
      LEFT JOIN "venues" v ON v."id" = e."venueId"
      JOIN "event_sessions" s ON s."eventId" = e."id"
      WHERE e."status" IN ('PUBLISHED', 'SALES_CLOSED') AND ${Prisma.join(filters, ' AND ')}
      GROUP BY e."id"
      ORDER BY MIN(s."startsAt") ASC, e."id"
      LIMIT ${query.limit} OFFSET ${(query.page - 1) * query.limit}`;

    const ids = rows.map((r) => r.id);
    const events = await this.prisma.event.findMany({ where: { id: { in: ids } }, include: CARD });
    const byId = new Map(events.map((e) => [e.id, e]));
    const total = Number(rows[0]?.total ?? 0);
    return {
      items: ids.flatMap((id) => (byId.has(id) ? [toCard(byId.get(id)!, now)] : [])),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async event(slug: string): Promise<PublicEventDetail> {
    const event = await this.prisma.event.findFirst({ where: { slug, ...VISIBLE }, include: CARD });
    if (!event)
      throw new NotFoundException(
        'We couldn’t find that event. It may have ended or been taken down.',
      );
    const now = new Date();
    return {
      ...toCard(event, now),
      description: event.description,
      allowPayAtDoor: event.allowPayAtDoor,
      timeZone: event.timeZone,
      venue: event.venue,
      sessions: event.sessions
        .filter((s) => s.endsAt > now)
        .map((s) => ({
          id: s.id,
          startsAt: s.startsAt.toISOString(),
          endsAt: s.endsAt.toISOString(),
          label: s.label,
        })),
      ticketTypes: event.ticketTypes.map((t) => ({
        id: t.id,
        name: t.name,
        description: t.description,
        priceMinor: t.priceMinor,
        sessionId: t.sessionId,
        salesStartAt: t.salesStartAt?.toISOString() ?? null,
        salesEndAt: t.salesEndAt?.toISOString() ?? null,
        minPerOrder: t.minPerOrder,
        maxPerOrder: t.maxPerOrder,
        requiresApproval: t.requiresApproval,
      })),
    };
  }

  /** Tickets left per listed ticket type and upcoming date: fetched live by the event page. */
  async availability(slug: string): Promise<AvailabilityRow[]> {
    const event = await this.prisma.event.findFirst({
      where: { slug, ...VISIBLE },
      include: {
        sessions: { where: { endsAt: { gt: new Date() } }, select: { id: true } },
        ticketTypes: { where: { isHidden: false }, select: { id: true, sessionId: true } },
      },
    });
    if (!event) throw new NotFoundException('We couldn’t find that event.');
    const rows: AvailabilityRow[] = [];
    for (const session of event.sessions) {
      const types = event.ticketTypes.filter((t) => !t.sessionId || t.sessionId === session.id);
      const remaining = await remainingOnDate(
        this.prisma,
        session.id,
        types.map((t) => t.id),
      );
      for (const t of types)
        rows.push({
          ticketTypeId: t.id,
          sessionId: session.id,
          remaining: remaining.get(t.id) ?? 0,
        });
    }
    return rows;
  }

  async organizer(slug: string): Promise<PublicOrganizer> {
    const organizer = await this.prisma.organizer.findFirst({
      where: { slug, status: 'APPROVED' },
      select: { id: true, slug: true, name: true, description: true, city: true },
    });
    if (!organizer) throw new NotFoundException('We couldn’t find that organizer.');
    const now = new Date();
    const events = await this.prisma.event.findMany({
      where: { ...VISIBLE, organizerId: organizer.id, sessions: { some: { endsAt: { gt: now } } } },
      include: CARD,
    });
    const { id: _id, ...rest } = organizer;
    return {
      ...rest,
      events: events
        .map((e) => toCard(e, now))
        .sort((a, b) => a.nextSessionAt.localeCompare(b.nextSessionAt)),
    };
  }
}

@ApiTags('Public')
@Public()
@Controller('public')
export class PublicController {
  constructor(@Inject(PublicService) private readonly publicService: PublicService) {}

  @Get('categories')
  categories() {
    return this.publicService.categories();
  }

  @Get('events')
  @ApiOperation({ summary: 'Upcoming events, soonest first, with filters' })
  events(@Query(new ZodValidationPipe(publicEventsQuerySchema)) query: PublicEventsQuery) {
    return this.publicService.events(query);
  }

  @Get('events/:slug/availability')
  availability(@Param('slug') slug: string) {
    return this.publicService.availability(slug);
  }

  @Get('events/:slug')
  event(@Param('slug') slug: string) {
    return this.publicService.event(slug);
  }

  @Get('organizers/:slug')
  organizer(@Param('slug') slug: string) {
    return this.publicService.organizer(slug);
  }
}

@Module({ controllers: [PublicController], providers: [PublicService] })
export class PublicModule {}
