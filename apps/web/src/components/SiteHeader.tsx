'use client';

import Image from 'next/image';
import Link from 'next/link';
import { buttonVariants, cn } from '@latike/ui';
import { useAppSelector } from '@/store/hooks';

/** `onNavy` for the navy header and footer; the default suits light pages (sign-in cards). */
export function Logo({ onNavy = false }: { onNavy?: boolean }) {
  return (
    <Link
      href="/"
      className={cn(
        'flex items-center gap-2 font-display text-xl font-bold tracking-tight',
        onNavy ? 'text-navy-foreground' : 'text-foreground',
      )}
    >
      <Image
        src="/icon.png"
        alt=""
        width={28}
        height={28}
        priority
        className="rounded bg-white p-0.5"
      />
      <span>
        La<span className={onNavy ? 'text-primary' : 'text-primary-text'}>-</span>Tike
      </span>
    </Link>
  );
}

export function SiteHeader() {
  const { isAuthenticated, isHydrated, user } = useAppSelector((s) => s.auth);

  return (
    <header className="bg-navy text-navy-foreground">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
        <Logo onNavy />
        <nav aria-label="Main" className="ml-auto flex items-center gap-4 text-sm font-medium">
          <Link href="/events" className="hidden text-white/80 hover:text-white sm:block">
            Browse events
          </Link>
          <Link href="/organize" className="hidden text-white/80 hover:text-white sm:block">
            Sell tickets
          </Link>
          {/* Nothing until we know, so the button doesn't flicker from "Sign in" to the name. */}
          {isHydrated &&
            (isAuthenticated ? (
              <Link
                href="/account"
                className="rounded-full border border-white/30 px-4 py-1.5 hover:bg-white/10"
              >
                {user?.firstName ? `Hi, ${user.firstName}` : 'My account'}
              </Link>
            ) : (
              <Link
                href="/login"
                className={buttonVariants({ size: 'sm', className: 'rounded-full' })}
              >
                Sign in
              </Link>
            ))}
        </nav>
      </div>
    </header>
  );
}
