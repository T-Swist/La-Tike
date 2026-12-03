'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { eventCreateSchema, venueSchema, type VenueInput } from '@latike/types';
import { Button, Dialog, Input, Select, Textarea } from '@latike/ui';
import { errorMessage, fieldErrors } from '@latike/utils/client';
import type { EventDetail } from '@/lib/api-types';
import { showError } from '@/lib/notify';
import { useCategoriesQuery, useCreateVenueMutation, useVenuesQuery } from '@/store/catalogApi';

type FormInput = z.input<typeof eventCreateSchema>;
type FormOutput = z.output<typeof eventCreateSchema>;

const CURRENCIES = [
  { value: 'USD', label: 'US dollars (US$)' },
  { value: 'LRD', label: 'Liberian dollars (L$)' },
];

function VenueDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [createVenue, { isLoading }] = useCreateVenueMutation();
  const form = useForm<z.input<typeof venueSchema>, unknown, VenueInput>({
    resolver: zodResolver(venueSchema),
  });
  const { errors } = form.formState;

  async function submit(values: VenueInput) {
    try {
      const venue = await createVenue(values).unwrap();
      form.reset();
      onCreated(venue.id);
    } catch (error) {
      showError(errorMessage(error, "We couldn't save the venue."));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      variant="drawer"
      title="Add a venue"
      description="Saved for your next events too."
    >
      <form onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
        <Input label="Venue name" error={errors.name?.message} {...form.register('name')} />
        <Input
          label="Address"
          hint="Street or landmark people will recognise."
          error={errors.address?.message}
          {...form.register('address')}
        />
        <Input
          label="City or town"
          placeholder="Monrovia"
          error={errors.city?.message}
          {...form.register('city')}
        />
        <Input
          label="Map link (optional)"
          placeholder="https://maps.app.goo.gl/..."
          error={errors.mapUrl?.message}
          {...form.register('mapUrl')}
        />
        <Button type="submit" loading={isLoading}>
          Save venue
        </Button>
      </form>
    </Dialog>
  );
}

/** Step 1 of the event wizard: create a draft, or edit an existing event's details. */
export function EventDetailsForm({
  event,
  disabled,
  submitLabel,
  onSave,
}: {
  event?: EventDetail;
  disabled?: boolean;
  submitLabel: string;
  onSave: (values: FormOutput) => Promise<unknown>;
}) {
  const categories = useCategoriesQuery();
  const venues = useVenuesQuery();
  const [venueOpen, setVenueOpen] = useState(false);
  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(eventCreateSchema),
    defaultValues: event
      ? {
          title: event.title,
          summary: event.summary,
          description: event.description,
          categoryId: event.categoryId,
          venueId: event.venueId,
          isOnline: event.isOnline,
          allowPayAtDoor: event.allowPayAtDoor,
          onlineUrl: event.onlineUrl,
          currency: event.currency,
        }
      : { currency: 'USD', isOnline: false, allowPayAtDoor: false, description: '' },
  });
  const { errors, isSubmitting } = form.formState;
  const isOnline = form.watch('isOnline');

  async function submit(values: FormOutput) {
    try {
      await onSave(values);
    } catch (error) {
      const fields = fieldErrors(error);
      for (const [field, message] of Object.entries(fields))
        form.setError(field as keyof FormInput, { message });
      if (!Object.keys(fields).length)
        showError(errorMessage(error, "We couldn't save the event."));
    }
  }

  return (
    <form onSubmit={form.handleSubmit(submit)} className="flex max-w-2xl flex-col gap-5" noValidate>
      <fieldset disabled={disabled} className="flex flex-col gap-5">
        <Input
          label="Event name"
          placeholder="Afrobeats Night Monrovia"
          error={errors.title?.message}
          {...form.register('title')}
        />
        <Input
          label="One-line summary (optional)"
          hint="Shown on event cards. Up to 200 characters."
          error={errors.summary?.message}
          {...form.register('summary')}
        />
        <Textarea
          label="Description"
          rows={6}
          hint="What happens, who it's for, what to bring."
          error={errors.description?.message}
          {...form.register('description')}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Select
            label="Category"
            placeholder="Choose a category"
            options={(categories.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
            error={errors.categoryId?.message}
            {...form.register('categoryId')}
          />
          <Select
            label="Currency"
            options={CURRENCIES}
            hint={
              event && event.status !== 'DRAFT'
                ? 'Fixed once the event leaves draft.'
                : 'All ticket prices use it.'
            }
            disabled={!!event && event.status !== 'DRAFT'}
            error={errors.currency?.message}
            {...form.register('currency')}
          />
        </div>

        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[rgb(var(--lt-primary))]"
            {...form.register('isOnline')}
          />
          This event happens online
        </label>
        {isOnline ? (
          <Input
            label="Online link (optional)"
            placeholder="https://..."
            hint="Only shown to people with a ticket."
            error={errors.onlineUrl?.message}
            {...form.register('onlineUrl')}
          />
        ) : (
          <div className="flex flex-col gap-2">
            <Select
              label="Venue"
              placeholder={venues.data?.length ? 'Choose a venue' : 'No venues yet: add one'}
              options={(venues.data ?? []).map((v) => ({
                value: v.id,
                label: `${v.name}, ${v.city}`,
              }))}
              error={errors.venueId?.message}
              {...form.register('venueId', { setValueAs: (v: string | null) => v || null })}
            />
            <Button
              type="button"
              variant="link"
              size="sm"
              className="self-start px-0"
              onClick={() => setVenueOpen(true)}
            >
              <Plus className="h-4 w-4" aria-hidden /> Add a venue
            </Button>
          </div>
        )}

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4" {...form.register('allowPayAtDoor')} />
          <span>
            <span className="font-medium">
              Let people reserve paid tickets and pay cash at the door
            </span>
            <span className="block text-foreground-muted">
              Your door team records each payment with a receipt number.
            </span>
          </span>
        </label>
      </fieldset>
      {!disabled && (
        <Button type="submit" loading={isSubmitting} className="self-start">
          {submitLabel}
        </Button>
      )}
      <VenueDialog
        open={venueOpen}
        onClose={() => setVenueOpen(false)}
        onCreated={(id) => {
          setVenueOpen(false);
          // Wait for the refreshed list so the new option exists before selecting it.
          void venues.refetch().then(() => form.setValue('venueId', id, { shouldValidate: true }));
        }}
      />
    </form>
  );
}
