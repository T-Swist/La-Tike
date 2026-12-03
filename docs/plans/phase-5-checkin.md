# Phase 5 plan: check-in

Brief §4.5 (tickets and check-in), §6.3 (check-in), §11 step 5. Builds on Phase 4: tickets have a short code with a check symbol and a QR token `ticketId.HMAC(TICKET_QR_SECRET, ticketId.sessionId)`.

Branches:
- **5A `feat/checkin-server`:** scan, look up, undo, live counts, scanner devices, roster and offline sync.
- **5B `feat/checkin-portal`:** the door screen in the portal: camera scanning, typing a code, search by name, a big pass/fail result, counts.
- **5C (later, with the user):**
  - Offline mode for the web scanner (roster in IndexedDB, syncs when back online).
  - A service worker so attendees can open their tickets with no connection at all.
  - The mobile scanner, once the mobile app is on the new API (4C).

## 5A. Server (`feat/checkin-server`, done)

Delivered as planned, with 11 integration tests. Notes:
- **Scans:** a QR whose signature doesn't match counts as "not found" (forged or damaged), and typed codes are checked against their check symbol before any lookup.

### Data
- **`CheckIn`**, one row for **every** attempt, accepted or not (§4.5):
  - Fields: `ticketId` (null when nothing matched), `sessionId`, `scannedById`, `deviceId` (offline scanners), `method` (`QR | CODE | SEARCH`).
  - `result`: `ACCEPTED | ALREADY_USED | VOID | WRONG_DATE | NOT_FOUND | UNDONE`.
  - `scannedAt` (the scanner's clock for offline scans), `clientOpId`.
  - `@@unique([deviceId, clientOpId])` makes offline batches idempotent.
- **`ScannerDevice`:**
  - Fields: `organizerId`, `name`, `installationId` (unique; registering again returns the same device), `registeredById`, `revokedAt`, `lastSyncAt`.
  - A revoked device can't download rosters or sync.

### Scanning (one transaction)
1. Find the ticket: by QR token (signature checked) or by typed code (check symbol first, then lookup).
2. Lock the ticket row (`FOR UPDATE`) so two doors scanning the same ticket at once give one "accepted" and one "already used".
3. Refuse a void ticket, or a ticket for another date (`WRONG_DATE` names the right date).
4. Mark it `CHECKED_IN` and record the attempt.

**Pay-at-the-door tickets** are admitted with a warning: "Collect US$30.00", the order's unpaid total. Recording the cash stays with the orders tools.

**Undo:** staff with `CHECK_IN` can reverse a mistaken check-in, with a reason. It is audited (the brief lists "check-in override"), and the ticket becomes `VALID` again.

### Offline scanners (§4.5, the Nemis desktop-provisioning design)
- **Register:** `POST /organizer/scanner-devices` with `installationId`; idempotent, revocable by the owner or `TEAM`.
- **Roster:** `GET …/sessions/:id/roster` returns the date's tickets with `sha256(qrToken)`, code, holder, type and status.
  - The device checks a scanned QR by hashing it and finding the hash, so the QR secret never leaves the server.
  - A leaked roster can't be used to make new QR codes.
- **Sync:** `POST …/sync` sends a batch of `{ opId, ticketId | code, scannedAt }`. Operations are applied in `scannedAt` order, one receipt each. Re-sending a batch changes nothing (unique `deviceId + opId`). Two devices that admitted the same ticket offline are settled by the earliest `scannedAt`; the later scan is recorded as `ALREADY_USED`.

### Live counts
`GET …/sessions/:id/stats` returns issued and checked-in tickets per ticket type. The door screen polls it every 10 seconds.

**Deviation from brief §3.8:** no WebSocket yet. Polling is enough for a count, and one socket gateway for notifications and counts comes in Phase 7.

### Endpoints (`/organizer/check-in`, module `CHECK_IN`)
- `GET sessions`: today's and upcoming dates of the organizer's events, with counts.
- `GET sessions/:id/stats`.
- `GET sessions/:id/search?q=`: by name, code or buyer phone.
- `POST scan`: `{ sessionId, token? , code? , method }`.
- `POST tickets/:id/undo`: `{ reason }`.
- `GET sessions/:id/roster?deviceId=`, `POST sync`.
- `/organizer/scanner-devices`: list and register need `CHECK_IN`; revoke needs the owner or `TEAM`.

### Checks
- **Double scan:** the same ticket scanned twice in parallel is accepted once.
- **Refusals:** a wrong date, a void ticket, an unknown or mistyped code, and a forged QR are all refused and recorded.
- **Offline sync:** a batch re-sent is idempotent. Two devices that admitted the same ticket offline: earliest wins.
- **Devices:** a revoked device is refused; roster hashes match tokens.
- **Undo:** audited, and the ticket scans again afterwards.
- **Isolation:** another organizer's tickets are `NOT_FOUND`, never revealed.

## 5B. Portal door screen (`feat/checkin-portal`, done)

- **Flow:** `/organizer/check-in` asks for the date (remembered on the device), then shows the door screen with a live counter, polled every 10 s.
- **Three ways in:**
  - **Scan:** the back camera, through `qr-scanner` 1.4.2, loaded only on this page (about 5.6 kB gzipped). It uses the phone's own barcode reader where there is one.
  - **Type code.**
  - **Search:** name, code or phone, with check-in and undo; undo asks for a reason.
- **Results:** a full-width card that's green (let them in), amber (collect cash) or red (anything else), always with a title and an icon, and a vibration on phones.
  - "Let them in" clears itself after 2.5 s; refusals wait for "Next ticket".
  - The camera stays on, paused, under a result.
  - A QR read again within 4 s is ignored, so one ticket isn't counted twice.
- **Contrast:** the result colours are green-700 and red-700, because white on the brand success and error colours is only 2.5:1 and 3.8:1. The same pale-green issue affects the small status badges; that's for the Phase 8 accessibility pass.
