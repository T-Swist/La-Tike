import { Construction } from 'lucide-react';
import { EmptyState } from '@latike/ui';
import type { NavItem } from '@/lib/navigation';

/** Stands in for a dashboard page until it is built; says what the page will be for. */
export function ComingSoon({ item }: { item: NavItem }) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-2xl font-bold">{item.name}</h1>
      <div className="rounded-card border border-border bg-card">
        <EmptyState
          icon={<Construction className="h-10 w-10" aria-hidden />}
          title="Coming soon"
          description={`This is where you'll ${item.purpose}.`}
        />
      </div>
    </div>
  );
}
