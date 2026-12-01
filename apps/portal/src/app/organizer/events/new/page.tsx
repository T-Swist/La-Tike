'use client';

import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/common';
import { EventDetailsForm } from '@/components/event/EventDetailsForm';
import { useCreateEventMutation } from '@/store/catalogApi';

export default function NewEventPage() {
  const [createEvent] = useCreateEventMutation();
  const router = useRouter();

  return (
    <>
      <PageHeader
        title="New event"
        description="Step 1 of 4: the details. It's saved as a draft; nothing is public yet."
      />
      <EventDetailsForm
        submitLabel="Save and add dates"
        onSave={async (values) => {
          const event = await createEvent(values).unwrap();
          router.replace(`/organizer/events/${event.id}?step=dates`);
        }}
      />
    </>
  );
}
