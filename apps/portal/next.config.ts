import type { NextConfig } from 'next';

// The browser only ever talks to this app's own origin; /api is proxied to the
// server, so the HttpOnly auth cookies are first-party (decision D6).
const apiUrl = process.env.INTERNAL_API_URL;
if (!apiUrl) {
  throw new Error(
    'INTERNAL_API_URL is not set. Add it to apps/portal/.env.local (template: env.example.txt).',
  );
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // `pnpm lint` runs ESLint; the build doesn't repeat it.
  eslint: { ignoreDuringBuilds: true },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }];
  },
};

export default nextConfig;
