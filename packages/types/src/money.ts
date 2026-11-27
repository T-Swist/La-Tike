/** Currencies La-Tike sells in. Amounts are always integer minor units (cents). */
export const Currency = {
  USD: 'USD',
  LRD: 'LRD',
} as const;
export type Currency = (typeof Currency)[keyof typeof Currency];

export const SUPPORTED_CURRENCIES: readonly Currency[] = [Currency.USD, Currency.LRD];

/** Minor units per major unit (ISO 4217 exponent). Both currencies use 2. */
export const CURRENCY_EXPONENT: Record<Currency, number> = {
  USD: 2,
  LRD: 2,
};

export const DEFAULT_TIME_ZONE = 'Africa/Monrovia';
export const DEFAULT_PHONE_REGION = 'LR';
