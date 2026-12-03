// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CheckInPage from '@/app/organizer/check-in/page';
import { isRepeat, toneOf } from '@/lib/door';
import { fakeApi, renderAs, userWith } from './render';

vi.mock('next/navigation', () => ({
  useParams: () => ({}),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/organizer/check-in',
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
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

async function openDoor(routes: Record<string, unknown>) {
  const calls = fakeApi({
    'GET /organizer/check-in/sessions': [session],
    'GET /organizer/check-in/sessions/s1/stats': stats,
    ...routes,
  });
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
