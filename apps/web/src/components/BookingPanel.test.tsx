// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicEventDetail } from '@latike/types';
import { setCredentials } from '@latike/utils/client';
import { makeStore } from '@/store';
import { BookingPanel } from './BookingPanel';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const event = {
  slug: 'gig',
  title: 'Afrobeats Night',
  timeZone: 'Africa/Monrovia',
  currency: 'USD',
  allowPayAtDoor: true,
  sessions: [
    {
      id: 's1',
      startsAt: '2026-12-06T19:00:00.000Z',
      endsAt: '2026-12-06T23:00:00.000Z',
      label: null,
    },
  ],
  ticketTypes: [
    {
      id: 'regular',
      name: 'Regular',
      description: null,
      priceMinor: 1500,
      sessionId: null,
      salesStartAt: null,
      salesEndAt: null,
      minPerOrder: 1,
      maxPerOrder: 4,
      requiresApproval: false,
    },
  ],
} as unknown as PublicEventDetail;

let checkouts: Array<{ body: unknown; key: string | null }>;

beforeEach(() => {
  checkouts = [];
  router.push.mockReset();
  const NodeRequest = globalThis.Request;
  vi.stubGlobal(
    'Request',
    class extends NodeRequest {
      constructor(input: RequestInfo | URL, init?: RequestInit) {
        super(
          typeof input === 'string' && input.startsWith('/') ? `http://localhost${input}` : input,
          init,
        );
      }
    },
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async (req: Request) => {
      const path = new URL(req.url).pathname;
      if (path.endsWith('/availability')) {
        return json(200, {
          success: true,
          data: [{ ticketTypeId: 'regular', sessionId: 's1', remaining: 3 }],
        });
      }
      checkouts.push({ body: await req.json(), key: req.headers.get('Idempotency-Key') });
      return json(201, { success: true, data: { id: 'order-1' } });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderSignedIn() {
  const store = makeStore();
  store.dispatch(
    setCredentials({
      id: 'u1',
      email: null,
      phone: '+231770555123',
      firstName: 'Musu',
      lastName: 'Kollie',
      role: 'ATTENDEE',
      organizerId: null,
      memberships: [],
    }),
  );
  render(
    <Provider store={store}>
      <BookingPanel event={event} />
    </Provider>,
  );
}

describe('BookingPanel', () => {
  it('stops at the tickets left, books with an idempotency key, and opens the booking', async () => {
    renderSignedIn();
    const more = screen.getByRole('button', { name: 'One more Regular' });
    expect(await screen.findByText('Only 3 left')).toBeTruthy();
    for (let i = 0; i < 5; i += 1) fireEvent.click(more);
    expect(screen.getByRole('group', { name: 'Regular quantity' }).textContent).toContain('3');
    expect((more as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByLabelText('Reserve now, pay cash at the door'));
    fireEvent.click(screen.getByRole('button', { name: 'Reserve, pay at the door' }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/account/orders/order-1'));
    expect(checkouts[0]!.body).toEqual({
      sessionId: 's1',
      items: [{ ticketTypeId: 'regular', quantity: 3 }],
      payAtDoor: true,
    });
    expect(checkouts[0]!.key).toMatch(/.{8,}/);
  });
});
