import { describe, expect, it } from 'vitest';
import {
  formatTicketCode,
  generateTicketCode,
  normalizeTicketCode,
  ticketCheckSymbol,
} from './ticket-code';

describe('ticket codes', () => {
  it('generates 9-symbol codes that validate', () => {
    for (let i = 0; i < 500; i++) {
      const code = generateTicketCode();
      expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{9}$/);
      expect(normalizeTicketCode(code)).toBe(code);
    }
  });

  it('accepts what door staff type: lower case, dashes, spaces, O for 0, I/L for 1', () => {
    const payload = '0K1Q4M2X';
    const code = payload + ticketCheckSymbol(payload);
    const typed = formatTicketCode(code).toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l');
    expect(normalizeTicketCode(` ${typed} `)).toBe(code);
  });

  it('catches every single mistyped symbol', () => {
    const code = generateTicketCode();
    const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    for (let pos = 0; pos < code.length; pos++) {
      for (const symbol of alphabet) {
        if (symbol === code[pos]) continue;
        const wrong = code.slice(0, pos) + symbol + code.slice(pos + 1);
        expect(normalizeTicketCode(wrong)).toBeNull();
      }
    }
  });

  it('catches swapped neighbours', () => {
    const payload = '7KQ4M2XP';
    const code = payload + ticketCheckSymbol(payload);
    const swapped = code[1]! + code[0]! + code.slice(2);
    expect(normalizeTicketCode(swapped)).toBeNull();
  });

  it.each(['', 'ABC', '7KQ4M2XP9Z', '7KQ4M2XPU'])('rejects %j', (input) => {
    expect(normalizeTicketCode(input)).toBeNull();
  });
});
