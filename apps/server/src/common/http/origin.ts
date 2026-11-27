export interface OriginPolicy {
  /** Exact origins, e.g. "http://localhost:3000". */
  exact: readonly string[];
  /** Domains whose subdomains are allowed, e.g. "latike.com" allows "https://app.latike.com". */
  wildcardDomains: readonly string[];
  /** In production a wildcard match must be https. */
  isProduction: boolean;
}

/**
 * The one origin check used by CORS (here) and by the CSRF guard (Phase 2),
 * so the two can never disagree about which sites may call the API.
 */
export function isAllowedOrigin(origin: string, policy: OriginPolicy): boolean {
  if (policy.exact.includes(origin)) return true;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  const matches = policy.wildcardDomains.some(
    (domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`),
  );
  return matches && (!policy.isProduction || url.protocol === 'https:');
}
