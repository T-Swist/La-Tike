import { describe, expect, it } from 'vitest';
import { dateParts, priceLabel, whenRange } from './when';

describe('whenRange (Liberia time = UTC)', () => {
  const wednesday = new Date('2026-12-02T15:30:00Z');

  it('today and tomorrow are whole days', () => {
    expect(whenRange('today', wednesday)).toEqual({
      from: '2026-12-02T00:00:00.000Z',
      to: '2026-12-03T00:00:00.000Z',
    });
    expect(whenRange('tomorrow', wednesday).from).toBe('2026-12-03T00:00:00.000Z');
  });

  it('this weekend is the coming Saturday and Sunday', () => {
    expect(whenRange('weekend', wednesday)).toEqual({
      from: '2026-12-05T00:00:00.000Z',
      to: '2026-12-07T00:00:00.000Z',
    });
  });

  it('on Sunday it is the rest of this weekend', () => {
    expect(whenRange('weekend', new Date('2026-12-06T10:00:00Z'))).toEqual({
      from: '2026-12-06T00:00:00.000Z',
      to: '2026-12-07T00:00:00.000Z',
    });
  });
});

describe('card labels', () => {
  it('shows prices in the event currency, and only all-free events as free', () => {
    expect(priceLabel(1500, 4000, 'USD')).toBe('From US$15.00');
    expect(priceLabel(1500, 1500, 'USD')).toBe('US$15.00');
    expect(priceLabel(0, 0, 'LRD')).toBe('Free');
    expect(priceLabel(0, 1000, 'USD')).toBe('Free – US$10.00');
    expect(priceLabel(null, null, 'USD')).toBeNull();
  });

  it('splits a date for the date column', () => {
    expect(dateParts('2026-12-05T19:00:00Z')).toMatchObject({
      month: 'DEC',
      day: '05',
      time: '19:00',
    });
  });
});
