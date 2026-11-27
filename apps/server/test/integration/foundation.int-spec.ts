import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { bootApp, createUser } from './fixtures';
import { resetData, testPrisma } from './prisma';

describe('Phase 1 foundation (real Postgres + Redis)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;

  beforeAll(async () => {
    app = await bootApp();
    prisma = testPrisma();
  });
  beforeEach(() => resetData(prisma));
  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('response contract', () => {
    it('wraps success: GET /api/v1/health', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
      expect(res.body).toEqual({
        success: true,
        data: { status: 'ok', database: 'up', redis: 'up' },
        timestamp: expect.any(String),
      });
    });

    it('wraps errors: an unknown route', async () => {
      const res = await request(app.getHttpServer()).post('/api/v1/nope').expect(404);
      expect(res.body).toMatchObject({
        success: false,
        errorCode: 'NOT_FOUND',
        message: 'There is nothing at this address. Check the link and try again.',
        path: '/api/v1/nope',
      });
    });

    it('answers malformed JSON with a 400, not a 500', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/health')
        .set('Content-Type', 'application/json')
        .send('{"broken":')
        .expect(400);
      expect(res.body.errorCode).toBe('BAD_REQUEST');
    });
  });

  describe('schema rules enforced by Postgres', () => {
    it('refuses a user with neither email nor phone', async () => {
      await expect(createUser(prisma, { email: null, phone: null })).rejects.toThrow(
        /users_email_or_phone/,
      );
    });

    it('accepts phone-only and email-only users', async () => {
      await expect(createUser(prisma, { email: null })).resolves.toMatchObject({ email: null });
      await expect(createUser(prisma, { phone: null })).resolves.toMatchObject({ phone: null });
    });

    it('refuses a phone number that is not E.164', async () => {
      await expect(createUser(prisma, { phone: '0770123456' })).rejects.toThrow(/users_phone_e164/);
    });

    it('refuses an email that is not lower-case', async () => {
      await expect(createUser(prisma, { email: 'Ama@Example.com' })).rejects.toThrow(
        /users_email_lowercase/,
      );
    });

    it('lets a user hold a platform role only once, even with a null organizer', async () => {
      const user = await createUser(prisma);
      await prisma.membership.create({ data: { userId: user.id, role: 'SUPPORT' } });
      await expect(
        prisma.membership.create({ data: { userId: user.id, role: 'SUPPORT' } }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('refuses to delete a user who has audit history', async () => {
      const user = await createUser(prisma);
      await prisma.auditLog.create({
        data: { userId: user.id, action: 'USER_CREATED', entityType: 'User', entityId: user.id },
      });
      await expect(prisma.user.delete({ where: { id: user.id } })).rejects.toMatchObject({
        code: 'P2003',
      });
    });
  });
});
