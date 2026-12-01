# La-Tike

A booking and ticketing platform for **Liberia and West Africa**. It sells tickets for concerts, conferences and workshops, takes free RSVPs and time-slot bookings, and covers door check-in.

- Prices in **USD or LRD**.
- Payment by **mobile money** (MTN MoMo, Orange Money) or **cash at the door**.
- Sign in with a **phone number and SMS code**, or with email and password.

## Status

The platform is being rebuilt on a NestJS + Next.js monorepo, phase by phase.

| Phase | What | State |
|---|---|---|
| 0 | Gap report, decisions, brief | done |
| 1 | Monorepo, shared packages, server foundation | done |
| 2 | Auth (phone OTP + email), sessions, access control, web and portal shells | done |
| 3 | Organizers, events, sessions, ticket types, public site | server and portal done; public site next |
| 4 | Holds, checkout, payments (cash, MTN MoMo), tickets; mobile moves to the new API | |
| 5–8 | Check-in, refunds and payouts, dashboards, hardening | |

Plans and decisions are in [docs/specs](docs/specs) and [docs/plans](docs/plans). Start with the [brief](docs/specs/booking-platform-brief.md) and the [decisions](docs/specs/2026-11-27-platform-decisions.md).

## Layout

```
apps/
  server/    NestJS API (port 3001, /api/v1, Swagger at /api/docs)
  mobile/    Expo app for attendees and organizers (npm; outside the pnpm workspace for now)
  web/       Next.js public site + attendee account (port 3000)
  portal/    Next.js organizer + admin dashboards (port 3002)
packages/
  types/     @latike/types   shared enums, response contract, schemas, permission modules
  utils/     @latike/utils   money (USD/LRD), phone numbers (+231), ticket codes
  ui/        @latike/ui      design tokens + React components
  config/    @latike/config  ESLint, Prettier, tsconfig presets
server/      old Express API, still used by mobile; removed in Phase 4
shared/      old shared types; removed in Phase 4
client/      separate brand's marketing site (getmazza), pending removal
```

## Getting started

See [DEV_SETUP.md](DEV_SETUP.md). In short:

```bash
pnpm install && pnpm build:packages
cp .env.example .env && pnpm docker:up
cp env.example.txt apps/server/.env      # then fill in the passwords and secrets
pnpm --filter @latike/server prisma:migrate
pnpm dev:server
```

The mobile app and the old API: [DOCKER_SETUP.md](DOCKER_SETUP.md).

## Contributing

Read [CLAUDE.md](CLAUDE.md) for the working rules: one feature per branch, conventional commits, and tests that prove each change.
