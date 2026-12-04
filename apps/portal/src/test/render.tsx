import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { Provider } from 'react-redux';
import { vi } from 'vitest';
import type { AuthUser } from '@latike/types';
import { setCredentials } from '@latike/utils/client';
import { makeStore } from '@/store';

/** Renders inside a fresh store with `user` signed in. */
export function renderAs(user: AuthUser, ui: ReactElement) {
  const store = makeStore();
  store.dispatch(setCredentials(user));
  return { store, ...render(<Provider store={store}>{ui}</Provider>) };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A route answered with this fails like a dropped connection (RTK sees FETCH_ERROR). */
export const NETWORK_DOWN = Symbol('network down');

/**
 * Fakes the API: `routes` maps "METHOD /path" to the `data` it answers with.
 * Returns the requests made, so a test can check what was sent. `routes` is
 * read on every request, so a test can change answers as it goes.
 */
export function fakeApi(routes: Record<string, unknown>) {
  const calls: Array<{ key: string; body: unknown }> = [];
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
      const key = `${req.method} ${new URL(req.url).pathname.replace('/api/v1', '')}`;
      const text = await req.text();
      calls.push({ key, body: text ? JSON.parse(text) : undefined });
      if (routes[key] === NETWORK_DOWN) throw new TypeError('Failed to fetch');
      if (!(key in routes))
        return json(404, { success: false, errorCode: 'NOT_FOUND', message: `No fake for ${key}` });
      return json(200, { success: true, data: routes[key] });
    }),
  );
  // jsdom has <dialog> but not showModal/close; open it the simple way.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  return calls;
}

export function userWith(
  memberships: AuthUser['memberships'],
  overrides: Partial<AuthUser> = {},
): AuthUser {
  return {
    id: 'me',
    email: 'me@test.latike',
    phone: null,
    firstName: 'Ama',
    lastName: 'Sirleaf',
    role: memberships[0]?.role ?? 'ATTENDEE',
    organizerId: memberships.find((m) => m.organizerId)?.organizerId ?? null,
    memberships,
    ...overrides,
  };
}
