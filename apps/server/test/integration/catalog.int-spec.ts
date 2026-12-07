import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import {
  bootApp,
  createMember,
  createUser,
  ensureOrganizer,
  resetRedis,
  TEST_PASSWORD,
} from './fixtures';
import { resetData, testPrisma } from './prisma';

const WEB = { 'x-app-context': 'web', origin: 'http://localhost:3000' };
const PORTAL = { 'x-app-context': 'portal', origin: 'http://localhost:3002' };

const day = 86_400_000;
const future = (days: number, hours = 2) => ({
  startsAt: new Date(Date.now() + days * day).toISOString(),
  endsAt: new Date(Date.now() + days * day + hours * 3_600_000).toISOString(),
});

describe('Phase 3A catalog (real Postgres + Redis)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let musicId: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await bootApp();
    prisma = testPrisma();
    musicId = (await prisma.category.findUniqueOrThrow({ where: { slug: 'music' } })).id;
  });
  beforeEach(async () => {
    await resetData(prisma);
    await resetRedis(app);
  });
  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  /** A signed-in agent: cookie header plus a request helper for its app. */
  async function signIn(headers: Record<string, string>, email: string, password = TEST_PASSWORD) {
    const res = await http()
      .post('/api/v1/auth/login')
      .set(headers)
      .send({ email, password })
      .expect(200);
    const cookie = (res.headers['set-cookie'] as unknown as string[])
      .map((c) => c.split(';')[0])
      .join('; ');
    const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string) =>
      http()[method](`/api/v1${path}`).set(headers).set('Cookie', cookie);
    return { cookie, user: res.body.data.user, call };
  }

  const admin = async (role: 'PLATFORM_ADMIN' | 'SUPPORT' = 'PLATFORM_ADMIN') =>
    signIn(PORTAL, (await createMember(prisma, [{ role }])).email);

  /** An owner signed in to the portal, working in a fresh approved organizer. */
  async function owner(organizerId: string, opts: { isTrusted?: boolean } = {}) {
    const user = await createMember(prisma, []);
    await ensureOrganizer(prisma, organizerId, user.id, opts);
    await prisma.membership.create({
      data: { userId: user.id, organizerId, role: 'ORGANIZER_OWNER' },
    });
    return signIn(PORTAL, user.email);
  }

  /** A complete draft made through the API: venue, event, two dates, a paid and a hidden ticket. */
  async function draftEvent(agent: Awaited<ReturnType<typeof owner>>, title = 'Afrobeats Night') {
    const venue = await agent
      .call('post', '/organizer/venues')
      .send({ name: 'EJS Ministerial Complex', address: 'Paynesville', city: 'Monrovia' })
      .expect(201);
    const event = await agent
      .call('post', '/organizer/events')
      .send({
        title,
        summary: 'Live music',
        categoryId: musicId,
        venueId: venue.body.data.id,
        currency: 'USD',
      })
      .expect(201);
    const id = event.body.data.id as string;
    await agent
      .call('post', `/organizer/events/${id}/sessions`)
      .send({ sessions: [future(3), future(10)] })
      .expect(201);
    await agent
      .call('post', `/organizer/events/${id}/ticket-types`)
      .send({
        ticketTypes: [
          { name: 'Regular', priceMinor: 1500, capacity: 200 },
          { name: 'Crew', priceMinor: 0, capacity: 10, isHidden: true },
        ],
      })
      .expect(201);
    return event.body.data as { id: string; slug: string };
  }

  describe('becoming an organizer', () => {
    it('an attendee applies once; a platform admin approves and they own it in the portal', async () => {
      const applicant = await createMember(prisma, []);
      const web = await signIn(WEB, applicant.email);
      const body = {
        name: 'Monrovia Live',
        contactPhone: '0770 123 456',
        contactEmail: 'Hello@MonroviaLive.lr',
        city: 'Monrovia',
      };
      const app1 = await web.call('post', '/organizers/applications').send(body).expect(201);
      expect(app1.body.data).toMatchObject({
        status: 'PENDING',
        contactPhone: '+231770123456',
        contactEmail: 'hello@monrovialive.lr',
      });
      await web.call('post', '/organizers/applications').send(body).expect(409);
      expect(
        (await web.call('get', '/organizers/applications/mine').expect(200)).body.data[0].status,
      ).toBe('PENDING');

      // Support can read the queue but not decide.
      const support = await admin('SUPPORT');
      expect(
        (await support.call('get', '/admin/organizers?status=PENDING').expect(200)).body.data.meta
          .total,
      ).toBe(1);
      await support
        .call('post', `/admin/organizers/${app1.body.data.id}/approve`)
        .send({})
        .expect(403);

      const platform = await admin();
      const approved = await platform
        .call('post', `/admin/organizers/${app1.body.data.id}/approve`)
        .send({})
        .expect(200);
      expect(approved.body.data.activationUrl).toBeNull(); // already has email and password

      const portal = await signIn(PORTAL, applicant.email);
      expect(portal.user).toMatchObject({
        role: 'ORGANIZER_OWNER',
        organizerId: app1.body.data.id,
      });
      expect(portal.user.memberships).toContainEqual(
        expect.objectContaining({ organizerName: 'Monrovia Live' }),
      );
    });

    it('a phone-only applicant gets an activation link and the contact email on approval', async () => {
      const user = await createUser(prisma, { email: null });
      await prisma.membership.create({ data: { userId: user.id, role: 'ATTENDEE' } });
      const org = await prisma.organizer.create({
        data: {
          slug: 'gbarnga-arts',
          name: 'Gbarnga Arts',
          contactPhone: '+231770111222',
          contactEmail: 'arts@gbarnga.lr',
          createdById: user.id,
        },
      });
      const platform = await admin();
      const res = await platform
        .call('post', `/admin/organizers/${org.id}/approve`)
        .send({})
        .expect(200);
      const token = new URL(res.body.data.activationUrl).searchParams.get('token');
      expect(res.body.data.activationUrl).toMatch(/^http:\/\/localhost:3002\/activate\?token=/);

      await http()
        .post('/api/v1/auth/activate')
        .set(PORTAL)
        .send({ token, password: 'a brand new password' })
        .expect(200);
      const portal = await signIn(PORTAL, 'arts@gbarnga.lr', 'a brand new password');
      expect(portal.user.organizerId).toBe(org.id);
    });

    it('suspending an organizer cuts its team off at once and hides its events', async () => {
      const agent = await owner('org-s', { isTrusted: true });
      const event = await draftEvent(agent);
      await agent.call('post', `/organizer/events/${event.id}/submit`).expect(200);
      await http().get(`/api/v1/public/events/${event.slug}`).expect(200);

      const platform = await admin();
      await platform
        .call('post', '/admin/organizers/org-s/suspend')
        .send({ note: 'Reported as fake' })
        .expect(200);
      await agent.call('get', '/organizer/events').expect(403);
      await http().get(`/api/v1/public/events/${event.slug}`).expect(404);
    });
  });

  describe('event lifecycle through the API', () => {
    it('draft → review → approved → public, with hidden tickets left out', async () => {
      const agent = await owner('org-1');
      const event = await draftEvent(agent);
      expect((await http().get('/api/v1/public/events').expect(200)).body.data.meta.total).toBe(0);

      const submitted = await agent
        .call('post', `/organizer/events/${event.id}/submit`)
        .expect(200);
      expect(submitted.body.data.status).toBe('PENDING_REVIEW');
      // Changes wait until it's withdrawn from review.
      await agent
        .call('patch', `/organizer/events/${event.id}`)
        .send({ title: 'New title' })
        .expect(409);

      const platform = await admin();
      const queue = await platform.call('get', '/admin/events').expect(200);
      expect(queue.body.data.items.map((e: { id: string }) => e.id)).toEqual([event.id]);
      await platform.call('post', `/admin/events/${event.id}/approve`).send({}).expect(200);

      const list = await http().get('/api/v1/public/events').expect(200);
      expect(list.body.data.items).toEqual([
        expect.objectContaining({
          slug: event.slug,
          minPriceMinor: 1500,
          maxPriceMinor: 1500,
          city: 'Monrovia',
          currency: 'USD',
        }),
      ]);
      const detail = await http().get(`/api/v1/public/events/${event.slug}`).expect(200);
      expect(detail.body.data.ticketTypes.map((t: { name: string }) => t.name)).toEqual([
        'Regular',
      ]);
      expect(detail.body.data.sessions).toHaveLength(2);
      expect(JSON.stringify(detail.body.data)).not.toMatch(
        /organizerId|createdById|contactPhone|isHidden/,
      );
    });

    it('a trusted organizer publishes straight away', async () => {
      const agent = await owner('org-t', { isTrusted: true });
      const event = await draftEvent(agent);
      expect(
        (await agent.call('post', `/organizer/events/${event.id}/submit`).expect(200)).body.data
          .status,
      ).toBe('PUBLISHED');
    });

    it('says what is missing when a draft is submitted too early', async () => {
      const agent = await owner('org-1');
      const draft = await agent
        .call('post', '/organizer/events')
        .send({ title: 'Empty', categoryId: musicId, currency: 'LRD' })
        .expect(201);
      const res = await agent
        .call('post', `/organizer/events/${draft.body.data.id}/submit`)
        .expect(400);
      expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual([
        'venueId',
        'sessions',
        'ticketTypes',
      ]);
    });

    it('a rejected event goes back to draft with the reason', async () => {
      const agent = await owner('org-1');
      const event = await draftEvent(agent);
      await agent.call('post', `/organizer/events/${event.id}/submit`).expect(200);
      const platform = await admin();
      await platform
        .call('post', `/admin/events/${event.id}/reject`)
        .send({ note: 'Add the start time to the summary' })
        .expect(200);
      const mine = await agent.call('get', `/organizer/events/${event.id}`).expect(200);
      expect(mine.body.data).toMatchObject({
        status: 'DRAFT',
        reviewNote: 'Add the start time to the summary',
      });
    });
  });

  describe('rules enforced by Postgres (not just the service)', () => {
    async function rawEvent(status?: 'PUBLISHED') {
      const user = await createUser(prisma);
      await ensureOrganizer(prisma, 'org-db', user.id);
      const event = await prisma.event.create({
        data: {
          organizerId: 'org-db',
          slug: `raw-${Date.now()}`,
          title: 'Raw',
          categoryId: musicId,
          currency: 'USD',
          isOnline: true,
          createdById: user.id,
        },
      });
      if (status) {
        await prisma.eventSession.create({ data: { eventId: event.id, ...future(5) } });
        await prisma.ticketType.create({
          data: { eventId: event.id, name: 'GA', priceMinor: 0, capacity: 5 },
        });
        await prisma.event.update({ where: { id: event.id }, data: { status } });
      }
      return event;
    }

    it('EVENT_TRANSITION_INVALID: no starting published, no jumping back from archived', async () => {
      const user = await createUser(prisma);
      await ensureOrganizer(prisma, 'org-db', user.id);
      await expect(
        prisma.event.create({
          data: {
            organizerId: 'org-db',
            slug: 'x1',
            title: 'X',
            categoryId: musicId,
            currency: 'USD',
            status: 'PUBLISHED',
            createdById: user.id,
          },
        }),
      ).rejects.toThrow(/EVENT_TRANSITION_INVALID/);
      const event = await rawEvent('PUBLISHED');
      await prisma.event.update({ where: { id: event.id }, data: { status: 'CANCELLED' } });
      await prisma.event.update({ where: { id: event.id }, data: { status: 'ARCHIVED' } });
      await expect(
        prisma.event.update({ where: { id: event.id }, data: { status: 'PUBLISHED' } }),
      ).rejects.toThrow(/EVENT_TRANSITION_INVALID/);
    });

    it('EVENT_INCOMPLETE: publishing needs dates and tickets', async () => {
      const event = await rawEvent();
      await expect(
        prisma.event.update({ where: { id: event.id }, data: { status: 'PUBLISHED' } }),
      ).rejects.toThrow(/EVENT_INCOMPLETE/);
    });

    it('EVENT_CANCELLED: no new dates or tickets on a cancelled event', async () => {
      const event = await rawEvent('PUBLISHED');
      await prisma.event.update({ where: { id: event.id }, data: { status: 'CANCELLED' } });
      await expect(
        prisma.eventSession.create({ data: { eventId: event.id, ...future(2) } }),
      ).rejects.toThrow(/EVENT_CANCELLED/);
      await expect(
        prisma.ticketType.updateMany({ where: { eventId: event.id }, data: { priceMinor: 100 } }),
      ).rejects.toThrow(/EVENT_CANCELLED/);
    });

    it('EVENT_CURRENCY_LOCKED once published', async () => {
      const event = await rawEvent('PUBLISHED');
      await expect(
        prisma.event.update({ where: { id: event.id }, data: { currency: 'LRD' } }),
      ).rejects.toThrow(/EVENT_CURRENCY_LOCKED/);
    });

    it('TICKET_TYPE_SESSION_MISMATCH and the CHECKs on dates and prices', async () => {
      const a = await rawEvent('PUBLISHED');
      const b = await rawEvent();
      const bSession = await prisma.eventSession.create({ data: { eventId: b.id, ...future(4) } });
      await expect(
        prisma.ticketType.create({
          data: { eventId: a.id, sessionId: bSession.id, name: 'X', priceMinor: 0, capacity: 1 },
        }),
      ).rejects.toThrow(/TICKET_TYPE_SESSION_MISMATCH/);
      const t = new Date(Date.now() + 5 * day);
      await expect(
        prisma.eventSession.create({ data: { eventId: b.id, startsAt: t, endsAt: t } }),
      ).rejects.toThrow(/event_sessions_ends_after_start/);
      await expect(
        prisma.ticketType.create({
          data: { eventId: b.id, name: 'X', priceMinor: -1, capacity: 1 },
        }),
      ).rejects.toThrow(/ticket_types_price_not_negative/);
    });
  });

  describe('tenant isolation and modules', () => {
    it("organizer B can't see or change organizer A's event (404, not 403)", async () => {
      const a = await owner('org-a');
      const event = await draftEvent(a);
      const b = await owner('org-b');
      await b.call('get', `/organizer/events/${event.id}`).expect(404);
      await b
        .call('patch', `/organizer/events/${event.id}`)
        .send({ title: 'Hijacked' })
        .expect(404);
      await b
        .call('post', `/organizer/events/${event.id}/sessions`)
        .send({ sessions: [future(1)] })
        .expect(404);
    });

    it('staff need TICKETING for ticket types and EVENTS for dates', async () => {
      const a = await owner('org-a');
      const event = await draftEvent(a);
      const eventsOnly = await signIn(
        PORTAL,
        (
          await createMember(prisma, [
            { role: 'ORGANIZER_STAFF', organizerId: 'org-a', modules: ['EVENTS'] },
          ])
        ).email,
      );
      const tickets = { ticketTypes: [{ name: 'VIP', priceMinor: 5000, capacity: 20 }] };
      const refused = await eventsOnly
        .call('post', `/organizer/events/${event.id}/ticket-types`)
        .send(tickets)
        .expect(403);
      expect(refused.body.message).toContain('Tickets and pricing');
      await eventsOnly
        .call('post', `/organizer/events/${event.id}/sessions`)
        .send({ sessions: [future(20)] })
        .expect(201);

      const ticketing = await signIn(
        PORTAL,
        (
          await createMember(prisma, [
            { role: 'ORGANIZER_STAFF', organizerId: 'org-a', modules: ['TICKETING'] },
          ])
        ).email,
      );
      await ticketing
        .call('post', `/organizer/events/${event.id}/ticket-types`)
        .send(tickets)
        .expect(201);
      await ticketing
        .call('post', `/organizer/events/${event.id}/cancel`)
        .send({ reason: 'Rain' })
        .expect(403);
    });
  });

  describe('team and organizer switching', () => {
    it('an invite returns an activation link; the new member signs in with their modules', async () => {
      const agent = await owner('org-1');
      const invite = await agent
        .call('post', '/organizer/team')
        .send({
          email: 'door@test.latike',
          firstName: 'Door',
          lastName: 'Keeper',
          modules: ['CHECK_IN'],
          title: 'Door staff',
        })
        .expect(201);
      const token = new URL(invite.body.data.activationUrl).searchParams.get('token');
      await http()
        .post('/api/v1/auth/activate')
        .set(PORTAL)
        .send({ token, password: 'door keeper pass' })
        .expect(200);
      const staff = await signIn(PORTAL, 'door@test.latike', 'door keeper pass');
      expect(staff.user).toMatchObject({ role: 'ORGANIZER_STAFF', organizerId: 'org-1' });

      const team = await agent.call('get', '/organizer/team').expect(200);
      expect(team.body.data).toContainEqual(
        expect.objectContaining({
          title: 'Door staff',
          user: expect.objectContaining({ activated: true }),
        }),
      );
      expect(JSON.stringify(team.body.data)).not.toContain('passwordHash');
    });

    it('staff with TEAM can only give access they hold, and not change their own', async () => {
      await owner('org-1');
      const lead = await createMember(prisma, [
        { role: 'ORGANIZER_STAFF', organizerId: 'org-1', modules: ['TEAM', 'CHECK_IN'] },
      ]);
      const agent = await signIn(PORTAL, lead.email);
      const body = { email: 'x@test.latike', firstName: 'X', lastName: 'Y', modules: ['FINANCE'] };
      expect(
        (await agent.call('post', '/organizer/team').send(body).expect(403)).body.message,
      ).toContain('Refunds and payouts');
      const mine = await prisma.membership.findFirstOrThrow({ where: { userId: lead.id } });
      await agent
        .call('patch', `/organizer/team/${mine.id}`)
        .send({ modules: ['TEAM', 'CHECK_IN', 'FINANCE'] })
        .expect(403);
    });

    it('switches the session to another organizer the user belongs to, and refuses others', async () => {
      const user = await createMember(prisma, [
        { role: 'ORGANIZER_OWNER', organizerId: 'org-a' },
        { role: 'ORGANIZER_STAFF', organizerId: 'org-b', modules: ['CHECK_IN'] },
      ]);
      const agent = await signIn(PORTAL, user.email);
      expect(agent.user.organizerId).toBe('org-b'); // assigned last
      await agent.call('post', '/organizer/events/x/cancel').send({ reason: 'test' }).expect(403); // staff in org-b

      const res = await agent
        .call('post', '/auth/switch-organizer')
        .send({ organizerId: 'org-a' })
        .expect(200);
      expect(res.body.data.user).toMatchObject({ role: 'ORGANIZER_OWNER', organizerId: 'org-a' });
      const cookie = [
        agent.cookie,
        ...(res.headers['set-cookie'] as unknown as string[]).map((c) => c.split(';')[0]),
      ].join('; ');
      const me = await http().get('/api/v1/auth/me').set(PORTAL).set('Cookie', cookie).expect(200);
      expect(me.body.data.user.organizerId).toBe('org-a');

      await ensureOrganizer(prisma, 'org-c', user.id);
      await agent.call('post', '/auth/switch-organizer').send({ organizerId: 'org-c' }).expect(403);
    });
  });

  describe('public listing', () => {
    it('filters by free, category and search, soonest first, with pagination', async () => {
      const agent = await owner('org-p', { isTrusted: true });
      const paid = await draftEvent(agent, 'Jazz Evening');
      const free = await agent
        .call('post', '/organizer/events')
        .send({
          title: 'Community Clean-up',
          categoryId: (await prisma.category.findUniqueOrThrow({ where: { slug: 'community' } }))
            .id,
          isOnline: true,
          currency: 'LRD',
        })
        .expect(201);
      await agent
        .call('post', `/organizer/events/${free.body.data.id}/sessions`)
        .send({ sessions: [future(1)] })
        .expect(201);
      await agent
        .call('post', `/organizer/events/${free.body.data.id}/ticket-types`)
        .send({ ticketTypes: [{ name: 'RSVP', priceMinor: 0, capacity: 50 }] })
        .expect(201);
      for (const id of [paid.id, free.body.data.id])
        await agent.call('post', `/organizer/events/${id}/submit`).expect(200);

      const titles = async (qs: string) =>
        (await http().get(`/api/v1/public/events${qs}`).expect(200)).body.data.items.map(
          (e: { title: string }) => e.title,
        );
      expect(await titles('')).toEqual(['Community Clean-up', 'Jazz Evening']); // tomorrow before in 3 days
      expect(await titles('?free=true')).toEqual(['Community Clean-up']);
      expect(await titles('?category=music')).toEqual(['Jazz Evening']);
      expect(await titles('?q=jazz')).toEqual(['Jazz Evening']);
      expect(await titles('?q=100%25')).toEqual([]);
      const page2 = await http().get('/api/v1/public/events?limit=1&page=2').expect(200);
      expect(page2.body.data.meta).toEqual({ page: 2, limit: 1, total: 2, totalPages: 2 });
      expect(page2.body.data.items[0].title).toBe('Jazz Evening');

      const org = await http().get('/api/v1/public/organizers/org-p-slug').expect(200);
      expect(org.body.data.events).toHaveLength(2);
      expect((await http().get('/api/v1/public/categories').expect(200)).body.data).toHaveLength(
        10,
      );
    });
  });
});
