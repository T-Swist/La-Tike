# Phase 3 plan: catalog

Brief §1, §4.4, §6.1, §6.3, §6.4 and §11 step 3. Decisions: D13 (web/portal), D14 (client merged into web), and these product answers (2026-11-30):

- **Organizers apply and an admin approves.** A signed-in user applies; on approval they become the owner.
- **Events are reviewed until the organizer is trusted.** An admin can mark an organizer trusted; its events then publish straight away.
- **No image uploads yet.** Events show a branded placeholder per category; the image host (Cloudinary) is its own later step.
- **The `client/` site contributes its look for events only** (hero slider, date tabs, category tiles, WhatsApp button). Hotels, restaurants, travel, membership, merch and podcast are dropped.

Three branches, each reviewable on its own:

- **3A `feat/catalog-server`:** data model, lifecycle triggers, organizer/admin/public endpoints, team invites, organizer switching.
- **3B `feat/catalog-portal`:** "Become an organizer" (web), admin review queues, organizer event wizard, sessions and ticket types, venues, team page, organizer switcher.
- **3C `feat/catalog-web`:** public home in the client's look, browse and search, server-rendered event and organizer pages. `client/` is removed at the end.

## 3A. Server (`feat/catalog-server`, done)

Delivered as planned. Two notes:
- **Trigger fix:** the first version of the child guard read `NEW."sessionId"` on session rows, because PL/pgSQL does not short-circuit `AND`. The API tests caught it, and migration `catalog_child_guard_fix` replaces the function.
- **Test reset:** it keeps `categories`, which the migration seeds.

### Data
- **`Organizer`:**
  - Fields: `slug`, `name`, `description`, `contactPhone` (E.164), `contactEmail`, `city`.
  - `status` is `PENDING → APPROVED | REJECTED`, plus `SUSPENDED`.
  - `isTrusted`, `createdById` (the applicant), and review fields.
  - `Membership.organizerId` gets its foreign key (Restrict).
- **`Venue`** (per organizer): `name`, `address`, `city`, `mapUrl`.
- **`Category`:** a table seeded by the migration (Music, Arts & culture, Business & conferences, Workshops & classes, Sports, Faith, Food & drink, Nightlife, Community, Other). Admin editing comes later.
- **`Event`:**
  - Fields: `organizerId`, `slug` (fixed at creation, so links stay valid), `title`, `summary`, `description`, `categoryId`, `venueId` or `isOnline`, `currency` (USD/LRD; one per event, D2), `timeZone` (default `Africa/Monrovia`).
  - `status` is `DRAFT → PENDING_REVIEW → PUBLISHED → SALES_CLOSED → ENDED → ARCHIVED`, plus `CANCELLED`.
  - Review fields record who approved or rejected it, and why.
- **`EventSession`:** `startsAt`, `endsAt` (UTC), optional `label`.
- **`TicketType`:**
  - `sessionId` (null means every session), `name`, `description`, `priceMinor` (≥ 0), `capacity`.
  - `capacity` is **per session**, because inventory hangs off sessions.
  - Sales window, `minPerOrder`/`maxPerOrder`, `requiresApproval`, `isHidden`, `sortOrder`.
  - There is no currency column: the event's currency applies, and order items will store the currency at purchase time.

### Rules enforced by Postgres (brief §4.4)
Each trigger raises an error that starts with a token. `eventViolation()` finds the token, and the filter answers 409 with a sentence from `EVENT_MESSAGES`. Services check the same rules first, so people normally get a more specific message.

| Token | Rule |
|---|---|
| `EVENT_TRANSITION_INVALID` | Only the lifecycle's allowed status changes (e.g. no `ARCHIVED → PUBLISHED`) |
| `EVENT_INCOMPLETE` | Submitting or publishing needs a venue or online flag, ≥ 1 session and ≥ 1 ticket type |
| `EVENT_ENDED`, `EVENT_CANCELLED`, `EVENT_ARCHIVED` | Sessions and ticket types of such events can't be added, changed or removed |
| `EVENT_CURRENCY_LOCKED` | Currency can't change after the event leaves `DRAFT` |

There are also plain CHECKs: `endsAt > startsAt`, `priceMinor ≥ 0`, `capacity > 0`, `1 ≤ minPerOrder ≤ maxPerOrder`, and sales window order.

**Phase 4** adds `PRICE_LOCKED` and `SESSION_HAS_TICKETS` (they need orders). Phase 4 also adds the job that moves events to `ENDED` after their last session. Until then, public listings show only events with a session still to come.

### Endpoints
- **Applying** (any signed-in user):
  - `POST /organizers/applications`, `GET /organizers/applications/mine`.
  - One pending application per user, enforced by a partial unique index.
- **Admin:**
  - `GET /admin/organizers?status=`, `GET /admin/organizers/:id`.
  - `POST /admin/organizers/:id/approve|reject|suspend|trust`.
  - `GET /admin/events?status=`, `GET /admin/events/:id`, `POST /admin/events/:id/approve|reject`.
  - `SUPPORT` can only read; `PLATFORM_ADMIN` can act.
- **Organizer** (session's organizer, via `resolveOrganizerId`; another organizer's ids answer 404):

  | Endpoint | Access |
  |---|---|
  | Profile (`GET`/`PATCH /organizer/profile`) | read BASE, edit owner |
  | Venues | read BASE, edit `EVENTS` |
  | Events: list, detail | BASE |
  | Events: create, edit, submit, withdraw | `EVENTS` |
  | Events: cancel, archive | owner |
  | Sessions, bulk create | `EVENTS` |
  | Ticket types, bulk create | `TICKETING` |
  | Team: list, invite, change modules or title, deactivate | `TEAM` |

- **Public** (`@Public()`, public fields only):
  - `GET /public/categories`.
  - `GET /public/events` with filters `q`, `category`, `city`, `from`, `to`, `free`, and pagination.
  - `GET /public/events/:slug`; hidden ticket types are left out.
  - `GET /public/organizers/:slug`.
- **Switching organizer:** `POST /auth/switch-organizer` moves the session to another organizer the user belongs to and issues a new access token. `AuthMembership` gains `organizerName`.

### Portal sign-in for applicants and invitees (no email service yet)
Staff sign in with email and password (D4).

- **On approval:** if the applicant has no password or no email, the approval stores the application's contact email on the account and returns an activation link. The admin passes the link on, for example by WhatsApp.
- **Team invites:** these also return the link to the owner.
- **Later:** when email arrives (its own later step), the links go by email instead.

New setting: `PORTAL_URL`, used to build those links. It defaults to `http://localhost:3002` outside production and is required in production.

### Audit
Audit entries are written for organizer applied, approved, rejected, suspended and trust changed; event submitted, published, rejected, cancelled and archived; and team member invited or changed (the existing `MEMBERSHIP_*` actions).

### Checks
- **Unit:** `eventViolation`, slug making, `resolveOrganizerId`, and the coverage spec over the new controllers.
- **Integration:**
  - Each trigger is refused at the database, not only by the service.
  - Apply → approve → owner signs in to the portal → creates an event with sessions and ticket types → submits → admin approves → the event appears publicly.
  - A trusted organizer publishes directly.
  - Tenant isolation: organizer B gets 404 for A's event.
  - Module checks: staff without `TICKETING` can't add ticket types.
  - Public endpoints never show drafts or hidden ticket types.
  - A team invite link activates the account; switching organizer works.

## 3B. Portal and "Become an organizer" (`feat/catalog-portal`, done)

Delivered as planned. Notes:
- **Venues** are added from the event form (a drawer), not from a page of their own.
- **Times:** dates are typed as wall-clock time in the event's time zone, whatever the organizer's device zone is.
- **Branding:** the brand icon from `apps/*/public` is the logo mark and favicon; it is served at under 1 kB.
- **Web:** `/organizer/apply` (signed in) with application status.
- **Portal, admin:** organizer applications queue and detail (approve shows the activation link to copy), and events review queue.
- **Portal, organizer:**
  - Event wizard (details → sessions → tickets → review and submit); each step saves the draft.
  - Events list and detail; drawers for sessions and ticket types ("add several at once").
  - Venues; team page with module presets and the copy-link invite.
  - Organizer switcher in the header.
- **Checks:** wizard step schemas tested; component tests for the queue actions and the invite link.

## 3C. Public web (`feat/catalog-web`, done)

Delivered as planned. Notes:
- **Navy:** the logo's navy (`#011534`) is a brand token, used for the header, hero, footer and organizer pages.
- **Cards:** they show the price range honestly ("Free – US$10.00"), using `maxPriceMinor`.
- **Free filter:** "Free" lists events that have at least one free ticket.
- **Demo data:** `SEED_DEMO=1 pnpm prisma:seed` adds a demo organizer with five events.
- **WhatsApp:** the support number is `NEXT_PUBLIC_WHATSAPP_NUMBER`; the button is hidden without it.
- **Home** in the client's look: hero slider of featured events, Today / This weekend / Free tabs, category tiles, WhatsApp support button.
- **Browse/search** with filters and pagination, server-rendered.
- **Event page:** server-rendered, with Open Graph and JSON-LD `Event`, sessions and ticket prices. Booking buttons say "Booking opens soon" until Phase 4.
- **Organizer public page.**
- **Clean-up:** remove `client/` and record it in D14 (done).
- **Checks:** page tests for filters and empty states; the build stays within the bundle budget; a run against the dev server.
