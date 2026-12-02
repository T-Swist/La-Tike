'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { PublicEventCard } from '@latike/types';
import { cn } from '@latike/ui';
import { dateParts } from '@/lib/when';
import { EventArt } from './EventArt';

const INTERVAL_MS = 8000;

/**
 * The client site's full-width hero slider, showing the next featured events.
 * Advances every 8 s; pauses while hovered or focused, and not at all for
 * people who ask their device to reduce motion.
 */
export function HeroSlider({ events }: { events: PublicEventCard[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || events.length < 2) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % events.length), INTERVAL_MS);
    return () => clearInterval(timer);
  }, [paused, events.length]);

  const event = events[index];
  if (!event) return <StaticHero />;
  const date = dateParts(event.nextSessionAt);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured events"
      className="relative overflow-hidden bg-navy"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <EventArt
        key={event.slug}
        category={event.category.slug}
        className="absolute inset-0 opacity-70"
        iconClassName="h-40 w-40 opacity-30"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/20 to-black/60" />
      <div className="relative mx-auto flex min-h-[26rem] max-w-3xl flex-col items-center justify-center px-4 py-16 text-center text-white sm:min-h-[32rem]">
        <div
          aria-live={paused ? 'polite' : 'off'}
          className="rounded-xl bg-black/20 p-6 backdrop-blur-sm sm:p-8"
        >
          <p className="text-sm font-semibold uppercase tracking-wider text-primary-light">
            {event.category.name}
          </p>
          <h1 className="mt-3 font-display text-3xl font-bold leading-tight sm:text-5xl">
            {event.title}
          </h1>
          <p className="mt-4 text-lg text-white/90">
            {date.weekday} {date.day} {date.month.charAt(0) + date.month.slice(1).toLowerCase()} ·{' '}
            {date.time}
            {event.isOnline ? ' · Online' : event.city ? ` · ${event.city}` : ''}
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href={`/events/${event.slug}`}
              className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground hover:bg-primary-dark"
            >
              Get tickets <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link
              href="/events"
              className="rounded-full border border-white/40 px-6 py-3 font-semibold hover:bg-white/10"
            >
              Browse all events
            </Link>
          </div>
        </div>
        {events.length > 1 && (
          <ul className="absolute bottom-6 flex gap-2">
            {events.map((e, i) => (
              <li key={e.slug}>
                <button
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Show ${e.title}`}
                  aria-current={i === index ? 'true' : undefined}
                  className={cn(
                    'h-2.5 w-2.5 rounded-full transition-colors',
                    i === index ? 'bg-primary' : 'bg-white/40',
                  )}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Before any event is published, the hero says what La-Tike is. */
export function StaticHero() {
  return (
    <section className="bg-navy text-navy-foreground">
      <div className="mx-auto flex min-h-[22rem] max-w-3xl flex-col items-center justify-center px-4 py-16 text-center">
        <h1 className="font-display text-3xl font-bold leading-tight sm:text-5xl">
          What&apos;s on in Liberia, in one place.
        </h1>
        <p className="mt-4 text-lg text-white/80">
          Book concerts, conferences and workshops. Pay with mobile money or at the door, and keep
          your tickets on your phone.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link
            href="/events"
            className="rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground hover:bg-primary-dark"
          >
            Browse events
          </Link>
          <Link
            href="/organize"
            className="rounded-full border border-white/40 px-6 py-3 font-semibold hover:bg-white/10"
          >
            Sell tickets
          </Link>
        </div>
      </div>
    </section>
  );
}
