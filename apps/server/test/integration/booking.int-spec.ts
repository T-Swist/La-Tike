import { createHmac } from 'crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { normalizeTicketCode } from '@latike/utils';
import { OrderJobs } from '../../src/orders/order-jobs';
import { TicketTokens } from '../../src/orders/ticket-tokens';
import { MOCK_SIGNATURE_HEADER, mockWebhookKey } from '../../src/payments/mock.provider';
import { bootApp, createMember, ensureOrganizer, resetRedis, TEST_PASSWORD } from './fixtures';
import { resetData, testPrisma } from './prisma';

const WEB = { 'x-app-context': 'web', origin: 'http://localhost:3000' };
const PORTAL = { 'x-app-context': 'portal', origin: 'http://localhost:3002' };
const DAY = 86_400_000;

describe('Phase 4A booking and checkout (real Postgres + Redis)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let categoryId: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await bootApp();
    prisma = testPrisma();
    categoryId = (await prisma.category.findUniqueOrThrow({ where: { slug: 'music' } })).id;
  });
  beforeEach(async () => {
    await resetData(prisma);
    await resetRedis(app);
  });
  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  /** `ip`: the address the server sees (via X-Forwarded-For), so many buyers don't share one sign-in limit. */
  async function signIn(headers: Record<string, string>, email: string, ip = '10.0.0.1') {
    const res = await http()
      .post('/api/v1/auth/login')
      .set(headers)
      .set('X-Forwarded-For', ip)
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    const cookie = (res.headers['set-cookie'] as unknown as string[])
      .map((c) => c.split(';')[0])
      .join('; ');
    return (method: 'get' | 'post' | 'patch' | 'delete', path: string) =>
      http()[method](`/api/v1${path}`).set(headers).set('Cookie', cookie);
  }
  let buyers = 0;
  const buyer = async () =>
    signIn(WEB, (await createMember(prisma, [])).email, `10.0.1.${(buyers += 1)}`);

  /** A published event with one date in 3 days and the given ticket types. */
  async function publishedEvent(
    tickets: Array<{
      name: string;
      priceMinor: number;
      capacity: number;
      requiresApproval?: boolean;
      isHidden?: boolean;
      maxPerOrder?: number;
    }>,
    opts: { allowPayAtDoor?: boolean; organizerId?: string } = {},
  ) {
    const organizerId = opts.organizerId ?? 'org-1';
    const owner = await createMember(prisma, [{ role: 'ORGANIZER_OWNER', organizerId }]);
    await ensureOrganizer(prisma, organizerId, owner.id);
    const event = await prisma.event.create({
      data: {
        organizerId,
        slug: `ev-${Math.random().toString(36).slice(2, 8)}`,
        title: 'Afrobeats Night',
        categoryId,
        currency: 'USD',
        isOnline: true,
        allowPayAtDoor: opts.allowPayAtDoor ?? false,
        createdById: owner.id,
        sessions: {
          create: {
            startsAt: new Date(Date.now() + 3 * DAY),
            endsAt: new Date(Date.now() + 3 * DAY + 3_600_000),
          },
        },
        ticketTypes: { create: tickets.map((t, i) => ({ ...t, sortOrder: i })) },
      },
      include: { sessions: true, ticketTypes: { orderBy: { sortOrder: 'asc' } } },
    });
    await prisma.event.update({
      where: { id: event.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    return { event, owner, sessionId: event.sessions[0]!.id, types: event.ticketTypes };
  }

  const checkout = (agent: Awaited<ReturnType<typeof buyer>>, body: object, key?: string) => {
    const req = agent('post', '/checkout').send(body);
    return key ? req.set('Idempotency-Key', key) : req;
  };

  function signedWebhook(notice: object) {
    const raw = JSON.stringify(notice);
    const signature = createHmac('sha256', mockWebhookKey(process.env.JWT_SECRET!))
      .update(raw)
      .digest('hex');
    return http()
      .post('/api/v1/payments/webhooks/mock')
      .set('Content-Type', 'application/json')
      .set(MOCK_SIGNATURE_HEADER, signature)
      .send(raw);
  }

  describe('flows', () => {
    it('a free RSVP is confirmed at once with one valid ticket per person', async () => {
      const { sessionId, types } = await publishedEvent([
        { name: 'RSVP', priceMinor: 0, capacity: 50 },
      ]);
      const me = await buyer();
      const res = await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 3 }],
      }).expect(201);
      expect(res.body.data).toMatchObject({
        status: 'CONFIRMED',
        paymentState: 'FREE',
        totalMinor: 0,
        ticketCount: 3,
      });
      expect(res.body.data.code).toMatch(/^LT-/);
      const tickets = res.body.data.tickets as Array<{ code: string; qrToken: string }>;
      expect(tickets).toHaveLength(3);
      for (const t of tickets) {
        expect(normalizeTicketCode(t.code)).toBe(t.code);
        expect(app.get(TicketTokens).verify(t.qrToken, sessionId)).not.toBeNull();
      }
    });

    it('a paid booking is held, then confirmed when paid', async () => {
      const { sessionId, types } = await publishedEvent([
        { name: 'Regular', priceMinor: 1500, capacity: 50 },
      ]);
      const me = await buyer();
      const held = await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 2 }],
      }).expect(201);
      expect(held.body.data).toMatchObject({
        status: 'PENDING_PAYMENT',
        paymentState: 'UNPAID',
        totalMinor: 3000,
        tickets: [],
      });
      expect(new Date(held.body.data.holdExpiresAt).getTime()).toBeGreaterThan(
        Date.now() + 8 * 60_000,
      );

      const paid = await me('post', `/orders/${held.body.data.id}/pay`)
        .send({ provider: 'mock' })
        .expect(200);
      expect(paid.body.data.status).toBe('paid');
      expect(paid.body.data.order).toMatchObject({
        status: 'CONFIRMED',
        paymentState: 'PAID',
        ticketCount: 2,
      });
      expect(await prisma.payment.count({ where: { orderId: held.body.data.id } })).toBe(1);
    });

    it('approval bookings wait for the organizer; free ones confirm on approval, paid ones get 24 h to pay', async () => {
      const { sessionId, types } = await publishedEvent([
        { name: 'Student', priceMinor: 0, capacity: 10, requiresApproval: true },
        { name: 'Delegate', priceMinor: 5000, capacity: 10, requiresApproval: true },
      ]);
      const me = await buyer();
      const free = await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 1 }],
      }).expect(201);
      const paid = await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[1]!.id, quantity: 1 }],
      }).expect(201);
      expect(free.body.data.status).toBe('PENDING_APPROVAL');

      const org = await signIn(
        PORTAL,
        (
          await prisma.user.findFirstOrThrow({
            where: { memberships: { some: { role: 'ORGANIZER_OWNER' } } },
          })
        ).email!,
      );
      const a = await org('post', `/organizer/orders/${free.body.data.id}/approve`).expect(200);
      expect(a.body.data).toMatchObject({
        status: 'CONFIRMED',
        paymentState: 'FREE',
        ticketCount: 1,
      });
      const b = await org('post', `/organizer/orders/${paid.body.data.id}/approve`).expect(200);
      expect(b.body.data.status).toBe('PENDING_PAYMENT');
      expect(new Date(b.body.data.holdExpiresAt).getTime()).toBeGreaterThan(
        Date.now() + 23 * 3_600_000,
      );
    });

    it('a rejected booking is cancelled and its seat goes back on sale', async () => {
      const { sessionId, types, event } = await publishedEvent([
        { name: 'Student', priceMinor: 0, capacity: 1, requiresApproval: true },
      ]);
      const me = await buyer();
      const order = await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 1 }],
      }).expect(201);
      const other = await buyer();
      await checkout(other, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 1 }],
      }).expect(409);

      const org = await signIn(
        PORTAL,
        (
          await prisma.user.findFirstOrThrow({
            where: { memberships: { some: { role: 'ORGANIZER_OWNER' } } },
          })
        ).email!,
      );
      await org('post', `/organizer/orders/${order.body.data.id}/reject`).expect(200);
      const avail = await http()
        .get(`/api/v1/public/events/${event.slug}/availability`)
        .expect(200);
      expect(avail.body.data).toEqual([{ ticketTypeId: types[0]!.id, sessionId, remaining: 1 }]);
    });

    it('pay at the door: refused unless allowed; then staff record the cash with a receipt', async () => {
      const closed = await publishedEvent([{ name: 'Regular', priceMinor: 1500, capacity: 10 }], {
        organizerId: 'org-x',
      });
      const me = await buyer();
      await checkout(me, {
        sessionId: closed.sessionId,
        items: [{ ticketTypeId: closed.types[0]!.id, quantity: 1 }],
        payAtDoor: true,
      }).expect(400);

      const open = await publishedEvent([{ name: 'Regular', priceMinor: 1500, capacity: 10 }], {
        allowPayAtDoor: true,
      });
      const res = await checkout(me, {
        sessionId: open.sessionId,
        items: [{ ticketTypeId: open.types[0]!.id, quantity: 2 }],
        payAtDoor: true,
      }).expect(201);
      expect(res.body.data).toMatchObject({
        status: 'CONFIRMED',
        paymentState: 'PAY_AT_DOOR',
        ticketCount: 2,
      });

      const door = await signIn(
        PORTAL,
        (
          await createMember(prisma, [
            { role: 'ORGANIZER_STAFF', organizerId: 'org-1', modules: ['CHECK_IN'] },
          ])
        ).email,
      );
      const wrong = await door('post', `/organizer/orders/${res.body.data.id}/record-payment`)
        .send({ receiptNumber: '0001', amountMinor: 1000 })
        .expect(400);
      expect(wrong.body.errors[0]).toMatchObject({
        field: 'amountMinor',
        message: 'The order total is US$30.00.',
      });
      const ok = await door('post', `/organizer/orders/${res.body.data.id}/record-payment`)
        .send({ receiptNumber: '0001', amountMinor: 3000 })
        .expect(200);
      expect(ok.body.data).toMatchObject({
        paymentState: 'PAID',
        payments: [expect.objectContaining({ provider: 'manual', receiptNumber: '0001' })],
      });

      const second = await checkout(me, {
        sessionId: open.sessionId,
        items: [{ ticketTypeId: open.types[0]!.id, quantity: 1 }],
        payAtDoor: true,
      }).expect(201);
      const dup = await door('post', `/organizer/orders/${second.body.data.id}/record-payment`)
        .send({ receiptNumber: '0001', amountMinor: 1500 })
        .expect(400);
      expect(dup.body.message).toBe('Receipt number 0001 was already used.');
    });

    it('a buyer can cancel a booking that is not confirmed yet', async () => {
      const { sessionId, types } = await publishedEvent([
        { name: 'Regular', priceMinor: 1500, capacity: 5 },
      ]);
      const me = await buyer();
      const order = await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 5 }],
      }).expect(201);
      await me('post', `/orders/${order.body.data.id}/cancel`).expect(200);
      await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 5 }],
      }).expect(201);
    });
  });

  describe('no overselling', () => {
    it('20 people at once for the last 5 tickets: exactly 5 get one', async () => {
      const { sessionId, types } = await publishedEvent([
        { name: 'Regular', priceMinor: 1500, capacity: 5 },
      ]);
      const agents = await Promise.all(Array.from({ length: 20 }, () => buyer()));
      const results = await Promise.all(
        agents.map((a) =>
          checkout(a, { sessionId, items: [{ ticketTypeId: types[0]!.id, quantity: 1 }] }),
        ),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(5);
      const refused = results.filter((r) => r.status === 409);
      expect(refused).toHaveLength(15);
      expect(refused[0]!.body.errorCode).toBe('SOLD_OUT');
    });

    it('limits, hidden tickets and the per-booking maximum are enforced', async () => {
      const { sessionId, types } = await publishedEvent([
        { name: 'Regular', priceMinor: 1500, capacity: 50, maxPerOrder: 4 },
        { name: 'Crew', priceMinor: 0, capacity: 5, isHidden: true },
      ]);
      const me = await buyer();
      const tooMany = await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 5 }],
      }).expect(409);
      expect(tooMany.body.errorCode).toBe('ORDER_LIMIT_EXCEEDED');
      await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[1]!.id, quantity: 1 }],
      }).expect(400);
    });
  });

  describe('idempotency and payments', () => {
    it('the same Idempotency-Key twice gives one order', async () => {
      const { sessionId, types } = await publishedEvent([
        { name: 'Regular', priceMinor: 1500, capacity: 50 },
      ]);
      const me = await buyer();
      const body = { sessionId, items: [{ ticketTypeId: types[0]!.id, quantity: 1 }] };
      const [a, b] = await Promise.all([
        checkout(me, body, 'key-12345678'),
        checkout(me, body, 'key-12345678'),
      ]);
      expect(a.body.data.id).toBe(b.body.data.id);
      expect(await prisma.order.count()).toBe(1);
    });

    it('a webhook sent twice is applied once; a bad signature is refused', async () => {
      const { sessionId, types } = await publishedEvent([
        { name: 'Regular', priceMinor: 1500, capacity: 50 },
      ]);
      const me = await buyer();
      const order = await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 1 }],
      }).expect(201);
      const notice = {
        orderId: order.body.data.id,
        providerReference: 'momo-123',
        amountMinor: 1500,
        currency: 'USD',
      };

      expect((await signedWebhook(notice).expect(200)).body.data).toEqual({
        received: true,
        duplicate: false,
      });
      expect((await signedWebhook(notice).expect(200)).body.data).toEqual({
        received: true,
        duplicate: true,
      });
      expect(await prisma.payment.count()).toBe(1);
      expect(await prisma.ticket.count()).toBe(1);

      await http()
        .post('/api/v1/payments/webhooks/mock')
        .set('Content-Type', 'application/json')
        .set(MOCK_SIGNATURE_HEADER, 'f'.repeat(64))
        .send(JSON.stringify({ ...notice, providerReference: 'forged' }))
        .expect(400);
    });

    it('a wrong amount is held for an admin and issues no tickets', async () => {
      const { sessionId, types } = await publishedEvent([
        { name: 'Regular', priceMinor: 1500, capacity: 50 },
      ]);
      const me = await buyer();
      const order = await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 1 }],
      }).expect(201);
      await signedWebhook({
        orderId: order.body.data.id,
        providerReference: 'r1',
        amountMinor: 100,
        currency: 'USD',
      }).expect(200);
      const row = await prisma.order.findUniqueOrThrow({ where: { id: order.body.data.id } });
      expect(row).toMatchObject({ paymentMismatch: true, status: 'PENDING_PAYMENT' });
      expect(await prisma.ticket.count()).toBe(0);
    });

    it('a payment after the hold ran out confirms if tickets are left, else flags a refund', async () => {
      const { sessionId, types } = await publishedEvent([
        { name: 'Regular', priceMinor: 1500, capacity: 1 },
      ]);
      const me = await buyer();
      const late = await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 1 }],
      }).expect(201);
      await prisma.order.update({
        where: { id: late.body.data.id },
        data: { holdExpiresAt: new Date(Date.now() - 1000) },
      });
      expect(await app.get(OrderJobs).expireHolds()).toBe(1);
      await me('post', `/orders/${late.body.data.id}/pay`).send({ provider: 'mock' }).expect(409);

      // Still free: the late payment wins the ticket back.
      await signedWebhook({
        orderId: late.body.data.id,
        providerReference: 'late-1',
        amountMinor: 1500,
        currency: 'USD',
      }).expect(200);
      expect(
        await prisma.order.findUniqueOrThrow({ where: { id: late.body.data.id } }),
      ).toMatchObject({ status: 'CONFIRMED', needsRefund: false });

      // Gone: someone else bought it after this hold lapsed.
      const { sessionId: s2, types: t2 } = await publishedEvent(
        [{ name: 'Regular', priceMinor: 1500, capacity: 1 }],
        { organizerId: 'org-2' },
      );
      const lapsed = await checkout(me, {
        sessionId: s2,
        items: [{ ticketTypeId: t2[0]!.id, quantity: 1 }],
      }).expect(201);
      await prisma.order.update({
        where: { id: lapsed.body.data.id },
        data: { holdExpiresAt: new Date(Date.now() - 1000) },
      });
      const other = await buyer();
      await checkout(other, {
        sessionId: s2,
        items: [{ ticketTypeId: t2[0]!.id, quantity: 1 }],
      }).expect(201);
      await signedWebhook({
        orderId: lapsed.body.data.id,
        providerReference: 'late-2',
        amountMinor: 1500,
        currency: 'USD',
      }).expect(200);
      expect(
        await prisma.order.findUniqueOrThrow({ where: { id: lapsed.body.data.id } }),
      ).toMatchObject({ needsRefund: true });
    });
  });

  describe('rules, jobs and isolation', () => {
    it('price locked after a sale, a booked date can’t be removed, no orders on cancelled events', async () => {
      const { event, sessionId, types, owner } = await publishedEvent([
        { name: 'Regular', priceMinor: 1500, capacity: 50 },
      ]);
      const me = await buyer();
      await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 1 }],
      }).expect(201);

      const org = await signIn(PORTAL, owner.email);
      const price = await org('patch', `/organizer/events/${event.id}/ticket-types/${types[0]!.id}`)
        .send({ priceMinor: 2000 })
        .expect(409);
      expect(price.body.message).toContain('already sold');
      await org('patch', `/organizer/events/${event.id}/ticket-types/${types[0]!.id}`)
        .send({ name: 'General' })
        .expect(200);
      expect(
        await prisma.ticketType.findUniqueOrThrow({ where: { id: types[0]!.id } }),
      ).toMatchObject({ name: 'General', maxPerOrder: 10 });
      await prisma.eventSession.delete({ where: { id: sessionId } }).then(
        () => {
          throw new Error('should not delete');
        },
        (e: Error) => expect(e.message).toMatch(/SESSION_HAS_TICKETS/),
      );

      await prisma.event.update({ where: { id: event.id }, data: { status: 'CANCELLED' } });
      await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 1 }],
      }).expect(404);
      await expect(
        prisma.order.create({
          data: {
            code: 'LT-X',
            userId: owner.id,
            eventId: event.id,
            sessionId,
            status: 'CONFIRMED',
            paymentState: 'FREE',
            totalMinor: 0,
            currency: 'USD',
          },
        }),
      ).rejects.toThrow(/EVENT_CANCELLED/);
    });

    it('events whose last date is over become ENDED', async () => {
      const { event, sessionId } = await publishedEvent([
        { name: 'RSVP', priceMinor: 0, capacity: 5 },
      ]);
      await prisma.eventSession.update({
        where: { id: sessionId },
        data: { startsAt: new Date(Date.now() - 2 * DAY), endsAt: new Date(Date.now() - DAY) },
      });
      expect(await app.get(OrderJobs).endFinishedEvents()).toBe(1);
      expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).status).toBe(
        'ENDED',
      );
    });

    it('organizers see only their own orders; buyers only their own', async () => {
      const { sessionId, types } = await publishedEvent([
        { name: 'RSVP', priceMinor: 0, capacity: 5 },
      ]);
      const me = await buyer();
      const order = await checkout(me, {
        sessionId,
        items: [{ ticketTypeId: types[0]!.id, quantity: 1 }],
      }).expect(201);

      const otherOwner = await createMember(prisma, [
        { role: 'ORGANIZER_OWNER', organizerId: 'org-b' },
      ]);
      const b = await signIn(PORTAL, otherOwner.email);
      await b('get', `/organizer/orders/${order.body.data.id}`).expect(404);
      expect((await b('get', '/organizer/orders').expect(200)).body.data.meta.total).toBe(0);

      const stranger = await buyer();
      await stranger('get', `/me/orders/${order.body.data.id}`).expect(404);
      expect((await me('get', '/me/orders').expect(200)).body.data).toHaveLength(1);
    });
  });
});
