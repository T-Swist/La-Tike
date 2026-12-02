# Development setup

How to run the new La-Tike platform (`apps/server` and the shared packages) on your machine.
The old Express API and the mobile app have their own guide, [DOCKER_SETUP.md](DOCKER_SETUP.md), until Phase 4.

## Prerequisites

- **Node 24** (`.nvmrc`)
- **pnpm 10.** `pnpm install` switches to the version pinned in `package.json` by itself. You can also run `corepack enable`.
- **Docker Desktop**
- **About 3 GB of free disk space** for dependencies and the Docker images

## 1. Install

```bash
pnpm install
pnpm build:packages        # @latike/types -> utils -> ui; apps import the built output
```

Run `pnpm build:packages` again after changing anything in `packages/`.

## 2. Start Postgres, Redis and pgAdmin

```bash
cp .env.example .env       # set POSTGRES_PASSWORD, REDIS_PASSWORD, PGADMIN_PASSWORD
pnpm docker:up
docker compose ps          # postgres and redis should show "healthy"
```

**Only if your Postgres volume already existed before Phase 1:** the init scripts don't run again, so create the app database once:

```bash
docker compose exec postgres createdb -U latike latike
```

## 3. Configure the server

```bash
cp env.example.txt apps/server/.env
```

Edit `apps/server/.env`:
- In `DATABASE_URL` and `TEST_DATABASE_URL`, use the `POSTGRES_PASSWORD` from the root `.env`.
- In `REDIS_URL`, use the `REDIS_PASSWORD` from the root `.env`.
- Fill `JWT_SECRET`, `JWT_REFRESH_SECRET` and `TICKET_QR_SECRET` with **different** random values:
  ```bash
  node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
  ```

The server refuses to start, in every environment, if a setting is missing or still a placeholder. The error lists exactly which one.

## 4. Database

```bash
cd apps/server
pnpm prisma:generate
pnpm prisma:migrate        # prisma migrate deploy
SEED_ADMIN_EMAIL=you@example.com SEED_ADMIN_PASSWORD='a long password' pnpm prisma:seed
SEED_DEMO=1 pnpm prisma:seed   # optional: a demo organizer with five published events
```

To change the schema, edit `prisma/schema.prisma` and run `pnpm prisma:migrate:dev --name <change> --create-only`. Review the SQL, add any CHECKs or triggers the schema notes ask for, then run `pnpm prisma:migrate:dev` to apply it and `pnpm prisma:generate` to update the client (Prisma 7 no longer does that on migrate). Commit the migration folder. Never use `db push`.

## 5. Run

```bash
pnpm dev:server            # from the repo root; tsx watch, restarts on save
```

| What | Address |
|---|---|
| API | http://localhost:3001/api/v1 |
| Health | http://localhost:3001/api/v1/health |
| Swagger | http://localhost:3001/api/docs |
| pgAdmin | http://localhost:5051 |
| Postgres | `localhost:5433` |
| Redis | `localhost:6381` |
| Web (attendees) | http://localhost:3000 |
| Portal (organizers, admins) | http://localhost:3002 |
| Old Express API | `docker compose --profile old-api up -d`, port 5000 |

### Signing in locally

- **Admin:** the seeded `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`, through `POST /api/v1/auth/login` with `x-app-context: portal`.
- **Phone codes:** with `SMS_PROVIDER=console` the code is printed in the server terminal as `[SMS] to ***123: Your La-Tike code is 123456`. Only the last 3 digits of the phone are shown.
- **Every request** needs `x-app-context` (`web`, `portal`, `mobile` or `scanner`). Browser-style requests that change something also need an allowed `Origin`; with no Origin, only Bearer-token requests are accepted.

### Web and portal

Each app needs a `.env.local` (gitignored) with the WEB or PORTAL section of `env.example.txt`. At least:

```bash
echo "INTERNAL_API_URL=http://localhost:3001" > apps/web/.env.local
printf "INTERNAL_API_URL=http://localhost:3001
NEXT_PUBLIC_WEB_URL=http://localhost:3000
" > apps/portal/.env.local
pnpm dev:web               # http://localhost:3000
pnpm dev:portal            # http://localhost:3002
```

The browser only talks to its own app; `/api/*` is proxied to the server. Sign in to the web app with a phone code (read it in the server terminal) or by creating an email account. Sign in to the portal with the seeded admin.

## 6. Checks (run before calling anything done)

```bash
pnpm typecheck
pnpm lint
pnpm test                                   # unit tests: vitest (packages), jest (server)
pnpm --filter @latike/server test:int       # real Postgres + Redis
```

The integration tests drop and recreate the database named in `TEST_DATABASE_URL`. They refuse to run unless that name is exactly `latike_test`, so the dev database is safe. They use Redis database 15 and flush only that one, so your dev sessions survive a test run.

## Troubleshooting

- **`Invalid server configuration`**: the message lists each missing or invalid setting in `apps/server/.env`.
- **Health returns 503**: the message says whether the database or the cache is down. Run `docker compose ps`.
- **A Next app still uses old package code after you changed a package's `exports`**: delete that app's `.next` folder. Webpack caches packages under `node_modules` as if they never change.
- **Port 3001 still in use after stopping the dev server (Windows)**: a `tsx` child process can outlive the terminal. Find it with `netstat -ano | findstr :3001` and end that `node.exe`.
