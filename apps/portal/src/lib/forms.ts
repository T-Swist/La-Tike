import { z } from 'zod';
import type { Currency, SessionInput, TicketTypeInput } from '@latike/types';
import { toMinor } from '@latike/utils';
import { localInputToIso } from './format';

/**
 * The "add several at once" drawers edit plain text rows; these schemas check
 * the rows and turn them into the API's shapes (ISO instants, minor units).
 * The server checks the same rules again with the shared schemas.
 */

export const dateRowsSchema = z.object({
  rows: z
    .array(
      z
        .object({
          start: z.string().min(1, 'Choose when it starts.'),
          end: z.string().min(1, 'Choose when it ends.'),
          label: z.string().trim().max(60, 'Keep the label to 60 characters or fewer.'),
        })
        // datetime-local values compare correctly as text.
        .refine((r) => !r.start || !r.end || r.end > r.start, {
          path: ['end'],
          message: 'The end must be after the start.',
        }),
    )
    .min(1)
    .max(50),
});
export type DateRows = z.infer<typeof dateRowsSchema>;

export function toSessions(rows: DateRows['rows'], timeZone: string): SessionInput[] {
  return rows.map((r) => ({
    startsAt: localInputToIso(r.start, timeZone),
    endsAt: localInputToIso(r.end, timeZone),
    label: r.label || null,
  }));
}

const count = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, `Enter ${label} as a whole number.`)
    .refine(
      (v) => Number(v) >= min && Number(v) <= max,
      `Enter ${label} between ${min} and ${max}.`,
    );

export function ticketRowsSchema(currency: Currency) {
  return z.object({
    rows: z
      .array(
        z.object({
          name: z.string().trim().min(1, 'Name the ticket, e.g. "Regular" or "VIP".').max(60),
          price: z
            .string()
            .trim()
            .refine(
              (v) => toMinor(v, currency) !== null,
              'Enter a price like 15 or 15.50 (0 for free).',
            ),
          capacity: count('how many are available', 1, 100_000),
          sessionId: z.string(),
          maxPerOrder: count('the most per order', 1, 100),
          description: z.string().trim().max(300),
          isHidden: z.boolean(),
          requiresApproval: z.boolean(),
        }),
      )
      .min(1)
      .max(20),
  });
}
export type TicketRows = z.infer<ReturnType<typeof ticketRowsSchema>>;

export function toTicketTypes(rows: TicketRows['rows'], currency: Currency): TicketTypeInput[] {
  return rows.map((r) => ({
    name: r.name,
    description: r.description || null,
    sessionId: r.sessionId || null,
    priceMinor: toMinor(r.price, currency)!,
    capacity: Number(r.capacity),
    salesStartAt: null,
    salesEndAt: null,
    minPerOrder: 1,
    maxPerOrder: Number(r.maxPerOrder),
    isHidden: r.isHidden,
    requiresApproval: r.requiresApproval,
  }));
}

export const emptyTicketRow: TicketRows['rows'][number] = {
  name: '',
  price: '',
  capacity: '',
  sessionId: '',
  maxPerOrder: '10',
  description: '',
  isHidden: false,
  requiresApproval: false,
};
