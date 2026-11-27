import { describe, expect, it } from 'vitest';
import { formatMoney, minorToInput, toMinor } from './money';

describe('formatMoney', () => {
  it('labels both currencies explicitly', () => {
    expect(formatMoney(123450, 'USD')).toBe('US$1,234.50');
    expect(formatMoney(123450, 'LRD')).toBe('L$1,234.50');
  });

  it('handles zero and negatives (refunds)', () => {
    expect(formatMoney(0, 'USD')).toBe('US$0.00');
    expect(formatMoney(-500, 'LRD')).toBe('-L$5.00');
  });

  it('refuses non-integer amounts', () => {
    expect(() => formatMoney(10.5, 'USD')).toThrow();
  });
});

describe('toMinor', () => {
  it.each([
    ['40', 4000],
    ['40.5', 4050],
    ['40.05', 4005],
    ['1,250.99', 125099],
    ['0.1', 10],
    [' 7 ', 700],
  ])('parses %s', (input, expected) => {
    expect(toMinor(input, 'USD')).toBe(expected);
  });

  it('avoids float drift (0.29 * 100 is 28.999... in floats)', () => {
    expect(toMinor('0.29', 'USD')).toBe(29);
  });

  it.each(['', '-5', '1.234', 'abc', '1.2.3'])('rejects %j', (input) => {
    expect(toMinor(input, 'USD')).toBeNull();
  });

  it('round-trips with minorToInput', () => {
    expect(minorToInput(125099, 'LRD')).toBe('1250.99');
    expect(toMinor(minorToInput(125099, 'LRD'), 'LRD')).toBe(125099);
  });
});
