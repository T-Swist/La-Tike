import { createHash } from 'crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { bootApp, createMember, ensureOrganizer, resetRedis, TEST_PASSWORD } from './fixtures';
import { resetData, testPrisma } from './prisma';

const WEB = { 'x-app-context': 'web', origin: 'http://localhost:3000' };
const PORTAL = { 'x-app-context': 'portal', origin: 'http://localhost:3002' };
const HOUR = 3_600_000;

type Agent = (method: 'get' | 'post', path: string) => request.Test;

describe('Phase 5A check-in (real Postgres + Redis)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let categoryId: string;
  let ip = 0;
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

  async function signIn(headers: Record<string, string>, email: string): Promise<Agent> {
    ip += 1;
    const res = await http()
      .post('/api/v1/auth/login')
      .set(headers)
      .set('X-Forwarded-For', `10.0.2.${ip}`)
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    const cookie = (res.headers['set-cookie'] as unknown as string[])
      .map((c) => c.split(';')[0])
      .join('; ');
    return (method, path) => http()[method](`/api/v1${path}`).set(headers).set('Cookie', cookie);
  }

  /** An organizer's event with two dates; a buyer holding `count` free tickets for date 1 (and one for date 2). */
  async function setup(organizerId = 'org-1', opts: { payAtDoor?: boolean } = {}) {
    const owner = await createMember(prisma, [{ role: 'ORGANIZER_OWNER', organizerId }]);
    await ensureOrganizer(prisma, organizerId, owner.id);
    const soon = Date.now() + HOUR;
    const event = await prisma.event.create({
      data: {
        organizerId,
        slug: `ev-${organizerId}-${Math.random().toString(36).slice(2, 7)}`,
        title: 'Gospel Evening',
        categoryId,
        currency: 'USD',
        isOnline: true,
        allowPayAtDoor: true,
        createdById: owner.id,
        sessions: {
          create: [
            { startsAt: new Date(soon), endsAt: new Date(soon + 3 * HOUR) },
            {
              startsAt: new Date(soon + 24 * HOUR),
              endsAt: new Date(soon + 27 * HOUR),
              label: 'Day 2',
            },
          ],
        },
        ticketTypes: {
          create: [
            { name: 'RSVP', priceMinor: 0, capacity: 50 },
            { name: 'Seat', priceMinor: 1500, capacity: 50 },
          ],
        },
      },
      include: {
        sessions: { orderBy: { startsAt: 'asc' } },
        ticketTypes: { orderBy: { name: 'asc' } },
      },
    });
    await prisma.event.update({
      where: { id: event.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    const [day1, day2] = event.sessions;
    const [rsvp, seat] = event.ticketTypes;

    const buyerUser = await createMember(prisma, []);
    const buyer = await signIn(WEB, buyerUser.email);
    const book = async (sessionId: string, items: object[], payAtDoor = false) =>
      (
        await buyer(
          'get',
          `/me/orders/${(await buyer('post', '/checkout').send({ sessionId, items, payAtDoor }).expect(201)).body.data.id}`,
        ).expect(200)
      ).body.data as { tickets: Array<{ id: string; code: string; qrToken: string }> };

    const order = await book(day1!.id, [{ ticketTypeId: rsvp!.id, quantity: 3 }]);
    const later = await book(day2!.id, [{ ticketTypeId: rsvp!.id, quantity: 1 }]);
    const cash = opts.payAtDoor
      ? await book(day1!.id, [{ ticketTypeId: seat!.id, quantity: 2 }], true)
      : null;

    const staffUser = await createMember(prisma, [
      { role: 'ORGANIZER_STAFF', organizerId, modules: ['CHECK_IN'] },
    ]);
    const door = await signIn(PORTAL, staffUser.email);
    return {
      owner,
      door,
      day1: day1!.id,
      day2: day2!.id,
      tickets: order.tickets,
      later: later.tickets[0]!,
      cash,
    };
  }

  const scan = (door: Agent, body: object) =>
    door('post', '/organizer/check-in/scan').send({ method: 'QR', ...body });

  it('a valid QR is accepted once; the second scan says when it was used', async () => {
    const { door, day1, tickets } = await setup();
    const first = await scan(door, { sessionId: day1, token: tickets[0]!.qrToken }).expect(200);
    expect(first.body.data).toMatchObject({
      result: 'ACCEPTED',
      ticket: { holderName: expect.any(String), status: 'CHECKED_IN' },
    });
    const again = await scan(door, { sessionId: day1, token: tickets[0]!.qrToken }).expect(200);
    expect(again.body.data.result).toBe('ALREADY_USED');
    expect(again.body.data.usedAt).toEqual(expect.any(String));
  });

  it('two doors scanning the same ticket at the same moment admit it once', async () => {
    const { door, day1, tickets } = await setup();
    const results = await Promise.all(
      Array.from({ length: 6 }, () => scan(door, { sessionId: day1, token: tickets[1]!.qrToken })),
    );
    const outcomes = results.map((r) => r.body.data.result).sort();
    expect(outcomes.filter((o) => o === 'ACCEPTED')).toHaveLength(1);
    expect(outcomes.filter((o) => o === 'ALREADY_USED')).toHaveLength(5);
    expect(await prisma.checkIn.count()).toBe(6);
  });

  it('typed codes work however they are written; typos and forged QR codes are refused and recorded', async () => {
    const { door, day1, tickets } = await setup();
    const code = tickets[0]!.code;
    const messy = `${code.slice(0, 4).toLowerCase()} ${code.slice(4)}`.replace(/0/g, 'o');
    expect(
      (await scan(door, { sessionId: day1, code: messy, method: 'CODE' }).expect(200)).body.data
        .result,
    ).toBe('ACCEPTED');

    const typo = code.slice(0, 8) + (code[8] === 'A' ? 'B' : 'A');
    expect(
      (await scan(door, { sessionId: day1, code: typo, method: 'CODE' }).expect(200)).body.data
        .result,
    ).toBe('NOT_FOUND');
    const forged = `${tickets[1]!.id}.${'x'.repeat(43)}`;
    expect(
      (await scan(door, { sessionId: day1, token: forged }).expect(200)).body.data.result,
    ).toBe('NOT_FOUND');
    expect(await prisma.checkIn.groupBy({ by: ['result'], _count: true })).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ result: 'ACCEPTED', _count: 1 }),
        expect.objectContaining({ result: 'NOT_FOUND', _count: 2 }),
      ]),
    );
  });

  it('refuses a ticket for another date (naming it) and a cancelled ticket', async () => {
    const { door, day1, later, tickets } = await setup();
    const wrong = await scan(door, { sessionId: day1, token: later.qrToken }).expect(200);
    expect(wrong.body.data.result).toBe('WRONG_DATE');
    expect(wrong.body.data.message).toMatch(/^Wrong date\. This ticket is for /);
    await prisma.ticket.update({ where: { id: tickets[2]!.id }, data: { status: 'VOID' } });
    expect(
      (await scan(door, { sessionId: day1, token: tickets[2]!.qrToken }).expect(200)).body.data
        .result,
    ).toBe('VOID');
  });

  it('pay-at-the-door tickets are admitted with the cash to collect', async () => {
    const { door, day1, cash } = await setup('org-1', { payAtDoor: true });
    const res = await scan(door, { sessionId: day1, token: cash!.tickets[0]!.qrToken }).expect(200);
    expect(res.body.data).toMatchObject({
      result: 'ACCEPTED',
      collect: { amountMinor: 3000, currency: 'USD' },
      message: 'Valid ticket. Collect US$30.00 for this booking, then let them in.',
    });
  });

  it('undo is audited and the ticket can be scanned again; counts and search follow', async () => {
    const { door, day1, tickets } = await setup();
    await scan(door, { sessionId: day1, token: tickets[0]!.qrToken }).expect(200);
    const stats = await door('get', `/organizer/check-in/sessions/${day1}/stats`).expect(200);
    expect(stats.body.data).toMatchObject({ issued: 3, checkedIn: 1 });

    await door('post', `/organizer/check-in/tickets/${tickets[0]!.id}/undo`)
      .send({ reason: 'Scanned the wrong phone' })
      .expect(200);
    expect(await prisma.auditLog.count({ where: { action: 'CHECK_IN_UNDONE' } })).toBe(1);
    expect(
      (await scan(door, { sessionId: day1, token: tickets[0]!.qrToken }).expect(200)).body.data
        .result,
    ).toBe('ACCEPTED');

    const holder = (await prisma.ticket.findUniqueOrThrow({ where: { id: tickets[0]!.id } }))
      .holderName;
    const found = await door(
      'get',
      `/organizer/check-in/sessions/${day1}/search?q=${encodeURIComponent(holder.split(' ')[0]!)}`,
    ).expect(200);
    expect(found.body.data).toHaveLength(3);
  });

  it("another organizer's tickets are not found, and its dates can't be opened", async () => {
    const a = await setup('org-a');
    const b = await setup('org-b');
    expect(
      (await scan(b.door, { sessionId: b.day1, token: a.tickets[0]!.qrToken }).expect(200)).body
        .data.result,
    ).toBe('NOT_FOUND');
    await scan(b.door, { sessionId: a.day1, token: a.tickets[0]!.qrToken }).expect(404);
    await b.door('get', `/organizer/check-in/sessions/${a.day1}/stats`).expect(404);
  });

  it('staff without the check-in module are refused', async () => {
    const { day1, tickets } = await setup();
    const sales = await signIn(
      PORTAL,
      (
        await createMember(prisma, [
          { role: 'ORGANIZER_STAFF', organizerId: 'org-1', modules: ['ORDERS'] },
        ])
      ).email,
    );
    await scan(sales, { sessionId: day1, token: tickets[0]!.qrToken }).expect(403);
  });

  describe('offline scanners', () => {
    it('register is idempotent; the roster carries only token hashes, and the cash to collect', async () => {
      const { door, day1, tickets, cash } = await setup('org-1', { payAtDoor: true });
      const a = await door('post', '/organizer/scanner-devices')
        .send({ installationId: 'install-0001', name: 'Gate A' })
        .expect(201);
      const b = await door('post', '/organizer/scanner-devices')
        .send({ installationId: 'install-0001', name: 'Gate A' })
        .expect(201);
      expect(b.body.data.id).toBe(a.body.data.id);

      const roster = await door(
        'get',
        `/organizer/check-in/sessions/${day1}/roster?deviceId=${a.body.data.id}`,
      ).expect(200);
      const entry = roster.body.data.find(
        (r: { ticketId: string }) => r.ticketId === tickets[0]!.id,
      );
      expect(entry.tokenHash).toBe(createHash('sha256').update(tickets[0]!.qrToken).digest('hex'));
      expect(JSON.stringify(roster.body.data)).not.toContain(tickets[0]!.qrToken);
      expect(entry.collect).toBeNull();
      const unpaid = roster.body.data.find(
        (r: { ticketId: string }) => r.ticketId === cash!.tickets[0]!.id,
      );
      expect(unpaid.collect).toEqual({ amountMinor: 3000, currency: 'USD' });
    });

    it('a batch sent twice is applied once; the earliest of two offline admissions wins', async () => {
      const { door, day1, tickets } = await setup();
      const gateA = (
        await door('post', '/organizer/scanner-devices')
          .send({ installationId: 'install-A001', name: 'Gate A' })
          .expect(201)
      ).body.data.id;
      const gateB = (
        await door('post', '/organizer/scanner-devices')
          .send({ installationId: 'install-B001', name: 'Gate B' })
          .expect(201)
      ).body.data.id;
      const t = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
      const op = (opId: string, ticketId: string, at: string) => ({
        opId,
        sessionId: day1,
        ticketId,
        method: 'QR',
        scannedAt: at,
      });

      // Gate A syncs first: it admitted ticket 0 at "5 minutes ago" and ticket 1.
      const batchA = {
        deviceId: gateA,
        operations: [op('a1', tickets[0]!.id, t(5)), op('a2', tickets[1]!.id, t(4))],
      };
      const first = await door('post', '/organizer/check-in/sync').send(batchA).expect(200);
      expect(first.body.data).toEqual([
        { opId: 'a1', result: 'ACCEPTED', duplicate: false },
        { opId: 'a2', result: 'ACCEPTED', duplicate: false },
      ]);
      const again = await door('post', '/organizer/check-in/sync').send(batchA).expect(200);
      expect(again.body.data.every((r: { duplicate: boolean }) => r.duplicate)).toBe(true);

      // Gate B had also admitted ticket 0, earlier ("9 minutes ago"), and syncs later.
      const second = await door('post', '/organizer/check-in/sync')
        .send({ deviceId: gateB, operations: [op('b1', tickets[0]!.id, t(9))] })
        .expect(200);
      expect(second.body.data[0].result).toBe('ACCEPTED');
      const records = await prisma.checkIn.findMany({
        where: { ticketId: tickets[0]!.id },
        orderBy: { scannedAt: 'asc' },
      });
      expect(records.map((r) => [r.deviceId, r.result])).toEqual([
        [gateB, 'ACCEPTED'],
        [gateA, 'ALREADY_USED'],
      ]);
    });

    it('a revoked device can no longer download or sync', async () => {
      const { owner, door, day1 } = await setup();
      const device = (
        await door('post', '/organizer/scanner-devices')
          .send({ installationId: 'install-R001', name: 'Lost phone' })
          .expect(201)
      ).body.data.id;
      const boss = await signIn(PORTAL, owner.email);
      await door('post', `/organizer/scanner-devices/${device}/revoke`).expect(403); // CHECK_IN alone can't revoke
      await boss('post', `/organizer/scanner-devices/${device}/revoke`).expect(200);
      await door('get', `/organizer/check-in/sessions/${day1}/roster?deviceId=${device}`).expect(
        403,
      );
      await door('post', '/organizer/check-in/sync')
        .send({ deviceId: device, operations: [] })
        .expect(403);
    });
  });
});
