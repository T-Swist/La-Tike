import Link from 'next/link';
import type { CategoryOption } from '@latike/types';
import { cn } from '@latike/ui';
import { WHEN_LABELS, type When } from '@/lib/when';
import { EventArt } from './EventArt';

/**
 * The All / Today / Tomorrow / This weekend / Free pills, as plain links, so
 * they work before any JavaScript has loaded.
 */
export function FilterPills({
  basePath,
  active,
}: {
  basePath: string;
  active: When | 'free' | 'all';
}) {
  const pills: Array<{ key: When | 'free' | 'all'; label: string; href: string }> = [
    { key: 'all', label: 'All', href: basePath },
    ...(Object.keys(WHEN_LABELS) as When[]).map((w) => ({
      key: w,
      label: WHEN_LABELS[w],
      href: `${basePath}?when=${w}`,
    })),
    { key: 'free', label: 'Free', href: `${basePath}?free=true` },
  ];
  return (
    <nav aria-label="Filter events by date" className="flex flex-wrap gap-2">
      {pills.map((p) => (
        <Link
          key={p.key}
          href={p.href}
          scroll={false}
          aria-current={p.key === active ? 'page' : undefined}
          className={cn(
            'rounded-full border px-4 py-1.5 text-sm font-medium transition-colors',
            p.key === active
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-card text-foreground hover:border-primary',
          )}
        >
          {p.label}
        </Link>
      ))}
    </nav>
  );
}

export function CategoryTiles({ categories }: { categories: CategoryOption[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {categories.map((c) => (
        <li key={c.slug}>
          <Link
            href={`/events?category=${c.slug}`}
            className="group relative flex h-24 items-end overflow-hidden rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <EventArt
              category={c.slug}
              className="absolute inset-0"
              iconClassName="h-8 w-8 -translate-y-3"
            />
            <span className="relative w-full bg-gradient-to-t from-black/70 to-transparent px-3 pb-2 pt-6 text-sm font-semibold text-white group-hover:underline">
              {c.name}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
