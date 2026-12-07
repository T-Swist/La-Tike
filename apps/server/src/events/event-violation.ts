import { ErrorCode } from '@latike/types';

export type EventViolationCode =
  | 'EVENT_TRANSITION_INVALID'
  | 'EVENT_INCOMPLETE'
  | 'EVENT_ENDED'
  | 'EVENT_CANCELLED'
  | 'EVENT_ARCHIVED'
  | 'EVENT_CURRENCY_LOCKED'
  | 'TICKET_TYPE_SESSION_MISMATCH'
  | 'PRICE_LOCKED'
  | 'TICKET_TYPE_SOLD'
  | 'SESSION_HAS_TICKETS'
  | 'ORDER_SESSION_MISMATCH';

/** What a person reads when a lifecycle trigger refuses a write (migration "catalog"). */
export const EVENT_MESSAGES: Record<EventViolationCode, string> = {
  EVENT_TRANSITION_INVALID: "This event can't be moved to that stage from where it is now.",
  EVENT_INCOMPLETE:
    'This event isn’t ready yet. It needs a venue (or to be marked online), at least one date and at least one ticket type.',
  EVENT_ENDED: 'This event has ended, so it can no longer be booked or changed.',
  EVENT_CANCELLED: 'This event was cancelled, so it can no longer be booked or changed.',
  EVENT_ARCHIVED: 'This event is archived, so it can no longer be booked or changed.',
  EVENT_CURRENCY_LOCKED: 'The currency can only be changed while the event is a draft.',
  TICKET_TYPE_SESSION_MISMATCH:
    'That date belongs to a different event. Refresh the page and try again.',
  PRICE_LOCKED:
    'This ticket type has already sold, so its price can’t change. Add a new ticket type with the new price instead.',
  TICKET_TYPE_SOLD: 'This ticket type has orders, so it can’t be removed.',
  SESSION_HAS_TICKETS: 'People have booked this date, so it can’t be removed.',
  ORDER_SESSION_MISMATCH: 'That date belongs to a different event. Refresh the page and try again.',
};

/** The response contract's code for each violation; most are a plain conflict. */
export const EVENT_ERROR_CODES: Partial<Record<EventViolationCode, ErrorCode>> = {
  EVENT_ENDED: ErrorCode.EVENT_ENDED,
  EVENT_CANCELLED: ErrorCode.EVENT_CANCELLED,
};

const CODES = Object.keys(EVENT_MESSAGES) as EventViolationCode[];
// The token must stand alone, not be part of a longer identifier.
const TOKEN = new RegExp(`(?<![A-Z_])(${CODES.join('|')})(?![A-Z_])`);
const MAX_DEPTH = 5;

function codeIn(text: string): EventViolationCode | null {
  return (TOKEN.exec(text)?.[1] as EventViolationCode | undefined) ?? null;
}

function stringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return '';
  }
}

/**
 * Finds a lifecycle trigger's token in a database error. Postgres raises
 * `<TOKEN>: <detail>`; Prisma and the pg adapter put it in the message, in
 * `meta` or on a nested `cause`, so all three are searched (as Nemis does).
 */
export function eventViolation(error: unknown): EventViolationCode | null {
  const seen = new Set<unknown>();
  let current: unknown = error;
  for (let depth = 0; depth <= MAX_DEPTH; depth += 1) {
    if (!(current instanceof Error) || seen.has(current)) return null;
    seen.add(current);
    const found =
      codeIn(current.message) ?? codeIn(stringify((current as { meta?: unknown }).meta));
    if (found) return found;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}
