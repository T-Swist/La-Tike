// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeStore } from '@/store';
import { PhoneSignIn } from './PhoneSignIn';

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams('next=/account/tickets'),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const user = {
  id: 'u1',
  email: null,
  phone: '+231770555123',
  firstName: 'Musu',
  lastName: 'Kollie',
  role: 'ATTENDEE',
  organizerId: null,
  memberships: [],
};

let verifyBodies: Array<Record<string, unknown>>;

beforeEach(() => {
  verifyBodies = [];
  router.replace.mockReset();
  // Node's Request needs absolute URLs; the app calls its own origin ("/api/v1/...").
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
      if (path.endsWith('/auth/otp/request'))
        return json(200, { success: true, data: { sent: true } });
      const body = (await req.json()) as Record<string, unknown>;
      verifyBodies.push(body);
      if (!body.firstName) {
        return json(400, {
          success: false,
          errorCode: 'VALIDATION_ERROR',
          message: 'Tell us your name to create your account.',
          errors: [
            { field: 'firstName', message: 'Enter your first name.' },
            { field: 'lastName', message: 'Enter your last name.' },
          ],
        });
      }
      return json(200, { success: true, data: { user } });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('PhoneSignIn', () => {
  it('asks a new number for a name with the same code, then signs in and returns', async () => {
    const store = makeStore();
    render(
      <Provider store={store}>
        <PhoneSignIn />
      </Provider>,
    );

    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '0770 555 123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    const code = await screen.findByLabelText('Code sent to 0770 555 123');
    fireEvent.change(code, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    fireEvent.change(await screen.findByLabelText('First name'), { target: { value: 'Musu' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Kollie' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/account/tickets'));
    expect(verifyBodies.map((b) => b.code)).toEqual(['123456', '123456']);
    expect(store.getState().auth.user?.firstName).toBe('Musu');
  });

  it('checks the code format before sending anything', async () => {
    render(
      <Provider store={makeStore()}>
        <PhoneSignIn />
      </Provider>,
    );
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '0770 555 123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    fireEvent.change(await screen.findByLabelText('Code sent to 0770 555 123'), {
      target: { value: '12' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Enter the 6-digit code from the text message.')).toBeTruthy();
    expect(verifyBodies).toHaveLength(0);
  });
});
