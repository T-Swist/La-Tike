import { NextResponse, type NextRequest } from 'next/server';
import { COOKIES, decide } from './lib/routing';

export function middleware(request: NextRequest) {
  const decision = decide(request.nextUrl.pathname, {
    access: request.cookies.get(COOKIES.access)?.value,
    refresh: request.cookies.get(COOKIES.refresh)?.value,
  });
  if (decision.type === 'next') return NextResponse.next();

  const response = NextResponse.redirect(new URL(decision.to, request.url));
  if (decision.clear) {
    for (const name of Object.values(COOKIES))
      response.cookies.set(name, '', { path: '/', maxAge: 0 });
  }
  return response;
}

export const config = {
  matcher: ['/', '/login', '/activate', '/organizer/:path*', '/admin/:path*'],
};
