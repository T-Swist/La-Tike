'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Spinner } from '@latike/ui';
import { dashboardFor } from '@/lib/routing';
import { useAppSelector } from '@/store/hooks';

/**
 * Middleware routes "/" when the access token is fresh. This page handles
 * the rest: an expired token that the app renews first, then routes by role.
 */
export default function HomePage() {
  const { isHydrated, user } = useAppSelector((s) => s.auth);
  const router = useRouter();

  useEffect(() => {
    if (isHydrated) router.replace(dashboardFor(user?.role) ?? '/login');
  }, [isHydrated, user, router]);

  return (
    <div className="flex min-h-screen items-center justify-center">
      <Spinner label="Opening your dashboard" />
    </div>
  );
}
