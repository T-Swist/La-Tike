import Link from 'next/link';
import { buttonVariants } from '@latike/ui';

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-24 text-center">
      <h1 className="font-display text-2xl font-bold">We couldn&apos;t find that page</h1>
      <p className="text-foreground-secondary">The link may be old or mistyped.</p>
      <Link href="/" className={buttonVariants()}>
        Go to your dashboard
      </Link>
    </main>
  );
}
