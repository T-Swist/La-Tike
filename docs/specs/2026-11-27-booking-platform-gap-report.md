# Booking platform gap report (2026-11-27)

This report compares La-Tike as it stood at commit `770014a` with the target brief in [booking-platform-brief.md](booking-platform-brief.md).
Each section is marked **matches**, **partly**, **missing** or **conflicts**.

## Starting point

| Part | What exists |
|---|---|
| `server/` | Express 4 + Prisma 5 + Stripe, about 1,500 lines, 3 services (auth, event, ticket), no tests. |
| `mobile/` | Expo 54 app for customers and hosts. It is the only client that works against the API (browse, buy, my tickets, host events, QR scan). |
| `admin/` | Next 14 skeleton. It calls `/admin/*` endpoints that don't exist, has two API clients (one uses axios, which isn't installed) and stores tokens in `localStorage`. |
| `client/` | Vite marketing site from another brand (getmazza). Events are hard-coded and it isn't connected to the API. |
| `shared/` | `@latike/shared` types. Nothing imports it. |

## Section by section

| Brief section | Status | Notes |
|---|---|---|
| §1 Domain model | **partly** | Event, TicketType, Order, Ticket, Payment and CheckIn exist. Missing: Session, Hold, OrderItem (items are stored as JSON), Refund, Organizer, Venue, PromoCode, Payout, AttendeeRequest, AuditLog. |
| §1 Event lifecycle | **conflicts** | `DRAFT/PUBLISHED/CANCELLED/COMPLETED`, and the host can set any status at any time. |
| §2 Monorepo | **conflicts** | Separate npm projects, each with its own lockfile, and no workspace. |
| §3 Server stack | **conflicts** | Express instead of NestJS. **Decision: migrate.** |
| §3.2 Response contract | **partly** | `{ success, data, message }` / `{ success, error, errors }`. No `errorCode`, no reference ids, and Prisma errors become generic text. |
| §3.3 Validation | **partly** | zod schemas exist in [server/src/validators/index.ts](../../server/src/validators/index.ts) but aren't shared with the clients. |
| §3.4 Auth | **conflicts** | Bearer JWT only. One hashed refresh token per user. bcrypt instead of argon2. No Redis sessions, no cookies, no app context, no activation. |
| §3.5 Authorization | **missing** | A single `role` column (CUSTOMER/HOST/ADMIN). No memberships, modules or tenant scoping. |
| §3.7 Audit log | **missing** | |
| §3.8 Realtime | **missing** | |
| §4.1 Money | **conflicts** | `Float` money columns. |
| §4.2 No overselling | **partly** | An atomic `sold + n <= quantity` update protects stock, but stock is claimed *after* payment (see bug 1). |
| §4.3 Idempotency | **partly** | The Stripe webhook and `confirmPayment` are idempotent through order status. No `Idempotency-Key`, and no unique `(provider, reference)`. |
| §4.4 Lifecycle triggers | **missing** | |
| §4.5 Tickets / check-in | **partly** | HMAC-signed QR with `timingSafeEqual` ([qrcode.ts](../../server/src/utils/qrcode.ts)). A conditional update stops double admission. Missing: human ticket code, offline scanner, logging of rejected scans. |
| §4.6 Refunds / transfers | **missing** | |
| §5 Frontends | **missing** | Neither web app is usable as a base. |
| §6 Four surfaces | **missing** | Mobile covers part of attendee and organizer. |
| §7 Shared packages | **missing** | |
| §8 Testing | **missing** | No tests in any project. |
| §9 Dev setup | **partly** | `docker-compose.yml` has Postgres 16 + pgAdmin; Redis is optional and unused. |

## Bugs in the current code

1. **Paid but sold out, with no refund.** `fulfilOrder` in [ticket.service.ts](../../server/src/services/ticket.service.ts) claims stock only after payment. If it sold out meanwhile, the order is marked `FAILED` and only a log line is written.
2. **Cascade deletes remove money records.** Every relation uses `onDelete: Cascade`, so deleting a user or event removes its orders and payments.
3. **One refresh token per user.** Logging in on one device logs out the other.
4. **Anyone can register as HOST** ([validators/index.ts:936](../../server/src/validators/index.ts)). There is no organizer verification.
5. **Door staff share the host's password.** Only the host or an admin can scan.
6. **No lifecycle rules.** `updateEvent` accepts any status, including un-cancelling.
7. **Rejected scans aren't logged.** A `CheckIn` row is written only for accepted scans.
8. **The webhook path skips the amount check.** `confirmPayment` compares `amount_received`; `handlePaymentSucceeded` doesn't.

None of these are fixed in the old server: it is replaced, and each fix is built into the new design (holds, `Restrict` relations, Redis sessions, organizer approval, memberships with modules, triggers, a CheckIn row per attempt, an amount check in every payment path).

## Market correction

The PLN currency, Stripe and the Polish cities in mobile onboarding came from a borrowed Polish design. The target market is **Liberia and West Africa**. See [2026-11-27-platform-decisions.md](2026-11-27-platform-decisions.md).
