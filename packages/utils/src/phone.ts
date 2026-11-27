import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
import { DEFAULT_PHONE_REGION } from '@latike/types';

/**
 * "0770 123 456" -> "+231770123456". Accepts local numbers (default region
 * Liberia) or international ones with "+". Returns null when the number isn't valid.
 */
export function normalizePhone(
  input: string,
  region: CountryCode = DEFAULT_PHONE_REGION as CountryCode,
): string | null {
  const parsed = parsePhoneNumberFromString(input.trim(), region);
  return parsed && parsed.isValid() ? parsed.number : null;
}

export function isValidPhone(
  input: string,
  region: CountryCode = DEFAULT_PHONE_REGION as CountryCode,
): boolean {
  return normalizePhone(input, region) !== null;
}

/** "+231770123456" -> "+231 77 012 3456" (display only; never stored or compared). */
export function formatPhone(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}
