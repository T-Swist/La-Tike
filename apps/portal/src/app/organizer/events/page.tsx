'use client';

import { CalendarDays, Plus } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants, EmptyState, Spinner } from '@latike/ui';
import { errorMessage } from '@latike/utils/client';
import { PageHeader, StatusBadge } from '@/components/common';
import { useOrganizerAccess } from '@/hooks/useOrganizerAccess';
import { formatDateTime } from '@/lib/format';
import { useMyEventsQuery } from '@/store/catalogApi';

export default function EventsPage() {
  const { data: events, error, isLoading } = useMyEventsQuery();
  const canCreate = useOrganizerAccess('EVENTS');
  const newButton = canCreate && (
    <Link href="/organizer/events/new" className={buttonVariants()}>
      <Plus className="h-4 w-4" aria-hidden /> New event
    </Link>
  );

  return (
    <>
      <PageHeader
        title="Events"
        description="Drafts, events in review and events on sale."
        action={newButton}
      />
      {isLoading ? (
        <Spinner label="Loading events" />
      ) : error ? (
        <p role="alert" className="text-error">
          {errorMessage(error, "We couldn't load your events.")}
        </p>
      ) : !events?.length ? (
        <div className="rounded-card border border-border bg-card">
          <EmptyState
            icon={<CalendarDays className="h-10 w-10" aria-hidden />}
            title="No events yet"
            description="Create your first event: add its details, dates and tickets, then send it for review."
            action={newButton}
          />
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-card">
          {events.map((e) => (
            <li key={e.id}>
              <Link
                href={`/organizer/events/${e.id}`}
                className="flex flex-col gap-1 p-4 hover:bg-surface sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold">{e.title}</p>
                  <p className="text-sm text-foreground-muted">
                    {e.sessions[0]
                      ? formatDateTime(e.sessions[0].startsAt, 'Africa/Monrovia')
                      : 'No dates yet'}{' '}
                    · {e.isOnline ? 'Online' : (e.venue?.city ?? 'No venue')} ·{' '}
                    {e._count.ticketTypes} ticket type
                    {e._count.ticketTypes === 1 ? '' : 's'}
                  </p>
                  {e.status === 'DRAFT' && e.reviewNote && (
                    <p className="text-sm text-warning">Changes requested: {e.reviewNote}</p>
                  )}
                </div>
                <StatusBadge status={e.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
