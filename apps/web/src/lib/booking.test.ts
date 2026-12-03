import { describe, expect, it } from 'vitest';
import type { PublicEventDetail } from '@latike/types';
import { bookableTickets, stepQuantity } from './booking';

const ticket = (over: Partial<PublicEventDetail['ticketTypes'][number]>) => ({
  id: 't',
  name: 'Regular',
  description: null,
  priceMinor: 1500,
  sessionId: null,
  salesStartAt: null,
  salesEndAt: null,
  minPerOrder: 1,
  maxPerOrder: 10,
  requiresApproval: false,
  ...over,
});

const event = {
  ticketTypes: [
    ticket({ id: 'all' }),
    ticket({ id: 'day2', sessionId: 's2' }),
    ticket({ id: 'pair', minPerOrder: 2, maxPerOrder: 4 }),
    ticket({ id: 'later', salesStartAt: '2030-01-01T00:00:00Z' }),
  ],
} as PublicEventDetail;

describe('bookableTickets', () => {
  const availability = [
    { ticketTypeId: 'all', sessionId: 's1', remaining: 3 },
    { ticketTypeId: 'pair', sessionId: 's1', remaining: 1 },
    { ticketTypeId: 'later', sessionId: 's1', remaining: 50 },
  ];
  const now = new Date('2026-12-03T12:00:00Z');

  it('lists the tickets for the date, capped by stock, and says why others can’t be picked', () => {
    const rows = bookableTickets(event, 's1', availability, now);
    expect(rows.map((r) => [r.ticketType.id, r.max, r.note])).toEqual([
      ['all', 3, null],
      ['pair', 0, 'Sold out'], // 1 left but sold in twos
      ['later', 0, 'Not on sale yet'],
    ]);
  });

  it('lets people choose while stock is unknown; the server checks it anyway', () => {
    expect(bookableTickets(event, 's1', undefined, now)[0]).toMatchObject({
      remaining: null,
      max: 10,
      note: null,
    });
  });
});

describe('stepQuantity', () => {
  it('jumps from 0 to the minimum and back, and stops at the maximum', () => {
    expect(stepQuantity(0, 1, 2, 4)).toBe(2);
    expect(stepQuantity(2, -1, 2, 4)).toBe(0);
    expect(stepQuantity(4, 1, 2, 4)).toBe(4);
    expect(stepQuantity(0, 1, 2, 1)).toBe(0);
  });
});
