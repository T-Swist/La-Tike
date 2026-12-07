import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PrismaClient } from '@prisma/client';
import request, { type Response } from 'supertest';
import { ActivationService } from '../../src/auth/services/activation.service';
import { BaseAccess, Modules } from '../../src/common/decorators/modules.decorator';
import { Roles } from '../../src/common/decorators/roles.decorator';
import {
  bootApp,
  CapturedSms,
  createMember,
  createUser,
  ensureOrganizer,
  resetRedis,
  TEST_PASSWORD,
} from './fixtures';
import { resetData, testPrisma } from './prisma';

/** Test-only organizer endpoints, to exercise the guards through the real pipeline. */
@Controller('test-organizer')
@Roles('ORGANIZER_OWNER', 'ORGANIZER_STAFF')
class ProbeController {
  @Get('tickets')
  @Modules('TICKETING')
  tickets() {
    return { ok: true };
  }

  @Get('events')
  @BaseAccess()
  events() {
    return { ok: true };
  }

  @Get('owner')
  @Roles('ORGANIZER_OWNER')
  owner() {
    return { ok: true };
  }
}

const WEB = { 'x-app-context': 'web', origin: 'http://localhost:3000' };
const PORTAL = { 'x-app-context': 'portal', origin: 'http://localhost:3002' };
const MOBILE = { 'x-app-context': 'mobile' };

/** name -> { value, attributes } from Set-Cookie. */
function setCookies(res: Response): Record<string, { value: string; attrs: string }> {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  return Object.fromEntries(
    (raw ?? []).map((line) => {
      const [pair = '', ...attrs] = line.split('; ');
      const i = pair.indexOf('=');
      return [
        pair.slice(0, i),
        { value: decodeURIComponent(pair.slice(i + 1)), attrs: attrs.join('; ') },
      ];
    }),
  );
}

const cookieHeader = (cookies: Record<string, { value: string }>) =>
  Object.entries(cookies)
    .filter(([, c]) => c.value)
    .map(([name, c]) => `${name}=${encodeURIComponent(c.value)}`)
    .join('; ');

describe('Phase 2 auth and access (real Postgres + Redis)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  const sms = new CapturedSms();
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await bootApp({ controllers: [ProbeController], sms });
    prisma = testPrisma();
  });
  beforeEach(async () => {
    await resetData(prisma);
    await resetRedis(app);
    sms.sent.length = 0;
  });
  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  const login = (headers: Record<string, string>, email: string, password = TEST_PASSWORD) =>
    http().post('/api/v1/auth/login').set(headers).send({ email, password });

  describe('email and password', () => {
    it('web: sets att_ cookies (HttpOnly, Lax), returns no tokens, and /me works', async () => {
      const user = await createMember(prisma, []);
      const res = await login(WEB, user.email.toUpperCase()).expect(200);

      expect(res.body.data.tokens).toBeUndefined();
      expect(res.body.data.user).toMatchObject({
        id: user.id,
        role: 'ATTENDEE',
        organizerId: null,
      });
      const cookies = setCookies(res);
      expect(Object.keys(cookies).sort()).toEqual([
        'att_access_token',
        'att_refresh_token',
        'att_sid',
      ]);
      for (const c of Object.values(cookies))
        expect(c.attrs).toMatch(/HttpOnly.*SameSite=Lax|SameSite=Lax.*HttpOnly/);

      const me = await http()
        .get('/api/v1/auth/me')
        .set(WEB)
        .set('Cookie', cookieHeader(cookies))
        .expect(200);
      expect(me.body.data.user.memberships).toEqual([
        { role: 'ATTENDEE', organizerId: null, organizerName: null, modules: [], title: null },
      ]);
    });

    it('mobile: returns tokens in the body and no cookies; Bearer works', async () => {
      const user = await createMember(prisma, []);
      const res = await login(MOBILE, user.email).expect(200);
      expect(res.headers['set-cookie']).toBeUndefined();
      const { accessToken } = res.body.data.tokens;
      await http()
        .get('/api/v1/auth/me')
        .set(MOBILE)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
    });

    it('answers a wrong password and an unknown email the same way', async () => {
      const user = await createMember(prisma, []);
      const wrong = await login(WEB, user.email, 'not the password').expect(401);
      const unknown = await login(WEB, 'nobody@test.latike').expect(401);
      expect(wrong.body.message).toBe('Email or password is incorrect.');
      expect(unknown.body.message).toBe(wrong.body.message);
    });

    it('locks the account after 5 wrong passwords, even for the right one', async () => {
      const user = await createMember(prisma, []);
      for (let i = 0; i < 5; i += 1) await login(WEB, user.email, 'wrong password!').expect(401);
      const res = await login(WEB, user.email).expect(429);
      expect(res.body.errorCode).toBe('TOO_MANY_REQUESTS');
    });

    it('refuses a disabled account', async () => {
      const user = await createMember(prisma, []);
      await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
      await login(WEB, user.email).expect(403);
    });

    it('refuses a sign-in that names no app', async () => {
      const user = await createMember(prisma, []);
      await login({}, user.email).expect(400);
    });
  });

  describe('which app a user may enter', () => {
    it('refuses an attendee-only account in the portal before any cookie is set', async () => {
      const user = await createMember(prisma, [{ role: 'ATTENDEE' }]);
      const res = await login(PORTAL, user.email).expect(403);
      expect(res.body.errorCode).toBe('WRONG_APP');
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('signs organizer staff into the portal in their organizer, with unprefixed cookies', async () => {
      const user = await createMember(prisma, [
        { role: 'ORGANIZER_STAFF', organizerId: 'org-1', modules: ['CHECK_IN'] },
      ]);
      const res = await login(PORTAL, user.email).expect(200);
      expect(res.body.data.user).toMatchObject({ role: 'ORGANIZER_STAFF', organizerId: 'org-1' });
      expect(Object.keys(setCookies(res)).sort()).toEqual(['access_token', 'refresh_token', 'sid']);
    });

    it('gives staff the attendee role when they sign in to web', async () => {
      const user = await createMember(prisma, [{ role: 'ORGANIZER_OWNER', organizerId: 'org-1' }]);
      await login(WEB, user.email).expect(200);
      const roles = await prisma.membership.findMany({
        where: { userId: user.id },
        select: { role: true },
      });
      expect(roles.map((r) => r.role).sort()).toEqual(['ATTENDEE', 'ORGANIZER_OWNER']);
    });
  });

  describe('sessions', () => {
    async function webSession() {
      const user = await createMember(prisma, []);
      const res = await login(WEB, user.email).expect(200);
      return { user, cookies: setCookies(res) };
    }
    const refresh = (cookies: Record<string, { value: string }>) =>
      http().post('/api/v1/auth/refresh').set(WEB).set('Cookie', cookieHeader(cookies));

    it('logout ends the session at once: the old access token stops working', async () => {
      const { cookies } = await webSession();
      await http()
        .post('/api/v1/auth/logout')
        .set(WEB)
        .set('Cookie', cookieHeader(cookies))
        .expect(200);
      const me = await http()
        .get('/api/v1/auth/me')
        .set(WEB)
        .set('Cookie', cookieHeader(cookies))
        .expect(401);
      expect(me.body.message).toBe('Your session has ended. Please sign in again.');
    });

    it('refresh rotates the refresh token and issues a working access token', async () => {
      const { cookies } = await webSession();
      const res = await refresh(cookies).expect(200);
      const next = { ...cookies, ...setCookies(res) };
      expect(next.att_refresh_token!.value).not.toBe(cookies.att_refresh_token!.value);
      await http().get('/api/v1/auth/me').set(WEB).set('Cookie', cookieHeader(next)).expect(200);
    });

    it('two tabs refreshing with the same token at the same moment both succeed', async () => {
      const { cookies } = await webSession();
      const [a, b] = await Promise.all([refresh(cookies), refresh(cookies)]);
      expect([a.status, b.status]).toEqual([200, 200]);
    });

    it('a refresh token used after it was replaced twice ends the session (theft)', async () => {
      const { cookies } = await webSession();
      const first = { ...cookies, ...setCookies(await refresh(cookies).expect(200)) };
      await refresh(first).expect(200);
      await refresh(cookies).expect(401); // the original token: neither current nor previous
      const me = await http()
        .get('/api/v1/auth/me')
        .set(WEB)
        .set('Cookie', cookieHeader(first))
        .expect(401);
      expect(me.body.errorCode).toBe('UNAUTHORIZED');
    });

    it('mobile refreshes with the tokens in the body', async () => {
      const user = await createMember(prisma, []);
      const { tokens } = (await login(MOBILE, user.email).expect(200)).body.data;
      const res = await http()
        .post('/api/v1/auth/refresh')
        .set(MOBILE)
        .send({ sessionId: tokens.sessionId, refreshToken: tokens.refreshToken })
        .expect(200);
      expect(res.body.data.tokens.refreshToken).not.toBe(tokens.refreshToken);
    });

    it('logout-all ends every session of the user', async () => {
      const user = await createMember(prisma, []);
      const phone = (await login(MOBILE, user.email).expect(200)).body.data.tokens;
      const browser = setCookies(await login(WEB, user.email).expect(200));
      await http()
        .post('/api/v1/auth/logout-all')
        .set(WEB)
        .set('Cookie', cookieHeader(browser))
        .expect(200);
      await http()
        .get('/api/v1/auth/me')
        .set(MOBILE)
        .set('Authorization', `Bearer ${phone.accessToken}`)
        .expect(401);
    });
  });

  describe('phone sign-in codes', () => {
    const phone = '+231770555123';
    const requestCode = (headers = WEB) =>
      http().post('/api/v1/auth/otp/request').set(headers).send({ phone: '0770 555 123' });
    const verify = (body: Record<string, string>, headers = WEB) =>
      http()
        .post('/api/v1/auth/otp/verify')
        .set(headers)
        .send({ phone: '0770555123', ...body });

    it('creates an account on first use, asking for the name without using up the code', async () => {
      await requestCode().expect(200);
      const code = sms.lastCode(phone);

      const ask = await verify({ code }).expect(400);
      expect(ask.body.errorCode).toBe('VALIDATION_ERROR');
      expect(ask.body.errors.map((e: { field: string }) => e.field)).toEqual([
        'firstName',
        'lastName',
      ]);

      const res = await verify({ code, firstName: 'Musu', lastName: 'Kollie' }).expect(200);
      expect(res.body.data.user).toMatchObject({
        phone,
        firstName: 'Musu',
        role: 'ATTENDEE',
        email: null,
      });
      expect(Object.keys(setCookies(res))).toContain('att_access_token');

      const again = await verify({ code }).expect(400);
      expect(again.body.errorCode).toBe('OTP_EXPIRED');
    });

    it('signs an existing user in without asking for a name', async () => {
      const user = await createUser(prisma, { phone, email: null });
      await requestCode().expect(200);
      const res = await verify({ code: sms.lastCode(phone) }).expect(200);
      expect(res.body.data.user.id).toBe(user.id);
    });

    it('ends the code after 5 wrong tries', async () => {
      await createUser(prisma, { phone, email: null });
      await requestCode().expect(200);
      const code = sms.lastCode(phone);
      const wrong = code === '000000' ? '111111' : '000000';
      for (let i = 0; i < 4; i += 1) {
        expect((await verify({ code: wrong }).expect(400)).body.errorCode).toBe('OTP_INVALID');
      }
      expect((await verify({ code: wrong }).expect(400)).body.errorCode).toBe('OTP_EXPIRED');
      expect((await verify({ code }).expect(400)).body.errorCode).toBe('OTP_EXPIRED');
    });

    it('sends at most 3 codes per number per 15 minutes', async () => {
      for (let i = 0; i < 3; i += 1) await requestCode().expect(200);
      expect((await requestCode().expect(429)).body.errorCode).toBe('TOO_MANY_REQUESTS');
    });

    it('refuses phone sign-in in the portal', async () => {
      expect((await requestCode(PORTAL).expect(403)).body.errorCode).toBe('WRONG_APP');
      expect(sms.sent).toHaveLength(0);
    });

    it('refuses a number that is not a phone number', async () => {
      const res = await http()
        .post('/api/v1/auth/otp/request')
        .set(WEB)
        .send({ phone: '12345' })
        .expect(400);
      expect(res.body.errors[0].field).toBe('phone');
    });
  });

  describe('sign-up and activation', () => {
    it('registers an attendee with email and signs them in', async () => {
      const body = {
        email: 'Fatu@Test.Latike',
        password: 'long enough pw',
        firstName: 'Fatu',
        lastName: 'Doe',
      };
      const res = await http().post('/api/v1/auth/register').set(WEB).send(body).expect(201);
      expect(res.body.data.user).toMatchObject({ email: 'fatu@test.latike', role: 'ATTENDEE' });

      const dup = await http().post('/api/v1/auth/register').set(WEB).send(body).expect(409);
      expect(dup.body.errors[0].field).toBe('email');
    });

    it('validates sign-up fields with the shared schema', async () => {
      const res = await http()
        .post('/api/v1/auth/register')
        .set(WEB)
        .send({ email: 'x', password: 'short', firstName: '', lastName: 'Doe' })
        .expect(400);
      expect(res.body.errors.map((e: { field: string }) => e.field).sort()).toEqual([
        'email',
        'firstName',
        'password',
      ]);
    });

    it('activation sets the password once; the link then stops working', async () => {
      const invited = await createUser(prisma);
      await ensureOrganizer(prisma, 'org-1', invited.id);
      await prisma.membership.create({
        data: { userId: invited.id, role: 'ORGANIZER_STAFF', organizerId: 'org-1' },
      });
      const token = await app.get(ActivationService).issue(invited.id);

      await http()
        .post('/api/v1/auth/activate')
        .set(PORTAL)
        .send({ token, password: 'my new password' })
        .expect(200);
      await login(PORTAL, invited.email!, 'my new password').expect(200);
      await http()
        .post('/api/v1/auth/activate')
        .set(PORTAL)
        .send({ token, password: 'another password' })
        .expect(400);
    });

    it('refuses an expired activation link', async () => {
      const invited = await createUser(prisma);
      const token = await app.get(ActivationService).issue(invited.id, -1);
      await http()
        .post('/api/v1/auth/activate')
        .set(PORTAL)
        .send({ token, password: 'my new password' })
        .expect(400);
    });
  });

  describe('organizer staff modules (through the real guards)', () => {
    async function portalCookies(memberships: Parameters<typeof createMember>[1]) {
      const user = await createMember(prisma, memberships);
      return {
        user,
        cookie: cookieHeader(setCookies(await login(PORTAL, user.email).expect(200))),
      };
    }
    const get = (path: string, cookie: string) =>
      http().get(`/api/v1/test-organizer/${path}`).set(PORTAL).set('Cookie', cookie);

    it('lets staff use their module and base reads, and names the module they lack', async () => {
      const { cookie } = await portalCookies([
        { role: 'ORGANIZER_STAFF', organizerId: 'org-1', modules: ['CHECK_IN'] },
      ]);
      await get('events', cookie).expect(200);
      const refused = await get('tickets', cookie).expect(403);
      expect(refused.body.message).toContain('Tickets and pricing');
      await get('owner', cookie).expect(403);
    });

    it('a removed module takes effect on the next request', async () => {
      const { user, cookie } = await portalCookies([
        { role: 'ORGANIZER_STAFF', organizerId: 'org-1', modules: ['TICKETING'] },
      ]);
      await get('tickets', cookie).expect(200);
      await prisma.membership.updateMany({ where: { userId: user.id }, data: { modules: [] } });
      await get('tickets', cookie).expect(403);
    });

    it('an owner elsewhere is only staff in the organizer they work in', async () => {
      const { cookie } = await portalCookies([
        { role: 'ORGANIZER_OWNER', organizerId: 'org-a' },
        { role: 'ORGANIZER_STAFF', organizerId: 'org-b', modules: ['CHECK_IN'] },
      ]);
      // org-b was assigned last, so the session works in org-b.
      await get('owner', cookie).expect(403);
    });

    it('refuses an attendee on organizer endpoints', async () => {
      const user = await createMember(prisma, []);
      const cookie = cookieHeader(setCookies(await login(WEB, user.email).expect(200)));
      await http().get('/api/v1/test-organizer/events').set(WEB).set('Cookie', cookie).expect(403);
    });
  });

  describe('CSRF', () => {
    async function webCookie() {
      const user = await createMember(prisma, []);
      return cookieHeader(setCookies(await login(WEB, user.email).expect(200)));
    }

    it('refuses a cookie-signed request from another site', async () => {
      const cookie = await webCookie();
      await http()
        .post('/api/v1/auth/logout')
        .set({ 'x-app-context': 'web', origin: 'https://evil.example' })
        .set('Cookie', cookie)
        .expect(403);
    });

    it('refuses a cookie-signed request with no origin at all', async () => {
      const cookie = await webCookie();
      await http()
        .post('/api/v1/auth/logout')
        .set({ 'x-app-context': 'web' })
        .set('Cookie', cookie)
        .expect(403);
    });

    it('allows a Bearer request with no origin (mobile, scanner)', async () => {
      const user = await createMember(prisma, []);
      const { accessToken } = (await login(MOBILE, user.email).expect(200)).body.data.tokens;
      await http()
        .post('/api/v1/auth/logout')
        .set(MOBILE)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
    });

    it('refuses sign-in posted from another site', async () => {
      const user = await createMember(prisma, []);
      await login({ 'x-app-context': 'web', origin: 'https://evil.example' }, user.email).expect(
        403,
      );
    });
  });
});
