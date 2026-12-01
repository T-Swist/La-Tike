import { CalendarDays, MapPin, Ticket } from 'lucide-react';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@latike/ui';
import { formatMoney } from '@latike/utils';
import type { EventDetail } from '@/lib/api-types';
import { formatDateTime } from '@/lib/format';

/** How an event will read publicly: for the organizer's review step and the admin review. */
export function EventPreview({ event }: { event: EventDetail }) {
  const sessionLabel = (id: string | null) => {
    const s = event.sessions.find((x) => x.id === id);
    return s ? (s.label ?? formatDateTime(s.startsAt, event.timeZone)) : 'All dates';
  };

  return (
    <Card>
      <CardHeader>
        <p className="text-sm text-foreground-secondary">
          {event.category.name} · {event.organizer.name}
        </p>
        <CardTitle className="text-xl">{event.title}</CardTitle>
        {event.summary && <p className="text-foreground-secondary">{event.summary}</p>}
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <p className="flex items-start gap-2 text-sm">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-foreground-muted" aria-hidden />
          {event.isOnline
            ? 'Online'
            : event.venue
              ? `${event.venue.name}, ${event.venue.address}, ${event.venue.city}`
              : 'No venue yet'}
        </p>

        {event.description && (
          <p className="whitespace-pre-line text-sm leading-relaxed">{event.description}</p>
        )}

        <section>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <CalendarDays className="h-4 w-4" aria-hidden /> Dates ({event.timeZone})
          </h3>
          {event.sessions.length === 0 ? (
            <p className="text-sm text-foreground-muted">No dates yet.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {event.sessions.map((s) => (
                <li key={s.id}>
                  {formatDateTime(s.startsAt, event.timeZone)} –{' '}
                  {formatDateTime(s.endsAt, event.timeZone)}
                  {s.label && <span className="text-foreground-muted"> · {s.label}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Ticket className="h-4 w-4" aria-hidden /> Tickets
          </h3>
          {event.ticketTypes.length === 0 ? (
            <p className="text-sm text-foreground-muted">No ticket types yet.</p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {event.ticketTypes.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{t.name}</span>
                  <span>
                    {t.priceMinor === 0 ? 'Free' : formatMoney(t.priceMinor, event.currency)}
                  </span>
                  <span className="text-foreground-muted">
                    · {t.capacity} per date · {sessionLabel(t.sessionId)}
                  </span>
                  {t.isHidden && <Badge>Hidden</Badge>}
                  {t.requiresApproval && <Badge variant="info">Needs approval</Badge>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
