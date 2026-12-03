# Phase 4 plan: booking and checkout

Brief §1 (orders, tickets, payments), §4.2 (no overselling), §4.3 (idempotency), §4.4 (lifecycle triggers), §4.5 (tickets), §6.1–6.3 and §11 step 4. Decisions: D3 (payments behind one interface), D7 (mobile moves to the new API), D12 (Stripe test mode, MTN MoMo).

**External services stay out of this phase.** The user wants email, Stripe and MTN MoMo picked up later, one at a time. So Phase 4 builds every booking flow with the two providers that need no outside service:

- **`mock`:** an instant test payment; development and tests only.
- **`manual`:** cash recorded by the organizer, with a receipt number.

Stripe test mode and MoMo then plug into the same `PaymentProvider` interface without changing the order flow. Confirmation messages go through the existing `SmsService` (console in development); email comes with the email step.

Branches:
- **4A `feat/booking-server`:** data model, checkout, payments interface with `mock` and `manual`, tickets, jobs, triggers, endpoints, tests.
- **4B `feat/booking-web-portal` (done):**
  - **Web:** booking on the event page, checkout, confirmation, and `/account` bookings and tickets with the QR code.
  - **Portal:** orders page (approve, reject, record cash).
- **4C, mobile on the new API (D7):** planned with the user separately. It touches the Expo app and its release.

## 4A. Server (`feat/booking-server`, done)

Delivered as planned. Found along the way:
- **Update bug from Phase 3:** the event and ticket-type update schemas reset fields that weren't sent, because zod applies defaults inside `.partial()`. For example, a renamed online event would become in-person. Defaults now live on the create schemas only, with a test.
- **Audit:** it hadn't been run since the Next apps arrived (Phase 2B). It found postcss (via next), cross-spawn (via eslint) and uuid (via @nestjs/schedule), now overridden in `pnpm-workspace.yaml`.

### Data
- **`Order`:**
  - `code` (short reference people can read out, e.g. `LT-7KQ4M2XP`), `userId` (buyer), `eventId`, `sessionId` (one date per order).
  - `status`: `PENDING_PAYMENT → CONFIRMED | EXPIRED | CANCELLED`, and `PENDING_APPROVAL → PENDING_PAYMENT | CONFIRMED | CANCELLED`. Refund statuses come in Phase 6.
  - `paymentState`: `FREE | UNPAID | PAID | PAY_AT_DOOR`.
  - `totalMinor` + `currency` (copied from the event), `holdExpiresAt`, and `idempotencyKey` (unique per buyer).
  - `paymentMismatch` flag: an amount that doesn't match the total is held for an admin, and no tickets are issued.
- **`OrderItem`:** `ticketTypeId`, `quantity`, `unitPriceMinor`. The price is frozen at purchase.
- **`Ticket`:**
  - One per admitted person: `code` (Phase 1 ticket code with check symbol, unique), `holderName`, `status` (`VALID | CHECKED_IN | VOID`), `sessionId`, `ticketTypeId`.
  - The QR token is computed, not stored: `ticketId.HMAC(TICKET_QR_SECRET, ticketId + sessionId)`. Scanners can then check it offline (Phase 5).
- **`Payment`:**
  - Fields: `provider`, `providerReference`, `amountMinor`, `currency`, `receiptNumber` (for cash), `recordedById`, `paidAt`.
  - `@@unique([provider, providerReference])` makes webhooks idempotent.
  - Payments are never edited or deleted; refunds are new rows (Phase 6).
- **`Event.allowPayAtDoor`:** the organizer chooses whether paid tickets can be reserved and paid at the door.

**Deviation from the brief: no separate `Hold` table.** A pending order is the hold. Its items count against capacity while it is `PENDING_APPROVAL`, or `PENDING_PAYMENT` with `holdExpiresAt` in the future. That's one fewer table to keep in step, with the same guarantee.

### No overselling (§4.2)
Checkout runs in one transaction:
1. Lock each ticket type row (`SELECT … FOR UPDATE`).
2. Compute `available = capacity − (confirmed + approval-pending + unexpired pending)` for that date.
3. Refuse with `SOLD_OUT`, `ORDER_LIMIT_EXCEEDED`, `SALES_NOT_OPEN` or `SALES_CLOSED`.
4. Create the order.

Hidden ticket types can't be bought until access codes arrive (Phase 8).

### Flows (one endpoint, decided by the tickets chosen)
| Tickets | Result |
|---|---|
| All free, no approval | `CONFIRMED`, `FREE`, tickets issued at once |
| Any ticket needs approval | `PENDING_APPROVAL` (holds stock). Approve → `CONFIRMED` if free, else `PENDING_PAYMENT` with a 24-hour hold. Reject → `CANCELLED` |
| Paid, "pay at the door" chosen and allowed | `CONFIRMED`, `PAY_AT_DOOR`, tickets issued; staff record the cash later |
| Paid | `PENDING_PAYMENT`, 10-minute hold → `POST /orders/:id/pay` |

**Paying:**
- `POST /orders/:id/pay` asks the provider for a charge. `mock` succeeds at once.
- A provider that answers later (MoMo) confirms through `POST /payments/webhooks/:provider`. The signature is checked against the raw body, and a duplicate webhook is acknowledged without being applied twice.
- Confirming the order, recording the payment and issuing tickets happen in one transaction.
- **A payment that arrives after the hold expired** reclaims the stock if it's still there. Otherwise the order is flagged for a refund (Phase 6). This is D3.

**Idempotency:** `POST /checkout` takes an `Idempotency-Key` header. A retry with the same key returns the same order.

### Jobs (`@nestjs/schedule`)
- **Every minute:** pending orders past their hold become `EXPIRED`. Availability already ignores them, so correctness never waits for the job.
- **Every 5 minutes:** published events whose last date has ended become `ENDED`.

### Rules enforced by Postgres (added to §4.4)
| Token | Rule |
|---|---|
| `PRICE_LOCKED` | A ticket type's price can't change once it has been sold (confirmed or pending) |
| `SESSION_HAS_TICKETS` | A date with tickets can't be deleted |
| `EVENT_ENDED` / `EVENT_CANCELLED` / `EVENT_ARCHIVED` | No new orders for such events |

### Endpoints
- **Attendee** (signed in; guest checkout comes with email):
  - `POST /checkout`, `POST /orders/:id/pay`, `POST /orders/:id/cancel` (pending only).
  - `GET /me/orders`, `GET /me/orders/:id` (tickets with QR tokens).
- **Organizer** (`ORDERS` module; recording cash also allowed with `CHECK_IN`):
  - `GET /organizer/orders` (filter by event, status, code or name), `GET /organizer/orders/:id`.
  - `POST /organizer/orders/:id/approve|reject`, `POST /organizer/orders/:id/record-payment`.
- **Public:** `GET /public/events/:slug/availability` returns tickets remaining per type and date, for the event page to fetch live.
- **Webhook:** `POST /payments/webhooks/:provider` (public, signature checked).

### Messages
On confirmation, buyers with a phone get an SMS with their order code and a link to their tickets (brief override 6). `SmsService` is console in development.

### Checks
- **Concurrency:** 20 parallel checkouts for the last 5 tickets sell exactly 5.
- **Idempotency:** the same key twice gives one order; the same webhook twice gives one payment.
- **Late payments:** a payment after the hold expired reclaims free stock, and is flagged when stock is gone.
- **Flows:** approval, pay at the door, and recording cash with a receipt.
- **Triggers:** price lock, date with tickets, orders on cancelled events.
- **Jobs:** expiry and ended events.
- **Tenant isolation:** organizers only see their own orders.
- **Tickets:** codes are valid and QR tokens verify.

## 4B. Web and portal (done)

- **Web:**
  - The event page books: date, quantities capped by live stock, pay now or at the door. Each attempt sends an Idempotency-Key.
  - `/account` lists bookings, upcoming first.
  - `/account/orders/[id]` shows the hold countdown, the test payment and cancel, and the tickets: QR codes drawn on the phone with `uqr` 0.1.2 (no dependencies), plus the typed code.
- **Portal:**
  - `/organizer/orders`: search by code, name or phone; filter by event and status; a drawer to accept or decline and to record cash with a receipt number.
  - The event form gains "pay at the door".
- **Offline tickets, partly:** a confirmed booking is kept on the phone and shown if the API can't be reached while the site is open. Opening the site with no connection at all needs a service worker; that comes with the scanner work in Phase 5.
