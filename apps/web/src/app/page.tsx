import { CalendarDays } from 'lucide-react';
import { EmptyState } from '@latike/ui';
import { SiteHeader } from '@/components/SiteHeader';

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-12">
        <section className="max-w-2xl">
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-5xl">
            What&apos;s on in Liberia, in one place.
          </h1>
          <p className="mt-4 text-lg text-foreground-secondary">
            Book concerts, conferences and workshops. Pay with mobile money or at the door, and keep
            your tickets on your phone.
          </p>
        </section>
        <section className="mt-12 rounded-card border border-border bg-surface">
          <EmptyState
            icon={<CalendarDays className="h-10 w-10" aria-hidden />}
            title="Events are coming soon"
            description="Organizers are setting up their first events. Sign in now so you're ready to book."
          />
        </section>
      </main>
    </>
  );
}
