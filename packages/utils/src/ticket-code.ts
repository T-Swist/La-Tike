// Ticket code: 8 random symbols + 1 check symbol, e.g. "7KQ4-M2XP9".
//
// Door staff type these when a QR code won't scan, so the alphabet is
// Crockford base32: no I, L, O or U, which are easy to misread. The check
// symbol is Luhn mod 32, so any single mistyped symbol, and any swap of two
// neighbours except "0" with "Z", is caught before any lookup. Codes are random, not sequential,
// so they can't be guessed. The database unique index decides collisions
// (retry on P2002).

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const N = ALPHABET.length; // 32
const PAYLOAD_LENGTH = 8;
const TOTAL_LENGTH = PAYLOAD_LENGTH + 1;

function codePoint(symbol: string): number {
  return ALPHABET.indexOf(symbol);
}

/** Luhn mod N check symbol. Doubling starts at the rightmost payload symbol. */
export function ticketCheckSymbol(payload: string): string {
  let sum = 0;
  let factor = 2;
  for (let i = payload.length - 1; i >= 0; i--) {
    let addend = factor * codePoint(payload.charAt(i));
    addend = Math.floor(addend / N) + (addend % N);
    sum += addend;
    factor = factor === 2 ? 1 : 2;
  }
  return ALPHABET.charAt((N - (sum % N)) % N);
}

function randomSymbol(): string {
  // 256 is a multiple of 32, so a byte mod 32 is unbiased.
  const buffer = new Uint8Array(1);
  globalThis.crypto.getRandomValues(buffer);
  return ALPHABET.charAt(buffer[0]! % N);
}

/** Canonical form, as stored: 9 symbols, no separator. */
export function generateTicketCode(): string {
  let payload = '';
  for (let i = 0; i < PAYLOAD_LENGTH; i++) payload += randomSymbol();
  return payload + ticketCheckSymbol(payload);
}

/**
 * What a person typed -> canonical code, or null if it can't be one.
 * Applies Crockford's reading rules (O -> 0, I and L -> 1), drops separators
 * and spaces, and checks the check symbol.
 */
export function normalizeTicketCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (code.length !== TOTAL_LENGTH) return null;
  if ([...code].some((c) => codePoint(c) < 0)) return null;
  const payload = code.slice(0, PAYLOAD_LENGTH);
  return ticketCheckSymbol(payload) === code.charAt(PAYLOAD_LENGTH) ? code : null;
}

/** "7KQ4M2XP9" -> "7KQ4-M2XP9" (display only). */
export function formatTicketCode(code: string): string {
  return code.length === TOTAL_LENGTH ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}
