'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Ticket, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { Badge, Button, Dialog, EmptyState, Input, Select } from '@latike/ui';
import { formatMoney } from '@latike/utils';
import { errorMessage } from '@latike/utils/client';
import type { EventDetail } from '@/lib/api-types';
import { formatDateTime } from '@/lib/format';
import { emptyTicketRow, ticketRowsSchema, toTicketTypes, type TicketRows } from '@/lib/forms';
import { showError, showSuccess } from '@/lib/notify';
import { useAddTicketTypesMutation, useRemoveTicketTypeMutation } from '@/store/catalogApi';

function AddTicketsDialog({
  event,
  open,
  onClose,
}: {
  event: EventDetail;
  open: boolean;
  onClose: () => void;
}) {
  const schema = useMemo(() => ticketRowsSchema(event.currency), [event.currency]);
  const [addTicketTypes, { isLoading }] = useAddTicketTypesMutation();
  const form = useForm<TicketRows>({
    resolver: zodResolver(schema),
    defaultValues: { rows: [emptyTicketRow] },
  });
  const rows = useFieldArray({ control: form.control, name: 'rows' });
  const errors = form.formState.errors.rows;
  const symbol = event.currency === 'USD' ? 'US$' : 'L$';
  const dateOptions = [
    { value: '', label: 'All dates' },
    ...event.sessions.map((s) => ({
      value: s.id,
      label: s.label ?? formatDateTime(s.startsAt, event.timeZone),
    })),
  ];

  async function submit({ rows: values }: TicketRows) {
    try {
      await addTicketTypes({
        id: event.id,
        ticketTypes: toTicketTypes(values, event.currency),
      }).unwrap();
      showSuccess(
        values.length === 1 ? 'Ticket type added.' : `${values.length} ticket types added.`,
      );
      form.reset({ rows: [emptyTicketRow] });
      onClose();
    } catch (error) {
      showError(errorMessage(error, "We couldn't add the ticket types."));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      variant="drawer"
      title="Add ticket types"
      description={`Prices are in ${symbol}. Use 0 for free tickets or RSVPs.`}
    >
      <form onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
        {rows.fields.map((field, i) => (
          <fieldset
            key={field.id}
            className="flex flex-col gap-3 rounded-md border border-border p-3"
          >
            <legend className="px-1 text-sm font-semibold">Ticket {i + 1}</legend>
            <Input
              label="Name"
              placeholder="Regular, VIP, Student…"
              error={errors?.[i]?.name?.message}
              {...form.register(`rows.${i}.name`)}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label={`Price (${symbol})`}
                inputMode="decimal"
                placeholder="15.00"
                error={errors?.[i]?.price?.message}
                {...form.register(`rows.${i}.price`)}
              />
              <Input
                label="Available per date"
                inputMode="numeric"
                placeholder="200"
                error={errors?.[i]?.capacity?.message}
                {...form.register(`rows.${i}.capacity`)}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="For" options={dateOptions} {...form.register(`rows.${i}.sessionId`)} />
              <Input
                label="Most per order"
                inputMode="numeric"
                error={errors?.[i]?.maxPerOrder?.message}
                {...form.register(`rows.${i}.maxPerOrder`)}
              />
            </div>
            <Input
              label="Description (optional)"
              placeholder="Includes a drink, front rows…"
              error={errors?.[i]?.description?.message}
              {...form.register(`rows.${i}.description`)}
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4"
                {...form.register(`rows.${i}.requiresApproval`)}
              />
              I approve each booking before it&apos;s confirmed
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" {...form.register(`rows.${i}.isHidden`)} />
              Hidden (not listed publicly)
            </label>
            {rows.fields.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="self-start"
                onClick={() => rows.remove(i)}
              >
                Remove this ticket
              </Button>
            )}
          </fieldset>
        ))}
        <Button
          type="button"
          variant="secondary"
          onClick={() => rows.append(emptyTicketRow)}
          disabled={rows.fields.length >= 20}
        >
          Add another ticket type
        </Button>
        <Button type="submit" loading={isLoading}>
          Save {rows.fields.length === 1 ? 'ticket type' : `${rows.fields.length} ticket types`}
        </Button>
      </form>
    </Dialog>
  );
}

export function TicketsStep({ event, editable }: { event: EventDetail; editable: boolean }) {
  const [open, setOpen] = useState(false);
  const [removeTicketType] = useRemoveTicketTypeMutation();
  const dateOf = (sessionId: string | null) => {
    const s = event.sessions.find((x) => x.id === sessionId);
    return s ? (s.label ?? formatDateTime(s.startsAt, event.timeZone)) : 'All dates';
  };

  async function remove(ticketTypeId: string) {
    if (!window.confirm('Remove this ticket type?')) return;
    try {
      await removeTicketType({ id: event.id, ticketTypeId }).unwrap();
    } catch (error) {
      showError(errorMessage(error, "We couldn't remove the ticket type."));
    }
  }

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      {event.ticketTypes.length === 0 ? (
        <div className="rounded-card border border-border bg-card">
          <EmptyState
            icon={<Ticket className="h-10 w-10" aria-hidden />}
            title="No ticket types yet"
            description="Add at least one. For a free event or RSVP, add a ticket with price 0."
          />
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-card">
          {event.ticketTypes.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 p-4 text-sm">
              <div className="flex flex-col gap-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {t.name}
                  <span>
                    {t.priceMinor === 0 ? 'Free' : formatMoney(t.priceMinor, event.currency)}
                  </span>
                  {t.isHidden && <Badge>Hidden</Badge>}
                  {t.requiresApproval && <Badge variant="info">Needs approval</Badge>}
                </p>
                <p className="text-foreground-muted">
                  {t.capacity} per date · up to {t.maxPerOrder} per order · {dateOf(t.sessionId)}
                </p>
              </div>
              {editable && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => remove(t.id)}
                  aria-label={`Remove ${t.name}`}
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
          <Ticket className="h-4 w-4" aria-hidden /> Add ticket types
        </Button>
      )}
      <AddTicketsDialog event={event} open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
