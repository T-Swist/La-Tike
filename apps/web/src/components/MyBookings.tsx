'use client';

import { Ticket } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants, EmptyState, Spinner } from '@latike/ui';
import { errorMessage } from '@latike/utils/client';
import { formatLongDate } from '@/lib/when';
import { useMyOrdersQuery } from '@/store/bookingApi';
import { OrderStatusBadge } from './OrderStatusBadge';

/** Upcoming bookings first (soonest at the top), then past and inactive ones. */
export function MyBookings() {
  const { data, error, isLoading } = useMyOrdersQuery();
  if (isLoading) return <Spinner label="Loading your bookings" />;
  if (error) {
    return (
      <p role="alert" className="text-sm text-error">
        {errorMessage(error, "We couldn't load your bookings.")}
      </p>
    );
  }
  if (!data?.length) {
    return (
      <EmptyState
        icon={<Ticket className="h-10 w-10" aria-hidden />}
        title="No bookings yet"
        description="Tickets you book will show here, ready to scan at the door."
        action={
          <Link href="/events" className={buttonVariants({ variant: 'secondary' })}>
            Browse events
          </Link>
        }
      />
    );
  }

  const now = Date.now();
  const active = (s: string) =>
    s === 'CONFIRMED' || s === 'PENDING_PAYMENT' || s === 'PENDING_APPROVAL';
  const upcoming = data
    .filter((o) => active(o.status) && new Date(o.session.endsAt).getTime() > now)
    .sort((a, b) => a.session.startsAt.localeCompare(b.session.startsAt));
  const rest = data.filter((o) => !upcoming.includes(o));

  return (
    <ul className="flex flex-col divide-y divide-border">
      {[...upcoming, ...rest].map((o) => (
        <li key={o.id}>
          <Link
            href={`/account/orders/${o.id}`}
            className="flex flex-col gap-1 py-3 hover:bg-surface sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="truncate font-semibold">{o.event.title}</p>
              <p className="text-sm text-foreground-secondary">
                {formatLongDate(o.session.startsAt, o.event.timeZone)}
                {o.ticketCount > 0 && ` · ${o.ticketCount} ticket${o.ticketCount === 1 ? '' : 's'}`}
              </p>
            </div>
            <OrderStatusBadge status={o.status} paymentState={o.paymentState} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
