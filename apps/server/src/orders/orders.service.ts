import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { OrderStatus, Prisma } from '@prisma/client';
import type { OrderDetail, OrderSummary, PaginatedResponse } from '@latike/types';
import { PrismaService } from '../prisma/prisma.service';
import { TicketTokens } from './ticket-tokens';

const SUMMARY = {
  event: { select: { slug: true, title: true, timeZone: true } },
  session: { select: { startsAt: true, endsAt: true, label: true } },
  _count: { select: { tickets: true } },
} satisfies Prisma.OrderInclude;

const DETAIL = {
  ...SUMMARY,
  event: {
    select: {
      slug: true,
      title: true,
      timeZone: true,
      isOnline: true,
      venue: { select: { name: true, address: true, city: true, mapUrl: true } },
    },
  },
  items: { include: { ticketType: { select: { name: true } } } },
  tickets: { orderBy: { issuedAt: 'asc' }, include: { ticketType: { select: { name: true } } } },
} satisfies Prisma.OrderInclude;

type SummaryRow = Prisma.OrderGetPayload<{ include: typeof SUMMARY }>;
type DetailRow = Prisma.OrderGetPayload<{ include: typeof DETAIL }>;

const BUYER = {
  select: { id: true, firstName: true, lastName: true, phone: true, email: true },
} as const;

/** Reading orders: the buyer's own, and an organizer's (scoped to their events). */
@Injectable()
export class OrdersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TicketTokens) private readonly tokens: TicketTokens,
  ) {}

  async mine(userId: string): Promise<OrderSummary[]> {
    const orders = await this.prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: SUMMARY,
    });
    return orders.map((o) => this.summary(o));
  }

  async myOrder(userId: string, id: string): Promise<OrderDetail> {
    const order = await this.prisma.order.findFirst({ where: { id, userId }, include: DETAIL });
    if (!order) throw new NotFoundException('We couldn’t find that booking.');
    return this.detail(order);
  }

  async organizerOrders(
    organizerId: string,
    filters: { eventId?: string; status?: OrderStatus; q?: string; page: number; limit: number },
  ) {
    const q = filters.q?.trim();
    const where: Prisma.OrderWhereInput = {
      event: { organizerId },
      ...(filters.eventId ? { eventId: filters.eventId } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(q
        ? {
            OR: [
              { code: { contains: q.toUpperCase() } },
              { user: { firstName: { contains: q, mode: 'insensitive' } } },
              { user: { lastName: { contains: q, mode: 'insensitive' } } },
              { user: { phone: { contains: q.replace(/[^\d+]/g, '') || q } } },
              { user: { email: { contains: q.toLowerCase() } } },
            ],
          }
        : {}),
    };
    const [orders, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
        include: { ...SUMMARY, user: BUYER },
      }),
      this.prisma.order.count({ where }),
    ]);
    const result: PaginatedResponse<OrderSummary & { buyer: (typeof orders)[number]['user'] }> = {
      items: orders.map((o) => ({ ...this.summary(o), buyer: o.user })),
      meta: {
        page: filters.page,
        limit: filters.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / filters.limit)),
      },
    };
    return result;
  }

  async organizerOrder(organizerId: string, id: string) {
    const order = await this.prisma.order.findFirst({
      where: { id, event: { organizerId } },
      include: { ...DETAIL, user: BUYER, payments: { orderBy: { paidAt: 'asc' } } },
    });
    if (!order) throw new NotFoundException('We couldn’t find that order.');
    return {
      ...this.detail(order),
      buyer: order.user,
      paymentMismatch: order.paymentMismatch,
      needsRefund: order.needsRefund,
      payments: order.payments.map((p) => ({
        provider: p.provider,
        amountMinor: p.amountMinor,
        currency: p.currency,
        receiptNumber: p.receiptNumber,
        paidAt: p.paidAt.toISOString(),
      })),
    };
  }

  private summary(o: SummaryRow): OrderSummary {
    return {
      id: o.id,
      code: o.code,
      status: o.status,
      paymentState: o.paymentState,
      totalMinor: o.totalMinor,
      currency: o.currency,
      holdExpiresAt: o.holdExpiresAt?.toISOString() ?? null,
      createdAt: o.createdAt.toISOString(),
      event: { slug: o.event.slug, title: o.event.title, timeZone: o.event.timeZone },
      session: {
        startsAt: o.session.startsAt.toISOString(),
        endsAt: o.session.endsAt.toISOString(),
        label: o.session.label,
      },
      ticketCount: o._count.tickets,
    };
  }

  private detail(o: DetailRow): OrderDetail {
    return {
      ...this.summary(o),
      items: o.items.map((i) => ({
        ticketTypeName: i.ticketType.name,
        quantity: i.quantity,
        unitPriceMinor: i.unitPriceMinor,
      })),
      venue: o.event.venue,
      isOnline: o.event.isOnline,
      tickets:
        o.status === 'CONFIRMED'
          ? o.tickets.map((t) => ({
              id: t.id,
              code: t.code,
              holderName: t.holderName,
              status: t.status,
              ticketTypeName: t.ticketType.name,
              qrToken: this.tokens.sign(t.id, t.sessionId),
            }))
          : [],
    };
  }
}
