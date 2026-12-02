import { CalendarDays } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants, EmptyState } from '@latike/ui';
import { CategoryTiles, FilterPills } from '@/components/Browse';
import { EventGrid } from '@/components/EventCard';
import { HeroSlider } from '@/components/HeroSlider';
import { listCategories, listEvents } from '@/lib/public-api';
import { isWhen, WHEN_LABELS, whenRange } from '@/lib/when';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ when?: string; free?: string }>;
}) {
  const params = await searchParams;
  const when = isWhen(params.when) ? params.when : undefined;
  const free = params.free === 'true';
  const [featured, upcoming, categories] = await Promise.all([
    listEvents({ limit: 5 }),
    listEvents({ ...(when ? whenRange(when) : {}), free, limit: 12 }),
    listCategories(),
  ]);
  const filterName = when ? WHEN_LABELS[when].toLowerCase() : free ? 'free' : null;

  return (
    <>
      <HeroSlider events={featured.items} />
      <main className="mx-auto flex max-w-6xl flex-col gap-14 px-4 py-10">
        <section aria-labelledby="upcoming">
          <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <h2 id="upcoming" className="font-display text-2xl font-bold">
              Upcoming events
            </h2>
            <FilterPills basePath="/" active={when ?? (free ? 'free' : 'all')} />
          </div>
          {upcoming.items.length === 0 ? (
            <div className="rounded-card border border-border bg-surface">
              <EmptyState
                icon={<CalendarDays className="h-10 w-10" aria-hidden />}
                title={filterName ? `No ${filterName} events yet` : 'No events yet'}
                description="Organizers are adding events all the time. Check back soon, or browse everything."
                action={
                  filterName ? (
                    <Link href="/" className={buttonVariants({ variant: 'secondary' })}>
                      Show all events
                    </Link>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              <EventGrid events={upcoming.items} />
              {upcoming.meta.total > upcoming.items.length && (
                <Link
                  href="/events"
                  className={buttonVariants({ variant: 'secondary', className: 'mt-6' })}
                >
                  See all {upcoming.meta.total} events
                </Link>
              )}
            </>
          )}
        </section>

        <section aria-labelledby="categories">
          <h2 id="categories" className="mb-5 font-display text-2xl font-bold">
            Explore by category
          </h2>
          <CategoryTiles categories={categories} />
        </section>

        <section className="flex flex-col items-start gap-4 rounded-card bg-navy p-6 text-navy-foreground sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <h2 className="font-display text-xl font-bold">Running an event?</h2>
            <p className="mt-1 text-white/80">
              Sell tickets, take mobile money and check people in at the door with La-Tike.
            </p>
          </div>
          <Link
            href="/organize"
            className="shrink-0 rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground hover:bg-primary-dark"
          >
            Start selling
          </Link>
        </section>
      </main>
    </>
  );
}
