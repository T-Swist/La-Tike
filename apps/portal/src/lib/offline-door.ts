import { createStore, del, get, keys, set, type UseStore } from 'idb-keyval';
import type { CheckInResult, RosterEntry, ScanOutcome, SyncInput } from '@latike/types';
import { formatMoney, formatTicketCode, normalizeTicketCode } from '@latike/utils';
import type { SearchHit } from '@/store/checkinApi';

/**
 * Offline door (5C): the phone keeps the date's tickets and checks scans
 * against them when the server can't be reached. QR codes are matched by
 * their SHA-256, so the phone never holds anything that can make a QR.
 */

export type DoorOutcome = ScanOutcome & { offline?: boolean };

/** A scan made offline, waiting to be sent. `local` is what the phone answered. */
export type QueuedOp = SyncInput['operations'][number] & { local: CheckInResult };

export interface DoorDevice {
  installationId: string;
  deviceId: string;
  name: string;
}

export interface OfflineRoster {
  sessionId: string;
  downloadedAt: string;
  entries: RosterEntry[];
}

/** Tickets this phone let in offline since the roster was downloaded: ticket id → when. */
export type Admitted = Record<string, string>;

export interface RosterIndex {
  roster: OfflineRoster;
  byHash: Map<string, RosterEntry>;
  byCode: Map<string, RosterEntry>;
  byId: Map<string, RosterEntry>;
}

export type LocalLookup = { tokenHash: string } | { code: string } | { ticketId: string };

export function indexRoster(roster: OfflineRoster): RosterIndex {
  return {
    roster,
    byHash: new Map(roster.entries.map((e) => [e.tokenHash, e])),
    byCode: new Map(roster.entries.map((e) => [e.code, e])),
    byId: new Map(roster.entries.map((e) => [e.ticketId, e])),
  };
}

/** Hashing and random ids need a secure page (https or localhost), like the camera. */
export function offlineSupported(): boolean {
  return (
    typeof crypto !== 'undefined' &&
    typeof crypto.subtle?.digest === 'function' &&
    typeof crypto.randomUUID === 'function'
  );
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const view = (e: RosterEntry, status = e.status) => ({
  id: e.ticketId,
  code: formatTicketCode(e.code),
  holderName: e.holderName,
  ticketTypeName: e.ticketTypeName,
  status,
});

const NOT_ON_LIST = {
  qr: "Not on this phone's ticket list. If it was bought in the last few minutes, scan it again when the connection is back.",
  code: "No ticket with that code on this phone's list. Check the code and type it again.",
};

/**
 * The same answer the server would give, from the phone's list. Returns the
 * ticket it matched (null if none), so the scan can be queued for sync.
 */
export function checkLocally(
  index: RosterIndex,
  admitted: Admitted,
  lookup: LocalLookup,
): { outcome: DoorOutcome; entry: RosterEntry | null } {
  let entry: RosterEntry | undefined;
  if ('tokenHash' in lookup) entry = index.byHash.get(lookup.tokenHash);
  else if ('ticketId' in lookup) entry = index.byId.get(lookup.ticketId);
  else {
    const code = normalizeTicketCode(lookup.code);
    entry = code ? index.byCode.get(code) : undefined;
  }
  const base = { offline: true, collect: null, usedAt: null } as const;

  if (!entry) {
    const message = 'code' in lookup ? NOT_ON_LIST.code : NOT_ON_LIST.qr;
    return { outcome: { ...base, result: 'NOT_FOUND', message, ticket: null }, entry: null };
  }
  if (entry.status === 'VOID') {
    return {
      outcome: {
        ...base,
        result: 'VOID',
        message: 'This ticket was cancelled. Don’t let them in.',
        ticket: view(entry),
      },
      entry,
    };
  }
  if (entry.status === 'CHECKED_IN' || admitted[entry.ticketId]) {
    return {
      outcome: {
        ...base,
        result: 'ALREADY_USED',
        message: 'Already used. This ticket was scanned before.',
        ticket: view(entry, 'CHECKED_IN'),
        usedAt: admitted[entry.ticketId] ?? null,
      },
      entry,
    };
  }
  const message = entry.collect
    ? `Valid ticket. Collect ${formatMoney(entry.collect.amountMinor, entry.collect.currency)} for this booking, then let them in.`
    : 'Valid ticket. Let them in.';
  return {
    outcome: {
      ...base,
      result: 'ACCEPTED',
      message,
      ticket: view(entry, 'CHECKED_IN'),
      collect: entry.collect,
      usedAt: null,
    },
    entry,
  };
}

/** Search by name or code on the phone's list, for people who can't show their ticket. */
export function searchLocally(index: RosterIndex, admitted: Admitted, q: string): SearchHit[] {
  const name = q.trim().toLowerCase();
  const code = q.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (name.length < 2) return [];
  return index.roster.entries
    .filter(
      (e) =>
        e.holderName.toLowerCase().includes(name) || (code.length >= 4 && e.code.includes(code)),
    )
    .slice(0, 20)
    .map((e) => ({
      ...view(e, admitted[e.ticketId] ? 'CHECKED_IN' : e.status),
      paymentState: e.collect ? 'PAY_AT_DOOR' : '',
    }));
}

// ------------------------------------------------------------ storage

// Created on first use: IndexedDB doesn't exist while the page renders on the server.
let store: UseStore | undefined;
const db = () => (store ??= createStore('latike-door', 'kv'));

/** Everything is kept per organizer: a phone may be used by more than one. */
export const doorStorage = {
  device: (orgId: string) => get<DoorDevice>(`device:${orgId}`, db()),
  saveDevice: (orgId: string, device: DoorDevice) => set(`device:${orgId}`, device, db()),
  queue: async (orgId: string) => (await get<QueuedOp[]>(`queue:${orgId}`, db())) ?? [],
  saveQueue: (orgId: string, ops: QueuedOp[]) => set(`queue:${orgId}`, ops, db()),
  roster: (orgId: string) => get<OfflineRoster>(`roster:${orgId}`, db()),
  saveRoster: (orgId: string, roster: OfflineRoster) => set(`roster:${orgId}`, roster, db()),
  admitted: async (orgId: string) => (await get<Admitted>(`admitted:${orgId}`, db())) ?? {},
  saveAdmitted: (orgId: string, admitted: Admitted) => set(`admitted:${orgId}`, admitted, db()),

  /** The device was turned off: nothing on the phone can be used or sent any more. */
  async forgetOrganizer(orgId: string) {
    await Promise.all(
      ['device', 'queue', 'roster', 'admitted'].map((k) => del(`${k}:${orgId}`, db())),
    );
  },

  /**
   * On sign-out: ticket holders' names go; the waiting scans (ids and codes
   * only) stay, so they can still be sent after the next sign-in.
   */
  async forgetRosters() {
    const all = (await keys(db())).map(String);
    await Promise.all(all.filter((k) => /^(roster|admitted):/.test(k)).map((k) => del(k, db())));
  },
};
