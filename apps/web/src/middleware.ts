import { NextResponse, type NextRequest } from 'next/server';
import { COOKIES, decide } from './lib/routing';

export function middleware(request: NextRequest) {
  const decision = decide(request.nextUrl.pathname, {
    access: request.cookies.get(COOKIES.access)?.value,
    refresh: request.cookies.get(COOKIES.refresh)?.value,
  });
  return decision.type === 'redirect'
    ? NextResponse.redirect(new URL(decision.to, request.url))
    : NextResponse.next();
}

export const config = { matcher: ['/account/:path*', '/login', '/register'] };
