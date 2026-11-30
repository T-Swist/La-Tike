'use client';

import Link from 'next/link';
import { buttonVariants } from '@latike/ui';
import { useAppSelector } from '@/store/hooks';

export function Logo() {
  return (
    <Link href="/" className="font-display text-xl font-bold tracking-tight text-foreground">
      La<span className="text-primary-text">-</span>Tike
    </Link>
  );
}

export function SiteHeader() {
  const { isAuthenticated, isHydrated, user } = useAppSelector((s) => s.auth);

  return (
    <header className="border-b border-border">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <Logo />
        {/* Nothing until we know, so the button doesn't flicker from "Sign in" to the name. */}
        {isHydrated &&
          (isAuthenticated ? (
            <Link href="/account" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
              {user?.firstName ? `Hi, ${user.firstName}` : 'My account'}
            </Link>
          ) : (
            <Link href="/login" className={buttonVariants({ size: 'sm' })}>
              Sign in
            </Link>
          ))}
      </div>
    </header>
  );
}
