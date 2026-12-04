// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SyncInput } from '@latike/types';
import { formatTicketCode, generateTicketCode } from '@latike/utils';
import CheckInPage from '@/app/organizer/check-in/page';
import { OfflineDoor } from '@/components/door/useOfflineDoor';
import { isRepeat, toneOf } from '@/lib/door';
import { doorStorage, sha256Hex } from '@/lib/offline-door';
import { fakeApi, NETWORK_DOWN, renderAs, userWith } from './render';

vi.mock('next/navigation', () => ({
  useParams: () => ({}),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/organizer/check-in',
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// No IndexedDB in jsdom: the phone's storage is a Map here.
const idb = vi.hoisted(() => new Map<string, unknown>());
vi.mock('idb-keyval', () => ({
  createStore: () => 'store',
  get: async (key: string) => structuredClone(idb.get(key)),
  set: async (key: string, value: unknown) => void idb.set(key, structuredClone(value)),
  del: async (key: string) => void idb.delete(key),
  keys: async () => [...idb.keys()],
}));
// No camera in jsdom: a button stands in for "the camera decoded this QR".
vi.mock('@/components/door/CameraScanner', () => ({
  CameraScanner: ({ onDecode, paused }: { onDecode: (t: string) => void; paused: boolean }) => (
    <button type="button" data-paused={paused} onClick={() => onDecode('ticket-1.sig')}>
      fake camera
    </button>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  idb.clear();
});

const door = userWith([
  {
    role: 'ORGANIZER_STAFF',
    organizerId: 'org-1',
    organizerName: 'Demo',
    modules: ['CHECK_IN'],
    title: 'Door',
  },
]);
const session = {
  id: 's1',
  startsAt: '2026-12-06T19:00:00.000Z',
  endsAt: '2026-12-06T23:00:00.000Z',
  label: null,
  event: { id: 'e1', title: 'Gospel Evening', timeZone: 'Africa/Monrovia' },
};
const ticket = {
  id: 'ticket-1',
  code: '7KQ4-M2XP9',
  holderName: 'Musu Kollie',
  ticketTypeName: 'RSVP',
  status: 'CHECKED_IN',
};
const stats = { sessionId: 's1', issued: 3, checkedIn: 1, byTicketType: [] };

/** `routes` stays live: a test can change an answer later (the connection drops, say). */
async function openDoor(routes: Record<string, unknown>) {
  const calls = fakeApi(
    Object.assign(routes, {
      'GET /organizer/check-in/sessions': [session],
      'GET /organizer/check-in/sessions/s1/stats': stats,
      ...routes,
    }),
  );
  renderAs(door, <CheckInPage />);
  fireEvent.click(await screen.findByText('Gospel Evening'));
  expect(await screen.findByText(/of 3 checked in/)).toBeTruthy();
  return calls;
}

describe('door logic', () => {
  it('green, amber or red', () => {
    expect(toneOf({ result: 'ACCEPTED', collect: null })).toBe('go');
    expect(toneOf({ result: 'ACCEPTED', collect: { amountMinor: 3000, currency: 'USD' } })).toBe(
      'collect',
    );
    expect(toneOf({ result: 'ALREADY_USED', collect: null })).toBe('stop');
  });

  it('ignores the same QR seen again within a few seconds', () => {
    expect(isRepeat({ token: 'a', at: 1000 }, 'a', 3000)).toBe(true);
    expect(isRepeat({ token: 'a', at: 1000 }, 'a', 6000)).toBe(false);
    expect(isRepeat({ token: 'a', at: 1000 }, 'b', 1500)).toBe(false);
  });
});

describe('door screen', () => {
  it('a camera scan shows "Let them in" with the name, sends one scan for repeated reads, and clears itself', async () => {
    const calls = await openDoor({
      'POST /organizer/check-in/scan': {
        result: 'ACCEPTED',
        message: 'Valid ticket. Let them in.',
        ticket,
        collect: null,
        usedAt: null,
      },
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const camera = screen.getByText('fake camera');
    fireEvent.click(camera);
    fireEvent.click(camera); // the camera reads the same code again straight away

    expect(await screen.findByText('Let them in')).toBeTruthy();
    expect(screen.getByText('Musu Kollie · RSVP')).toBeTruthy();
    expect(calls.filter((c) => c.key === 'POST /organizer/check-in/scan')).toHaveLength(1);
    expect(calls.find((c) => c.key === 'POST /organizer/check-in/scan')?.body).toEqual({
      sessionId: 's1',
      token: 'ticket-1.sig',
      method: 'QR',
    });

    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.queryByText('Let them in')).toBeNull();
  });

  it('a refused ticket stays on screen until "Next ticket"; typed codes are sent as typed', async () => {
    const calls = await openDoor({
      'POST /organizer/check-in/scan': {
        result: 'ALREADY_USED',
        message: 'Already used. This ticket was scanned before.',
        ticket,
        collect: null,
        usedAt: '2026-12-06T19:12:00.000Z',
      },
    });
    fireEvent.click(screen.getByRole('tab', { name: /Type code/ }));
    fireEvent.change(screen.getByLabelText('Ticket code'), { target: { value: '7kq4 m2xp9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));

    expect(await screen.findByText('Already used')).toBeTruthy();
    expect(calls.find((c) => c.key === 'POST /organizer/check-in/scan')?.body).toEqual({
      sessionId: 's1',
      code: '7kq4 m2xp9',
      method: 'CODE',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next ticket' }));
    await waitFor(() => expect(screen.queryByText('Already used')).toBeNull());
  });

  it('search finds people without their phone and can undo a mistaken check-in with a reason', async () => {
    const calls = await openDoor({
      'GET /organizer/check-in/sessions/s1/search': [{ ...ticket, paymentState: 'FREE' }],
      'POST /organizer/check-in/tickets/ticket-1/undo': { ...ticket, status: 'VALID' },
    });
    fireEvent.click(screen.getByRole('tab', { name: /Search/ }));
    fireEvent.change(screen.getByLabelText('Name, code or phone'), { target: { value: 'Musu' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    fireEvent.change(screen.getByLabelText('Reason'), {
      target: { value: 'Scanned the wrong phone' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Undo check-in' }));

    await waitFor(() =>
      expect(
        calls.find((c) => c.key === 'POST /organizer/check-in/tickets/ticket-1/undo')?.body,
      ).toEqual({
        reason: 'Scanned the wrong phone',
      }),
    );
  });
});

describe('offline door', () => {
  it('a phone set up for offline keeps checking people in when the connection drops, then syncs', async () => {
    const code = generateTicketCode();
    const routes: Record<string, unknown> = {
      'POST /organizer/scanner-devices': { id: 'dev-1', name: 'Gate A' },
      'GET /organizer/check-in/sessions/s1/roster': [
        {
          ticketId: 'ticket-1',
          code,
          holderName: 'Musu Kollie',
          ticketTypeName: 'RSVP',
          status: 'VALID',
          tokenHash: await sha256Hex('ticket-1.sig'),
          collect: null,
        },
      ],
      'POST /organizer/check-in/sync': [],
    };
    const calls = await openDoor(routes);
    fireEvent.click(await screen.findByRole('button', { name: 'Set up offline mode' }));
    fireEvent.change(screen.getByLabelText('Name this phone'), { target: { value: 'Gate A' } });
    fireEvent.click(screen.getByRole('button', { name: 'Download tickets' }));
    expect(await screen.findByText(/Works offline: 1 ticket on Gate A/)).toBeTruthy();

    // The connection drops: the phone answers from its list.
    routes['POST /organizer/check-in/scan'] = NETWORK_DOWN;
    routes['GET /organizer/check-in/sessions/s1/stats'] = NETWORK_DOWN;
    fireEvent.click(screen.getByText('fake camera'));
    expect(await screen.findByText('Let them in')).toBeTruthy();
    expect(screen.getByText(/Checked offline/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next ticket' }));

    // The same ticket typed in: the phone remembers it let them in.
    fireEvent.click(screen.getByRole('tab', { name: /Type code/ }));
    fireEvent.change(screen.getByLabelText('Ticket code'), {
      target: { value: formatTicketCode(code) },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    expect(await screen.findByText('Already used')).toBeTruthy();
    expect(screen.getByText(/No connection/)).toBeTruthy();
    expect(screen.getByText(/2 scans waiting to sync/)).toBeTruthy();
    // Once it knows it's offline, it doesn't wait for the server again.
    expect(calls.filter((c) => c.key === 'POST /organizer/check-in/scan')).toHaveLength(1);

    // Back online: both attempts are sent, once.
    routes['GET /organizer/check-in/sessions/s1/stats'] = stats;
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(screen.queryByText(/waiting to sync/)).toBeNull());
    const syncs = calls.filter((c) => c.key === 'POST /organizer/check-in/sync');
    expect(syncs).toHaveLength(1);
    const body = syncs[0]!.body as SyncInput;
    expect(body.deviceId).toBe('dev-1');
    expect(body.operations).toEqual([
      expect.objectContaining({ sessionId: 's1', ticketId: 'ticket-1', method: 'QR' }),
      expect.objectContaining({ sessionId: 's1', ticketId: 'ticket-1', method: 'CODE' }),
    ]);
    expect(body.operations[0]).not.toHaveProperty('local');
  });

  it('a phone turned off by the owner forgets its list and says what could not be sent', async () => {
    await doorStorage.saveDevice('org-1', {
      installationId: 'i-1',
      deviceId: 'dev-1',
      name: 'Gate A',
    });
    await doorStorage.saveQueue('org-1', [
      {
        opId: 'op-1',
        sessionId: 's1',
        ticketId: 'ticket-1',
        method: 'QR',
        scannedAt: '2026-12-06T19:00:00.000Z',
        local: 'ACCEPTED',
      },
    ]);
    const turnedOff = {
      status: 403,
      data: {
        success: false,
        errorCode: 'FORBIDDEN',
        message: 'This device was turned off by the organizer.',
      },
    };
    const door = new OfflineDoor('org-1', 's1', {
      register: vi.fn(),
      roster: vi.fn(),
      sync: vi.fn().mockRejectedValue(turnedOff),
    });
    await door.start();
    await waitFor(() =>
      expect(door.getSnapshot().problem).toBe(
        "This device was turned off by the organizer. 1 offline scan couldn't be sent.",
      ),
    );
    door.stop();
    expect(door.getSnapshot()).toMatchObject({ deviceName: null, ready: false, pending: 0 });
    expect(idb.size).toBe(0);
  });
});
