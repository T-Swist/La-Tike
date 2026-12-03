// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OrdersPage from '@/app/organizer/orders/page';
import { fakeApi, renderAs, userWith } from './render';

vi.mock('next/navigation', () => ({
  useParams: () => ({}),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/organizer/orders',
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const base = {
  id: 'o1',
  code: 'LT-7KQ4M2XP9',
  totalMinor: 3000,
  currency: 'USD',
  holdExpiresAt: null,
  createdAt: '2026-12-03T10:00:00.000Z',
  event: { slug: 'gig', title: 'Afrobeats Night', timeZone: 'Africa/Monrovia' },
  session: {
    startsAt: '2026-12-06T19:00:00.000Z',
    endsAt: '2026-12-06T23:00:00.000Z',
    label: null,
  },
  ticketCount: 2,
  buyer: { id: 'b1', firstName: 'Musu', lastName: 'Kollie', phone: '+231770555123', email: null },
};
const detail = (over: object) => ({
  ...base,
  items: [{ ticketTypeName: 'Regular', quantity: 2, unitPriceMinor: 1500 }],
  venue: null,
  isOnline: true,
  tickets: [],
  paymentMismatch: false,
  needsRefund: false,
  payments: [],
  ...over,
});

const owner = userWith([
  {
    role: 'ORGANIZER_OWNER',
    organizerId: 'org-1',
    organizerName: 'Demo',
    modules: [],
    title: null,
  },
]);
const doorStaff = userWith([
  {
    role: 'ORGANIZER_STAFF',
    organizerId: 'org-1',
    organizerName: 'Demo',
    modules: ['CHECK_IN'],
    title: 'Door',
  },
]);

function list(order: object) {
  return { items: [{ ...base, ...order }], meta: { page: 1, limit: 25, total: 1, totalPages: 1 } };
}

describe('organizer orders', () => {
  it('an owner accepts a booking that waits for approval', async () => {
    const pending = { status: 'PENDING_APPROVAL', paymentState: 'FREE' };
    const calls = fakeApi({
      'GET /organizer/events': [],
      'GET /organizer/orders': list(pending),
      'GET /organizer/orders/o1': detail(pending),
      'POST /organizer/orders/o1/approve': detail({ status: 'CONFIRMED', paymentState: 'FREE' }),
    });
    renderAs(owner, <OrdersPage />);
    fireEvent.click(await screen.findByText(/Musu Kollie/));
    fireEvent.click(await screen.findByRole('button', { name: 'Accept booking' }));
    await waitFor(() =>
      expect(calls.map((c) => c.key)).toContain('POST /organizer/orders/o1/approve'),
    );
  });

  it('door staff record cash with a receipt number, but get no approve buttons', async () => {
    const atDoor = { status: 'CONFIRMED', paymentState: 'PAY_AT_DOOR' };
    const calls = fakeApi({
      'GET /organizer/events': [],
      'GET /organizer/orders': list(atDoor),
      'GET /organizer/orders/o1': detail(atDoor),
      'POST /organizer/orders/o1/record-payment': detail({
        status: 'CONFIRMED',
        paymentState: 'PAID',
      }),
    });
    renderAs(doorStaff, <OrdersPage />);
    fireEvent.click(await screen.findByText(/Musu Kollie/));
    fireEvent.change(await screen.findByLabelText('Receipt number'), {
      target: { value: ' 0042 ' },
    });
    expect((screen.getByLabelText('Amount (US$)') as HTMLInputElement).value).toBe('30.00');
    expect(screen.queryByRole('button', { name: 'Accept booking' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Record payment' }));

    await waitFor(() => {
      const sent = calls.find((c) => c.key === 'POST /organizer/orders/o1/record-payment');
      expect(sent?.body).toEqual({ receiptNumber: '0042', amountMinor: 3000 });
    });
  });
});
