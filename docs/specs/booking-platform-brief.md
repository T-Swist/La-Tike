# La-Tike booking + ticketing platform brief

This is the original build prompt, adapted for La-Tike. **The La-Tike overrides below win over anything later in the document.** Decision details are in [2026-11-27-platform-decisions.md](2026-11-27-platform-decisions.md).

## La-Tike overrides

1. **Names.** Product: La-Tike. Package scope: `@latike/`. Test database: `latike_test`. Nemis reference repo (read-only): `C:\Users\Zongea 27\Desktop\Nemis`.
2. **Market: Liberia and West Africa.**
   - Currencies are `USD` and `LRD` in integer minor units, one currency per event.
   - Phone numbers are E.164 with default region `LR`. Default time zone is `Africa/Monrovia`.
   - Every mention of a payment provider below means the `PaymentProvider` interface, built as mock → manual (cash) → Stripe **test mode only** → MTN MoMo Liberia → local gateway for Orange Money and live cards (decision D12).
3. **Fifth surface: mobile.** `apps/mobile` is the Expo app for attendees and organizers, and it is the scanner app.
   - It sends `x-app-context: mobile`, or `scanner` for the scanner. It receives tokens in the JSON body and authenticates with `Authorization: Bearer`.
   - It stays outside the pnpm workspace until EAS builds are verified with pnpm.
4. **Sign-in (§3.4 addition).** Attendees sign in with phone + SMS one-time code (`POST /auth/otp/request`, `POST /auth/otp/verify`) or email + password. Staff and admins use email + password.
   - OTP codes: 6 digits, hashed in Redis under `otp:{phone}`, 5-minute TTL, at most 5 attempts.
   - Send limits: 3 per 15 minutes per phone, 10 per hour per IP.
   - `User.email` and `User.phone` are both optional and unique, and a CHECK requires at least one.
5. **Ports and paths.** Server `3001`, global prefix `api/v1`, Swagger at `/api/docs`. Web `3000`, portal `3002`.
6. **Low bandwidth.** Event pages are server-rendered. Cloudinary images use `f_auto,q_auto`. QR codes are drawn on the client from the ticket token. Tickets work offline. No autoplay video. Tickets are sent by SMS link, plus email if the user has one.
7. **Stack details.**
   - Prisma 7 with `prisma-client-js` + `@prisma/adapter-pg`, as Nemis does.
   - pnpm 10 (pinned in the root `packageManager` field).

---

---

## 0. Who you are and what you are doing

You are working in an existing **ticketing** project. The goal is to turn it into a **booking + ticketing platform** that is built with the same architecture, conventions and safety rules as a reference system called **Nemis** (a NestJS + Prisma + Next.js pnpm monorepo). Everything in sections 2–9 describes how Nemis does things; copy those patterns unless section 10 says not to.

The platform has:

| Surface | Who uses it | Nemis equivalent |
|---|---|---|
| **Public site** | Anyone: discover events, view an event, book/buy, sign up | `apps/moe-official` (public) + `public-stats` module |
| **Attendee dashboard** | Signed-in attendees: my bookings, tickets/QR, transfers, refunds, profile | `apps/SIS` (student/parent app with its own cookies) |
| **Organizer dashboard** | Event organizers and their team members | `portal-web /government/school-admin` (principal + office staff with modules) |
| **Admin dashboard** | Platform administrators and support | `portal-web /government/ministry-portal` |

### Step 0 — before writing any code

1. Audit the existing ticketing project: stack, folder layout, database schema, auth, payments, how tickets are issued and scanned, tests, deployment.
2. Write `docs/specs/YYYY-MM-DD-booking-platform-gap-report.md` listing, for each section below: **already matches / partly matches / missing / conflicts**.
3. For every conflict (e.g. the project uses Express instead of NestJS, Mongo instead of Postgres, NextAuth instead of cookie sessions), give me the options with a recommendation: migrate, adapt, or keep. **Stop and ask me before migrating anything.** Do not silently rewrite working ticketing code.
4. Then propose the phased plan from section 11, adjusted to what already exists.

Working rules (from Nemis's CLAUDE.md — follow them throughout):
- State assumptions; if something is ambiguous, ask instead of guessing.
- Minimum code that solves the problem. No speculative features, no abstractions for one use.
- Surgical changes: don't reformat or refactor code you weren't asked to touch.
- Every task gets a verifiable success check (a test, a typecheck, a request that returns the right thing). Loop until it passes.
- One feature per branch (`feat/<scope>-<thing>`), conventional commits (`feat(organizer): ...`, `fix(checkout): ...`).
- For each non-trivial feature, write a short design spec in `docs/specs/` and a step plan in `docs/plans/` before implementing.

---

## 1. Domain: one model for booking AND ticketing

Booking and ticketing are the same thing with different settings. Do not build two systems.

- **Event** — the thing (concert, conference, workshop, tour, appointment service). Belongs to one **Organizer**. Has a **Venue** (or is online).
- **Session** — a dated occurrence of an event (`startsAt`, `endsAt`). A one-off concert has one session; a workshop running daily has many; a bookable service has many time slots. **All inventory hangs off sessions.**
- **TicketType** — a priced (or free) class of admission for a session or for all sessions of the event: `name`, `priceMinor` (integer), `currency`, `capacity`, `salesStartAt`, `salesEndAt`, `minPerOrder`, `maxPerOrder`, `requiresApproval`, `isHidden` (access-code only).
- **Seat / SeatMap** (optional, phase 4+) — for reserved seating; a seat is inventory with capacity 1.
- **Hold** — temporary claim on inventory during checkout: `ticketTypeId`, `sessionId`, `quantity`, `expiresAt` (default 10 min), `orderId`.
- **Order (Booking)** — what the attendee bought/reserved. Status: `PENDING → CONFIRMED | EXPIRED | CANCELLED`, then `PARTIALLY_REFUNDED | REFUNDED`. Payment state is separate: `UNPAID | PAID | PAY_AT_DOOR | FREE`.
- **OrderItem** — line items (ticket type, quantity, unit price at time of purchase, discount).
- **Ticket** — one per admitted person, issued when the order is confirmed: unique `code`, signed `qrToken`, `holderName`, `holderEmail`, status `VALID | CHECKED_IN | VOID | TRANSFERRED`.
- **Payment** — one row per provider charge (mirrors Nemis `FeePayment`): `amountMinor`, `method`, `provider`, `providerReference`, unique `receiptNumber`, `recordedBy` (for cash/manual), `paidAt`. `@@unique([provider, providerReference])` makes webhooks idempotent.
- **Refund** — never delete or edit a payment; record a reversal row (mirrors Nemis `FeePaymentReversal`): `paymentId`, `amountMinor`, `reason`, `refundedBy`, `refundedAt`.
- **CheckIn** — every scan, accepted or rejected: `ticketId`, `sessionId`, `scannedBy`, `deviceId`, `result`, `scannedAt`.
- **PromoCode**, **Payout** (organizer settlements), **Announcement**, **UserNotification**, **AuditLog**.

How the settings produce each product:
- **Paid ticketing**: ticket type with price → hold → pay → confirm → tickets issued.
- **Free RSVP / booking**: price 0 → confirm immediately, still issue tickets (so check-in works the same way).
- **Approval-based booking**: `requiresApproval` → order stays `PENDING` until organizer approves (like Nemis `EnrollmentApplication` → `Enrollment`).
- **Pay at the door / reserve now, pay later**: payment state `PAY_AT_DOOR`; organizer records cash at check-in (like Nemis staff recording a fee payment with a receipt number).
- **Time-slot booking**: many sessions, small capacity per session.

Event lifecycle (mirrors Nemis academic year `SETUP → ACTIVE → CLOSED`): `DRAFT → PENDING_REVIEW → PUBLISHED → SALES_CLOSED → ENDED → ARCHIVED`, plus `CANCELLED`. Rules are enforced in the database (section 4.4), not only in services.

---

## 2. Monorepo layout (copy Nemis exactly)

pnpm workspace, Node 24, pnpm 10, TypeScript strict.

```
La-Tike/
├── apps/
│   ├── server/        # NestJS 10 API, port 3001, Swagger at /api/docs
│   ├── web/           # Next.js 15: public site + attendee dashboard (/account/*), port 3000
│   └── portal/        # Next.js 15: organizer (/organizer/*) + admin (/admin/*), port 3002
├── packages/
│   ├── types/         # @latike/types  — zod schemas, enums, API response types, permission modules
│   ├── utils/         # @latike/utils  — auth base query, error helpers, money/date formatters
│   ├── ui/            # @latike/ui     — Button, Input, Select, Modal, Drawer, Table, Card, Badge, EmptyState, Spinner, Toast
│   └── config/        # @latike/config — shared ESLint, Prettier, tsconfig presets
├── docker/            # one Dockerfile per app
├── railway/ or infra/ # deploy config per app
├── docs/specs, docs/plans
├── docker-compose.yml # postgres:16-alpine, redis:7-alpine, pgadmin
├── env.example.txt
├── tsconfig.base.json # strict, noUncheckedIndexedAccess, noUnusedLocals/Parameters
└── CLAUDE.md
```

Why public + attendee share `web` while organizer + admin share `portal`: Nemis keeps end users (students/parents) in a separate app (`SIS`) with separate cookies so they can never land in staff dashboards. Do the same: attendees never touch `portal`; staff never get attendee cookies by accident.

Root `package.json` scripts (same as Nemis): `dev` (all apps in parallel), `dev:server`, `dev:web`, `dev:portal`, `build:packages` (types → utils → ui, in that order), `build:apps`, `lint`, `lint:fix`, `format`, `format:check`, `typecheck`, `docker:up/down`.

Next apps: `transpilePackages: ["@latike/ui", "@latike/types", "@latike/utils"]`.

Dependency security (Nemis rule): pin overrides in `pnpm-workspace.yaml` with a comment naming the advisory and which parent pins it; never open-ended `>=`; never `pnpm audit --fix`.

---

## 3. Server (apps/server)

Stack: NestJS 10, Prisma 7 with `@prisma/adapter-pg` + `pg` Pool, Postgres 16, ioredis, passport-jwt, argon2, class-validator + nestjs-zod, socket.io, SendGrid, Cloudinary, pdfkit (ticket PDFs/receipts), helmet, cookie-parser. Dev runs with `tsx watch src/main.ts`.

### 3.1 Bootstrap (`main.ts`) — same order as Nemis
1. Fail fast in production if `JWT_SECRET`, `JWT_REFRESH_SECRET`, `DATABASE_URL`, payment provider secrets are missing.
2. `IoAdapter` for websockets, `cookieParser()`.
3. CORS with `credentials: true`: allow exact origins from `CORS_ORIGINS` plus subdomains of `CORS_WILDCARD_DOMAINS`; in production wildcard matches must be `https:`. Log and refuse anything else.
4. Global `AppValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`, implicit conversion).
5. Global `HttpExceptionFilter`, then `LoggingInterceptor`, `TransformInterceptor`.
6. Swagger (`DocumentBuilder`, bearer auth) at `/api/docs`.
7. Listen on `0.0.0.0:${PORT}`.

### 3.2 Response contract (non-negotiable — frontends depend on it)
- Success (via `TransformInterceptor`): `{ success: true, data, timestamp }`.
- Error (via `HttpExceptionFilter`): `{ success: false, errorCode, message, errors?: [{ field, message }], reference?, timestamp, path }`.
- `errorCode` enum: `BAD_REQUEST, UNAUTHORIZED, FORBIDDEN, NOT_FOUND, CONFLICT, VALIDATION_ERROR, PAYLOAD_TOO_LARGE, TOO_MANY_REQUESTS, SERVICE_UNAVAILABLE, INTERNAL_SERVER_ERROR` plus domain codes: `SOLD_OUT, HOLD_EXPIRED, SALES_NOT_OPEN, SALES_CLOSED, EVENT_CANCELLED, EVENT_ENDED, ORDER_LIMIT_EXCEEDED, TICKET_ALREADY_USED, TICKET_VOID, PAYMENT_MISMATCH`.
- `message` is always one human sentence a person can act on. class-validator arrays are joined into one string; per-field messages go in `errors`.
- Prisma errors are translated, never echoed: `P2002` → 409 "A record with this {readable field names} already exists." (drop id columns, camelCase → words; read fields from `meta.target` or the adapter's `driverAdapterError.cause.constraint.fields`), `P2025` → 404 "This record no longer exists...", `P2003` → 409 "linked to a record that is missing or still in use".
- Anything unexpected → 500 with a random 8-hex `reference`; the message says "Something went wrong on our side... quote reference ABCD1234". The full error is logged with the same reference. Never leak SQL, ids or stack traces.
- Role names are never shown to users: Forbidden says "Your account doesn't have permission to do this."

Put `ApiSuccessResponse`, `ApiErrorResponse`, `PaginationMeta`, `PaginatedResponse` and the `ErrorCode` enum in `@latike/types`.

### 3.3 Validation
- `AppValidationPipe` extends Nest `ValidationPipe`, overriding `createExceptionFactory` to add `errors: [{ field, message }]` with dotted paths for nested DTOs.
- Schemas that the frontend also needs (checkout, event create, ticket type, signup) are **zod schemas in `@latike/types`**, applied on the server with a `ZodValidationPipe` and on the client with `@hookform/resolvers/zod`. One schema, two sides.
- Arrays from clients are size-checked before their items are validated (Nemis guards against zod large-array memory exhaustion).

### 3.4 Auth and sessions (copy the Nemis design)
- Passwords: argon2.
- Login sets three **HttpOnly** cookies: `access_token` (JWT, 15 min), `sid` (Redis session id), `refresh_token` (opaque random, 7–30 days). `secure` in production, `sameSite: "none"` in production / `"lax"` in dev. Tokens are never returned in JSON.
- **Cookie prefix per app**, chosen by the `x-app-context` header every client sends: `web` (attendee) uses `att_access_token`, `att_sid`, `att_refresh_token`; `portal` uses the unprefixed names. Same logic in login, refresh, logout and the JWT extractor. (Nemis does this with `sis_` for its student app.)
- JWT: `sub`, `sid`, `role`, signed with `audience` and `issuer` set. Extract from the context's cookie first, then `Authorization: Bearer` for API clients and the scanner app.
- Redis keys: `sess:{sid}` (session JSON with `uid, role, scopes, organizerId, createdAt, lastSeenAt, tv`), `rt:{sid}` (`{ hash: sha256(refreshToken), tv }`), `user_sessions:{uid}` (set of sids). Refresh rotation is one atomic Lua script that bumps `tv` and rewrites both keys. Logout deletes the session; logout-all deletes every sid in the set.
- Rate limiting with an atomic Lua `INCR + EXPIRE + TTL`: login 10/15 min per IP and 5/15 min per account; refresh 20/min per IP; account lock key `lock:user:{uid}` after repeated failures. Reuse the same `RateLimitService.checkRateLimit(key, limit, window)` for checkout attempts, promo-code guesses and ticket-code lookups.
- **Role/app eligibility at login**: an attendee-only account logging into `portal` is refused before any session or cookie is created (Nemis `role-eligibility.ts`). Organizer staff can also be attendees — that's allowed, they just log in to each app separately.
- Account activation for invited users (organizer team members, admins): email a one-time activation token (hashed in DB, expiring), user sets password on `/activate`. Same as Nemis `ActivationController` + `ActivationTokenService`.
- `GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/logout-all`, `GET /auth/socket-token` (short-lived token for websocket auth).

### 3.5 Authorization — global guards in this order
Registered as `APP_GUARD` in `AuthModule`:

1. **JwtAuthGuard** — skips handlers marked `@Public()`.
2. **RolesGuard** — reads `@Roles(...)`; `SUPER_ADMIN` always passes; otherwise the user must hold one of the listed roles in an **active** membership.
3. **ModulesGuard** — for organizer team members only (see below). Fails closed.
4. **CsrfGuard** — on POST/PUT/PATCH/DELETE (non-public), require `Origin` (or `Referer`) to match the same exact/wildcard origin lists as CORS; HTTPS required in production. A scanner device sending `x-app-context: scanner` with no Origin is allowed through (still needs a valid token), exactly like Nemis's `desktop` context.

The JWT strategy's `validate()` **re-loads the user and their active memberships from the database on every request** and returns a `UserContext`:

```ts
interface UserContext {
  userId: string;
  email: string;
  role: string;                 // primary role
  organizerId?: string;
  memberships: Array<{ role: PlatformRole; organizerId?: string; modules?: string[]; title?: string | null }>;
}
```

This means removing a team member or a module takes effect on the next request, not when the JWT expires. Inject it with `@CurrentUser() user: UserContext`.

**Roles** (`PlatformRole` enum in Prisma):
`SUPER_ADMIN`, `PLATFORM_ADMIN`, `SUPPORT` (admin dashboard) · `ORGANIZER_OWNER`, `ORGANIZER_STAFF` (organizer dashboard) · `ATTENDEE` (web).

**Membership table** (mirrors Nemis `UserOrganization`): `userId, organizerId?, role, modules String[] @default([]), title?, isActive, assignedAt`, `@@unique([userId, organizerId, role])`.

**Modules** for organizer staff (mirrors Nemis `SchoolModule`), defined once in `@latike/types` with labels and presets:

```ts
export const OrganizerModule = {
  EVENTS: "EVENTS",           // create/edit events, sessions, venues
  TICKETING: "TICKETING",     // ticket types, pricing, promo codes, seat maps
  ORDERS: "ORDERS",           // view orders, resend tickets, approve bookings
  CHECK_IN: "CHECK_IN",       // scanner + door sales
  FINANCE: "FINANCE",         // refunds, payouts, financial reports
  MARKETING: "MARKETING",     // messages to attendees, announcements
  REPORTS: "REPORTS",
  TEAM: "TEAM",               // invite/remove team members (owner-level)
} as const;
export const ORGANIZER_MODULE_LABELS = { /* human labels */ };
export const ORGANIZER_MODULE_PRESETS = [
  { id: "DOOR_STAFF", label: "Door staff", modules: ["CHECK_IN"] },
  { id: "BOX_OFFICE", label: "Box office", modules: ["ORDERS", "CHECK_IN"] },
  { id: "ACCOUNTANT", label: "Accountant", modules: ["FINANCE", "REPORTS"] },
];
```

Decorators: `@Modules(OrganizerModule.TICKETING)` — staff need one of these; `@BaseAccess()` — any staff member may read (structural reads like "list my events"). ModulesGuard rules, copied from Nemis:
- Only runs when the handler's `@Roles` includes `ORGANIZER_STAFF`.
- Full-access roles (`SUPER_ADMIN`, `PLATFORM_ADMIN`, `ORGANIZER_OWNER`) pass.
- Handler metadata beats class metadata; `@Modules` beats `@BaseAccess`.
- A staff caller on a handler with **neither** decorator is refused ("unclassified") — fail closed.
- Refusals log `user id + Controller.handler + missing modules`, and tell the user which module (by label) they lack.
- Add a **coverage spec** (Nemis `modules-coverage.spec.ts`) that walks every controller and fails CI if any handler admitting `ORGANIZER_STAFF` has no `@Modules`/`@BaseAccess`.

**Tenant scoping**: every organizer-side query filters by the caller's `organizerId` from `UserContext` — never from the request body or URL alone. Put the lookup in one helper (Nemis `resolve-institution-id.ts`) and test it. Admins may pass an `organizerId` explicitly; the helper decides.

### 3.6 Module layout
One Nest module per domain, each folder holding `*.module.ts`, `*.controller.ts` (one per audience if needed), `*.service.ts`, `dto/`, and `*.spec.ts` beside the file it tests. Separate controllers per audience on the same service, as Nemis does with `school-admin-fees.controller.ts` / `deo-finance.controller.ts` / `ceo-finance.controller.ts`:

```
auth/  users/  organizers/  memberships/  venues/  events/  sessions/
ticket-types/  seating/  holds/  checkout/  orders/  tickets/  payments/
refunds/  payouts/  promo-codes/  check-in/  scanner-devices/
notifications/ (socket gateway)  user-notifications/  email/  cloudinary/
announcements/  messages/  reports/  dashboard/  audit/  public/ (all @Public endpoints)
prisma/  redis/  common/ (decorators, guards, filters, interceptors, pipes, utils, interfaces)  scripts/
```

Controller example in Nemis style:

```ts
@ApiTags("Ticketing — Organizer")
@Controller("organizer/ticket-types")
@Roles(PlatformRole.ORGANIZER_OWNER, PlatformRole.ORGANIZER_STAFF)
export class OrganizerTicketTypesController {
  constructor(@Inject(TicketTypesService) private readonly service: TicketTypesService) {}

  @Get() @BaseAccess() @ApiOperation({ summary: "List this organizer's ticket types" })
  list(@CurrentUser() user: UserContext, @Query("eventId") eventId: string) { ... }

  @Post("bulk") @Modules(OrganizerModule.TICKETING)
  bulkCreate(@CurrentUser() user: UserContext, @Body(new ParseArrayPipe({ items: CreateTicketTypeDto })) dtos: CreateTicketTypeDto[]) { ... }
}
```

Use explicit `@Inject(...)` in constructors (Nemis does this everywhere because `tsx` doesn't emit decorator metadata reliably).

### 3.7 Audit log
`AuditLog { userId, userEmail, action (enum), entityType, entityId?, changes Json?, metadata Json?, timestamp }` with indexes on `userId`, `[entityType, entityId]`, `action`, `timestamp`. `AuditService.log()` never throws (a failed audit write must not fail the business action). Log every money movement, refund, ticket void/transfer, check-in override, role/module change, event publish/cancel. Admin and organizer dashboards each get an audit view scoped to what that viewer may see.

### 3.8 Realtime
Socket.io gateway on namespace `/notifications`, authenticated with the socket token or the access cookie, CORS limited to the two frontends. Rooms: `user:{id}`, `organizer:{id}`, `session:{id}` (live check-in counts, sales ticker). Use `AsyncLock` around per-user socket bookkeeping. Next apps proxy `/socket.io/*` to the server.

### 3.9 Other services
- Email via SendGrid behind an `EmailService` interface (order confirmation with tickets, activation, refund, event changed/cancelled, reminders).
- Images via Cloudinary (event banners, organizer logos); store `publicId/format/version`, build URLs at read time.
- PDFs with pdfkit (ticket PDF with QR, receipts, payout statements).
- Exports with `xlsx` in the frontend (attendee lists, orders).

---

## 4. Data integrity rules (the part that makes it a real booking system)

### 4.1 Money
Store money as **integer minor units** (`priceMinor Int`, `amountMinor Int`) plus a `currency` column. Do **not** copy Nemis's `Float` amounts. Formatting lives in `@latike/utils` (`formatMoney(minor, currency)`).

### 4.2 No overselling
Inside one `prisma.$transaction`:
1. Lock the inventory row: `` await tx.$queryRaw`SELECT id FROM "ticket_types" WHERE id = ${id} FOR UPDATE` `` (Nemis uses exactly this for concurrent student-registry claims and grade-window changes).
2. `available = capacity − confirmedQuantity − activeHoldsQuantity`. Refuse with `SOLD_OUT` / `ORDER_LIMIT_EXCEEDED` / `SALES_NOT_OPEN` / `SALES_CLOSED`.
3. Create the `Hold` with `expiresAt` and the `PENDING` order.

Seats: `@@unique([sessionId, seatId])` on the active hold/ticket table so two people can't hold the same seat; let the DB reject the second and map `P2002` to "That seat was just taken".

Holds expire: a scheduled job (`@nestjs/schedule`) marks expired holds and orders `EXPIRED` every minute, **and** availability queries ignore holds past `expiresAt`, so correctness never depends on the job running on time.

### 4.3 Idempotency
- Checkout `POST` accepts an `Idempotency-Key` header; store it on the order with a unique index; a retry returns the same order.
- Payment webhooks: verify the signature, then insert `Payment` with `@@unique([provider, providerReference])`; a duplicate webhook hits `P2002` and is acknowledged as already processed. Confirming the order and issuing tickets happen in the same transaction as the payment insert.
- Amount check: if the paid amount ≠ order total, mark `PAYMENT_MISMATCH` and alert admins; don't issue tickets.

### 4.4 Lifecycle rules enforced by Postgres triggers
Copy Nemis's academic-year freeze approach (`academic_year_freeze_triggers` migration + `academic-year-violation.ts`):
- Triggers refuse writes that break the lifecycle — e.g. creating holds/orders/tickets for a session whose event is `ENDED`, `CANCELLED` or `ARCHIVED`; editing a ticket type's price after it has sold; deleting a session with tickets.
- The trigger raises an error whose text contains a bare code token (`EVENT_ENDED`, `EVENT_CANCELLED`, `PRICE_LOCKED`, `SESSION_HAS_TICKETS`).
- A small `eventViolation(exception)` helper searches the (possibly Prisma-wrapped) error text for those tokens with a word-boundary regex, and `HttpExceptionFilter` maps them to 409 with a friendly message from one `EVENT_MESSAGES` record. Never echo the trigger text (it contains ids).
- Services still check the rules first for a nice message; the trigger is the backstop.

### 4.5 Tickets and check-in
- `Ticket.code`: short, unique, human-readable (with a check digit, like Nemis's NEMIS ID generator in `@latike/utils`). `qrToken`: signed (HMAC/JWT) payload `{ ticketId, sessionId }` so scanners can validate offline.
- Check-in in a transaction: lock the ticket row, refuse `TICKET_ALREADY_USED` / `TICKET_VOID` / wrong session, write a `CheckIn` row for every attempt (accepted or not).
- **Offline scanner** (phase 5): copy Nemis's desktop-provisioning design — register a device (`installationId`, `fingerprint`, idempotent by installationId, revocable), download the session's ticket roster, scan offline, then push a batch of operations; the server applies them idempotently with a receipt per operation and resolves double-scans by earliest `scannedAt`.

### 4.6 Refunds, cancellations, transfers
- Refund = new `Refund` row + payment provider call; partial refunds allowed; voided tickets become `VOID`; inventory is released.
- Event cancelled by organizer → all orders flagged for refund, attendees notified, admin sees the queue.
- Attendee-initiated requests (refund, name change, transfer) go through a `AttendeeRequest` table with status `PENDING/APPROVED/REJECTED` (mirrors Nemis `StudentRequest`). Transfer voids the old ticket and issues a new one to the recipient — never mutate the holder in place.

### 4.7 One-off data scripts
Data fixes live in `apps/server/src/scripts/`, run with `tsx`, and always have a dry-run mode: `script:<name>:dry-run` prints what would change; `script:<name>` (or `--apply`) changes it.

---

## 5. Frontends (apps/web and apps/portal)

Stack: Next.js 15 App Router, React 19, Tailwind 3, Redux Toolkit + RTK Query, react-hook-form + zod, sonner toasts, lucide-react icons, recharts, framer-motion (sparingly), socket.io-client, xlsx, jspdf. Tests: vitest + Testing Library + jsdom.

### 5.1 API access
- `next.config.ts` rewrites `/api/:path*` → `${INTERNAL_API_URL}/:path*` and `/socket.io/:path*` likewise. The browser only ever talks to its own origin, so auth cookies are first-party. Throw at build time if `INTERNAL_API_URL` is missing.
- `@latike/utils` exports `createAuthenticatedBaseQuery(appContext: "web" | "portal" | "scanner")`: `fetchBaseQuery({ baseUrl: "/api", credentials: "include" })`, sets `x-app-context`, and on a 401 calls `POST /auth/refresh` once and retries the original request.
- One `baseApi = createApi({ reducerPath: "api", baseQuery, tagTypes: [...], endpoints: () => ({}) })` per app. Each domain injects its endpoints in its own file (`store/organizer/Api/eventsApi.ts`, `ticketTypesApi.ts`, `ordersApi.ts`, ...) with `baseApi.injectEndpoints`.
- `transformResponse` unwraps `{ data }`. Lists `providesTags` with each id plus a `LIST` tag; mutations `invalidatesTags` precisely.

### 5.2 Auth on the client
- `authSlice` in `@latike/utils` with `user`, `isAuthenticated`, `isHydrated`. An `AuthProvider` calls `/auth/me` on load and sets `isHydrated`; guards wait for it before redirecting (prevents redirect flicker).
- `middleware.ts` (Edge): decodes the JWT payload **without verifying** (the server verifies) only to route: `/` → the role's dashboard via a `ROLE_DASHBOARD` map; dashboard paths without cookies → login; an expired access token with a refresh token present → let through so the client refreshes. In `portal`, an attendee-only token clears portal cookies and redirects to portal login. In `web`, `/account/*` requires the attendee cookies.
- `useAuthGuard(allowedRoles)` hook for page-level role checks (store `allowedRoles` in a ref to avoid effect loops).
- `/api/auth/clear-session` route handler to clear cookies when the server says the session is gone.

### 5.3 Errors and feedback (same contract everywhere)
In `@latike/utils`:
- `errorMessage(error, fallback)` — the server's `message` if present, else the page's fallback that says what failed.
- `fieldErrors(error)` — `{ [field]: message }` from `errors[]`, wired into react-hook-form `setError`.
- `connectionProblem(error)` — friendly text for `FETCH_ERROR`/`TIMEOUT_ERROR`, 502/503/504 (including proxy HTML pages reported as `PARSING_ERROR`).
- `isNotFound(error)` — for "nothing set yet" states that are normal (e.g. no upcoming events) rather than errors.

`showSuccess(message, title?)` / `showError(message, title?)` wrap sonner; errors stay up 8 s. Every route segment has an `error.tsx`; each app has `global-error.tsx` and `not-found.tsx`. Every list has an `EmptyState`. A 500 shows the server's reference number so support can find it.

### 5.4 Layout
- `DashboardLayout` + `Sidebar` + `Header` (notification bell, profile menu) shared by organizer and admin.
- `sidebarConfig.ts`: per role, a list of `{ name, href, icon, badge?, access? }` where `access` is an `OrganizerModule`, `"BASE"` or `"OWNER"`. The sidebar hides items the user can't use, using the **same** module helpers from `@latike/types` that the server guard uses. Add a test asserting each item's `access` equals the access rule for its route.
- Mobile: collapsible sidebar hook, tables that scroll inside their card, 16px gutters.
- Multi-step forms (create event: details → sessions → tickets → settings → review) follow Nemis's `wizard-steps` pattern: one component per step, one zod schema per step, save draft per step.
- Side drawers for create/edit of child records (ticket types, sessions, promo codes), including "add several at once" in one save.

---

## 6. The four surfaces — features

### 6.1 Public site (`web`, unauthenticated)
- Home: featured and upcoming events, categories, city filter.
- Search/browse with filters (date, category, location, price, free only), pagination.
- Event page: banner, description, venue map link, sessions/time slots, ticket types with live availability, organizer card, share links, SEO metadata + Open Graph + JSON-LD `Event`. Server-rendered for SEO; availability fetched client-side.
- Organizer public page.
- Checkout: pick session → quantities/seats → hold countdown → attendee details per ticket → promo code → pay (or confirm if free) → confirmation page with tickets. Guest checkout creates an attendee account with an activation email.
- Sign up / log in / activate / forgot password.
- Public stats and listings come from a `public/` server module whose endpoints are all `@Public()` and return only public fields (mirrors Nemis `public-stats`).

### 6.2 Attendee dashboard (`web` `/account/*`, role `ATTENDEE`)
- Upcoming and past bookings; order detail with receipt.
- Tickets with QR (works offline once loaded), add to calendar, download PDF.
- Transfer a ticket, request refund, cancel a free booking, change holder name (all via `AttendeeRequest`).
- Notifications (realtime bell), saved events, profile and password, active sessions with "log out everywhere".

### 6.3 Organizer dashboard (`portal` `/organizer/*`, roles `ORGANIZER_OWNER` / `ORGANIZER_STAFF`)
- Overview: sales today/7d/30d, tickets sold vs capacity per session, revenue, check-in rate, upcoming sessions (recharts).
- Events: list, create wizard, edit, duplicate, publish (→ admin review if required), cancel, archive.
- Sessions/schedule (calendar view for time-slot bookings), venues, seat maps (later).
- Ticketing: ticket types, pricing, sales windows, limits, hidden/access-code tickets, promo codes.
- Orders: search, detail, resend tickets, approve/reject approval-based bookings, manual/door orders with receipt numbers, refunds (FINANCE).
- Attendees: list per session, export to xlsx, message attendees.
- Check-in: web scanner (camera), manual lookup by code/name, live counts; scanner devices management.
- Finance: payouts, fees, refunds history, statements (PDF).
- Team: invite members by email with a preset or custom modules, change modules, deactivate (owner or TEAM module).
- Reports, audit log (this organizer only), settings (profile, branding, payout details).

### 6.4 Admin dashboard (`portal` `/admin/*`, roles `SUPER_ADMIN` / `PLATFORM_ADMIN` / `SUPPORT`)
- Platform overview: GMV, orders, active events, new organizers, refund rate, failed payments.
- Organizers: applications/verification (approve, reject, suspend), detail with events and payouts.
- Events: review queue, moderation, feature on home page.
- Users: search, activate/deactivate, reset sessions, view memberships.
- Orders & payments: global search by order/ticket code/email, refund queue, payment mismatches, webhook log.
- Payouts: schedule, approve, mark paid.
- Platform settings: fees/commission, currencies, categories, email templates.
- Announcements to organizers/attendees, platform-wide audit log, support tools (`SUPPORT` is read-mostly).

---

## 7. Shared packages content

- `@latike/types`: `ErrorCode`, API response types, `PlatformRole`, `OrganizerModule` + labels + presets + `hasOrganizerAccess(user, access)`, all zod schemas for forms and request bodies, DTO/entity TS types the frontends consume, money/currency types.
- `@latike/utils`: `createAuthenticatedBaseQuery`, `authSlice`, `userNotificationsSlice`, `errorMessage/fieldErrors/connectionProblem/isNotFound`, `formatMoney`, date/time-zone helpers (store UTC, display in the event's time zone — every Event has `timeZone`), ticket-code generator with check digit, constants.
- `@latike/ui`: the components listed in section 2, Tailwind-based, no app logic.
- Build order: types → utils → ui → apps.

---

## 8. Testing (match Nemis's levels)

- **Server unit**: Jest + ts-jest, `*.spec.ts` beside the file. Mock Prisma per test (`{ user: { findUnique: jest.fn() } }`) as Nemis's `jwt.strategy.spec.ts` does. Cover every guard, the exception filter mapping, validation pipe output, money math, availability math.
- **Server integration**: `test/integration/*.int-spec.ts`, run with `pnpm test:int` (`--runInBand`), against a real Postgres. `global-setup.ts` drops and recreates the test DB and runs `prisma migrate deploy`; it **refuses to run unless the database name is exactly `latike_test`**. Fixtures in `fixtures.ts`. Must-have integration tests:
  - two concurrent checkouts for the last ticket → exactly one succeeds, the other gets `SOLD_OUT`;
  - expired hold does not count against availability;
  - duplicate payment webhook issues tickets once;
  - lifecycle triggers refuse writes on an ended/cancelled event and the API returns the friendly 409;
  - double scan of one ticket → one `CHECKED_IN`, one rejected `CheckIn` row;
  - organizer staff without a module gets 403; another organizer's data is never returned.
- **Guard coverage spec**: every handler admitting `ORGANIZER_STAFF` is classified.
- **Web**: vitest + Testing Library for hooks, `lib/` helpers, middleware (`middleware.test.ts`), sidebar access, and key pages' error/empty states.
- Before calling any task done: `pnpm typecheck`, `pnpm lint`, unit tests, and the relevant integration tests pass. Report failures honestly with output.

---

## 9. Dev setup, environments, deployment

- `docker-compose.yml`: `postgres:16-alpine` (healthcheck `pg_isready`), `redis:7-alpine --appendonly yes`, `dpage/pgadmin4`. Named volumes.
- `env.example.txt` with: `DATABASE_URL`, `TEST_DATABASE_URL`, `REDIS_HOST/PORT`, `PORT`, `NODE_ENV`, `JWT_SECRET`, `JWT_EXPIRATION=15m`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRATION=7d`, `JWT_AUDIENCE`, `JWT_ISSUER`, `SESSION_TTL`, `REFRESH_TOKEN_TTL`, `CORS_ORIGINS`, `CORS_WILDCARD_DOMAINS`, `INTERNAL_API_URL`, `NEXT_PUBLIC_*` URLs, `SENDGRID_API_KEY`, `EMAIL_FROM`, `CLOUDINARY_*`, payment provider keys + webhook secret, `TICKET_QR_SECRET`.
- `DEV_SETUP.md`: prerequisites, `pnpm install`, `docker compose up -d`, copy env, `prisma generate`, `prisma migrate deploy`, `prisma:seed` (seed: 1 super admin, 1 organizer with owner + door staff, 2 published events — one paid concert, one free time-slot booking — and an attendee with tickets), run apps, URLs and ports.
- Prisma: one schema file, `@@map` snake_case table names, `@@index` on every foreign key and common filter, migrations committed; never `db push` outside local experiments.
- Docker: one Dockerfile per app on `node:24-alpine` with corepack pnpm; build packages then the app; the server container runs `prisma migrate deploy` then `node dist/main.js`. Dummy `DATABASE_URL` at build time only for `prisma generate`, cleared at runtime.
- Deploy config per app (Railway TOML or equivalent): Dockerfile builder, restart on failure.
- Health endpoint on the server and `/api/health` route in each Next app.

---

## 10. Do NOT copy these from Nemis

- `Float` money columns → use integer minor units.
- `console.log` noise in guards, strategy and exception filter → use Nest `Logger` with levels; log ids, never emails/phones/tokens.
- Fallback `"default-secret-change-in-production"` JWT secret → fail fast in every environment if missing.
- One giant hard-coded `tagTypes` list → keep it, but grouped and commented by domain.
- Legacy SweetAlert dialogs → sonner toasts only.
- `transformResponse` that accepts both wrapped and unwrapped shapes → the envelope is guaranteed; unwrap once in a shared helper.

---

## 11. Phased delivery (each phase ends with its checks green)

1. **Foundation** — monorepo, packages, docker, env, Prisma base (User, Membership, AuditLog), bootstrap, response contract, filter, validation pipe. → verify: `/api/docs` loads; filter/pipe unit tests pass.
2. **Auth & access** — cookies per app context, Redis sessions, refresh rotation, rate limits, activation, all four guards, modules + coverage spec, both Next apps with middleware, auth slice, login pages, dashboard shells with sidebars. → verify: guard tests; attendee can't enter portal; staff module refusal works.
3. **Catalog** — organizers, venues, events, sessions, ticket types, event lifecycle + triggers, public browse and event pages, organizer event wizard, admin review queue. → verify: lifecycle trigger integration tests.
4. **Booking & checkout** — holds, orders, free/approval/pay-at-door flows, payments + webhooks, ticket issuing, confirmation emails, attendee bookings/tickets pages. → verify: concurrency and webhook integration tests.
5. **Check-in** — web scanner, manual lookup, live counts over sockets, then offline scanner devices with batch sync. → verify: double-scan test, offline batch idempotency test.
6. **Money after the sale** — refunds, attendee requests, transfers, event cancellation flow, payouts, finance reports. → verify: refund/void/inventory-release tests.
7. **Dashboards & reporting** — organizer and admin overviews, exports, audit views, announcements, notifications. → verify: scoped data tests (an organizer never sees another's numbers).
8. **Hardening** — seat maps, promo codes, SEO, accessibility pass, dependency audit with documented overrides, load test on checkout.

Start with Step 0 (section 0). Show me the gap report and the adjusted plan before writing code.
