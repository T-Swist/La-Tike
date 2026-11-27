import { describe, expect, it } from 'vitest';
import { isValidPhone, normalizePhone } from './phone';

describe('normalizePhone', () => {
  it.each([
    ['0770123456', '+231770123456'], // Orange, local format
    ['077 012 3456', '+231770123456'],
    ['0886123456', '+231886123456'], // Lonestar Cell MTN
    ['+231 88 612 3456', '+231886123456'],
  ])('reads Liberian %s as %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it('accepts other West African numbers given with +', () => {
    expect(normalizePhone('+233 24 123 4567')).toBe('+233241234567'); // Ghana
  });

  it.each(['', '123', 'hello', '07701'])('rejects %j', (input) => {
    expect(normalizePhone(input)).toBeNull();
    expect(isValidPhone(input)).toBe(false);
  });
});
