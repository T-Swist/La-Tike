import Link from 'next/link';

export function Logo({ href = '/' }: { href?: string }) {
  return (
    <Link
      href={href}
      className="flex items-baseline gap-2 font-display text-xl font-bold tracking-tight text-foreground"
    >
      <span>
        La<span className="text-primary-text">-</span>Tike
      </span>
      <span className="text-xs font-medium uppercase tracking-wider text-foreground-muted">
        Organizers
      </span>
    </Link>
  );
}
