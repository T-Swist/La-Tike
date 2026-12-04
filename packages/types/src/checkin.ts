import { z } from 'zod';
import type { Currency } from './money';
import { cappedArray } from './schema-helpers';
import type { TicketStatus } from './booking';

/** Check-in at the door (Phase 5). Every attempt is recorded, accepted or not. */

export const CheckInMethod = { QR: 'QR', CODE: 'CODE', SEARCH: 'SEARCH' } as const;
export type CheckInMethod = (typeof CheckInMethod)[keyof typeof CheckInMethod];

export const CheckInResult = {
  ACCEPTED: 'ACCEPTED',
  ALREADY_USED: 'ALREADY_USED',
  VOID: 'VOID',
  WRONG_DATE: 'WRONG_DATE',
  NOT_FOUND: 'NOT_FOUND',
  UNDONE: 'UNDONE',
} as const;
export type CheckInResult = (typeof CheckInResult)[keyof typeof CheckInResult];

const id = z.string().min(1).max(64);
const method = z.enum(['QR', 'CODE', 'SEARCH']);

/** One of: the QR token, the typed code, or a ticket picked from search. */
export const scanSchema = z
  .object({
    sessionId: id,
    token: z.string().trim().min(1).max(200).optional(),
    code: z.string().trim().min(1).max(20).optional(),
    ticketId: id.optional(),
    method,
  })
  .refine((s) => [s.token, s.code, s.ticketId].filter(Boolean).length === 1, {
    message: 'Scan a QR code, type a code or pick a ticket.',
  });
export type ScanInput = z.infer<typeof scanSchema>;

export const undoCheckInSchema = z.object({
  reason: z.string().trim().min(3, 'Say why, in a few words.').max(300),
});

export const registerDeviceSchema = z.object({
  installationId: z.string().trim().min(8).max(100),
  name: z.string().trim().min(1, 'Name this device, e.g. "Gate A phone".').max(60),
});
export type RegisterDeviceInput = z.infer<typeof registerDeviceSchema>;

/** A batch of scans made offline, sent when the device is back online. */
export const syncSchema = z.object({
  deviceId: id,
  operations: cappedArray(
    z
      .object({
        opId: z.string().min(1).max(100),
        sessionId: id,
        ticketId: id.optional(),
        code: z.string().trim().min(1).max(20).optional(),
        method,
        scannedAt: z.iso.datetime({ offset: true }),
      })
      .refine((o) => Boolean(o.ticketId) !== Boolean(o.code), {
        message: 'Each scan needs a ticket or a code.',
      }),
    500,
  ),
});
export type SyncInput = z.infer<typeof syncSchema>;

export interface ScannedTicket {
  id: string;
  code: string;
  holderName: string;
  ticketTypeName: string;
  status: TicketStatus;
}

/** What the door screen shows: a big yes or no, and why. */
export interface ScanOutcome {
  result: CheckInResult;
  /** One sentence for door staff. */
  message: string;
  ticket: ScannedTicket | null;
  /** Pay-at-the-door tickets: cash to collect before letting them in. */
  collect: { amountMinor: number; currency: Currency } | null;
  /** When the ticket was used, for ALREADY_USED. */
  usedAt: string | null;
}

export interface SessionStats {
  sessionId: string;
  issued: number;
  checkedIn: number;
  byTicketType: Array<{ ticketTypeId: string; name: string; issued: number; checkedIn: number }>;
}

/** Offline roster: a device matches a scanned QR by its SHA-256, so the QR secret never leaves the server. */
export interface RosterEntry {
  ticketId: string;
  code: string;
  holderName: string;
  ticketTypeName: string;
  status: TicketStatus;
  tokenHash: string;
  /** Pay-at-the-door tickets: the cash to collect, as the online scan would say. */
  collect: { amountMinor: number; currency: Currency } | null;
}

export interface SyncReceipt {
  opId: string;
  result: CheckInResult;
  /** The operation had been synced before; nothing changed. */
  duplicate: boolean;
}
