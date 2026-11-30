'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Spinner } from '@latike/ui';
import { SiteHeader } from '@/components/SiteHeader';
import { useAppSelector } from '@/store/hooks';

/** Middleware already sent visitors without cookies to sign-in; this catches sessions that ended. */
export default function AccountLayout({ children }: { children: ReactNode }) {
  const { isHydrated, isAuthenticated } = useAppSelector((s) => s.auth);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (isHydrated && !isAuthenticated)
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [isHydrated, isAuthenticated, pathname, router]);

  return (
    <>
      <SiteHeader />
      {isHydrated && isAuthenticated ? (
        <main className="mx-auto max-w-3xl px-4 py-8">{children}</main>
      ) : (
        <div className="flex justify-center py-24">
          <Spinner label="Loading your account" />
        </div>
      )}
    </>
  );
}
