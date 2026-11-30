'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { cn } from '@latike/ui';
import { AuthCard } from '@/components/AuthCard';
import { EmailSignIn } from '@/components/EmailSignIn';
import { PhoneSignIn } from '@/components/PhoneSignIn';

type Method = 'phone' | 'email';

export default function LoginPage() {
  const [method, setMethod] = useState<Method>('phone');

  return (
    <AuthCard
      title="Sign in"
      description="New here? Signing in with your phone creates your account."
      footer={
        <>
          Prefer email?{' '}
          <Link href="/register" className="font-semibold text-primary-text hover:underline">
            Create an account with email
          </Link>
        </>
      }
    >
      <div
        role="tablist"
        aria-label="Sign-in method"
        className="mb-6 grid grid-cols-2 rounded-md bg-input p-1"
      >
        {(['phone', 'email'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={method === m}
            onClick={() => setMethod(m)}
            className={cn(
              'h-9 rounded text-sm font-semibold transition-colors',
              method === m ? 'bg-card text-foreground shadow-sm' : 'text-foreground-secondary',
            )}
          >
            {m === 'phone' ? 'Phone' : 'Email'}
          </button>
        ))}
      </div>
      {/* useSearchParams (for ?next=) needs a Suspense boundary in the App Router. */}
      <Suspense>{method === 'phone' ? <PhoneSignIn /> : <EmailSignIn />}</Suspense>
    </AuthCard>
  );
}
