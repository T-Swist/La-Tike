import { CalendarDays, ExternalLink, MapPin, MessageCircle, Ticket } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { PublicEventDetail } from '@latike/types';
import { Badge, Button } from '@latike/ui';
import { formatMoney } from '@latike/utils';
import { EventArt } from '@/components/EventArt';
import { eventJsonLd, serializeJsonLd } from '@/lib/event-jsonld';
import { getEvent, NotFoundError } from '@/lib/public-api';
import { formatLongDate } from '@/lib/when';
import { whatsappShare } from '@/lib/whatsapp';

type Props = { params: Promise<{ slug: string }> };

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? '';

async function load(slug: string): Promise<PublicEventDetail> {
  try {
    return await getEvent(slug);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await load((await params).slug);
  const description = event.summary ?? event.description.slice(0, 160);
  return {
    title: event.title,
    description,
    alternates: { canonical: `/events/${event.slug}` },
    openGraph: {
      title: event.title,
      description,
      type: 'website',
      url: `${SITE_URL}/events/${event.slug}`,
    },
  };
}

export default async function EventPage({ params }: Props) {
  const event = await load((await params).slug);
  const url = `${SITE_URL}/events/${event.slug}`;
  const dateOf = (sessionId: string | null) => event.sessions.find((s) => s.id === sessionId);

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(eventJsonLd(event, url)) }}
      />
      <EventArt category={event.category.slug} className="h-40 sm:h-56" iconClassName="h-20 w-20" />
      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8 lg:grid-cols-[1fr_20rem]">
        <article className="min-w-0">
          <p className="text-sm font-semibold uppercase tracking-wider text-primary-text">
            {event.category.name}
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold leading-tight sm:text-4xl">
            {event.title}
          </h1>
          {event.summary && (
            <p className="mt-3 text-lg text-foreground-secondary">{event.summary}</p>
          )}
          <p className="mt-3 text-sm">
            By{' '}
            <Link
              href={`/organizers/${event.organizer.slug}`}
              className="font-semibold hover:underline"
            >
              {event.organizer.name}
            </Link>
          </p>

          <section className="mt-8">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
              <CalendarDays className="h-5 w-5" aria-hidden />{' '}
              {event.sessions.length > 1 ? 'Dates' : 'When'}
            </h2>
            {event.sessions.length === 0 ? (
              <p className="mt-2 text-foreground-secondary">
                This event has no dates still to come.
              </p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1">
                {event.sessions.map((s) => (
                  <li key={s.id}>
                    {formatLongDate(s.startsAt, event.timeZone)}
                    {s.label && <span className="text-foreground-secondary"> · {s.label}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-8">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
              <MapPin className="h-5 w-5" aria-hidden /> Where
            </h2>
            {event.isOnline ? (
              <p className="mt-2">Online. The link is shared with ticket holders.</p>
            ) : (
              event.venue && (
                <div className="mt-2">
                  <p className="font-medium">{event.venue.name}</p>
                  <p className="text-foreground-secondary">
                    {event.venue.address}, {event.venue.city}
                  </p>
                  {event.venue.mapUrl && (
                    <a
                      href={event.venue.mapUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-primary-text hover:underline"
                    >
                      Open in maps <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </a>
                  )}
                </div>
              )
            )}
          </section>

          {event.description && (
            <section className="mt-8">
              <h2 className="font-display text-lg font-semibold">About</h2>
              <p className="mt-2 whitespace-pre-line leading-relaxed">{event.description}</p>
            </section>
          )}
        </article>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
          <div className="rounded-card border border-border bg-card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
              <Ticket className="h-5 w-5" aria-hidden /> Tickets
            </h2>
            {event.ticketTypes.length === 0 ? (
              <p className="mt-2 text-sm text-foreground-secondary">
                Tickets aren&apos;t on sale yet.
              </p>
            ) : (
              <ul className="mt-3 flex flex-col divide-y divide-border">
                {event.ticketTypes.map((t) => {
                  const session = dateOf(t.sessionId);
                  return (
                    <li key={t.id} className="flex items-start justify-between gap-3 py-2">
                      <div>
                        <p className="font-medium">{t.name}</p>
                        {t.description && (
                          <p className="text-sm text-foreground-secondary">{t.description}</p>
                        )}
                        {session && (
                          <p className="text-xs text-foreground-muted">
                            {formatLongDate(session.startsAt, event.timeZone)}
                          </p>
                        )}
                        {t.requiresApproval && (
                          <Badge variant="info" className="mt-1">
                            Organizer approves
                          </Badge>
                        )}
                      </div>
                      <span className="whitespace-nowrap font-semibold">
                        {t.priceMinor === 0 ? 'Free' : formatMoney(t.priceMinor, event.currency)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {/* Checkout arrives in Phase 4. */}
            <Button className="mt-4 w-full" disabled>
              Booking opens soon
            </Button>
          </div>
          <a
            href={whatsappShare(
              `${event.title}, ${formatLongDate(event.nextSessionAt, event.timeZone)}: ${url}`,
            )}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-semibold hover:bg-surface"
          >
            <MessageCircle className="h-4 w-4" aria-hidden /> Share on WhatsApp
          </a>
        </aside>
      </div>
    </main>
  );
}
