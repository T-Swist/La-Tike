'use client';

import { CalendarDays } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { EventStatus } from '@latike/types';
import { EmptyState, Spinner } from '@latike/ui';
import { errorMessage } from '@latike/utils/client';
import { PageHeader, StatusBadge } from '@/components/common';
import { StatusTabs } from '@/components/StatusTabs';
import { formatDateTime } from '@/lib/format';
import { useAdminEventsQuery } from '@/store/catalogApi';

const TABS: ReadonlyArray<{ value: EventStatus; label: string }> = [
  { value: 'PENDING_REVIEW', label: 'Waiting for review' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export default function AdminEventsPage() {
  const [status, setStatus] = useState<EventStatus>('PENDING_REVIEW');
  const { data, error, isFetching } = useAdminEventsQuery({ status });

  return (
    <>
      <PageHeader
        title="Events"
        description="Events waiting for review come first, oldest first."
      />
      <StatusTabs tabs={TABS} value={status} onChange={setStatus} />
      {isFetching && !data ? (
        <Spinner label="Loading events" />
      ) : error ? (
        <p role="alert" className="text-error">
          {errorMessage(error, "We couldn't load events.")}
        </p>
      ) : !data?.items.length ? (
        <div className="rounded-card border border-border bg-card">
          <EmptyState
            icon={<CalendarDays className="h-10 w-10" aria-hidden />}
            title="Nothing here"
          />
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-card">
          {data.items.map((e) => (
            <li key={e.id}>
              <Link
                href={`/admin/events/${e.id}`}
                className="flex items-center justify-between gap-3 p-4 hover:bg-surface"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold">{e.title}</p>
                  <p className="truncate text-sm text-foreground-muted">
                    {e.organizer.name} · {e.category.name} ·{' '}
                    {e.sessions[0]
                      ? formatDateTime(e.sessions[0].startsAt, 'Africa/Monrovia')
                      : 'No dates'}
                  </p>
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
