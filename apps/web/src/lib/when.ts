import type { Currency } from '@latike/types';
import { formatMoney } from '@latike/utils';

export type When = 'today' | 'tomorrow' | 'weekend';

export const WHEN_LABELS: Record<When, string> = {
  today: 'Today',
  tomorrow: 'Tomorrow',
  weekend: 'This weekend',
};

export const isWhen = (value: unknown): value is When =>
  value === 'today' || value === 'tomorrow' || value === 'weekend';

const DAY = 86_400_000;

/**
 * The date window for a quick filter, in Liberia time. Africa/Monrovia is UTC
 * all year (no daylight saving), so midnight there is midnight UTC.
 * "This weekend" is Saturday and Sunday; on a weekend day it starts today.
 */
export function whenRange(when: When, now = new Date()): { from: string; to: string } {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (when === 'today') return iso(today, today + DAY);
  if (when === 'tomorrow') return iso(today + DAY, today + 2 * DAY);
  const day = now.getUTCDay(); // 0 Sunday … 6 Saturday
  const saturday = day === 0 ? today - DAY : today + (6 - day) * DAY;
  return iso(Math.max(saturday, today), saturday + 2 * DAY);
}

function iso(from: number, to: number) {
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
}

/** "Free", "US$15.00", "From US$15.00" or "Free – US$10.00" for cards. */
export function priceLabel(
  min: number | null,
  max: number | null,
  currency: Currency,
): string | null {
  if (min === null || max === null) return null;
  if (max === 0) return 'Free';
  if (min === max) return formatMoney(min, currency);
  return min === 0 ? `Free – ${formatMoney(max, currency)}` : `From ${formatMoney(min, currency)}`;
}

/** Month and day for the card's date column, in the event's time zone. */
export function dateParts(iso: string, timeZone = 'Africa/Monrovia') {
  const date = new Date(iso);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { timeZone, ...options }).format(date);
  return {
    month: part({ month: 'short' }).toUpperCase(),
    day: part({ day: '2-digit' }),
    weekday: part({ weekday: 'short' }),
    time: part({ hour: '2-digit', minute: '2-digit' }),
  };
}

export function formatLongDate(iso: string, timeZone = 'Africa/Monrovia'): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}
