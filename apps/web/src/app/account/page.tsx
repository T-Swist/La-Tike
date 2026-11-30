'use client';

import { Ticket } from 'lucide-react';
import { Button, Card, CardContent, CardHeader, CardTitle, EmptyState } from '@latike/ui';
import { useSignOut } from '@/hooks/useSignOut';
import { useAppSelector } from '@/store/hooks';

export default function AccountPage() {
  const user = useAppSelector((s) => s.auth.user);
  const { signOut, signOutEverywhere, isSigningOut } = useSignOut();
  if (!user) return null;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-2xl font-bold">Hi, {user.firstName}</h1>

      <Card>
        <CardHeader>
          <CardTitle>Your tickets</CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={<Ticket className="h-10 w-10" aria-hidden />}
            title="No tickets yet"
            description="Tickets you book will show here, ready to scan at the door, even without internet."
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 text-sm sm:grid-cols-[8rem_1fr]">
            <dt className="text-foreground-secondary">Name</dt>
            <dd>
              {user.firstName} {user.lastName}
            </dd>
            <dt className="text-foreground-secondary">Phone</dt>
            <dd>{user.phone ?? 'Not added'}</dd>
            <dt className="text-foreground-secondary">Email</dt>
            <dd className="break-all">{user.email ?? 'Not added'}</dd>
          </dl>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Button variant="secondary" onClick={signOut} disabled={isSigningOut}>
          Sign out
        </Button>
        <Button variant="ghost" onClick={signOutEverywhere} disabled={isSigningOut}>
          Sign out on all devices
        </Button>
      </div>
    </div>
  );
}
