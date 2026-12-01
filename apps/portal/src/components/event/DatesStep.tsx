'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarPlus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { Button, Dialog, EmptyState, Input } from '@latike/ui';
import { errorMessage } from '@latike/utils/client';
import type { EventDetail } from '@/lib/api-types';
import { formatDateTime } from '@/lib/format';
import { dateRowsSchema, toSessions, type DateRows } from '@/lib/forms';
import { showError, showSuccess } from '@/lib/notify';
import { useAddSessionsMutation, useRemoveSessionMutation } from '@/store/catalogApi';

const emptyRow = { start: '', end: '', label: '' };

/** "Add several at once": one drawer, as many date rows as needed, one save. */
function AddDatesDialog({
  event,
  open,
  onClose,
}: {
  event: EventDetail;
  open: boolean;
  onClose: () => void;
}) {
  const [addSessions, { isLoading }] = useAddSessionsMutation();
  const form = useForm<DateRows>({
    resolver: zodResolver(dateRowsSchema),
    defaultValues: { rows: [emptyRow] },
  });
  const rows = useFieldArray({ control: form.control, name: 'rows' });
  const errors = form.formState.errors.rows;

  async function submit({ rows: values }: DateRows) {
    try {
      await addSessions({ id: event.id, sessions: toSessions(values, event.timeZone) }).unwrap();
      showSuccess(values.length === 1 ? 'Date added.' : `${values.length} dates added.`);
      form.reset({ rows: [emptyRow] });
      onClose();
    } catch (error) {
      showError(errorMessage(error, "We couldn't add the dates."));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      variant="drawer"
      title="Add dates"
      description={`Times are in the event's time zone (${event.timeZone}).`}
    >
      <form onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
        {rows.fields.map((field, i) => (
          <fieldset
            key={field.id}
            className="flex flex-col gap-3 rounded-md border border-border p-3"
          >
            <legend className="px-1 text-sm font-semibold">Date {i + 1}</legend>
            <Input
              type="datetime-local"
              label="Starts"
              error={errors?.[i]?.start?.message}
              {...form.register(`rows.${i}.start`)}
            />
            <Input
              type="datetime-local"
              label="Ends"
              error={errors?.[i]?.end?.message}
              {...form.register(`rows.${i}.end`)}
            />
            <Input
              label="Label (optional)"
              placeholder="Day 2, Morning slot…"
              error={errors?.[i]?.label?.message}
              {...form.register(`rows.${i}.label`)}
            />
            {rows.fields.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="self-start"
                onClick={() => rows.remove(i)}
              >
                Remove this date
              </Button>
            )}
          </fieldset>
        ))}
        <Button
          type="button"
          variant="secondary"
          onClick={() => rows.append(emptyRow)}
          disabled={rows.fields.length >= 50}
        >
          Add another date
        </Button>
        <Button type="submit" loading={isLoading}>
          Save {rows.fields.length === 1 ? 'date' : `${rows.fields.length} dates`}
        </Button>
      </form>
    </Dialog>
  );
}

export function DatesStep({ event, editable }: { event: EventDetail; editable: boolean }) {
  const [open, setOpen] = useState(false);
  const [removeSession] = useRemoveSessionMutation();

  async function remove(sessionId: string) {
    if (!window.confirm('Remove this date?')) return;
    try {
      await removeSession({ id: event.id, sessionId }).unwrap();
    } catch (error) {
      showError(errorMessage(error, "We couldn't remove the date."));
    }
  }

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      {event.sessions.length === 0 ? (
        <div className="rounded-card border border-border bg-card">
          <EmptyState
            icon={<CalendarPlus className="h-10 w-10" aria-hidden />}
            title="No dates yet"
            description="Add each day or time slot people can book. A one-night concert has one date; a workshop series has several."
          />
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-card">
          {event.sessions.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 p-4 text-sm">
              <div>
                <p className="font-medium">{formatDateTime(s.startsAt, event.timeZone)}</p>
                <p className="text-foreground-muted">
                  until {formatDateTime(s.endsAt, event.timeZone)}
                  {s.label && ` · ${s.label}`}
                </p>
              </div>
              {editable && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => remove(s.id)}
                  aria-label="Remove this date"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <Button className="self-start" onClick={() => setOpen(true)}>
          <CalendarPlus className="h-4 w-4" aria-hidden /> Add dates
        </Button>
      )}
      <AddDatesDialog event={event} open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
