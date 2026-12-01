'use client';

import { ArrowLeft, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Button, cn, Spinner } from '@latike/ui';
import { errorMessage, isNotFound } from '@latike/utils/client';
import { StatusBadge } from '@/components/common';
import { DatesStep } from '@/components/event/DatesStep';
import { EventDetailsForm } from '@/components/event/EventDetailsForm';
import { ReviewStep } from '@/components/event/ReviewStep';
import { TicketsStep } from '@/components/event/TicketsStep';
import { useOrganizerAccess } from '@/hooks/useOrganizerAccess';
import type { EventDetail } from '@/lib/api-types';
import { showSuccess } from '@/lib/notify';
import { useEventQuery, useUpdateEventMutation } from '@/store/catalogApi';

const STEPS = [
  { id: 'details', label: 'Details' },
  { id: 'dates', label: 'Dates' },
  { id: 'tickets', label: 'Tickets' },
  { id: 'review', label: 'Review' },
] as const;
type Step = (typeof STEPS)[number]['id'];

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL;

function StatusBanner({ event }: { event: EventDetail }) {
  const text: Partial<Record<EventDetail['status'], string>> = {
    PENDING_REVIEW:
      'La-Tike is reviewing this event. Withdraw it from review (on the Review step) to make changes.',
    PUBLISHED: 'This event is live.',
    CANCELLED: `This event was cancelled${event.cancelReason ? `: ${event.cancelReason}` : '.'}`,
  };
  const note =
    event.status === 'DRAFT' && event.reviewNote
      ? `La-Tike asked for changes: ${event.reviewNote}`
      : null;
  const message = note ?? text[event.status];
  if (!message) return null;
  return (
    <div
      role="status"
      className="mb-6 flex flex-wrap items-center gap-3 rounded-md border border-border bg-card p-3 text-sm"
    >
      <span>{message}</span>
      {event.status === 'PUBLISHED' && WEB_URL && (
        <a
          href={`${WEB_URL}/events/${event.slug}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-primary-text hover:underline"
        >
          View public page <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      )}
    </div>
  );
}

function EventWorkspace() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const step = (
    STEPS.some((s) => s.id === params.get('step')) ? params.get('step') : 'details'
  ) as Step;
  const { data: event, error, isLoading } = useEventQuery(id);
  const [updateEvent] = useUpdateEventMutation();
  const canEditEvents = useOrganizerAccess('EVENTS');
  const canEditTickets = useOrganizerAccess('TICKETING');
  const go = (next: Step) =>
    router.replace(`/organizer/events/${id}?step=${next}`, { scroll: false });

  if (isLoading) return <Spinner label="Loading the event" />;
  if (!event) {
    return (
      <p role="alert" className="text-error">
        {isNotFound(error)
          ? 'This event no longer exists.'
          : errorMessage(error, "We couldn't load this event.")}
      </p>
    );
  }
  const editable = ['DRAFT', 'PUBLISHED', 'SALES_CLOSED'].includes(event.status);
  const index = STEPS.findIndex((s) => s.id === step);
  const next = STEPS[index + 1];

  return (
    <>
      <Link
        href="/organizer/events"
        className="mb-4 inline-flex items-center gap-1 text-sm text-foreground-secondary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> All events
      </Link>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-bold">{event.title}</h1>
        <StatusBadge status={event.status} />
      </div>
      <StatusBanner event={event} />

      <nav
        aria-label="Event steps"
        className="mb-6 flex gap-1 overflow-x-auto border-b border-border"
      >
        {STEPS.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => go(s.id)}
            aria-current={s.id === step ? 'step' : undefined}
            className={cn(
              '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium',
              s.id === step
                ? 'border-primary text-foreground'
                : 'border-transparent text-foreground-secondary hover:text-foreground',
            )}
          >
            {i + 1}. {s.label}
          </button>
        ))}
      </nav>

      {step === 'details' && (
        <EventDetailsForm
          key={event.id}
          event={event}
          disabled={!editable || !canEditEvents}
          submitLabel="Save and continue"
          onSave={async (values) => {
            await updateEvent({ id: event.id, body: values }).unwrap();
            showSuccess('Details saved.');
            go('dates');
          }}
        />
      )}
      {step === 'dates' && <DatesStep event={event} editable={editable && canEditEvents} />}
      {step === 'tickets' && <TicketsStep event={event} editable={editable && canEditTickets} />}
      {step === 'review' && <ReviewStep event={event} />}

      {step !== 'details' && step !== 'review' && next && (
        <Button variant="secondary" className="mt-6" onClick={() => go(next.id)}>
          Continue to {next.label.toLowerCase()}
        </Button>
      )}
    </>
  );
}

export default function EventPage() {
  return (
    <Suspense>
      <EventWorkspace />
    </Suspense>
  );
}
