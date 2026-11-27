import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@prisma/client';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';

/** The real app with the same pipeline as main.ts, on the test database. */
export async function bootApp(): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true, logger: false });
  configureApp(app);
  await app.init();
  return app;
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
