import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CheckInMethod, CheckInResult, Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import type {
  RegisterDeviceInput,
  RosterEntry,
  ScanInput,
  ScanOutcome,
  SessionStats,
  SyncInput,
  SyncReceipt,
} from '@latike/types';
import { formatMoney, formatTicketCode, normalizeTicketCode } from '@latike/utils';
import { AuditService } from '../audit/audit.service';
import type { UserContext } from '../common/interfaces/user-context';
import { TicketTokens } from '../orders/ticket-tokens';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;

/** How a scan points at a ticket. */
type Lookup = { token: string } | { code: string } | { ticketId: string };

interface ScanContext {
  organizerId: string;
  sessionId: string;
  userId: string;
  method: CheckInMethod;
  scannedAt: Date;
  deviceId?: string;
  clientOpId?: string;
}

const TICKET = {
  ticketType: { select: { name: true } },
  session: { select: { startsAt: true, event: { select: { organizerId: true, timeZone: true } } } },
  order: { select: { paymentState: true, totalMinor: true, currency: true } },
} satisfies Prisma.TicketInclude;
type TicketRow = Prisma.TicketGetPayload<{ include: typeof TICKET }>;

const MESSAGES: Record<Exclude<CheckInResult, 'UNDONE' | 'WRONG_DATE'>, string> = {
  ACCEPTED: 'Valid ticket. Let them in.',
  ALREADY_USED: 'Already used. This ticket was scanned before.',
  VOID: 'This ticket was cancelled. Don’t let them in.',
  NOT_FOUND: 'No ticket found. Check the code, or that it’s for your event.',
};

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/**
 * The door (brief §4.5). Every attempt is recorded; a scan locks the ticket
 * row so two doors scanning the same ticket at once admit it only once.
 */
@Injectable()
export class CheckInService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TicketTokens) private readonly tokens: TicketTokens,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Dates from the last 12 hours on, for the "which date are you checking in?" choice. */
  sessions(organizerId: string) {
    return this.prisma.eventSession.findMany({
      where: {
        endsAt: { gt: new Date(Date.now() - 12 * 3_600_000) },
        event: { organizerId, status: { in: ['PUBLISHED', 'SALES_CLOSED', 'ENDED'] } },
      },
      orderBy: { startsAt: 'asc' },
      take: 50,
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        label: true,
        event: { select: { id: true, title: true, timeZone: true } },
      },
    });
  }

  async stats(organizerId: string, sessionId: string): Promise<SessionStats> {
    await this.session(organizerId, sessionId);
    const rows = await this.prisma.ticket.groupBy({
      by: ['ticketTypeId', 'status'],
      where: { sessionId, status: { in: ['VALID', 'CHECKED_IN'] } },
      _count: { _all: true },
    });
    const names = new Map(
      (
        await this.prisma.ticketType.findMany({
          where: { id: { in: [...new Set(rows.map((r) => r.ticketTypeId))] } },
          select: { id: true, name: true },
        })
      ).map((t) => [t.id, t.name]),
    );
    const byType = new Map<
      string,
      { ticketTypeId: string; name: string; issued: number; checkedIn: number }
    >();
    for (const r of rows) {
      const entry = byType.get(r.ticketTypeId) ?? {
        ticketTypeId: r.ticketTypeId,
        name: names.get(r.ticketTypeId) ?? '',
        issued: 0,
        checkedIn: 0,
      };
      entry.issued += r._count._all;
      if (r.status === 'CHECKED_IN') entry.checkedIn += r._count._all;
      byType.set(r.ticketTypeId, entry);
    }
    const byTicketType = [...byType.values()];
    return {
      sessionId,
      issued: byTicketType.reduce((a, t) => a + t.issued, 0),
      checkedIn: byTicketType.reduce((a, t) => a + t.checkedIn, 0),
      byTicketType,
    };
  }

  /** Manual lookup when there's no QR: by holder or buyer name, code, or buyer phone. */
  async search(organizerId: string, sessionId: string, q: string) {
    await this.session(organizerId, sessionId);
    const text = q.trim();
    if (text.length < 2) throw new BadRequestException('Type at least 2 characters.');
    const code = text.toUpperCase().replace(/[\s-]/g, '');
    const digits = text.replace(/[^\d]/g, '');
    const tickets = await this.prisma.ticket.findMany({
      where: {
        sessionId,
        OR: [
          { code: { startsWith: code } },
          { holderName: { contains: text, mode: 'insensitive' } },
          ...(digits.length >= 4 ? [{ order: { user: { phone: { contains: digits } } } }] : []),
        ],
      },
      take: 20,
      orderBy: { holderName: 'asc' },
      include: TICKET,
    });
    return tickets.map((t) => ({ ...this.view(t), paymentState: t.order.paymentState }));
  }

  /** One scan at the door. */
  async scan(user: UserContext, organizerId: string, input: ScanInput) {
    await this.session(organizerId, input.sessionId);
    // The schema guarantees exactly one of the three.
    const lookup: Lookup = input.token
      ? { token: input.token }
      : input.code
        ? { code: input.code }
        : { ticketId: input.ticketId! };
    return this.scanOne(
      {
        organizerId,
        sessionId: input.sessionId,
        userId: user.userId,
        method: input.method,
        scannedAt: new Date(),
      },
      lookup,
    );
  }

  /** Reverses a mistaken check-in. Audited, because it lets a ticket in a second time. */
  async undo(user: UserContext, organizerId: string, ticketId: string, reason: string) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, session: { event: { organizerId } } },
      include: TICKET,
    });
    if (!ticket) throw new NotFoundException('We couldn’t find that ticket.');
    if (ticket.status !== 'CHECKED_IN')
      throw new ConflictException('This ticket hasn’t been checked in.');
    await this.prisma.$transaction(async (tx) => {
      await tx.ticket.update({ where: { id: ticket.id }, data: { status: 'VALID' } });
      await tx.checkIn.create({
        data: {
          ticketId: ticket.id,
          sessionId: ticket.sessionId,
          scannedById: user.userId,
          method: 'SEARCH',
          result: 'UNDONE',
        },
      });
    });
    await this.audit.log({
      userId: user.userId,
      actorLabel: user.email,
      action: 'CHECK_IN_UNDONE',
      entityType: 'Ticket',
      entityId: ticket.id,
      metadata: { reason },
    });
    return this.view({ ...ticket, status: 'VALID' });
  }

  // ----------------------------------------------------------- devices

  async registerDevice(user: UserContext, organizerId: string, input: RegisterDeviceInput) {
    const existing = await this.prisma.scannerDevice.findUnique({
      where: { installationId: input.installationId },
    });
    if (existing) {
      if (existing.organizerId !== organizerId) {
        throw new ConflictException('This device is registered to another organizer.');
      }
      if (existing.revokedAt)
        throw new ForbiddenException('This device was turned off. Ask the owner to add it again.');
      return existing;
    }
    return this.prisma.scannerDevice.create({
      data: {
        organizerId,
        name: input.name,
        installationId: input.installationId,
        registeredById: user.userId,
      },
    });
  }

  devices(organizerId: string) {
    return this.prisma.scannerDevice.findMany({
      where: { organizerId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, revokedAt: true, lastSyncAt: true, createdAt: true },
    });
  }

  async revokeDevice(user: UserContext, organizerId: string, deviceId: string) {
    const device = await this.prisma.scannerDevice.findFirst({
      where: { id: deviceId, organizerId },
    });
    if (!device) throw new NotFoundException('We couldn’t find that device.');
    if (!device.revokedAt) {
      await this.prisma.scannerDevice.update({
        where: { id: device.id },
        data: { revokedAt: new Date() },
      });
      await this.audit.log({
        userId: user.userId,
        actorLabel: user.email,
        action: 'SCANNER_DEVICE_REVOKED',
        entityType: 'ScannerDevice',
        entityId: device.id,
      });
    }
  }

  /** The date's tickets for an offline device. QR tokens are sent only as hashes. */
  async roster(organizerId: string, sessionId: string, deviceId: string): Promise<RosterEntry[]> {
    await this.activeDevice(organizerId, deviceId);
    await this.session(organizerId, sessionId);
    const tickets = await this.prisma.ticket.findMany({ where: { sessionId }, include: TICKET });
    return tickets.map((t) => ({
      ticketId: t.id,
      code: t.code,
      holderName: t.holderName,
      ticketTypeName: t.ticketType.name,
      status: t.status,
      tokenHash: sha256(this.tokens.sign(t.id, t.sessionId)),
      collect:
        t.order.paymentState === 'PAY_AT_DOOR'
          ? { amountMinor: t.order.totalMinor, currency: t.order.currency }
          : null,
    }));
  }

  /**
   * Applies a batch of offline scans in the order they happened. Each has a
   * receipt; re-sending a batch changes nothing. If two devices admitted the
   * same ticket offline, the earliest scan is the admission and the later one
   * is recorded as ALREADY_USED.
   */
  async sync(user: UserContext, organizerId: string, input: SyncInput): Promise<SyncReceipt[]> {
    await this.activeDevice(organizerId, input.deviceId);
    const sessionIds = [...new Set(input.operations.map((o) => o.sessionId))];
    for (const sessionId of sessionIds) await this.session(organizerId, sessionId);

    const receipts: SyncReceipt[] = [];
    const ordered = [...input.operations].sort((a, b) => a.scannedAt.localeCompare(b.scannedAt));
    for (const op of ordered) {
      const done = await this.prisma.checkIn.findUnique({
        where: { deviceId_clientOpId: { deviceId: input.deviceId, clientOpId: op.opId } },
      });
      if (done) {
        receipts.push({ opId: op.opId, result: done.result, duplicate: true });
        continue;
      }
      const outcome = await this.scanOne(
        {
          organizerId,
          sessionId: op.sessionId,
          userId: user.userId,
          method: op.method,
          scannedAt: new Date(op.scannedAt),
          deviceId: input.deviceId,
          clientOpId: op.opId,
        },
        op.ticketId ? { ticketId: op.ticketId } : { code: op.code! },
      );
      receipts.push({ opId: op.opId, result: outcome.result, duplicate: false });
    }
    await this.prisma.scannerDevice.update({
      where: { id: input.deviceId },
      data: { lastSyncAt: new Date() },
    });
    // Original order back, so the device can match receipts to its queue.
    const byOp = new Map(receipts.map((r) => [r.opId, r]));
    return input.operations.map((o) => byOp.get(o.opId)!);
  }

  // -------------------------------------------------------------- core

  private async scanOne(ctx: ScanContext, lookup: Lookup): Promise<ScanOutcome> {
    const found = await this.find(ctx.organizerId, lookup);
    return this.prisma.$transaction(async (tx) => {
      if (!found) {
        await this.record(tx, ctx, null, 'NOT_FOUND');
        return this.outcome('NOT_FOUND', null);
      }
      await tx.$queryRaw`SELECT "id" FROM "tickets" WHERE "id" = ${found.id} FOR UPDATE`;
      const ticket = await tx.ticket.findUniqueOrThrow({
        where: { id: found.id },
        include: TICKET,
      });

      if (ticket.sessionId !== ctx.sessionId) {
        await this.record(tx, ctx, ticket.id, 'WRONG_DATE');
        const when = new Intl.DateTimeFormat('en-GB', {
          timeZone: ticket.session.event.timeZone,
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }).format(ticket.session.startsAt);
        return {
          ...this.outcome('WRONG_DATE', ticket),
          message: `Wrong date. This ticket is for ${when}.`,
        };
      }
      if (ticket.status === 'VOID') {
        await this.record(tx, ctx, ticket.id, 'VOID');
        return this.outcome('VOID', ticket);
      }
      if (ticket.status === 'CHECKED_IN') {
        const accepted = await tx.checkIn.findFirst({
          where: { ticketId: ticket.id, result: 'ACCEPTED' },
          orderBy: { scannedAt: 'desc' },
        });
        // Offline: an earlier scan synced late is the real admission.
        if (ctx.deviceId && accepted && ctx.scannedAt < accepted.scannedAt) {
          await tx.checkIn.update({ where: { id: accepted.id }, data: { result: 'ALREADY_USED' } });
          await this.record(tx, ctx, ticket.id, 'ACCEPTED');
          return this.outcome('ACCEPTED', ticket);
        }
        await this.record(tx, ctx, ticket.id, 'ALREADY_USED');
        return {
          ...this.outcome('ALREADY_USED', ticket),
          usedAt: accepted?.scannedAt.toISOString() ?? null,
        };
      }
      await tx.ticket.update({ where: { id: ticket.id }, data: { status: 'CHECKED_IN' } });
      await this.record(tx, ctx, ticket.id, 'ACCEPTED');
      const outcome = this.outcome('ACCEPTED', { ...ticket, status: 'CHECKED_IN' });
      if (ticket.order.paymentState === 'PAY_AT_DOOR') {
        return {
          ...outcome,
          message: `Valid ticket. Collect ${formatMoney(ticket.order.totalMinor, ticket.order.currency)} for this booking, then let them in.`,
          collect: { amountMinor: ticket.order.totalMinor, currency: ticket.order.currency },
        };
      }
      return outcome;
    });
  }

  /**
   * The ticket a scan points at, within this organizer only, so another
   * organizer's tickets are "not found" rather than revealed. A QR whose
   * signature doesn't match is treated as not found (forged or damaged).
   */
  private async find(organizerId: string, lookup: Lookup): Promise<{ id: string } | null> {
    const scope = { session: { event: { organizerId } } };
    if ('token' in lookup) {
      const ticketId = lookup.token.split('.')[0];
      if (!ticketId) return null;
      const ticket = await this.prisma.ticket.findFirst({
        where: { id: ticketId, ...scope },
        select: { id: true, sessionId: true },
      });
      return ticket && this.tokens.verify(lookup.token, ticket.sessionId) ? ticket : null;
    }
    if ('code' in lookup) {
      const code = normalizeTicketCode(lookup.code);
      if (!code) return null;
      return this.prisma.ticket.findFirst({ where: { code, ...scope }, select: { id: true } });
    }
    return this.prisma.ticket.findFirst({
      where: { id: lookup.ticketId, ...scope },
      select: { id: true },
    });
  }

  private record(tx: Tx, ctx: ScanContext, ticketId: string | null, result: CheckInResult) {
    return tx.checkIn.create({
      data: {
        ticketId,
        sessionId: ctx.sessionId,
        scannedById: ctx.userId,
        deviceId: ctx.deviceId,
        clientOpId: ctx.clientOpId,
        method: ctx.method,
        result,
        scannedAt: ctx.scannedAt,
      },
    });
  }

  private outcome(result: Exclude<CheckInResult, 'UNDONE'>, ticket: TicketRow | null): ScanOutcome {
    return {
      result,
      message: result === 'WRONG_DATE' ? '' : MESSAGES[result],
      ticket: ticket ? this.view(ticket) : null,
      collect: null,
      usedAt: null,
    };
  }

  private view(t: TicketRow) {
    return {
      id: t.id,
      code: formatTicketCode(t.code),
      holderName: t.holderName,
      ticketTypeName: t.ticketType.name,
      status: t.status,
    };
  }

  private async session(organizerId: string, sessionId: string) {
    const session = await this.prisma.eventSession.findFirst({
      where: { id: sessionId, event: { organizerId } },
    });
    if (!session) throw new NotFoundException('We couldn’t find that date.');
    return session;
  }

  private async activeDevice(organizerId: string, deviceId: string) {
    const device = await this.prisma.scannerDevice.findFirst({
      where: { id: deviceId, organizerId },
    });
    if (!device) throw new NotFoundException('This device isn’t registered.');
    if (device.revokedAt)
      throw new ForbiddenException('This device was turned off by the organizer.');
    return device;
  }
}
