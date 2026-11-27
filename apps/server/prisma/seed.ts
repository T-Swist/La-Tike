// Development seed: one super admin. Later phases add an organizer with an
// owner and door staff, two published events and an attendee with tickets.
//
//   SEED_ADMIN_EMAIL=you@example.com SEED_ADMIN_PASSWORD='long password' pnpm prisma:seed
//
// Safe to run twice: the admin is matched by email and left unchanged if present.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';
import { Pool } from 'pg';

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password || password.length < 12) {
    throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (at least 12 characters) to seed.');
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      console.log(`Super admin ${existing.id} already exists; nothing changed.`);
      return;
    }
    const user = await prisma.user.create({
      data: {
        email,
        emailVerifiedAt: new Date(),
        passwordHash: await argon2.hash(password),
        firstName: 'Platform',
        lastName: 'Admin',
        memberships: { create: { role: 'SUPER_ADMIN' } },
      },
    });
    console.log(`Created super admin ${user.id}.`);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
