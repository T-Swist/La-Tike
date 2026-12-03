'use client';

import { ArrowLeft, Clock, MapPin } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { OrderDetail } from '@latike/types';
import { Button, Card, CardContent, Spinner } from '@latike/ui';
import { formatMoney, formatTicketCode } from '@latike/utils';
import { connectionProblem, errorMessage } from '@latike/utils/client';
import { OrderStatusBadge } from '@/components/OrderStatusBadge';
import { TicketQr } from '@/components/TicketQr';
import { showError, showSuccess } from '@/lib/notify';
import { loadOffline, saveOffline } from '@/lib/offline-orders';
import { formatLongDate } from '@/lib/when';
import { useCancelOrderMutation, useMyOrderQuery, usePayMutation } from '@/store/bookingApi';

/** "9:41" until the hold runs out; null once it has. */
function useCountdown(until: string | null): string | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  if (!until) return null;
  const left = Math.max(0, new Date(until).getTime() - now);
  if (left === 0) return null;
  const hours = Math.floor(left / 3_600_000);
  const minutes = Math.floor((left % 3_600_000) / 60_000);
  const seconds = Math.floor((left % 60_000) / 1000);
  return hours > 0 ? `${hours} h ${minutes} min` : `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function NextStep({ order }: { order: OrderDetail }) {
  const [pay, paying] = usePayMutation();
  const [cancel, cancelling] = useCancelOrderMutation();
  const countdown = useCountdown(order.status === 'PENDING_PAYMENT' ? order.holdExpiresAt : null);

  async function run(action: 'pay' | 'cancel') {
    try {
      if (action === 'pay') {
        const result = await pay({ id: order.id, provider: 'mock' }).unwrap();
        if (result.status === 'paid') showSuccess('Paid. Your tickets are below.');
        else showSuccess(result.instructions);
      } else {
        await cancel(order.id).unwrap();
        showSuccess('Booking cancelled. The tickets are back on sale.');
      }
    } catch (error) {
      showError(
        errorMessage(
          error,
          action === 'pay' ? "We couldn't take the payment." : "We couldn't cancel the booking.",
        ),
      );
    }
  }

  const cancelButton = (
    <Button variant="ghost" onClick={() => run('cancel')} loading={cancelling.isLoading}>
      Cancel booking
    </Button>
  );

  if (order.status === 'PENDING_PAYMENT') {
    return (
      <Card>
        <CardContent className="flex flex-col gap-3 pt-6">
          <p className="flex items-center gap-2 font-semibold">
            <Clock className="h-5 w-5 text-warning" aria-hidden />
            {countdown ? `Tickets held for ${countdown}` : 'The hold has run out'}
          </p>
          <p className="text-sm text-foreground-secondary">
            Pay {formatMoney(order.totalMinor, order.currency)} to confirm. Mobile money is coming
            soon; for now this is a test payment.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button onClick={() => run('pay')} loading={paying.isLoading} disabled={!countdown}>
              Pay {formatMoney(order.totalMinor, order.currency)} (test)
            </Button>
            {cancelButton}
          </div>
        </CardContent>
      </Card>
    );
  }
  if (order.status === 'PENDING_APPROVAL') {
    return (
      <Card>
        <CardContent className="flex flex-col gap-3 pt-6">
          <p className="font-semibold">Waiting for the organizer to accept your booking</p>
          <p className="text-sm text-foreground-secondary">
            Your places are held meanwhile. We&apos;ll text you when they decide
            {order.totalMinor > 0 ? '; then you have 24 hours to pay.' : '.'}
          </p>
          <div>{cancelButton}</div>
        </CardContent>
      </Card>
    );
  }
  if (order.status === 'EXPIRED' || order.status === 'CANCELLED') {
    return (
      <p className="text-foreground-secondary">
        This booking {order.status === 'EXPIRED' ? 'expired before it was paid' : 'was cancelled'}.{' '}
        <Link
          href={`/events/${order.event.slug}`}
          className="font-semibold text-primary-text hover:underline"
        >
          Book again
        </Link>
      </p>
    );
  }
  return null;
}

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, isLoading } = useMyOrderQuery(id);
  const [offline, setOffline] = useState<OrderDetail | null>(null);

  useEffect(() => {
    if (data) saveOffline(data);
    else if (error && connectionProblem(error)) setOffline(loadOffline(id));
  }, [data, error, id]);

  const order = data ?? offline;
  if (isLoading) return <Spinner label="Loading your booking" />;
  if (!order) {
    return (
      <p role="alert" className="text-error">
        {errorMessage(error, "We couldn't load this booking.")}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/account"
        className="inline-flex items-center gap-1 text-sm text-foreground-secondary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> My bookings
      </Link>
      {offline && !data && (
        <p role="status" className="rounded-md bg-warning/15 p-3 text-sm">
          You&apos;re offline. These are the tickets saved on this phone; they still scan at the
          door.
        </p>
      )}

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <OrderStatusBadge status={order.status} paymentState={order.paymentState} />
          <span className="font-mono text-sm text-foreground-secondary">{order.code}</span>
        </div>
        <h1 className="font-display text-2xl font-bold">
          <Link href={`/events/${order.event.slug}`} className="hover:underline">
            {order.event.title}
          </Link>
        </h1>
        <p>
          {formatLongDate(order.session.startsAt, order.event.timeZone)}
          {order.session.label && ` · ${order.session.label}`}
        </p>
        <p className="flex items-center gap-1 text-sm text-foreground-secondary">
          <MapPin className="h-4 w-4" aria-hidden />
          {order.isOnline
            ? 'Online'
            : order.venue
              ? `${order.venue.name}, ${order.venue.address}, ${order.venue.city}`
              : ''}
        </p>
      </header>

      <NextStep order={order} />

      {order.paymentState === 'PAY_AT_DOOR' && (
        <p className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
          Pay {formatMoney(order.totalMinor, order.currency)} in cash at the door. Your tickets
          below are already valid.
        </p>
      )}

      {order.tickets.length > 0 && (
        <section aria-labelledby="tickets">
          <h2 id="tickets" className="mb-3 font-display text-lg font-semibold">
            Your tickets ({order.tickets.length})
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2">
            {order.tickets.map((t, i) => (
              <li
                key={t.id}
                className="flex flex-col items-center gap-3 rounded-card border border-border bg-card p-4 text-center"
              >
                <TicketQr token={t.qrToken} label={`QR code for ticket ${i + 1}`} />
                <p className="font-mono text-lg font-bold tracking-wider">
                  {formatTicketCode(t.code)}
                </p>
                <p className="text-sm">
                  {t.ticketTypeName} · {t.holderName}
                </p>
                {t.status !== 'VALID' && (
                  <p className="text-sm text-foreground-muted">
                    {t.status === 'CHECKED_IN' ? 'Used' : 'Void'}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-foreground-muted">
            Show the QR code at the door. If it won&apos;t scan, staff can type the code under it.
          </p>
        </section>
      )}

      <section className="rounded-card border border-border p-4 text-sm">
        <h2 className="mb-2 font-semibold">Summary</h2>
        <ul className="flex flex-col gap-1">
          {order.items.map((item) => (
            <li key={item.ticketTypeName} className="flex justify-between">
              <span>
                {item.quantity} × {item.ticketTypeName}
              </span>
              <span>
                {item.unitPriceMinor === 0
                  ? 'Free'
                  : formatMoney(item.unitPriceMinor * item.quantity, order.currency)}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex justify-between border-t border-border pt-2 font-semibold">
          <span>Total</span>
          <span>
            {order.totalMinor === 0 ? 'Free' : formatMoney(order.totalMinor, order.currency)}
          </span>
        </p>
      </section>
    </div>
  );
}
