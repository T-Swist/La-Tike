'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Button, Spinner } from '@latike/ui';
import { errorMessage } from '@latike/utils/client';
import { ReasonDialog, StatusBadge } from '@/components/common';
import { EventPreview } from '@/components/EventPreview';
import { useCanDecide } from '@/hooks/useCanDecide';
import { showError, showSuccess } from '@/lib/notify';
import { useAdminEventQuery, useEventDecisionMutation } from '@/store/catalogApi';

export default function AdminEventPage() {
  const { id } = useParams<{ id: string }>();
  const { data: event, error, isLoading } = useAdminEventQuery(id);
  const [decide, { isLoading: busy }] = useEventDecisionMutation();
  const canDecide = useCanDecide();
  const [rejecting, setRejecting] = useState(false);

  if (isLoading) return <Spinner label="Loading the event" />;
  if (!event) {
    return (
      <p role="alert" className="text-error">
        {errorMessage(error, "We couldn't load this event.")}
      </p>
    );
  }

  async function run(action: 'approve' | 'reject', note?: string) {
    try {
      await decide({ id, action, note }).unwrap();
      setRejecting(false);
      showSuccess(
        action === 'approve'
          ? 'Published. It is live now.'
          : 'Sent back to the organizer with your note.',
      );
    } catch (err) {
      showError(errorMessage(err, "We couldn't save that decision."));
    }
  }

  return (
    <>
      <Link
        href="/admin/events"
        className="mb-4 inline-flex items-center gap-1 text-sm text-foreground-secondary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> Events
      </Link>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-bold">{event.title}</h1>
        <StatusBadge status={event.status} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <EventPreview event={event} />
        {canDecide && event.status === 'PENDING_REVIEW' && (
          <aside className="flex flex-col gap-2">
            <Button onClick={() => run('approve')} loading={busy}>
              Publish
            </Button>
            <Button variant="secondary" onClick={() => setRejecting(true)}>
              Ask for changes
            </Button>
            <p className="text-sm text-foreground-muted">
              Check the dates, prices and venue, and that the organizer is who they say they are.
            </p>
          </aside>
        )}
      </div>
      <ReasonDialog
        open={rejecting}
        title="Ask for changes"
        description="The event goes back to draft. The organizer sees your note and can send it again."
        confirmLabel="Send back"
        busy={busy}
        onConfirm={(note) => run('reject', note)}
        onClose={() => setRejecting(false)}
      />
    </>
  );
}
