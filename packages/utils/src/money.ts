import { CURRENCY_EXPONENT, type Currency } from '@latike/types';

/**
 * Display prefixes. Intl's en-LR locale prints LRD as a bare "$", which reads
 * as US dollars on a platform that sells in both, so the prefix is explicit.
 */
const PREFIX: Record<Currency, string> = {
  USD: 'US$',
  LRD: 'L$',
};

/** 123450 USD -> "US$1,234.50". `minor` must be an integer. */
export function formatMoney(minor: number, currency: Currency): string {
  if (!Number.isInteger(minor)) {
    throw new Error(`formatMoney expects integer minor units, got ${minor}`);
  }
  const exponent = CURRENCY_EXPONENT[currency];
  const sign = minor < 0 ? '-' : '';
  const major = Math.abs(minor) / 10 ** exponent;
  const digits = new Intl.NumberFormat('en-LR', {
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  }).format(major);
  return `${sign}${PREFIX[currency]}${digits}`;
}

/**
 * Parses what a person typed ("1,250.5", "40") into integer minor units
 * without floating-point maths. Returns null for anything that isn't a
 * non-negative amount with at most the currency's decimals.
 */
export function toMinor(input: string, currency: Currency): number | null {
  const exponent = CURRENCY_EXPONENT[currency];
  const cleaned = input.trim().replace(/,/g, '');
  const match = new RegExp(`^(\\d+)(?:\\.(\\d{0,${exponent}}))?$`).exec(cleaned);
  if (!match) return null;
  const whole = match[1] ?? '0';
  const fraction = (match[2] ?? '').padEnd(exponent, '0');
  const minor = Number(whole + fraction);
  return Number.isSafeInteger(minor) ? minor : null;
}

/** 123450 -> "1234.50", for prefilling an amount input. */
export function minorToInput(minor: number, currency: Currency): string {
  const exponent = CURRENCY_EXPONENT[currency];
  return (minor / 10 ** exponent).toFixed(exponent);
}
