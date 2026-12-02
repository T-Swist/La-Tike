import { z } from 'zod';
import type { Currency } from './money';
import { cappedArray } from './schema-helpers';

/** Orders, tickets and payments (Phase 4). Money is integer minor units. */

export const OrderStatus = {
  PENDING_PAYMENT: 'PENDING_PAYMENT',
  PENDING_APPROVAL: 'PENDING_APPROVAL',
  CONFIRMED: 'CONFIRMED',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

export const PaymentState = {
  FREE: 'FREE',
  UNPAID: 'UNPAID',
  PAID: 'PAID',
  PAY_AT_DOOR: 'PAY_AT_DOOR',
} as const;
export type PaymentState = (typeof PaymentState)[keyof typeof PaymentState];

export const TicketStatus = {
  VALID: 'VALID',
  CHECKED_IN: 'CHECKED_IN',
  VOID: 'VOID',
} as const;
export type TicketStatus = (typeof TicketStatus)[keyof typeof TicketStatus];

/** Most tickets in one order, whatever the ticket types allow. */
export const MAX_TICKETS_PER_ORDER = 20;

export const checkoutSchema = z.object({
  sessionId: z.string({ error: 'Choose a date.' }).min(1, 'Choose a date.').max(64),
  items: cappedArray(
    z.object({
      ticketTypeId: z.string().min(1).max(64),
      quantity: z.number().int().min(1, 'Choose at least 1 ticket.').max(MAX_TICKETS_PER_ORDER),
    }),
    20,
  ).refine((items) => items.length > 0, 'Choose at least one ticket.'),
  /** Reserve now and pay in cash at the door, where the organizer allows it. */
  payAtDoor: z.boolean().default(false),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

/** Providers an attendee can pay with from the app. "mock" exists only outside production. */
export const payOrderSchema = z.object({ provider: z.enum(['mock']) });
export type PayOrderInput = z.infer<typeof payOrderSchema>;

export const recordPaymentSchema = z.object({
  receiptNumber: z
    .string({ error: 'Enter the receipt number.' })
    .trim()
    .min(1, 'Enter the receipt number.')
    .max(40, 'Keep the receipt number to 40 characters or fewer.'),
  amountMinor: z
    .number({ error: 'Enter the amount received.' })
    .int()
    .positive('Enter the amount received.'),
});
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export interface TicketView {
  id: string;
  code: string;
  holderName: string;
  status: TicketStatus;
  ticketTypeName: string;
  /** Drawn as a QR code by the app; scanners check its signature (Phase 5). */
  qrToken: string;
}

export interface OrderSummary {
  id: string;
  code: string;
  status: OrderStatus;
  paymentState: PaymentState;
  totalMinor: number;
  currency: Currency;
  holdExpiresAt: string | null;
  createdAt: string;
  event: { slug: string; title: string; timeZone: string };
  session: { startsAt: string; endsAt: string; label: string | null };
  ticketCount: number;
}

export interface OrderDetail extends OrderSummary {
  items: Array<{ ticketTypeName: string; quantity: number; unitPriceMinor: number }>;
  venue: { name: string; address: string; city: string; mapUrl: string | null } | null;
  isOnline: boolean;
  /** Only once the order is confirmed. */
  tickets: TicketView[];
}

/** Tickets left per ticket type and date, for the event page to show live. */
export interface AvailabilityRow {
  ticketTypeId: string;
  sessionId: string;
  remaining: number;
}

/** What POST /orders/:id/pay answers: done, or waiting for the buyer to approve on their phone. */
export type PayResult =
  | { status: 'paid'; order: OrderDetail }
  | { status: 'pending'; instructions: string; order: OrderDetail };
