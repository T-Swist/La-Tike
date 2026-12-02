import { CalendarDays, MapPin } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { PublicOrganizer } from '@latike/types';
import { EmptyState } from '@latike/ui';
import { EventGrid } from '@/components/EventCard';
import { getOrganizer, NotFoundError } from '@/lib/public-api';

type Props = { params: Promise<{ slug: string }> };

async function load(slug: string): Promise<PublicOrganizer> {
  try {
    return await getOrganizer(slug);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const organizer = await load((await params).slug);
  return {
    title: organizer.name,
    description:
      organizer.description?.slice(0, 160) ?? `Upcoming events by ${organizer.name} on La-Tike.`,
  };
}

export default async function OrganizerPage({ params }: Props) {
  const organizer = await load((await params).slug);

  return (
    <main>
      <section className="bg-navy text-navy-foreground">
        <div className="mx-auto max-w-6xl px-4 py-10">
          <p className="text-sm font-semibold uppercase tracking-wider text-primary-light">
            Organizer
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold">{organizer.name}</h1>
          {organizer.city && (
            <p className="mt-2 inline-flex items-center gap-1 text-white/80">
              <MapPin className="h-4 w-4" aria-hidden /> {organizer.city}
            </p>
          )}
          {organizer.description && (
            <p className="mt-4 max-w-2xl whitespace-pre-line text-white/80">
              {organizer.description}
            </p>
          )}
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h2 className="mb-5 font-display text-2xl font-bold">Upcoming events</h2>
        {organizer.events.length === 0 ? (
          <div className="rounded-card border border-border bg-surface">
            <EmptyState
              icon={<CalendarDays className="h-10 w-10" aria-hidden />}
              title="Nothing coming up"
              description={`${organizer.name} has no upcoming events right now.`}
            />
          </div>
        ) : (
          <EventGrid events={organizer.events} />
        )}
      </div>
    </main>
  );
}
