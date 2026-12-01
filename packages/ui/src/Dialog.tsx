'use client';

import { X } from './icons';
import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from './cn';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** "drawer" slides in from the right (forms); "modal" sits in the middle (confirmations). */
  variant?: 'drawer' | 'modal';
  className?: string;
}

/**
 * A native <dialog>: the browser traps focus, closes on Esc and returns focus
 * to the button that opened it. Used for drawers (create/edit forms) and
 * confirmations.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  variant = 'modal',
  className,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close?.();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // A click on the backdrop lands on the dialog element itself.
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-label={title}
      className={cn(
        'bg-card p-0 text-foreground backdrop:bg-black/50',
        variant === 'drawer'
          ? 'm-0 ml-auto h-full max-h-full w-full max-w-lg'
          : 'w-[calc(100%-2rem)] max-w-md rounded-card',
        className,
      )}
    >
      {open && (
        <div className="flex h-full flex-col">
          <header className="flex items-start justify-between gap-4 border-b border-border p-4 sm:p-6">
            <div>
              <h2 className="font-display text-lg font-semibold">{title}</h2>
              {description && (
                <p className="mt-1 text-sm text-foreground-secondary">{description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded p-1 hover:bg-surface"
            >
              <X />
            </button>
          </header>
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</div>
        </div>
      )}
    </dialog>
  );
}
