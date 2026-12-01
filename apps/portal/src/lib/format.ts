import type { EventStatus, OrganizerStatus } from '@latike/types';

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  DRAFT: 'Draft',
  PENDING_REVIEW: 'Waiting for review',
  PUBLISHED: 'Published',
  SALES_CLOSED: 'Sales closed',
  ENDED: 'Ended',
  ARCHIVED: 'Archived',
  CANCELLED: 'Cancelled',
};

export const ORGANIZER_STATUS_LABELS: Record<OrganizerStatus, string> = {
  PENDING: 'Waiting for review',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  SUSPENDED: 'Suspended',
};

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info';

export const STATUS_TONE: Record<EventStatus | OrganizerStatus, BadgeTone> = {
  DRAFT: 'neutral',
  PENDING_REVIEW: 'warning',
  PUBLISHED: 'success',
  SALES_CLOSED: 'info',
  ENDED: 'neutral',
  ARCHIVED: 'neutral',
  CANCELLED: 'error',
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
  SUSPENDED: 'error',
};

/** "Sat 6 Dec 2026, 19:00" in the event's own time zone, whatever the viewer's is. */
export function formatDateTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

/** How far `timeZone` is ahead of UTC at that instant, in ms. */
function offsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const v = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  return Date.UTC(v.year!, v.month! - 1, v.day!, v.hour!, v.minute!, v.second!) - date.getTime();
}

/**
 * A datetime-local value ("2026-12-06T19:00") read as wall-clock time in the
 * event's time zone, as an ISO instant. The organizer's own device zone
 * doesn't matter: 19:00 means 19:00 where the event is.
 */
export function localInputToIso(value: string, timeZone: string): string {
  const asUtc = new Date(`${value}:00Z`);
  return new Date(asUtc.getTime() - offsetMs(asUtc, timeZone)).toISOString();
}

/** The reverse, for prefilling a datetime-local input. */
export function isoToLocalInput(iso: string, timeZone: string): string {
  const date = new Date(iso);
  return new Date(date.getTime() + offsetMs(date, timeZone)).toISOString().slice(0, 16);
}
