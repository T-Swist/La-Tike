'use client';

import type { ReactNode } from 'react';
import { DashboardLayout } from '@/components/DashboardLayout';
import { canOpenOrganizerItem, ORGANIZER_NAV } from '@/lib/navigation';
import { useAppSelector } from '@/store/hooks';

export default function OrganizerLayout({ children }: { children: ReactNode }) {
  const user = useAppSelector((s) => s.auth.user);
  return (
    <DashboardLayout
      area="/organizer"
      items={ORGANIZER_NAV}
      canOpen={(item) => !!user && canOpenOrganizerItem(item, user.memberships, user.organizerId)}
    >
      {children}
    </DashboardLayout>
  );
}
