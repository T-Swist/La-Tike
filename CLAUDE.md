# CLAUDE.md

La-Tike is a booking + ticketing platform for **Liberia and West Africa**. The product brief is [docs/specs/booking-platform-brief.md](docs/specs/booking-platform-brief.md), and the decisions it rests on are in [docs/specs/2026-11-27-platform-decisions.md](docs/specs/2026-11-27-platform-decisions.md). Read both before starting a feature.

## Reference architecture

The design copies **Nemis**, at `C:\Users\Zongea 27\Desktop\Nemis`. Read it to see how a pattern is done (guards, filters, pipes, triggers, test setup). **Never edit it.** Don't copy the things the brief §10 lists as mistakes: `Float` money, `console.log` noise, default secrets.

## Layout and state

| Path | What it is | Status |
|---|---|---|
| `apps/server` | NestJS API (port 3001, `/api/v1`) | foundation done (Phase 1) |
| `apps/web`, `apps/portal` | Next.js 15 apps (ports 3000 / 3002) | sign-in and dashboard shells done (Phase 2) |
| `apps/mobile` | Expo app. **Uses npm, outside the pnpm workspace** | working |
| `packages/*` | `@latike/types`, `utils`, `ui`, `config` | new |
| `server/`, `shared/` | Old Express API on port 5000 that mobile still uses | delete in Phase 4 |
| `client/` | Vite site whose look is being rebuilt in `apps/web` (D14). Port 3000, like web | remove after Phase 3 |

Setup and checks: [DEV_SETUP.md](DEV_SETUP.md).

Build order: `pnpm build:packages` (types → utils → ui) before apps.

## Market rules (do not drift)

- Money: integer minor units + `currency` (`USD` | `LRD`). Never use floats for money.
- Phone numbers: E.164 with default region `LR`. Time zone: `Africa/Monrovia`.
- Payments go through the `PaymentProvider` interface (mock, manual/cash, Stripe test mode, MTN MoMo Liberia, local gateway). **Stripe is test-mode only (D12). Nothing Polish.**
- Attendees sign in with phone + OTP or email + password. Staff and admins use email + password.

## Working rules

1. **Think before coding.** State your assumptions. If something is ambiguous, ask instead of guessing.
2. **Simplicity first.** Write the minimum code that solves the problem. No speculative features, no abstractions for a single use.
3. **Surgical changes.** Don't reformat or refactor code you weren't asked to touch. Remove only what your own change made unused.
4. **Goal-driven.** Every task has a check you can run (a test, a typecheck, a request with an expected answer). Loop until it passes.
5. **One feature per branch** (`feat/<scope>-<thing>`), with conventional commits (`feat(checkout): ...`).
6. **Spec and plan first.** For a non-trivial feature, write a short spec in `docs/specs/` and a step plan in `docs/plans/` before writing code.
7. **Done means** `pnpm typecheck`, `pnpm lint`, `pnpm test` and the relevant `pnpm --filter @latike/server test:int` all pass. Report failures honestly, with the output.
8. **Logging.** Use the Nest `Logger`. Log ids, never emails, phone numbers or tokens.
9. **Dependencies.** Security overrides go in `pnpm-workspace.yaml`, each with a comment naming the advisory and which parent pins it. Never use open-ended `>=`. Never run `pnpm audit --fix`.
