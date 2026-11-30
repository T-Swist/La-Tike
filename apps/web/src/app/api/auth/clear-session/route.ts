import { NextResponse } from 'next/server';
import { COOKIES } from '@/lib/routing';

/**
 * Clears this app's auth cookies without the API, so "Sign out" still works
 * when the server can't be reached. Route files under app/ win over the /api rewrite.
 */
export function POST() {
  const response = NextResponse.json({ success: true, data: { cleared: true } });
  for (const name of Object.values(COOKIES))
    response.cookies.set(name, '', { path: '/', maxAge: 0 });
  return response;
}
