# Phase 2 plan: auth and access

Brief §3.4, §3.5, §5.1–5.4 and override 4. Decisions: D4 (sign-in methods), D5 (app contexts), D12 (payments, which don't touch this phase).

Phase 2 is split into two branches so each can be reviewed on its own:

- **2A `feat/auth-server`**: everything in `apps/server`. Verified by unit tests and real Postgres + Redis integration tests.
- **2B `feat/auth-web-portal`**: `apps/web` and `apps/portal` (Next 15), the auth base query and slice, login pages, dashboard shells and sidebars.

## 2A. Server

### Endpoints (`/api/v1/auth`)
| Method | Path | Who | What |
|---|---|---|---|
| POST | `register` | public, `web`/`mobile` | Email + password attendee account; signs in |
| POST | `login` | public | Email + password, any context |
| POST | `otp/request` | public, `web`/`mobile` | Sends a 6-digit code by SMS |
| POST | `otp/verify` | public, `web`/`mobile` | Signs in; creates the attendee account on first use |
| POST | `refresh` | public | Rotates the refresh token |
| POST | `logout` | signed in | Ends this session |
| POST | `logout-all` | signed in | Ends every session of this user |
| GET | `me` | signed in | The current user and memberships |
| POST | `activate` | public | Invited staff/admin sets a password with a one-time token |

Every request names its client in `x-app-context` (`web`, `portal`, `mobile`, `scanner`). Sign-in refuses a missing or unknown context.

### Tokens and sessions
- **Access token:** JWT (HS256, `jose`), 15 minutes, claims `sub`, `sid`, `role`, `ctx`, with audience and issuer set.
- **Session:** `sess:{sid}` in Redis holds `uid, role, organizerId, ctx, createdAt, lastSeenAt, tv`. `rt:{sid}` holds the SHA-256 of the refresh token. `user_sessions:{uid}` is the set of sids. One TTL, `SESSION_TTL_SECONDS` (default 30 days), renewed on every refresh.
- **Transport:** `web` cookies `att_access_token`, `att_sid`, `att_refresh_token`; `portal` cookies without a prefix; `mobile`/`scanner` get tokens in the JSON body and send `Authorization: Bearer`.
- **Refresh** is one Lua script: check the hash, bump `tv`, write the new hash, renew both TTLs. A refresh token that doesn't match ends the session (likely theft).

### Where this differs from Nemis, and why
1. **Logout takes effect at once.** The JWT guard also checks that `sess:{sid}` still exists. In Nemis a logged-out access token works until it expires.
2. **Two tabs refreshing at the same moment don't log the user out.** The previous refresh token stays valid for 30 seconds after a rotation. Without this, the second tab's refresh looks like theft and kills the session.
3. **Organizer roles count only in the active organizer.** A user who owns organizer A and is door staff at organizer B, working in B, is staff, not owner. Platform roles count everywhere. Nemis has one institution per user, so it never needed this.
4. **Cookies are `SameSite=Lax` in every environment** (brief §3.4 says `None` in production). The Next apps proxy `/api`, so cookies are first-party and `None` is not needed. `Secure` is on in production.
5. **Rate-limit refusals are 429** (`TOO_MANY_REQUESTS`), not 403.
6. **No passport.** One guard verifies the JWT with `jose` and loads the user. That's fewer dependencies for the same behaviour.
7. **Login logs never include email or phone**, only the user id (CLAUDE.md rule 8).

### Sign-in rules
- **Which apps a user may sign in to:**
  - `web`/`mobile`: any active user. They are given the `ATTENDEE` membership if they don't have it.
  - `portal`: needs an admin or organizer membership. Otherwise 403 with `errorCode: WRONG_APP`, before any session exists.
  - `scanner`: needs an organizer membership or an admin role.
- **Primary role and active organizer at sign-in:** `portal`/`scanner` use the highest admin role, else the most recently assigned organizer membership. `web`/`mobile` use `ATTENDEE`. Switching organizer is added with the organizer pages (Phase 3).
- **Phone codes** (override 4):
  - 6 digits, kept as an HMAC (keyed from `JWT_SECRET`) in `otp:{phone}` for 5 minutes, 5 attempts.
  - Sends: 3 per 15 minutes per phone and 10 per hour per IP.
  - A new phone number with no name given: the code is checked but not used up, and the answer asks for first and last name. Only someone holding a valid code learns whether an account exists.
- **Password login:**
  - 10 attempts per 15 minutes per IP.
  - 5 wrong passwords lock the account for 15 minutes (`lock:user:{uid}`). A correct password clears the count.
  - Wrong email and wrong password get the same answer.
- **Passwords:** argon2id, 10–128 characters.

### Guards (`APP_GUARD`, in this order)
1. `JwtAuthGuard`: skips `@Public()`.
2. `RolesGuard`: `@Roles(...)`. `SUPER_ADMIN` passes; uses only the memberships that count in the active organizer.
3. `ModulesGuard`: only when `ORGANIZER_STAFF` is listed. Uses `hasOrganizerAccess` from `@latike/types`, the same helper the portal sidebar uses. Fails closed on handlers with neither `@Modules` nor `@BaseAccess`.
4. `CsrfGuard`: POST/PUT/PATCH/DELETE.
   - An `Origin` (or `Referer`) header, when present, must pass `isAllowedOrigin`, the same check CORS uses.
   - With no origin, the request may only be signed in with a Bearer token, never cookies.

Plus a **coverage spec** that fails CI when a handler admitting `ORGANIZER_STAFF` has neither decorator.

### Data
- New table `activation_tokens` (`userId`, `tokenHash` unique, `expiresAt`, `usedAt`). The invite endpoints that issue tokens come with team management (Phase 3); Phase 2 ships the service and `POST /auth/activate`.
- `ErrorCode.WRONG_APP`. Request schemas (`loginSchema`, `otpRequestSchema`, ...) and `AuthUser` go in `@latike/types` so the web and portal forms use the same rules.

### SMS
`SmsService` interface. `console` provider for development: it logs the code with only the last 3 digits of the phone. The server refuses to start with `SMS_PROVIDER=console` in production. The production provider is still open (decisions, "Open").

### Deferred, with reasons
- **`GET /auth/socket-token`:** comes with the socket gateway (Phase 5). Nothing would use it before then.
- **Email verification and password reset by email:** need the email service (SendGrid), which isn't set up yet. Phone sign-in covers account recovery for attendees in the meantime.
- **Tenant-scoping helper** (`resolveOrganizerId`): its first callers are the Phase 3 organizer endpoints.

### Checks
- **Unit:** each guard, including the cross-organizer case; cookie names per context; role eligibility; env rules.
- **Integration** (real Postgres + Redis, Redis DB 15 so dev sessions are never flushed):
  - Login sets the right cookies per context; mobile gets body tokens.
  - `/me` works; logout kills the access token immediately.
  - Refresh rotates; old-token reuse ends the session; two concurrent refreshes both succeed.
  - An attendee is refused in `portal` with `WRONG_APP`.
  - The OTP flow: new user needs a name, code used once, 5 wrong tries end it, send limits.
  - A locked account; register; activation (used once, expiry).
  - A staff member without a module is refused with the module named; a cross-organizer owner is refused.
  - CSRF: a foreign origin is refused; cookie auth with no origin is refused; Bearer with no origin is allowed.

## 2B. Web and portal (`feat/auth-web-portal`, done)

Delivered as planned; decisions in D13. Not in this branch: the notification bell and the socket proxy (with realtime, Phase 5), a dark-mode switch (the tokens support it), and organizer switching (Phase 3).

- `apps/web` (3000) and `apps/portal` (3002): Next 15 App Router, Tailwind preset from `@latike/ui`, `/api` rewrite to `INTERNAL_API_URL`.
- `@latike/utils`: `createAuthenticatedBaseQuery(context)` (one refresh, then retry), `authSlice`, `errorMessage`, `fieldErrors`, `connectionProblem`.
- `middleware.ts` routing by role; `/api/auth/clear-session`.
- **Web:** sign in with phone code or email, register, `/account` shell.
- **Portal:** sign in, activate, organizer and admin dashboard shells with sidebars from `sidebarConfig.ts`, filtered by `hasOrganizerAccess`.
- **Checks:** middleware tests; a sidebar-access test; manual run of both apps against the server.
