import { Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonVariants, EmptyState } from '@latike/ui';
import { FilterPills } from '@/components/Browse';
import { EventGrid } from '@/components/EventCard';
import { listCategories, listEvents } from '@/lib/public-api';
import { isWhen, WHEN_LABELS, whenRange } from '@/lib/when';

export const metadata: Metadata = {
  title: 'Browse events',
  description: 'Concerts, conferences, workshops and more happening in Liberia.',
};

type Params = {
  q?: string;
  category?: string;
  city?: string;
  when?: string;
  free?: string;
  page?: string;
};

const PAGE_SIZE = 20;

/** Search and filters are a plain GET form and links, so browsing works before (or without) JavaScript. */
export default async function EventsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const when = isWhen(params.when) ? params.when : undefined;
  const free = params.free === 'true';
  const page = Math.max(1, Math.min(1000, Number.parseInt(params.page ?? '1', 10) || 1));
  const [result, categories] = await Promise.all([
    listEvents({
      q: params.q?.slice(0, 80),
      category: params.category,
      city: params.city?.slice(0, 60),
      ...(when ? whenRange(when) : {}),
      free,
      page,
      limit: PAGE_SIZE,
    }),
    listCategories(),
  ]);
  const category = categories.find((c) => c.slug === params.category);
  const pageHref = (n: number) => {
    const next = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v) as [string, string][],
    );
    next.set('page', String(n));
    return `/events?${next.toString()}`;
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-display text-3xl font-bold">
        {category ? category.name : 'Browse events'}
      </h1>
      <p className="mt-1 text-foreground-secondary">
        {result.meta.total === 1 ? '1 event' : `${result.meta.total} events`}
        {when ? ` ${WHEN_LABELS[when].toLowerCase()}` : ''}
        {free ? ', free' : ''}
      </p>

      <form
        action="/events"
        method="get"
        role="search"
        className="mt-6 grid gap-3 rounded-card border border-border bg-surface p-4 sm:grid-cols-[1fr_12rem_10rem_auto]"
      >
        <label className="sr-only" htmlFor="q">
          Search
        </label>
        <input
          id="q"
          name="q"
          defaultValue={params.q}
          placeholder="Search events"
          maxLength={80}
          className="h-11 rounded-md border border-border bg-card px-3 text-base"
        />
        <label className="sr-only" htmlFor="category">
          Category
        </label>
        <select
          id="category"
          name="category"
          defaultValue={params.category ?? ''}
          className="h-11 rounded-md border border-border bg-card px-3 text-base"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="city">
          City
        </label>
        <input
          id="city"
          name="city"
          defaultValue={params.city}
          placeholder="City"
          maxLength={60}
          className="h-11 rounded-md border border-border bg-card px-3 text-base"
        />
        <button type="submit" className={buttonVariants({ className: 'gap-2' })}>
          <Search className="h-4 w-4" aria-hidden /> Search
        </button>
      </form>

      <div className="my-6">
        <FilterPills basePath="/events" active={when ?? (free ? 'free' : 'all')} />
      </div>

      {result.items.length === 0 ? (
        <div className="rounded-card border border-border bg-surface">
          <EmptyState
            icon={<Search className="h-10 w-10" aria-hidden />}
            title="No events match"
            description="Try fewer words, another date, or all categories."
            action={
              <Link href="/events" className={buttonVariants({ variant: 'secondary' })}>
                Clear filters
              </Link>
            }
          />
        </div>
      ) : (
        <EventGrid events={result.items} />
      )}

      {result.meta.totalPages > 1 && (
        <nav aria-label="Pages" className="mt-8 flex items-center justify-between">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className={buttonVariants({ variant: 'secondary' })}>
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-foreground-secondary">
            Page {page} of {result.meta.totalPages}
          </span>
          {page < result.meta.totalPages ? (
            <Link href={pageHref(page + 1)} className={buttonVariants({ variant: 'secondary' })}>
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </main>
  );
}
