import type { ApiErrorResponse, ErrorCode } from '@latike/types';

/**
 * Reading errors from RTK Query the same way in every app. They accept
 * `unknown` so they work with any query's error type.
 */

const CONNECTION_PROBLEM =
  "We can't reach La-Tike right now. Check your internet connection and try again.";

/** The server's error body, when there is one. */
export function apiError(error: unknown): ApiErrorResponse | null {
  const data = (error as { data?: unknown } | null)?.data as Partial<ApiErrorResponse> | undefined;
  return data && data.success === false && typeof data.message === 'string'
    ? (data as ApiErrorResponse)
    : null;
}

export function errorCode(error: unknown): ErrorCode | null {
  return apiError(error)?.errorCode ?? null;
}

/**
 * Friendly text when the request never got a proper answer: offline, timed
 * out, or a proxy's HTML error page (RTK reports that as PARSING_ERROR).
 * Null when the server did answer.
 */
export function connectionProblem(error: unknown): string | null {
  if (!error || typeof error !== 'object' || apiError(error)) return null;
  const status = (error as { status?: unknown }).status;
  if (status === 'FETCH_ERROR' || status === 'TIMEOUT_ERROR' || status === 'PARSING_ERROR')
    return CONNECTION_PROBLEM;
  if (status === 502 || status === 503 || status === 504) return CONNECTION_PROBLEM;
  return null;
}

/**
 * One sentence to show: the server's message (it is written for people and
 * carries the support reference on a 500), else a connection problem, else
 * `fallback`, which should say what failed ("We couldn't load your tickets.").
 */
export function errorMessage(error: unknown, fallback: string): string {
  return apiError(error)?.message ?? connectionProblem(error) ?? fallback;
}

/** `{ field: message }` from the server's `errors[]`, for react-hook-form `setError`. */
export function fieldErrors(error: unknown): Record<string, string> {
  const errors = apiError(error)?.errors ?? [];
  return Object.fromEntries(errors.map((e) => [e.field, e.message]));
}

/** For "nothing set up yet" states that are normal, not failures. */
export function isNotFound(error: unknown): boolean {
  return (error as { status?: unknown } | null)?.status === 404;
}
