'use client';

import { Building2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { OrganizerStatus } from '@latike/types';
import { EmptyState, Spinner } from '@latike/ui';
import { errorMessage } from '@latike/utils/client';
import { PageHeader, StatusBadge } from '@/components/common';
import { StatusTabs } from '@/components/StatusTabs';
import { useAdminOrganizersQuery } from '@/store/catalogApi';

const TABS: ReadonlyArray<{ value: OrganizerStatus; label: string }> = [
  { value: 'PENDING', label: 'Waiting for review' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'REJECTED', label: 'Rejected' },
];

export default function AdminOrganizersPage() {
  const [status, setStatus] = useState<OrganizerStatus>('PENDING');
  const { data, error, isFetching } = useAdminOrganizersQuery({ status });

  return (
    <>
      <PageHeader
        title="Organizers"
        description="Applications to sell on La-Tike, and organizers already approved."
      />
      <StatusTabs tabs={TABS} value={status} onChange={setStatus} />
      {isFetching && !data ? (
        <Spinner label="Loading organizers" />
      ) : error ? (
        <p role="alert" className="text-error">
          {errorMessage(error, "We couldn't load organizers.")}
        </p>
      ) : !data?.items.length ? (
        <div className="rounded-card border border-border bg-card">
          <EmptyState
            icon={<Building2 className="h-10 w-10" aria-hidden />}
            title={status === 'PENDING' ? 'No applications waiting' : 'Nothing here'}
            description={
              status === 'PENDING' ? 'New applications show up here, oldest first.' : undefined
            }
          />
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-card">
          {data.items.map((o) => (
            <li key={o.id}>
              <Link
                href={`/admin/organizers/${o.id}`}
                className="flex items-center justify-between gap-3 p-4 hover:bg-surface"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold">{o.name}</p>
                  <p className="truncate text-sm text-foreground-muted">
                    {o.createdBy.firstName} {o.createdBy.lastName} · {o.city ?? 'No city'} · applied{' '}
                    {new Date(o.createdAt).toLocaleDateString('en-GB')}
                  </p>
                </div>
                <StatusBadge status={o.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
