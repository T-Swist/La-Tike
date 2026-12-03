import type { OrderDetail } from '@latike/types';

/**
 * Confirmed bookings are kept on the phone so tickets still open at the door
 * without a connection (brief override 6). Only confirmed orders, and every
 * read or write is guarded: private browsing or a full storage just means no
 * offline copy.
 */
const key = (id: string) => `latike:order:${id}`;

export function saveOffline(order: OrderDetail): void {
  if (order.status !== 'CONFIRMED') return;
  try {
    localStorage.setItem(key(order.id), JSON.stringify(order));
  } catch {
    // No offline copy this time.
  }
}

export function loadOffline(id: string): OrderDetail | null {
  try {
    const raw = localStorage.getItem(key(id));
    return raw ? (JSON.parse(raw) as OrderDetail) : null;
  } catch {
    return null;
  }
}
