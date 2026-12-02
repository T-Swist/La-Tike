import type { BaseQueryApi } from '@reduxjs/toolkit/query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signedOut } from './auth-slice';
import { createAuthenticatedBaseQuery } from './base-query';
import { connectionProblem, errorMessage, fieldErrors, isNotFound } from './errors';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function fakeApi() {
  return {
    signal: new AbortController().signal,
    abort: vi.fn(),
    dispatch: vi.fn(),
    getState: () => ({}),
    extra: undefined,
    endpoint: 'test',
    type: 'query',
  } as unknown as BaseQueryApi & { dispatch: ReturnType<typeof vi.fn> };
}

/** Answers by path; records every call. */
function serve(handler: (path: string) => Response) {
  const calls: Array<{ path: string; headers: Headers; credentials?: string }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (req: Request) => {
      const path = new URL(req.url).pathname;
      calls.push({ path, headers: req.headers, credentials: req.credentials });
      return handler(path);
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('createAuthenticatedBaseQuery', () => {
  const baseQuery = () => createAuthenticatedBaseQuery('portal', 'http://app.test/api/v1');

  it('sends the app context and includes cookies', async () => {
    const calls = serve(() => json(200, { success: true, data: {} }));
    await baseQuery()('auth/me', fakeApi(), {});
    expect(calls[0]!.headers.get('x-app-context')).toBe('portal');
    expect(calls[0]!.credentials).toBe('include');
  });

  it('renews the session once on a 401 and retries', async () => {
    let meCalls = 0;
    const calls = serve((path) => {
      if (path.endsWith('/auth/refresh'))
        return json(200, { success: true, data: { renewed: true } });
      meCalls += 1;
      return meCalls === 1
        ? json(401, { success: false, message: 'expired' })
        : json(200, { success: true });
    });
    const result = await baseQuery()('auth/me', fakeApi(), {});
    expect(result.error).toBeUndefined();
    expect(calls.map((c) => c.path)).toEqual([
      '/api/v1/auth/me',
      '/api/v1/auth/refresh',
      '/api/v1/auth/me',
    ]);
  });

  it('shares one renewal between parallel requests', async () => {
    const seen = new Set<string>();
    const calls = serve((path) => {
      if (path.endsWith('/auth/refresh')) return json(200, { success: true });
      if (seen.has(path)) return json(200, { success: true });
      seen.add(path);
      return json(401, { success: false, message: 'expired' });
    });
    const bq = baseQuery();
    await Promise.all([bq('a', fakeApi(), {}), bq('b', fakeApi(), {})]);
    expect(calls.filter((c) => c.path.endsWith('/auth/refresh'))).toHaveLength(1);
  });

  it('signs the user out when renewal fails', async () => {
    serve(() => json(401, { success: false, message: 'Your session has ended.' }));
    const api = fakeApi();
    const result = await baseQuery()('auth/me', api, {});
    expect(result.error?.status).toBe(401);
    expect(api.dispatch).toHaveBeenCalledWith(signedOut());
  });

  it('does not renew after a wrong password or code', async () => {
    const calls = serve(() =>
      json(401, { success: false, message: 'Email or password is incorrect.' }),
    );
    await baseQuery()({ url: 'auth/login', method: 'POST', body: {} }, fakeApi(), {});
    expect(calls).toHaveLength(1);
  });
});

describe('error helpers', () => {
  const server = (status: number, body: object) => ({ status, data: { success: false, ...body } });

  it('prefers the server message, then a connection problem, then the fallback', () => {
    expect(errorMessage(server(409, { message: 'Already exists.' }), 'fallback')).toBe(
      'Already exists.',
    );
    expect(errorMessage({ status: 'FETCH_ERROR', error: 'x' }, 'fallback')).toMatch(
      /can't reach La-Tike/,
    );
    expect(errorMessage({ status: 418, data: 'teapot' }, 'We couldn’t save.')).toBe(
      'We couldn’t save.',
    );
    expect(errorMessage(undefined, 'fallback')).toBe('fallback');
  });

  it('treats proxy pages and gateway errors as connection problems, but keeps a 503 server message', () => {
    expect(
      connectionProblem({
        status: 'PARSING_ERROR',
        originalStatus: 502,
        data: '<html>',
        error: '',
      }),
    ).not.toBeNull();
    expect(connectionProblem({ status: 504, data: undefined })).not.toBeNull();
    expect(connectionProblem(server(503, { message: 'The cache is not reachable.' }))).toBeNull();
  });

  it('maps field errors for forms and spots 404s', () => {
    expect(
      fieldErrors(server(400, { message: 'm', errors: [{ field: 'email', message: 'Taken.' }] })),
    ).toEqual({
      email: 'Taken.',
    });
    expect(fieldErrors(server(400, { message: 'm' }))).toEqual({});
    expect(isNotFound({ status: 404 })).toBe(true);
    expect(isNotFound({ status: 400 })).toBe(false);
  });
});
