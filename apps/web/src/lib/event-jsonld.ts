import type { PublicEventDetail } from '@latike/types';
import { minorToInput } from '@latike/utils';

/**
 * schema.org Event data for search engines (brief §6.1): one entry for the
 * next date, with the listed ticket prices as offers. Prices are major units
 * as text ("15.00"), as schema.org expects.
 */
export function eventJsonLd(event: PublicEventDetail, url: string) {
  const next = event.sessions[0];
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    description: event.summary ?? event.description.slice(0, 300),
    url,
    startDate: next?.startsAt ?? event.nextSessionAt,
    ...(next ? { endDate: next.endsAt } : {}),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: event.isOnline
      ? 'https://schema.org/OnlineEventAttendanceMode'
      : 'https://schema.org/OfflineEventAttendanceMode',
    location: event.isOnline
      ? { '@type': 'VirtualLocation', url }
      : {
          '@type': 'Place',
          name: event.venue?.name,
          address: {
            '@type': 'PostalAddress',
            streetAddress: event.venue?.address,
            addressLocality: event.venue?.city,
            addressCountry: 'LR',
          },
        },
    organizer: { '@type': 'Organization', name: event.organizer.name },
    offers: event.ticketTypes.map((t) => ({
      '@type': 'Offer',
      name: t.name,
      price: minorToInput(t.priceMinor, event.currency),
      priceCurrency: event.currency,
      availability: 'https://schema.org/InStock',
      url,
    })),
  };
}

/** For a <script type="application/ld+json">: "<" is escaped so the data can't close the script tag. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
