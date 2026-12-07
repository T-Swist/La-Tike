'use client';

import type { ReactNode } from 'react';
import { DashboardLayout } from '@/components/DashboardLayout';
import { canOpenAdminItem, ADMIN_NAV } from '@/lib/navigation';
import { useAppSelector } from '@/store/hooks';

export default function AdminLayout({ children }: { children: ReactNode }) {
  const user = useAppSelector((s) => s.auth.user);
  return (
    <DashboardLayout
      area="/admin"
      items={ADMIN_NAV}
      canOpen={(item) => !!user && canOpenAdminItem(item, user.memberships)}
    >
      {children}
    </DashboardLayout>
  );
}
