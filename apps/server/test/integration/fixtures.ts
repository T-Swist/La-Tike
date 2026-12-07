import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PlatformRole, OrganizerModule } from '@latike/types';
import type { PrismaClient } from '@prisma/client';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { hashPassword } from '../../src/auth/services/password';
import { SMS_SERVICE, type SmsService } from '../../src/auth/sms/sms.service';
import { RedisService } from '../../src/redis/redis.service';
import { TEST_REDIS_DB } from './env';

/** Collects texts instead of sending them, so tests can read sign-in codes. */
export class CapturedSms implements SmsService {
  readonly sent: Array<{ to: string; text: string }> = [];

  async send(to: string, text: string): Promise<void> {
    this.sent.push({ to, text });
  }

  /** The code in the latest text to `to`. */
  lastCode(to: string): string {
    const text = [...this.sent].reverse().find((m) => m.to === to)?.text ?? '';
    const code = /\b(\d{6})\b/.exec(text)?.[1];
    if (!code) throw new Error(`No code was sent to ${to}`);
    return code;
  }
}

/** The real app with the same pipeline as main.ts, on the test database. */
export async function bootApp(
  options: { controllers?: Type[]; sms?: SmsService } = {},
): Promise<NestExpressApplication> {
  let builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers ?? [],
  });
  if (options.sms) builder = builder.overrideProvider(SMS_SERVICE).useValue(options.sms);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    rawBody: true,
    logger: false,
  });
  configureApp(app);
  await app.init();
  return app;
}

/** Empties the test Redis database (sessions, codes, rate limits). Refuses any other database. */
export async function resetRedis(app: NestExpressApplication): Promise<void> {
  const { client } = app.get(RedisService);
  if (client.options.db !== TEST_REDIS_DB) {
    throw new Error(
      `Refusing to flush Redis database ${client.options.db}; tests use ${TEST_REDIS_DB}.`,
    );
  }
  await client.flushdb();
}

let counter = 0;

/** A user with a unique email and phone. */
export function createUser(
  prisma: PrismaClient,
  data: Partial<{ email: string | null; phone: string | null; firstName: string }> = {},
) {
  counter += 1;
  return prisma.user.create({
    data: {
      email: data.email === undefined ? `user${counter}@test.latike` : data.email,
      phone: data.phone === undefined ? `+23177000${String(counter).padStart(4, '0')}` : data.phone,
      firstName: data.firstName ?? 'Test',
      lastName: `User${counter}`,
    },
  });
}

export const TEST_PASSWORD = 'correct horse battery';

/** An approved organizer with this id (memberships only count in approved organizers). */
export async function ensureOrganizer(
  prisma: PrismaClient,
  id: string,
  createdById: string,
  data: Partial<{ isTrusted: boolean; status: 'PENDING' | 'APPROVED' | 'SUSPENDED' }> = {},
) {
  return prisma.organizer.upsert({
    where: { id },
    update: {},
    create: {
      id,
      slug: `${id}-slug`,
      name: `Organizer ${id}`,
      contactPhone: '+231770000000',
      contactEmail: `${id}@test.latike`,
      status: 'APPROVED',
      createdById,
      ...data,
    },
  });
}

/** A user who can sign in with TEST_PASSWORD, holding the given memberships. */
export async function createMember(
  prisma: PrismaClient,
  memberships: Array<{ role: PlatformRole; organizerId?: string; modules?: OrganizerModule[] }>,
) {
  const user = await createUser(prisma);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(TEST_PASSWORD) },
  });
  for (const m of memberships) {
    if (m.organizerId) await ensureOrganizer(prisma, m.organizerId, user.id);
    await prisma.membership.create({
      data: {
        userId: user.id,
        role: m.role,
        organizerId: m.organizerId ?? null,
        modules: m.modules ?? [],
      },
    });
  }
  return user as typeof user & { email: string };
}
