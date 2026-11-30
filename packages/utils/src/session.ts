// `@latike/utils/session`: no dependencies, so Next middleware (Edge runtime) can import it.

export interface AccessTokenView {
  role: string;
  ctx: string;
}

/**
 * Reads the access token's role and app for **routing only**. The signature is
 * not checked here; the server checks it on every API call. Null when the
 * token is missing, malformed or expired, so callers fall back to the refresh
 * cookie and let the client renew the session.
 */
export function readAccessToken(
  token: string | undefined,
  nowMs: number = Date.now(),
): AccessTokenView | null {
  const part = token?.split('.')[1];
  if (!part) return null;
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(
      atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')),
    ) as Record<string, unknown>;
    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= nowMs) return null;
    if (typeof payload.role !== 'string' || typeof payload.ctx !== 'string') return null;
    return { role: payload.role, ctx: payload.ctx };
  } catch {
    return null;
  }
}
