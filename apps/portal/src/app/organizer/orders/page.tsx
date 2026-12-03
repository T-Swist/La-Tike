'use client';

import { Receipt, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { OrderStatus } from '@latike/types';
import { Badge, Button, Dialog, EmptyState, Input, Spinner } from '@latike/ui';
import { formatMoney, minorToInput, toMinor } from '@latike/utils';
import { errorMessage, fieldErrors } from '@latike/utils/client';
import { PageHeader } from '@/components/common';
import { StatusTabs } from '@/components/StatusTabs';
import { useOrganizerAccess } from '@/hooks/useOrganizerAccess';
import { formatDateTime } from '@/lib/format';
import { showError, showSuccess } from '@/lib/notify';
import { useMyEventsQuery } from '@/store/catalogApi';
import {
  useOrderDecisionMutation,
  useOrganizerOrderQuery,
  useOrganizerOrdersQuery,
  useRecordPaymentMutation,
  type OrganizerOrder,
} from '@/store/ordersApi';

type Tab = OrderStatus | 'ALL';
const TABS: ReadonlyArray<{ value: Tab; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'PENDING_APPROVAL', label: 'Waiting for you' },
  { value: 'PENDING_PAYMENT', label: 'Waiting for payment' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'EXPIRED', label: 'Expired' },
];

const STATUS_LABEL: Record<
  OrderStatus,
  { label: string; variant: 'success' | 'warning' | 'info' | 'neutral' | 'error' }
> = {
  CONFIRMED: { label: 'Confirmed', variant: 'success' },
  PENDING_PAYMENT: { label: 'Waiting for payment', variant: 'warning' },
  PENDING_APPROVAL: { label: 'Waiting for you', variant: 'info' },
  EXPIRED: { label: 'Expired', variant: 'neutral' },
  CANCELLED: { label: 'Cancelled', variant: 'error' },
};

function StatusLabel({ order }: { order: Pick<OrganizerOrder, 'status' | 'paymentState'> }) {
  if (order.status === 'CONFIRMED' && order.paymentState === 'PAY_AT_DOOR')
    return <Badge variant="warning">Pay at the door</Badge>;
  const { label, variant } = STATUS_LABEL[order.status];
  return <Badge variant={variant}>{label}</Badge>;
}

/** Cash taken at the door or box office, with the paper receipt's number. */
function RecordCash({ order }: { order: OrganizerOrder }) {
  const [record, { isLoading }] = useRecordPaymentMutation();
  const [receipt, setReceipt] = useState('');
  const [amount, setAmount] = useState(minorToInput(order.totalMinor, order.currency));
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    const amountMinor = toMinor(amount, order.currency);
    if (!receipt.trim()) return setErrors({ receiptNumber: 'Enter the receipt number.' });
    if (amountMinor === null || amountMinor <= 0)
      return setErrors({ amountMinor: 'Enter the amount received, like 30.00.' });
    try {
      await record({ id: order.id, receiptNumber: receipt.trim(), amountMinor }).unwrap();
      setErrors({});
      showSuccess('Payment recorded.');
    } catch (error) {
      const fields = fieldErrors(error);
      setErrors(fields);
      if (!Object.keys(fields).length)
        showError(errorMessage(error, "We couldn't record the payment."));
    }
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-3 rounded-md border border-border p-3"
      noValidate
    >
      <p className="text-sm font-semibold">Record a cash payment</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="Receipt number"
          value={receipt}
          onChange={(e) => setReceipt(e.target.value)}
          error={errors.receiptNumber}
        />
        <Input
          label={`Amount (${order.currency === 'USD' ? 'US$' : 'L$'})`}
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={errors.amountMinor}
        />
      </div>
      <Button type="submit" loading={isLoading} className="self-start">
        Record payment
      </Button>
    </form>
  );
}

function OrderDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: order, isFetching, error } = useOrganizerOrderQuery(id ?? '', { skip: !id });
  const [decide, deciding] = useOrderDecisionMutation();
  const canDecide = useOrganizerAccess('ORDERS');

  async function run(action: 'approve' | 'reject') {
    if (!order) return;
    if (action === 'reject' && !window.confirm('Decline this booking? Its places go back on sale.'))
      return;
    try {
      await decide({ id: order.id, action }).unwrap();
      showSuccess(
        action === 'approve' ? 'Booking accepted. The buyer has been told.' : 'Booking declined.',
      );
    } catch (err) {
      showError(errorMessage(err, "We couldn't save that decision."));
    }
  }

  const takesCash =
    order &&
    ((order.status === 'CONFIRMED' && order.paymentState === 'PAY_AT_DOOR') ||
      order.status === 'PENDING_PAYMENT');

  return (
    <Dialog
      open={id !== null}
      onClose={onClose}
      variant="drawer"
      title={order ? `Order ${order.code}` : 'Order'}
    >
      {!order ? (
        isFetching ? (
          <Spinner label="Loading the order" />
        ) : (
          <p className="text-error">{errorMessage(error, "We couldn't load this order.")}</p>
        )
      ) : (
        <div className="flex flex-col gap-5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <StatusLabel order={order} />
            {order.paymentMismatch && (
              <Badge variant="error">Payment amount didn&apos;t match</Badge>
            )}
            {order.needsRefund && <Badge variant="error">Needs a refund</Badge>}
          </div>
          <section>
            <h3 className="font-semibold">Buyer</h3>
            <p>
              {order.buyer.firstName} {order.buyer.lastName}
            </p>
            {order.buyer.phone && (
              <a
                href={`tel:${order.buyer.phone}`}
                className="block text-primary-text hover:underline"
              >
                {order.buyer.phone}
              </a>
            )}
            {order.buyer.email && (
              <p className="break-all text-foreground-secondary">{order.buyer.email}</p>
            )}
          </section>
          <section>
            <h3 className="font-semibold">{order.event.title}</h3>
            <p className="text-foreground-secondary">
              {formatDateTime(order.session.startsAt, order.event.timeZone)}
            </p>
            <ul className="mt-2 flex flex-col gap-1">
              {order.items.map((i) => (
                <li key={i.ticketTypeName} className="flex justify-between">
                  <span>
                    {i.quantity} × {i.ticketTypeName}
                  </span>
                  <span>
                    {i.unitPriceMinor === 0
                      ? 'Free'
                      : formatMoney(i.unitPriceMinor * i.quantity, order.currency)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex justify-between border-t border-border pt-2 font-semibold">
              <span>Total</span>
              <span>
                {order.totalMinor === 0 ? 'Free' : formatMoney(order.totalMinor, order.currency)}
              </span>
            </p>
          </section>
          {order.payments.length > 0 && (
            <section>
              <h3 className="font-semibold">Payments</h3>
              <ul className="flex flex-col gap-1">
                {order.payments.map((p) => (
                  <li key={`${p.provider}${p.paidAt}`} className="flex justify-between">
                    <span>
                      {p.provider === 'manual'
                        ? `Cash, receipt ${p.receiptNumber}`
                        : p.provider === 'mock'
                          ? 'Test payment'
                          : p.provider}
                    </span>
                    <span>{formatMoney(p.amountMinor, p.currency)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {order.status === 'PENDING_APPROVAL' && canDecide && (
            <div className="flex gap-2">
              <Button onClick={() => run('approve')} loading={deciding.isLoading}>
                Accept booking
              </Button>
              <Button variant="secondary" onClick={() => run('reject')}>
                Decline
              </Button>
            </div>
          )}
          {takesCash && <RecordCash key={order.id + order.paymentState} order={order} />}
        </div>
      )}
    </Dialog>
  );
}

export default function OrdersPage() {
  const [tab, setTab] = useState<Tab>('ALL');
  const [eventId, setEventId] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const events = useMyEventsQuery();
  const { data, error, isFetching } = useOrganizerOrdersQuery({
    status: tab === 'ALL' ? undefined : tab,
    eventId: eventId || undefined,
    q: search || undefined,
    page,
  });

  return (
    <>
      <PageHeader
        title="Orders"
        description="Bookings for your events. Search by order code, name or phone."
      />
      <form
        role="search"
        className="mb-4 grid gap-3 sm:grid-cols-[1fr_16rem_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
          setPage(1);
        }}
      >
        <Input
          aria-label="Search orders"
          placeholder="LT-…, name or phone"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          aria-label="Event"
          className="h-11 rounded-md border border-border bg-input px-3"
          value={eventId}
          onChange={(e) => {
            setEventId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All events</option>
          {events.data?.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.title}
            </option>
          ))}
        </select>
        <Button type="submit" variant="secondary">
          <Search className="h-4 w-4" aria-hidden /> Search
        </Button>
      </form>
      <StatusTabs
        tabs={TABS}
        value={tab}
        onChange={(t) => {
          setTab(t);
          setPage(1);
        }}
      />

      {isFetching && !data ? (
        <Spinner label="Loading orders" />
      ) : error ? (
        <p role="alert" className="text-error">
          {errorMessage(error, "We couldn't load orders.")}
        </p>
      ) : !data?.items.length ? (
        <div className="rounded-card border border-border bg-card">
          <EmptyState
            icon={<Receipt className="h-10 w-10" aria-hidden />}
            title={search || tab !== 'ALL' || eventId ? 'No orders match' : 'No orders yet'}
            description={
              search || tab !== 'ALL' || eventId
                ? undefined
                : 'Bookings for your events will show up here.'
            }
          />
        </div>
      ) : (
        <>
          <ul className="divide-y divide-border rounded-card border border-border bg-card">
            {data.items.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => setOpen(o.id)}
                  className="flex w-full flex-col gap-1 p-4 text-left hover:bg-surface sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold">
                      {o.buyer.firstName} {o.buyer.lastName}{' '}
                      <span className="font-mono text-sm font-normal text-foreground-muted">
                        {o.code}
                      </span>
                    </p>
                    <p className="truncate text-sm text-foreground-muted">
                      {o.event.title} · {formatDateTime(o.session.startsAt, o.event.timeZone)} ·{' '}
                      {o.totalMinor === 0 ? 'Free' : formatMoney(o.totalMinor, o.currency)}
                    </p>
                  </div>
                  <StatusLabel order={o} />
                </button>
              </li>
            ))}
          </ul>
          {data.meta.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between text-sm">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              <span>
                Page {page} of {data.meta.totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= data.meta.totalPages}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}
      <OrderDrawer id={open} onClose={() => setOpen(null)} />
    </>
  );
}
