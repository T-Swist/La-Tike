'use client';

import { Minus, Plus, Ticket } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { PublicEventDetail } from '@latike/types';
import { Badge, Button, cn } from '@latike/ui';
import { formatMoney } from '@latike/utils';
import { errorCode, errorMessage } from '@latike/utils/client';
import { bookableTickets, stepQuantity } from '@/lib/booking';
import { formatLongDate } from '@/lib/when';
import { useAvailabilityQuery, useCheckoutMutation } from '@/store/bookingApi';
import { useAppSelector } from '@/store/hooks';

const newKey = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Choose a date and how many of each ticket, then book. Stock is fetched live;
 * the server decides the flow (free, approval, pay now, pay at the door).
 */
export function BookingPanel({ event }: { event: PublicEventDetail }) {
  const router = useRouter();
  const { isAuthenticated, isHydrated } = useAppSelector((s) => s.auth);
  const availability = useAvailabilityQuery(event.slug);
  const [checkout, { isLoading }] = useCheckoutMutation();
  const [sessionId, setSessionId] = useState(event.sessions[0]?.id ?? '');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [payAtDoor, setPayAtDoor] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // One key per attempt: a retried request returns the same booking. A new choice starts a new attempt.
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);

  const tickets = useMemo(
    () => bookableTickets(event, sessionId, availability.data),
    [event, sessionId, availability.data],
  );
  const chosen = tickets.filter((t) => (quantities[t.ticketType.id] ?? 0) > 0);
  const total = chosen.reduce(
    (sum, t) => sum + t.ticketType.priceMinor * quantities[t.ticketType.id]!,
    0,
  );
  const needsApproval = chosen.some((t) => t.ticketType.requiresApproval);
  const canPayAtDoor = event.allowPayAtDoor && total > 0 && !needsApproval;

  function change(next: Record<string, number>) {
    setQuantities(next);
    setProblem(null);
    setIdempotencyKey(newKey());
  }

  async function book() {
    setProblem(null);
    try {
      const order = await checkout({
        slug: event.slug,
        idempotencyKey,
        body: {
          sessionId,
          items: chosen.map((t) => ({
            ticketTypeId: t.ticketType.id,
            quantity: quantities[t.ticketType.id]!,
          })),
          payAtDoor: canPayAtDoor && payAtDoor,
        },
      }).unwrap();
      router.push(`/account/orders/${order.id}`);
    } catch (error) {
      setProblem(errorMessage(error, "We couldn't book these tickets."));
      if (errorCode(error) === 'SOLD_OUT') void availability.refetch();
    }
  }

  if (event.sessions.length === 0) return null;

  const action = !isHydrated ? null : !isAuthenticated ? (
    <Link
      href={`/login?next=${encodeURIComponent(`/events/${event.slug}`)}`}
      className="inline-flex h-11 w-full items-center justify-center rounded-md bg-primary font-semibold text-primary-foreground hover:bg-primary-dark"
    >
      Sign in to book
    </Link>
  ) : (
    <Button className="w-full" disabled={chosen.length === 0} loading={isLoading} onClick={book}>
      {needsApproval
        ? 'Request to book'
        : total === 0
          ? 'Book for free'
          : canPayAtDoor && payAtDoor
            ? 'Reserve, pay at the door'
            : `Book · ${formatMoney(total, event.currency)}`}
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      {event.sessions.length > 1 && (
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Date
          <select
            className="h-11 rounded-md border border-border bg-input px-3 text-base"
            value={sessionId}
            onChange={(e) => {
              setSessionId(e.target.value);
              change({});
            }}
          >
            {event.sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {formatLongDate(s.startsAt, event.timeZone)}
                {s.label ? ` · ${s.label}` : ''}
              </option>
            ))}
          </select>
        </label>
      )}

      {tickets.length === 0 ? (
        <p className="text-sm text-foreground-secondary">No tickets for this date yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {tickets.map(({ ticketType: t, remaining, max, note }) => {
            const quantity = quantities[t.id] ?? 0;
            return (
              <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{t.name}</p>
                  <p className="text-sm">
                    {t.priceMinor === 0 ? 'Free' : formatMoney(t.priceMinor, event.currency)}
                  </p>
                  {t.description && (
                    <p className="text-xs text-foreground-secondary">{t.description}</p>
                  )}
                  {note ? (
                    <Badge variant={note === 'Sold out' ? 'error' : 'neutral'} className="mt-1">
                      {note}
                    </Badge>
                  ) : (
                    remaining !== null &&
                    remaining <= 20 && <p className="text-xs text-warning">Only {remaining} left</p>
                  )}
                  {t.requiresApproval && (
                    <p className="text-xs text-foreground-muted">
                      The organizer approves each booking
                    </p>
                  )}
                </div>
                <div
                  className="flex shrink-0 items-center gap-2"
                  role="group"
                  aria-label={`${t.name} quantity`}
                >
                  <button
                    type="button"
                    aria-label={`One fewer ${t.name}`}
                    disabled={quantity === 0}
                    onClick={() =>
                      change({
                        ...quantities,
                        [t.id]: stepQuantity(quantity, -1, t.minPerOrder, max),
                      })
                    }
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-border disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" aria-hidden />
                  </button>
                  <span className="w-6 text-center font-semibold" aria-live="polite">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label={`One more ${t.name}`}
                    disabled={quantity >= max}
                    onClick={() =>
                      change({
                        ...quantities,
                        [t.id]: stepQuantity(quantity, 1, t.minPerOrder, max),
                      })
                    }
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-border disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {canPayAtDoor && (
        <fieldset className="flex flex-col gap-2 text-sm">
          <legend className="sr-only">How to pay</legend>
          {[
            { value: false, label: 'Pay now' },
            { value: true, label: 'Reserve now, pay cash at the door' },
          ].map((o) => (
            <label
              key={String(o.value)}
              className={cn(
                'flex items-center gap-2 rounded-md border p-2',
                payAtDoor === o.value ? 'border-primary' : 'border-border',
              )}
            >
              <input
                type="radio"
                name="pay"
                checked={payAtDoor === o.value}
                onChange={() => setPayAtDoor(o.value)}
              />
              {o.label}
            </label>
          ))}
        </fieldset>
      )}

      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
      {action}
      {availability.isError && (
        <p className="flex items-center gap-1 text-xs text-foreground-muted">
          <Ticket className="h-3 w-3" aria-hidden /> Couldn&apos;t check how many are left; you can
          still try to book.
        </p>
      )}
    </div>
  );
}
