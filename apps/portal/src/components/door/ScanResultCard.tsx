'use client';

import { CheckCircle2, CircleDollarSign, XCircle } from 'lucide-react';
import type { ScanOutcome } from '@latike/types';
import { Button, cn } from '@latike/ui';
import { RESULT_TITLES, toneOf } from '@/lib/door';

// Darker than the brand success/error colours: white text on them is 5.0:1 (green-700)
// and 6.5:1 (red-700), above WCAG AA, which matters in a dim, crowded doorway.
const STYLE = {
  go: { box: 'bg-[#15803d] text-white', Icon: CheckCircle2 },
  collect: { box: 'bg-warning text-black', Icon: CircleDollarSign },
  stop: { box: 'bg-[#b91c1c] text-white', Icon: XCircle },
} as const;

/**
 * The answer, big enough to read at arm's length in a noisy doorway. Colour
 * is never the only signal: there is always a title and an icon.
 */
export function ScanResultCard({ outcome, onNext }: { outcome: ScanOutcome; onNext: () => void }) {
  const tone = toneOf(outcome);
  const { box, Icon } = STYLE[tone];
  const title = outcome.result === 'UNDONE' ? 'Undone' : RESULT_TITLES[outcome.result];
  const usedAt = outcome.usedAt
    ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(
        new Date(outcome.usedAt),
      )
    : null;

  return (
    <div
      role="status"
      aria-live="assertive"
      className={cn('flex flex-col items-center gap-3 rounded-card p-6 text-center', box)}
    >
      <Icon className="h-16 w-16" aria-hidden />
      <p className="font-display text-3xl font-bold">{title}</p>
      {outcome.ticket && (
        <p className="text-lg font-semibold">
          {outcome.ticket.holderName} · {outcome.ticket.ticketTypeName}
        </p>
      )}
      <p>
        {outcome.message}
        {usedAt && ` (at ${usedAt})`}
      </p>
      {outcome.ticket && <p className="font-mono text-sm opacity-80">{outcome.ticket.code}</p>}
      <Button variant="secondary" size="lg" onClick={onNext} className="mt-2 w-full max-w-xs">
        Next ticket
      </Button>
    </div>
  );
}
