'use client';

// Replaces the root layout when it fails, so it brings its own <html> and plain styles.
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{ fontFamily: 'system-ui, sans-serif', textAlign: 'center', padding: '6rem 1rem' }}
      >
        <h1>La-Tike didn&apos;t load</h1>
        <p>Something went wrong on our side. Please try again in a moment.</p>
        <button
          type="button"
          onClick={reset}
          style={{ padding: '0.75rem 1.25rem', fontWeight: 600 }}
        >
          Try again
        </button>
      </body>
    </html>
  );
}
