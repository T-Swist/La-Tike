// Development seed. Two independent parts; set the variables for the ones you want.
//
//   Super admin:  SEED_ADMIN_EMAIL=you@example.com SEED_ADMIN_PASSWORD='long password' pnpm prisma:seed
//   Demo events:  SEED_DEMO=1 pnpm prisma:seed
//
// The demo is an approved, trusted organizer ("La-Tike Demo Events") with venues
// and five published events dated from today, so the public site has content.
// Its owner has no password and can't sign in.
//
// Safe to run twice: the admin is matched by email and the demo by organizer slug.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Currency } from '@prisma/client';
import argon2 from 'argon2';
import { Pool } from 'pg';

const DEMO_SLUG = 'latike-demo';

async function seedAdmin(prisma: PrismaClient, email: string, password: string) {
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
}

interface DemoEvent {
  slug: string;
  title: string;
  summary: string;
  description: string;
  category: string;
  currency: Currency;
  venue: 'ejs' | 'cityHall' | 'beach' | 'online';
  /** [days from today, start hour, end hour, label?] in Liberia time (UTC). */
  sessions: Array<[number, number, number, string?]>;
  tickets: Array<{
    name: string;
    priceMinor: number;
    capacity: number;
    requiresApproval?: boolean;
  }>;
}

const EVENTS: DemoEvent[] = [
  {
    slug: 'demo-afrobeats-night',
    title: 'Afrobeats Night Monrovia',
    summary: 'Live afrobeats and hipco with DJs until late.',
    description:
      'A night of live afrobeats and hipco. Doors open at 7 pm.\n\nBring your ticket on your phone; it works without internet.',
    category: 'music',
    currency: 'USD',
    venue: 'ejs',
    sessions: [[2, 19, 23]],
    tickets: [
      { name: 'Regular', priceMinor: 1500, capacity: 300 },
      { name: 'VIP', priceMinor: 4000, capacity: 50 },
    ],
  },
  {
    slug: 'demo-tech-summit',
    title: 'Liberia Tech & Startup Summit',
    summary: 'Two days of talks, demos and networking for builders.',
    description:
      'Founders, developers and investors from across West Africa.\n\nDay 1: talks. Day 2: workshops and demos.',
    category: 'business',
    currency: 'USD',
    venue: 'cityHall',
    sessions: [
      [9, 9, 17, 'Day 1'],
      [10, 9, 17, 'Day 2'],
    ],
    tickets: [
      { name: 'Standard', priceMinor: 1000, capacity: 400 },
      { name: 'Student', priceMinor: 0, capacity: 100, requiresApproval: true },
    ],
  },
  {
    slug: 'demo-beach-clean-up',
    title: 'Community Beach Clean-up',
    summary: 'Gloves and bags provided. Free, but please RSVP.',
    description: 'Join neighbours to clean Sinkor beach. Water and snacks provided.',
    category: 'community',
    currency: 'LRD',
    venue: 'beach',
    sessions: [[1, 8, 11]],
    tickets: [{ name: 'RSVP', priceMinor: 0, capacity: 100 }],
  },
  {
    slug: 'demo-gospel-evening',
    title: 'Gospel Praise Evening',
    summary: 'Choirs from across Montserrado County.',
    description: 'An evening of gospel music and praise with five choirs.',
    category: 'faith',
    currency: 'LRD',
    venue: 'cityHall',
    sessions: [[6, 18, 21]],
    tickets: [{ name: 'Regular', priceMinor: 50000, capacity: 500 }],
  },
  {
    slug: 'demo-photography-workshop',
    title: 'Photography Basics Workshop',
    summary: 'Three online evenings: light, framing and editing on your phone.',
    description: 'For beginners with any phone camera. Each evening is 2 hours.',
    category: 'workshops',
    currency: 'USD',
    venue: 'online',
    sessions: [
      [5, 18, 20, 'Light'],
      [12, 18, 20, 'Framing'],
      [19, 18, 20, 'Editing'],
    ],
    tickets: [{ name: 'All three evenings', priceMinor: 500, capacity: 40 }],
  },
];

async function seedDemo(prisma: PrismaClient) {
  if (await prisma.organizer.findUnique({ where: { slug: DEMO_SLUG } })) {
    console.log('Demo organizer already exists; nothing changed.');
    return;
  }
  const owner = await prisma.user.create({
    data: { email: 'demo-organizer@latike.local', firstName: 'Demo', lastName: 'Organizer' },
  });
  const organizer = await prisma.organizer.create({
    data: {
      slug: DEMO_SLUG,
      name: 'La-Tike Demo Events',
      description: 'Sample events for trying La-Tike locally.',
      contactPhone: '+231770000001',
      contactEmail: 'demo-organizer@latike.local',
      city: 'Monrovia',
      status: 'APPROVED',
      isTrusted: true,
      createdById: owner.id,
      memberships: { create: { userId: owner.id, role: 'ORGANIZER_OWNER' } },
    },
  });
  const venue = async (name: string, address: string) =>
    (
      await prisma.venue.create({
        data: { organizerId: organizer.id, name, address, city: 'Monrovia' },
      })
    ).id;
  const venues = {
    ejs: await venue('EJS Ministerial Complex', 'Congo Town'),
    cityHall: await venue('Monrovia City Hall', 'Ashmun Street'),
    beach: await venue('Sinkor Beach', 'Tubman Boulevard, Sinkor'),
  };

  const categories = new Map((await prisma.category.findMany()).map((c) => [c.slug, c.id]));
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const at = (days: number, hour: number) =>
    new Date(today.getTime() + days * 86_400_000 + hour * 3_600_000);

  for (const e of EVENTS) {
    const event = await prisma.event.create({
      data: {
        organizerId: organizer.id,
        slug: e.slug,
        title: e.title,
        summary: e.summary,
        description: e.description,
        categoryId: categories.get(e.category)!,
        currency: e.currency,
        isOnline: e.venue === 'online',
        venueId: e.venue === 'online' ? null : venues[e.venue],
        createdById: owner.id,
        sessions: {
          create: e.sessions.map(([days, start, end, label]) => ({
            startsAt: at(days, start),
            endsAt: at(days, end),
            label,
          })),
        },
        ticketTypes: { create: e.tickets.map((t, i) => ({ ...t, sortOrder: i })) },
      },
    });
    // Published through the lifecycle trigger, like a trusted organizer's submit.
    await prisma.event.update({
      where: { id: event.id },
      data: { status: 'PUBLISHED', submittedAt: new Date(), publishedAt: new Date() },
    });
  }
  console.log(`Created demo organizer ${organizer.id} with ${EVENTS.length} published events.`);
}

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  const demo = process.env.SEED_DEMO === '1';
  if (!email && !demo) {
    throw new Error(
      'Nothing to seed. Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD, and/or SEED_DEMO=1.',
    );
  }
  if (email && (!password || password.length < 12)) {
    throw new Error('SEED_ADMIN_PASSWORD must be at least 12 characters.');
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    if (email) await seedAdmin(prisma, email, password!);
    if (demo) await seedDemo(prisma);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
