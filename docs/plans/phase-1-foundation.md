# Phase 1 plan: foundation

Taken from the approved getting-started plan (2026-11-27). Decisions: [platform-decisions](../specs/2026-11-27-platform-decisions.md).


### 1.1 Workspace
- Root `package.json`:
  - Scripts from the prompt §2: `dev`, `dev:server`, `dev:web`, `dev:portal`, `build:packages` (types → utils → ui), `build:apps`, `lint`, `lint:fix`, `format`, `format:check`, `typecheck`, `test`, `docker:up/down`.
  - `"packageManager": "pnpm@10.x"` and `.nvmrc` set to 24.
- `pnpm-workspace.yaml`: `apps/server`, `apps/web`, `apps/portal`, `packages/*`. Add an `overrides` section with the comment convention from §2.
- `tsconfig.base.json`: strict, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`.
- `packages/config`: ESLint flat config (node, next, react presets), Prettier, tsconfig presets.
- `git mv mobile apps/mobile`. Mobile keeps npm and `package-lock.json` for now.
  - Check `eas.json` and EAS project root still work, by running `npx expo config` in `apps/mobile`.
  - Keep `mobile/.env` tracked at its new path and update `.gitignore` (`!apps/mobile/.env`).

### 1.2 Infra
- `docker-compose.yml`:
  - Keep Postgres 16 (port 5433) and pgAdmin.
  - **Turn Redis on by default** (remove the `cache` profile).
  - Move the old `server` service behind an `old-api` profile.
  - Keep the nginx `prod` profile.
- `database/init/`: create the `latike` and `latike_test` databases, next to the existing `latike_db`.
- `env.example.txt`, the full list:
  - `DATABASE_URL`, `TEST_DATABASE_URL`, `REDIS_*`
  - `JWT_*` (secret, refresh, audience, issuer, expirations), `SESSION_TTL`, `REFRESH_TOKEN_TTL`
  - `CORS_ORIGINS`, `CORS_WILDCARD_DOMAINS`, `INTERNAL_API_URL`, `NEXT_PUBLIC_*`
  - `TICKET_QR_SECRET`, `OTP_TTL_SECONDS`
  - `SMS_PROVIDER` + keys, `SENDGRID_API_KEY`, `EMAIL_FROM`, `CLOUDINARY_*`
  - `PAYMENT_PROVIDERS` (e.g. `mock,manual`), `MOMO_LR_*` (left empty for now)
  - `DEFAULT_CURRENCY=USD`, `SUPPORTED_CURRENCIES=USD,LRD`

### 1.3 Shared packages
- `@latike/types`:
  - `ErrorCode` enum (generic plus domain codes from §3.2, and `OTP_INVALID`, `OTP_EXPIRED`, `PAYMENT_PENDING`).
  - `ApiSuccessResponse`, `ApiErrorResponse`, `PaginationMeta`, `PaginatedResponse`.
  - `PlatformRole`, `OrganizerModule` + labels + presets + `hasOrganizerAccess`, `Currency`.
- `@latike/utils`:
  - `formatMoney`, `toMinor`/`fromMinor`
  - `normalizePhone(input, 'LR')`, `isValidPhone`
  - `generateTicketCode()` with a check digit, `isValidTicketCode()`
  - The auth base query is added in Phase 2.
- `@latike/ui`:
  - A Tailwind preset with the brand tokens.
  - Button, Input, Card, Badge, Spinner and EmptyState, seeded from `admin/src/components/ui/*`.
  - The rest (Modal, Drawer, Table, Select, Toast) is added as Phase 2 needs it.

### 1.4 Server scaffold (`apps/server`)
- NestJS 10, run in dev with `tsx watch src/main.ts`, explicit `@Inject()` everywhere.
- **Config:** a zod-validated env, ported from [server/src/config/env.ts](server/src/config/env.ts). It fails fast in **every** environment and has no default secrets.
- **`main.ts`:** follows the bootstrap order in §3.1.
  - `rawBody: true` for payment webhooks (replaces the `express.raw` trick in [server/src/app.ts](server/src/app.ts)).
  - `trust proxy`, helmet, cookie-parser.
  - CORS with exact plus wildcard origins.
  - Global prefix `api/v1`.
- **Prisma 7:**
  - `prisma.config.ts`, the `prisma-client` generator with an explicit output, `@prisma/adapter-pg` + a `pg` Pool.
  - `PrismaModule` and `RedisModule` (ioredis).
- **Request pipeline:**
  - `HttpExceptionFilter`: maps P2002, P2025 and P2003 to friendly messages, gives 500s an 8-hex reference, and has no role names in messages.
  - `AppValidationPipe` and `ZodValidationPipe`, with array size-checks.
  - `TransformInterceptor` and `LoggingInterceptor` (Nest `Logger`, ids only, no PII).
- **Base schema:**
  - `User`: `email String? @unique`, `phone String? @unique`, `passwordHash String?`, `firstName`, `lastName`, `emailVerifiedAt?`, `phoneVerifiedAt?`, `isActive`, timestamps.
  - A migration **CHECK constraint** requires email or phone.
  - `Membership`, as in §3.5.
  - `AuditLog` + `AuditAction` enum.
  - Every table uses `@@map` snake_case, and every foreign key gets `@@index`.
  - Fresh `init` migration.
- **`AuditService.log()`** never throws.
- **`GET /api/v1/health`** checks the DB and Redis.
- **Seed skeleton:** creates one super admin from env vars.

### 1.5 Tests
- **Unit tests** (Jest + ts-jest, specs placed beside each file): exception filter mapping (every Prisma code plus the unknown → reference path), validation pipe `errors[]` with dotted paths, `formatMoney`, phone normalisation, ticket check digit.
- **Integration harness:**
  - `test/integration/global-setup.ts` drops and recreates the DB, then runs `prisma migrate deploy`. It **refuses to run unless the DB name is exactly `latike_test`**.
  - Add `fixtures.ts` and one `health.int-spec.ts`.

### 1.6 Docs
- `DEV_SETUP.md`: prerequisites (Node 24, pnpm 10, Docker), install, compose, env, generate, migrate, seed, run, and the ports and URLs.
- Rewrite `README.md` to match reality.
- Delete `admin/` after its UI primitives have been copied.

### Phase 1 verification
```
pnpm install && pnpm docker:up && pnpm build:packages
pnpm typecheck && pnpm lint && pnpm test
pnpm --filter @latike/server test:int
curl localhost:3001/api/v1/health      → {"success":true,"data":{"status":"ok",...},"timestamp":...}
open localhost:3001/api/docs           → Swagger loads
curl -X POST localhost:3001/api/v1/nope → {"success":false,"errorCode":"NOT_FOUND","message":...}
cd apps/mobile && npx expo config      → still resolves (move didn't break EAS)
```

---

