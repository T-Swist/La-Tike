import { MapPin } from 'lucide-react';
import Link from 'next/link';
import type { PublicEventCard } from '@latike/types';
import { dateParts, priceLabel } from '@/lib/when';
import { EventArt } from './EventArt';

/** The client site's card, for real events: art with place and category chips, then a date column. */
export function EventCard({ event }: { event: PublicEventCard }) {
  const date = dateParts(event.nextSessionAt);
  const price = priceLabel(event.minPriceMinor, event.maxPriceMinor, event.currency);
  const place = event.isOnline ? 'Online' : event.city;

  return (
    <Link
      href={`/events/${event.slug}`}
      className="group flex w-full flex-col overflow-hidden rounded-card border border-border bg-card transition-shadow hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className="relative h-40 sm:h-44">
        <EventArt category={event.category.slug} className="h-full w-full" />
        {place && (
          <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded bg-black/70 px-2 py-1 text-xs text-white">
            <MapPin className="h-3 w-3" aria-hidden /> {place}
          </span>
        )}
        <span className="absolute bottom-0 left-0 rounded-tr-md bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground">
          {event.category.name}
        </span>
      </div>
      <div className="flex flex-1 gap-3 p-4">
        <div className="flex w-10 shrink-0 flex-col items-center text-center leading-tight">
          <span className="text-xs font-bold text-primary-text">{date.month}</span>
          <span className="font-display text-xl font-bold">{date.day}</span>
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 font-display font-semibold group-hover:underline">
            {event.title}
          </h3>
          <p className="mt-1 text-sm text-foreground-secondary">
            {date.weekday} {date.time}
            {event.venueName && ` · ${event.venueName}`}
          </p>
          {price && <p className="mt-2 text-sm font-semibold">{price}</p>}
        </div>
      </div>
    </Link>
  );
}

export function EventGrid({ events }: { events: PublicEventCard[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {events.map((e) => (
        <li key={e.slug} className="flex">
          <EventCard event={e} />
        </li>
      ))}
    </ul>
  );
}
