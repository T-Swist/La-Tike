'use client';

import { cn } from '@latike/ui';

/** A row of status filters for the admin queues. */
export function StatusTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={t.value === value}
          onClick={() => onChange(t.value)}
          className={cn(
            '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium',
            t.value === value
              ? 'border-primary text-foreground'
              : 'border-transparent text-foreground-secondary',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
