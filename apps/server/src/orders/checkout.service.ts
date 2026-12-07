import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Order, type OrderItem, type PaymentState } from '@prisma/client';
import {
  ErrorCode,
  MAX_TICKETS_PER_ORDER,
  type CheckoutInput,
  type OrderDetail,
  type PayResult,
  type RecordPaymentInput,
} from '@latike/types';
import { formatMoney, generateTicketCode } from '@latike/utils';
import { AuditService } from '../audit/audit.service';
import type { UserContext } from '../common/interfaces/user-context';
import { PrismaService } from '../prisma/prisma.service';
import {
  PAYMENT_PROVIDERS,
  type PaymentNotice,
  type PaymentProvider,
} from '../payments/payment-provider';
import { lockTicketTypes, remainingOnDate } from './availability';
import { OrderNotifier } from './order-notifier';
import { OrdersService } from './orders.service';
import { makeOrderCode } from './ticket-tokens';

/** How long tickets are held while the buyer pays, and after an organizer approves a paid booking. */
export const PAYMENT_HOLD_MS = 10 * 60_000;
export const APPROVAL_PAYMENT_HOLD_MS = 24 * 60 * 60_000;

type Tx = Prisma.TransactionClient;
type OrderWithItems = Order & { items: OrderItem[] };

const conflict = (errorCode: ErrorCode, message: string) =>
  new ConflictException({ errorCode, message });
const badRequest = (message: string, field?: string) =>
  new BadRequestException(field ? { message, errors: [{ field, message }] } : message);

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * Taking bookings (brief §1, §4.2, §4.3). Every change to an order's money or
 * stock happens here, in transactions that lock the rows they depend on.
 */
@Injectable()
export class CheckoutService {
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(OrderNotifier) private readonly notifier: OrderNotifier,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PAYMENT_PROVIDERS) private readonly providers: PaymentProvider[],
  ) {}

  /**
   * Books tickets for one date. The tickets chosen decide the flow: free →
   * confirmed now; needs approval → waits for the organizer; pay at the door
   * → confirmed, cash later; paid → held for 10 minutes while the buyer pays.
   * A retry with the same Idempotency-Key returns the same order.
   */
  async checkout(
    user: UserContext,
    input: CheckoutInput,
    idempotencyKey?: string,
  ): Promise<OrderDetail> {
    if (
      idempotencyKey !== undefined &&
      (idempotencyKey.length < 8 || idempotencyKey.length > 100)
    ) {
      throw badRequest('The Idempotency-Key header must be 8 to 100 characters.');
    }
    if (idempotencyKey) {
      const existing = await this.prisma.order.findUnique({
        where: { userId_idempotencyKey: { userId: user.userId, idempotencyKey } },
      });
      if (existing) return this.orders.myOrder(user.userId, existing.id);
    }

    const plan = await this.plan(input);
    const holderName = `${user.firstName} ${user.lastName}`.trim();

    for (let attempt = 0; ; attempt += 1) {
      try {
        const order = await this.prisma.$transaction(async (tx) => {
          await lockTicketTypes(
            tx,
            plan.items.map((i) => i.ticketType.id),
          );
          const remaining = await remainingOnDate(
            tx,
            plan.sessionId,
            plan.items.map((i) => i.ticketType.id),
          );
          for (const { ticketType, quantity } of plan.items) {
            const left = remaining.get(ticketType.id) ?? 0;
            if (quantity > left) {
              throw conflict(
                ErrorCode.SOLD_OUT,
                left === 0
                  ? `${ticketType.name} is sold out for this date.`
                  : `Only ${left} ${ticketType.name} ${left === 1 ? 'ticket is' : 'tickets are'} left for this date.`,
              );
            }
          }
          const created = await tx.order.create({
            data: {
              code: makeOrderCode(),
              userId: user.userId,
              eventId: plan.eventId,
              sessionId: plan.sessionId,
              status: plan.status,
              paymentState: plan.paymentState,
              totalMinor: plan.totalMinor,
              currency: plan.currency,
              holdExpiresAt:
                plan.status === 'PENDING_PAYMENT' ? new Date(Date.now() + PAYMENT_HOLD_MS) : null,
              confirmedAt: plan.status === 'CONFIRMED' ? new Date() : null,
              idempotencyKey,
              items: {
                create: plan.items.map((i) => ({
                  ticketTypeId: i.ticketType.id,
                  quantity: i.quantity,
                  unitPriceMinor: i.ticketType.priceMinor,
                })),
              },
            },
            include: { items: true },
          });
          if (created.status === 'CONFIRMED') await this.issueTickets(tx, created, holderName);
          return created;
        });
        if (order.status === 'CONFIRMED') await this.notifier.send(order.id, 'confirmed');
        return this.orders.myOrder(user.userId, order.id);
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        // Same key sent twice at once: the other request created the order.
        if (idempotencyKey) {
          const existing = await this.prisma.order.findUnique({
            where: { userId_idempotencyKey: { userId: user.userId, idempotencyKey } },
          });
          if (existing) return this.orders.myOrder(user.userId, existing.id);
        }
        // Otherwise an order code collided (1 in a trillion): try a new code.
        if (attempt >= 2) throw error;
      }
    }
  }

  /** Pays a pending order with an enabled provider. */
  async pay(user: UserContext, orderId: string, providerId: string): Promise<PayResult> {
    const provider = this.providers.find((p) => p.id === providerId);
    if (!provider) throw badRequest('That payment method isn’t available.', 'provider');

    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId: user.userId },
    });
    if (!order) throw new NotFoundException('We couldn’t find that booking.');
    if (order.status === 'CONFIRMED')
      throw conflict(ErrorCode.CONFLICT, 'This booking is already paid.');
    if (order.status !== 'PENDING_PAYMENT') {
      throw conflict(
        ErrorCode.HOLD_EXPIRED,
        'This booking can no longer be paid. Start a new booking.',
      );
    }
    if (!order.holdExpiresAt || order.holdExpiresAt <= new Date()) {
      await this.prisma.order.updateMany({
        where: { id: order.id, status: 'PENDING_PAYMENT' },
        data: { status: 'EXPIRED' },
      });
      throw conflict(
        ErrorCode.HOLD_EXPIRED,
        'Your hold on these tickets ran out. Start again to book.',
      );
    }

    const charge = await provider.createCharge({
      orderId: order.id,
      orderCode: order.code,
      amountMinor: order.totalMinor,
      currency: order.currency,
    });
    if (charge.status === 'pending') {
      return {
        status: 'pending',
        instructions: charge.instructions,
        order: await this.orders.myOrder(user.userId, order.id),
      };
    }
    await this.applyPayment(provider.id, { orderId: order.id, ...charge }, null);
    return { status: 'paid', order: await this.orders.myOrder(user.userId, order.id) };
  }

  /** A provider's webhook: verified by the provider, applied once however often it is sent. */
  async webhook(
    providerId: string,
    rawBody: Buffer | undefined,
    headers: Record<string, string | string[] | undefined>,
  ) {
    const provider = this.providers.find((p) => p.id === providerId);
    if (!provider || !rawBody) throw new NotFoundException();
    const notice = provider.verifyWebhook(rawBody, headers);
    if (!notice) {
      this.logger.warn(`Rejected ${providerId} webhook: bad signature or payload`);
      throw new BadRequestException('Invalid signature.');
    }
    const outcome = await this.applyPayment(provider.id, notice, null);
    return { received: true, duplicate: outcome === 'duplicate' };
  }

  /** Staff record cash taken at the door or the box office, with the paper receipt's number. */
  async recordCash(
    actor: UserContext,
    organizerId: string,
    orderId: string,
    input: RecordPaymentInput,
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, event: { organizerId } },
    });
    if (!order) throw new NotFoundException('We couldn’t find that order.');
    const payable =
      (order.status === 'CONFIRMED' && order.paymentState === 'PAY_AT_DOOR') ||
      order.status === 'PENDING_PAYMENT';
    if (!payable) throw conflict(ErrorCode.CONFLICT, 'This order has nothing left to pay.');
    if (input.amountMinor !== order.totalMinor) {
      throw badRequest(
        `The order total is ${formatMoney(order.totalMinor, order.currency)}.`,
        'amountMinor',
      );
    }
    const outcome = await this.applyPayment(
      'manual',
      {
        orderId: order.id,
        // Receipt numbers are unique per organizer, not across La-Tike.
        providerReference: `${organizerId}:${input.receiptNumber}`,
        amountMinor: input.amountMinor,
        currency: order.currency,
      },
      { userId: actor.userId, label: actor.email, receiptNumber: input.receiptNumber },
    );
    if (outcome === 'duplicate') {
      throw badRequest(`Receipt number ${input.receiptNumber} was already used.`, 'receiptNumber');
    }
    return this.orders.organizerOrder(organizerId, order.id);
  }

  async approve(actor: UserContext, organizerId: string, orderId: string) {
    const order = await this.pendingApproval(organizerId, orderId);
    const holderName = await this.holderName(order.userId);
    await this.prisma.$transaction(async (tx) => {
      if (order.totalMinor === 0) {
        await this.confirm(tx, order, 'FREE', holderName);
      } else {
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: 'PENDING_PAYMENT',
            holdExpiresAt: new Date(Date.now() + APPROVAL_PAYMENT_HOLD_MS),
          },
        });
      }
    });
    await this.audit.log({
      userId: actor.userId,
      actorLabel: actor.email,
      action: 'ORDER_APPROVED',
      entityType: 'Order',
      entityId: order.id,
    });
    await this.notifier.send(order.id, order.totalMinor === 0 ? 'confirmed' : 'approved');
    return this.orders.organizerOrder(organizerId, order.id);
  }

  async reject(actor: UserContext, organizerId: string, orderId: string) {
    const order = await this.pendingApproval(organizerId, orderId);
    await this.prisma.order.update({
      where: { id: order.id },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });
    await this.audit.log({
      userId: actor.userId,
      actorLabel: actor.email,
      action: 'ORDER_REJECTED',
      entityType: 'Order',
      entityId: order.id,
    });
    await this.notifier.send(order.id, 'rejected');
    return this.orders.organizerOrder(organizerId, order.id);
  }

  /** The buyer gives up a booking that isn't confirmed yet; its tickets go back on sale. */
  async cancel(user: UserContext, orderId: string): Promise<OrderDetail> {
    const updated = await this.prisma.order.updateMany({
      where: {
        id: orderId,
        userId: user.userId,
        status: { in: ['PENDING_PAYMENT', 'PENDING_APPROVAL'] },
      },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });
    if (updated.count === 0) {
      await this.orders.myOrder(user.userId, orderId); // 404 when it isn't theirs
      throw conflict(
        ErrorCode.CONFLICT,
        'Only bookings that aren’t confirmed yet can be cancelled here.',
      );
    }
    return this.orders.myOrder(user.userId, orderId);
  }

  // ------------------------------------------------------------------ core

  /**
   * Applies a payment exactly once. The order row is locked; a payment the
   * database already has (same provider and reference) is acknowledged and
   * ignored. A wrong amount is held for an admin. A payment after the hold
   * ran out still confirms if the tickets are free, else flags a refund (D3).
   */
  private async applyPayment(
    provider: string,
    notice: PaymentNotice,
    recordedBy: { userId: string; label: string | null; receiptNumber: string } | null,
  ): Promise<'applied' | 'duplicate' | 'mismatch' | 'refund' | 'unknown-order'> {
    const result = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT "id" FROM "orders" WHERE "id" = ${notice.orderId} FOR UPDATE`;
      if (locked.length === 0) return 'unknown-order' as const;
      const seen = await tx.payment.findUnique({
        where: {
          provider_providerReference: { provider, providerReference: notice.providerReference },
        },
      });
      if (seen) return 'duplicate' as const;

      const order = await tx.order.findUniqueOrThrow({
        where: { id: notice.orderId },
        include: { items: true },
      });
      await tx.payment.create({
        data: {
          orderId: order.id,
          provider,
          providerReference: notice.providerReference,
          amountMinor: notice.amountMinor,
          currency: notice.currency,
          receiptNumber: recordedBy?.receiptNumber,
          recordedById: recordedBy?.userId,
        },
      });

      if (notice.amountMinor !== order.totalMinor || notice.currency !== order.currency) {
        await tx.order.update({ where: { id: order.id }, data: { paymentMismatch: true } });
        return 'mismatch' as const;
      }
      if (order.status === 'CONFIRMED') {
        if (order.paymentState === 'PAY_AT_DOOR') {
          await tx.order.update({ where: { id: order.id }, data: { paymentState: 'PAID' } });
          return 'applied' as const;
        }
        await tx.order.update({ where: { id: order.id }, data: { needsRefund: true } }); // paid twice
        return 'refund' as const;
      }
      const holdValid =
        order.status === 'PENDING_PAYMENT' &&
        !!order.holdExpiresAt &&
        order.holdExpiresAt > new Date();
      if (!holdValid) {
        const late = order.status === 'PENDING_PAYMENT' || order.status === 'EXPIRED';
        const ids = order.items.map((i) => i.ticketTypeId);
        await lockTicketTypes(tx, ids);
        const remaining = await remainingOnDate(tx, order.sessionId, ids);
        const fits =
          late && order.items.every((i) => i.quantity <= (remaining.get(i.ticketTypeId) ?? 0));
        if (!fits) {
          await tx.order.update({ where: { id: order.id }, data: { needsRefund: true } });
          return 'refund' as const;
        }
      }
      await this.confirm(tx, order, 'PAID', await this.holderName(order.userId, tx));
      return 'applied' as const;
    });

    if (result === 'unknown-order')
      this.logger.warn(`Payment ${provider} for unknown order ${notice.orderId}`);
    if (result === 'mismatch' || result === 'refund' || result === 'applied') {
      await this.audit.log({
        userId: recordedBy?.userId ?? null,
        actorLabel: recordedBy?.label ?? `provider:${provider}`,
        action: result === 'mismatch' ? 'PAYMENT_MISMATCH' : 'PAYMENT_RECORDED',
        entityType: 'Order',
        entityId: notice.orderId,
        metadata: {
          provider,
          amountMinor: notice.amountMinor,
          currency: notice.currency,
          outcome: result,
        },
      });
    }
    if (result === 'mismatch')
      this.logger.warn(`Payment amount mismatch on order ${notice.orderId}; held for an admin`);
    if (result === 'refund')
      this.logger.warn(`Order ${notice.orderId} flagged for refund (late or repeated payment)`);
    if (result === 'applied') await this.notifier.send(notice.orderId, 'confirmed');
    return result;
  }

  private async confirm(
    tx: Tx,
    order: OrderWithItems,
    paymentState: PaymentState,
    holderName: string,
  ) {
    if (order.status === 'CONFIRMED') return;
    await tx.order.update({
      where: { id: order.id },
      data: { status: 'CONFIRMED', paymentState, confirmedAt: new Date(), holdExpiresAt: null },
    });
    await this.issueTickets(tx, order, holderName);
  }

  /**
   * One ticket per admitted person. Codes are random 9-symbol codes with a
   * check symbol; a collision is about one in a trillion and fails the
   * transaction rather than issuing a duplicate.
   */
  private async issueTickets(tx: Tx, order: OrderWithItems, holderName: string) {
    await tx.ticket.createMany({
      data: order.items.flatMap((item) =>
        Array.from({ length: item.quantity }, () => ({
          code: generateTicketCode(),
          orderId: order.id,
          orderItemId: item.id,
          ticketTypeId: item.ticketTypeId,
          sessionId: order.sessionId,
          holderName,
        })),
      ),
    });
  }

  private async holderName(userId: string, db: Pick<Tx, 'user'> = this.prisma): Promise<string> {
    const u = await db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { firstName: true, lastName: true },
    });
    return `${u.firstName} ${u.lastName}`.trim();
  }

  private async pendingApproval(organizerId: string, orderId: string): Promise<OrderWithItems> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, event: { organizerId } },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('We couldn’t find that order.');
    if (order.status !== 'PENDING_APPROVAL')
      throw conflict(ErrorCode.CONFLICT, 'This order isn’t waiting for approval.');
    return order;
  }

  /** Checks everything that doesn't need a lock, and decides the flow. */
  private async plan(input: CheckoutInput) {
    const session = await this.prisma.eventSession.findUnique({
      where: { id: input.sessionId },
      include: {
        event: { include: { organizer: { select: { status: true } }, ticketTypes: true } },
      },
    });
    const event = session?.event;
    if (
      !session ||
      !event ||
      !['PUBLISHED', 'SALES_CLOSED'].includes(event.status) ||
      event.organizer.status !== 'APPROVED'
    ) {
      throw new NotFoundException('This date isn’t available to book.');
    }
    if (event.status === 'SALES_CLOSED')
      throw conflict(ErrorCode.SALES_CLOSED, 'Sales for this event have closed.');
    const now = new Date();
    if (session.endsAt <= now)
      throw conflict(ErrorCode.EVENT_ENDED, 'This date has already passed.');

    const quantities = new Map<string, number>();
    for (const item of input.items)
      quantities.set(item.ticketTypeId, (quantities.get(item.ticketTypeId) ?? 0) + item.quantity);
    const totalTickets = [...quantities.values()].reduce((a, b) => a + b, 0);
    if (totalTickets > MAX_TICKETS_PER_ORDER) {
      throw conflict(
        ErrorCode.ORDER_LIMIT_EXCEEDED,
        `You can book at most ${MAX_TICKETS_PER_ORDER} tickets at once.`,
      );
    }

    const items = [...quantities].map(([ticketTypeId, quantity]) => {
      const ticketType = event.ticketTypes.find((t) => t.id === ticketTypeId);
      if (
        !ticketType ||
        ticketType.isHidden ||
        (ticketType.sessionId && ticketType.sessionId !== session.id)
      ) {
        throw badRequest(
          'One of those tickets isn’t available for this date. Refresh the page and try again.',
          'items',
        );
      }
      if (ticketType.salesStartAt && ticketType.salesStartAt > now) {
        throw conflict(
          ErrorCode.SALES_NOT_OPEN,
          `Sales for ${ticketType.name} haven’t opened yet.`,
        );
      }
      if (ticketType.salesEndAt && ticketType.salesEndAt <= now) {
        throw conflict(ErrorCode.SALES_CLOSED, `Sales for ${ticketType.name} have closed.`);
      }
      if (quantity < ticketType.minPerOrder || quantity > ticketType.maxPerOrder) {
        throw conflict(
          ErrorCode.ORDER_LIMIT_EXCEEDED,
          `You can book ${ticketType.minPerOrder === ticketType.maxPerOrder ? ticketType.minPerOrder : `${ticketType.minPerOrder} to ${ticketType.maxPerOrder}`} ${ticketType.name} tickets per booking.`,
        );
      }
      return { ticketType, quantity };
    });

    const totalMinor = items.reduce((sum, i) => sum + i.ticketType.priceMinor * i.quantity, 0);
    const needsApproval = items.some((i) => i.ticketType.requiresApproval);
    if (input.payAtDoor && totalMinor > 0 && !event.allowPayAtDoor) {
      throw badRequest(
        'This organizer doesn’t take payment at the door. Pay now to book.',
        'payAtDoor',
      );
    }

    let status: 'CONFIRMED' | 'PENDING_APPROVAL' | 'PENDING_PAYMENT';
    let paymentState: PaymentState;
    if (needsApproval) {
      status = 'PENDING_APPROVAL';
      paymentState = totalMinor === 0 ? 'FREE' : 'UNPAID';
    } else if (totalMinor === 0) {
      status = 'CONFIRMED';
      paymentState = 'FREE';
    } else if (input.payAtDoor) {
      status = 'CONFIRMED';
      paymentState = 'PAY_AT_DOOR';
    } else {
      status = 'PENDING_PAYMENT';
      paymentState = 'UNPAID';
    }
    return {
      eventId: event.id,
      sessionId: session.id,
      currency: event.currency,
      items,
      totalMinor,
      status,
      paymentState,
    };
  }
}
