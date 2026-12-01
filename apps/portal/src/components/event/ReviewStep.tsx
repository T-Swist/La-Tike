'use client';

import { CheckCircle2, Circle } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@latike/ui';
import { errorMessage } from '@latike/utils/client';
import { ReasonDialog } from '@/components/common';
import { EventPreview } from '@/components/EventPreview';
import { useOrganizerAccess } from '@/hooks/useOrganizerAccess';
import type { EventDetail } from '@/lib/api-types';
import { showError, showSuccess } from '@/lib/notify';
import { useEventActionMutation } from '@/store/catalogApi';

/** What the server checks before review, shown as a checklist so nothing is a surprise. */
export function readiness(event: EventDetail, now = new Date()) {
  return [
    { done: event.isOnline || !!event.venueId, label: 'A venue, or marked as online' },
    {
      done: event.sessions.some((s) => new Date(s.endsAt) > now),
      label: 'At least one date still to come',
    },
    { done: event.ticketTypes.length > 0, label: 'At least one ticket type (it can be free)' },
  ];
}

export function ReviewStep({ event }: { event: EventDetail }) {
  const [act, { isLoading }] = useEventActionMutation();
  const [cancelOpen, setCancelOpen] = useState(false);
  const canEdit = useOrganizerAccess('EVENTS');
  const isOwner = useOrganizerAccess('OWNER');
  const checks = readiness(event);
  const ready = checks.every((c) => c.done);

  async function run(action: 'submit' | 'withdraw' | 'cancel', reason?: string) {
    try {
      const updated = await act({ id: event.id, action, reason }).unwrap();
      if (action === 'submit') {
        showSuccess(
          updated.status === 'PUBLISHED'
            ? 'Your event is live.'
            : 'Sent for review. We usually check events within a day.',
        );
      }
      setCancelOpen(false);
    } catch (error) {
      showError(errorMessage(error, "We couldn't update the event."));
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <EventPreview event={event} />
      <aside className="flex flex-col gap-4">
        {event.status === 'DRAFT' && (
          <>
            <ul className="flex flex-col gap-2 text-sm">
              {checks.map((c) => (
                <li key={c.label} className="flex items-start gap-2">
                  {c.done ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label="Done" />
                  ) : (
                    <Circle
                      className="h-4 w-4 shrink-0 text-foreground-muted"
                      aria-label="Not yet"
                    />
                  )}
                  {c.label}
                </li>
              ))}
            </ul>
            {canEdit && (
              <Button onClick={() => run('submit')} disabled={!ready} loading={isLoading}>
                {event.organizer.isTrusted ? 'Publish now' : 'Send for review'}
              </Button>
            )}
            {!event.organizer.isTrusted && (
              <p className="text-sm text-foreground-muted">
                La-Tike checks new events before they go live, usually within a day.
              </p>
            )}
          </>
        )}
        {event.status === 'PENDING_REVIEW' && canEdit && (
          <Button variant="secondary" onClick={() => run('withdraw')} loading={isLoading}>
            Withdraw to make changes
          </Button>
        )}
        {isOwner &&
          ['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'SALES_CLOSED'].includes(event.status) && (
            <Button variant="ghost" className="text-error" onClick={() => setCancelOpen(true)}>
              Cancel this event
            </Button>
          )}
      </aside>
      <ReasonDialog
        open={cancelOpen}
        title="Cancel this event?"
        description="It comes off sale and the public page says it was cancelled. This can't be undone."
        confirmLabel="Cancel event"
        busy={isLoading}
        onConfirm={(reason) => run('cancel', reason)}
        onClose={() => setCancelOpen(false)}
      />
    </div>
  );
}
