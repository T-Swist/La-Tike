import type { AvailabilityRow, PublicEventDetail } from '@latike/types';
import { MAX_TICKETS_PER_ORDER } from '@latike/types';

type TicketType = PublicEventDetail['ticketTypes'][number];

export interface BookableTicket {
  ticketType: TicketType;
  /** Null while availability is still loading. */
  remaining: number | null;
  /** Most this buyer can pick right now: per-order limit, stock, and the order-wide cap. */
  max: number;
  onSale: boolean;
  /** Why it can't be picked, when it can't. */
  note: string | null;
}

/** The ticket types sold for a date, with how many can be picked. Pure, so it can be tested. */
export function bookableTickets(
  event: PublicEventDetail,
  sessionId: string,
  availability: AvailabilityRow[] | undefined,
  now = new Date(),
): BookableTicket[] {
  return event.ticketTypes
    .filter((t) => !t.sessionId || t.sessionId === sessionId)
    .map((ticketType) => {
      const remaining = availability
        ? (availability.find((a) => a.ticketTypeId === ticketType.id && a.sessionId === sessionId)
            ?.remaining ?? 0)
        : null;
      const notOpen = ticketType.salesStartAt !== null && new Date(ticketType.salesStartAt) > now;
      const closed = ticketType.salesEndAt !== null && new Date(ticketType.salesEndAt) <= now;
      const soldOut = remaining !== null && remaining < ticketType.minPerOrder;
      const note = notOpen
        ? 'Not on sale yet'
        : closed
          ? 'Sales closed'
          : soldOut
            ? 'Sold out'
            : null;
      // Unknown stock (still loading, or the count failed): let them choose; the server checks stock anyway.
      const max = note
        ? 0
        : Math.min(
            ticketType.maxPerOrder,
            remaining ?? ticketType.maxPerOrder,
            MAX_TICKETS_PER_ORDER,
          );
      return { ticketType, remaining, max, onSale: !note, note };
    });
}

/** The next allowed quantity going up or down (0, or between the ticket's min and max). */
export function stepQuantity(current: number, direction: 1 | -1, min: number, max: number): number {
  if (direction === 1) return current === 0 ? (max >= min ? min : 0) : Math.min(current + 1, max);
  return current - 1 < min ? 0 : current - 1;
}
