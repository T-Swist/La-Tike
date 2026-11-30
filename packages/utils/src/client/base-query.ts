import {
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query';
import { signedOut } from './auth-slice';

/** Calls where a 401 means "wrong code or password", not "session expired". */
const NO_REFRESH = /^\/?auth\/(login|register|otp\/|refresh|activate)/;

export type BrowserAppContext = 'web' | 'portal';

/**
 * The base query for the web and portal apps. The browser only talks to its
 * own origin (`/api` is proxied to the server), so the HttpOnly auth cookies
 * are first-party. On a 401 it renews the session once and retries; parallel
 * requests share that one renewal. If renewal fails, the user is signed out.
 */
export function createAuthenticatedBaseQuery(
  appContext: BrowserAppContext,
  baseUrl = '/api/v1',
): BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> {
  const raw = fetchBaseQuery({
    baseUrl,
    credentials: 'include',
    prepareHeaders: (headers) => {
      headers.set('x-app-context', appContext);
      return headers;
    },
  });
  let renewing: Promise<boolean> | null = null;

  return async (args, api, extraOptions) => {
    const result = await raw(args, api, extraOptions);
    const url = typeof args === 'string' ? args : args.url;
    if (result.error?.status !== 401 || NO_REFRESH.test(url)) return result;

    renewing ??= Promise.resolve(raw({ url: 'auth/refresh', method: 'POST' }, api, extraOptions))
      .then((r) => !r.error)
      .finally(() => {
        renewing = null;
      });
    if (await renewing) return raw(args, api, extraOptions);
    api.dispatch(signedOut());
    return result;
  };
}
