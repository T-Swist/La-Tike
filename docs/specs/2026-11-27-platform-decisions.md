# Platform decisions (2026-11-27)

Short decision records. Each one has a status, a decision, and the reason behind it.

## D1. Move the server to NestJS now
**Accepted.** The Express server is small (3 services), and the brief's access-control design (four global guards, `@Modules`/`@BaseAccess`, the handler coverage spec) depends on NestJS metadata. Its logic carries over; the code is rewritten in `apps/server`.

## D2. Market: Liberia and West Africa
**Accepted.** PLN, Stripe, BLIK and Przelewy24 are dropped.
- **Currencies:** `USD` and `LRD`, as integer minor units (both have 2 decimals). Each event has one currency, with no FX conversion. Payouts are grouped by currency.
- **Phone numbers:** E.164, default region `LR` (+231), via `libphonenumber-js`.
- **Time:** stored in UTC. Each event has a `timeZone`, defaulting to `Africa/Monrovia`.

## D3. Payments behind one provider interface
**Accepted.** `PaymentProvider { createCharge, verifyCallback, fetchStatus, refund }`.
- **Build order:** `mock` (dev), then `manual` (cash, pay-at-door, box office with receipt numbers), then `mtn_momo_lr` (MTN MoMo Collections and Disbursements, sandbox first).
- **Orange Money and cards** come later through a licensed local gateway (GTI Pay, BanffPay, Payfonte or dLocal). Stripe doesn't serve Liberian merchants, and Flutterwave and Paystack don't list Liberia.
- **Mobile money is asynchronous.** The buyer approves a USSD/PIN prompt, and the order waits in `AWAITING_CONFIRMATION`. If payment lands after the hold expired, the server re-claims the stock or refunds automatically.

## D4. Two sign-in methods for attendees
**Accepted.**
- **Attendees:** phone + SMS one-time code, or email + password.
- **Organizer staff and admins:** email + password.
- **Data model:** `User.email` and `User.phone` are both optional and unique, and a database CHECK requires at least one.
- **SMS** goes through an `SmsService` interface. Dev logs codes to the console; the production provider is not chosen yet.

## D5. App contexts and token transport
**Accepted.** Every client sends `x-app-context`.

| Context | Transport |
|---|---|
| `web` | HttpOnly cookies `att_access_token`, `att_sid`, `att_refresh_token` |
| `portal` | HttpOnly cookies `access_token`, `sid`, `refresh_token` |
| `mobile`, `scanner` | Tokens in the JSON body, sent back as `Authorization: Bearer`, refresh token in the body. This is the only exception to "tokens never in JSON", because cookies are unreliable in React Native. |

## D6. Ports and paths
**Accepted.**
- **Ports:** server `3001`, web `3000`, portal `3002`. The old Express server stays on `5000` until Phase 4.
- **Paths:** the server uses global prefix `api/v1` and Swagger at `/api/docs`. The Next apps rewrite `/api/:path*` to `${INTERNAL_API_URL}/api/:path*`.

## D7. The old server keeps serving mobile until Phase 4
**Accepted.**
- **Databases:** `server/` (Express, DB `latike_db`) keeps running so the mobile app works. The new server uses DB `latike`, and integration tests use `latike_test`, all in the same Postgres container.
- **Switch-over:** in Phase 4 mobile moves to the new API, then `server/` and `shared/` are deleted.

## D8. Mobile lives in `apps/mobile`, outside the pnpm workspace for now
**Accepted.** Mobile keeps npm and its `package-lock.json` until EAS builds are checked under pnpm (`node-linker=hoisted`). That avoids breaking the EAS setup that was just changed.

## D9. Brand
**Accepted.**
- **Colours:** from `apps/mobile/src/theme/colors.ts` (orange `#f97316`, black, white, gray scale). **Updated 2026-12-07:** orange is now the logo's `#FE8600` in every app, with light and dark themes.
- **Web fonts:** Space Grotesk (headings) and Inter (body) through `next/font`.
- **getmazza** is a different brand. It is used only for layout ideas: hero slider, Today/Weekend/Free tabs, category tiles, WhatsApp support button.

## D10. Prisma 7 with the pg driver adapter
**Accepted.** Same setup as Nemis: `prisma.config.ts`, the `prisma-client-js` generator, and `@prisma/adapter-pg` with a `pg` Pool. Migration history starts fresh because there is no live data.

## D11. Tool versions for the foundation
**Accepted (Phase 1). NestJS needs revisiting.**
- **NestJS 10.4**, as the brief says and Nemis uses, so guard, filter and pipe patterns carry over unchanged. NestJS is at **12.x** upstream. The one advisory with no Nest 10 fix (GHSA-36xv-jgw5-4q75, SSE only) is an audit exception, guarded by `audit-exception-guards.spec.ts`. **An upgrade to Nest 12 should be planned as its own branch.**
- **pnpm 10.30.3**, the same as Nemis. It reuses the local package store.
- **zod 4**, not Nemis's zod 3. It fixes the array memory advisory Nemis has to ignore. Every client array still goes through `cappedArray`.
- **Prisma 7.10** (8.0 is still a release candidate). **Jest 29** for the server, **Vitest 4** for packages.
- **`AuditLog.actorLabel`** replaces the brief's `userEmail`, because phone-only users have no email.

## D12. Stripe in test mode, MTN MoMo prepared for launch (2026-11-30)
**Accepted. Changes D2 and D3.**
- **Stripe test mode** becomes a provider, `stripe_test`, so card checkout can be built, tested and demoed from start to finish. Test keys only: the server refuses a `sk_live_` key and refuses to enable Stripe when `NODE_ENV=production`. Reason: Stripe doesn't onboard Liberian merchants, so it can't take real money for La-Tike. A test account has to be opened in a country Stripe supports.
- **MTN MoMo Liberia** (`mtn_momo_lr`) is built against the MoMo sandbox and stays switched off until the merchant credentials arrive.
- **Build order in Phase 4:** `mock` → `manual` (cash) → `stripe_test` → `mtn_momo_lr`. Payments need orders and ticket types, so nothing in Phases 2 and 3 depends on them.
- **Settings** (read from Phase 4): `STRIPE_TEST_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `MOMO_LR_*`.

## D13. Web and portal apps (Phase 2B, 2026-11-30)
**Accepted.**
- **Next.js 15.5** with React 19, Tailwind 3, Redux Toolkit, react-hook-form with the shared zod schemas. The same versions as Nemis.
- **Browser-only helpers** (`createAuthenticatedBaseQuery`, `authSlice`, error helpers) live in `@latike/utils/client`, and the token reader for middleware in `@latike/utils/session`. The main `@latike/utils` entry stays free of Redux, so the server never loads it.
- **`@latike/types` and `@latike/utils` ship two builds:** CommonJS for Node and the server, ES modules for the Next bundler. With only CommonJS, the sign-in page carried all of zod including every translation (296 kB of JavaScript); with ES modules it is 196 kB.
- **Dashboard pages that aren't built yet** are served by one `[section]` route per dashboard that shows "Coming soon" with the page's purpose. A real page replaces it in the phase that builds it.
- **One list per dashboard** (`apps/portal/src/lib/navigation.ts`) drives both the sidebar and the page guard, using `hasOrganizerAccess` from `@latike/types`, the same helper as the server's ModulesGuard.

## D14. The client/ site is merged into apps/web (2026-11-30)
**Accepted. Refines D9.** `client/` (Vite, now branded La-Tike) is rebuilt inside `apps/web` during Phase 3: hero slider, Today/Weekend/Free tabs, category tiles and WhatsApp support button, server-rendered for slow connections. `client/` was removed at the end of Phase 3 (2026-12-02); it is in git history before that commit.

## Open
- **Hosting rule for client IPs** (found in Phase 2B): the Next apps pass `X-Forwarded-For` through unchanged, and the server trusts one proxy hop. So the Next apps must always sit behind an edge proxy that appends the real client address (nginx `$proxy_add_x_forwarded_for`, or the platform's load balancer). Exposed directly, a client could fake its IP and get around the per-IP sign-in limits. Check this when the hosting target is chosen.
- NestJS 10 → 12 upgrade (see D11).
- Production SMS provider.
- Orange Money / live card gateway (Stripe is test-only, D12).
- Hosting target.
