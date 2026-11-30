'use client';

import Link from 'next/link';
import { Button, buttonVariants } from '@latike/ui';

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-24 text-center">
      <h1 className="font-display text-2xl font-bold">This page didn&apos;t load</h1>
      <p className="text-foreground-secondary">
        Something went wrong while showing this page. Try again, or go back to your dashboard.
      </p>
      <div className="flex gap-3">
        <Button onClick={reset}>Try again</Button>
        <Link href="/" className={buttonVariants({ variant: 'secondary' })}>
          Dashboard
        </Link>
      </div>
    </main>
  );
}
