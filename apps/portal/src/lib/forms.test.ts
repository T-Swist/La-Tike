import { describe, expect, it } from 'vitest';
import { formatDateTime, isoToLocalInput, localInputToIso } from './format';
import {
  dateRowsSchema,
  emptyTicketRow,
  ticketRowsSchema,
  toSessions,
  toTicketTypes,
} from './forms';

describe('event time zone conversion', () => {
  it('reads the input as wall-clock time where the event is', () => {
    expect(localInputToIso('2026-12-06T19:00', 'Africa/Monrovia')).toBe('2026-12-06T19:00:00.000Z');
    expect(localInputToIso('2026-12-06T19:00', 'Africa/Lagos')).toBe('2026-12-06T18:00:00.000Z');
    expect(isoToLocalInput('2026-12-06T18:00:00.000Z', 'Africa/Lagos')).toBe('2026-12-06T19:00');
  });

  it('shows dates in the event time zone', () => {
    expect(formatDateTime('2026-12-06T19:00:00.000Z', 'Africa/Monrovia')).toMatch(
      /^Sun,? 6 Dec 2026, 19:00$/,
    );
  });
});

describe('dates step', () => {
  it('turns rows into sessions and refuses an end before the start', () => {
    const ok = dateRowsSchema.parse({
      rows: [{ start: '2026-12-06T19:00', end: '2026-12-06T23:00', label: '' }],
    });
    expect(toSessions(ok.rows, 'Africa/Monrovia')).toEqual([
      { startsAt: '2026-12-06T19:00:00.000Z', endsAt: '2026-12-06T23:00:00.000Z', label: null },
    ]);
    const bad = dateRowsSchema.safeParse({
      rows: [{ start: '2026-12-06T19:00', end: '2026-12-06T18:00', label: '' }],
    });
    expect(bad.error?.issues[0]?.path).toEqual(['rows', 0, 'end']);
  });
});

describe('tickets step', () => {
  const schema = ticketRowsSchema('LRD');
  const row = { ...emptyTicketRow, name: 'Regular', price: '1,500', capacity: '200' };

  it('turns a typed price into minor units without float maths', () => {
    const parsed = schema.parse({
      rows: [row, { ...row, name: 'Kids', price: '0', sessionId: 's1' }],
    });
    expect(toTicketTypes(parsed.rows, 'LRD')).toEqual([
      expect.objectContaining({
        name: 'Regular',
        priceMinor: 150000,
        capacity: 200,
        sessionId: null,
        maxPerOrder: 10,
      }),
      expect.objectContaining({ name: 'Kids', priceMinor: 0, sessionId: 's1' }),
    ]);
  });

  it('explains bad prices and counts', () => {
    const result = schema.safeParse({ rows: [{ ...row, price: '12.345', capacity: '0' }] });
    expect(result.error?.issues.map((i) => i.path.join('.'))).toEqual([
      'rows.0.price',
      'rows.0.capacity',
    ]);
  });
});
