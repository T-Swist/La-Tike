'use client';

import { Check, Copy, MessageCircle } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Badge, Button, Dialog, Textarea } from '@latike/ui';
import type { EventStatus, OrganizerStatus } from '@latike/types';
import { EVENT_STATUS_LABELS, ORGANIZER_STATUS_LABELS, STATUS_TONE } from '@/lib/format';

export function StatusBadge({ status }: { status: EventStatus | OrganizerStatus }) {
  const label =
    (EVENT_STATUS_LABELS as Record<string, string>)[status] ??
    (ORGANIZER_STATUS_LABELS as Record<string, string>)[status];
  return <Badge variant={STATUS_TONE[status]}>{label}</Badge>;
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-2xl font-bold">{title}</h1>
        {description && <p className="mt-1 text-sm text-foreground-secondary">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/**
 * Shows a one-time activation link to pass on (until email delivery exists):
 * copy it, or share it on WhatsApp, which most people in Liberia use.
 */
export function ActivationLinkDialog({
  url,
  name,
  onClose,
}: {
  url: string | null;
  name: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const message = `Hi ${name}, set your La-Tike password with this link (it works once, for 3 days): ${url}`;

  async function copy() {
    if (!url) return;
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopied(true);
  }

  return (
    <Dialog
      open={url !== null}
      onClose={onClose}
      title={`Send ${name} their sign-in link`}
      description="They open it to choose a password, then sign in here. The link works once and expires in 3 days."
    >
      <div className="flex flex-col gap-4">
        <p
          className="break-all rounded-md border border-border bg-surface p-3 font-mono text-sm"
          data-testid="activation-url"
        >
          {url}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button onClick={copy}>
            {copied ? (
              <Check className="h-4 w-4" aria-hidden />
            ) : (
              <Copy className="h-4 w-4" aria-hidden />
            )}
            {copied ? 'Copied' : 'Copy link'}
          </Button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-border px-4 text-sm font-semibold hover:bg-surface"
          >
            <MessageCircle className="h-4 w-4" aria-hidden />
            Share on WhatsApp
          </a>
        </div>
        <p className="text-sm text-foreground-muted">
          Only share it with them: whoever opens it first can set the password.
        </p>
      </div>
    </Dialog>
  );
}

/** Asks for a reason before an action that needs one (reject, suspend, cancel). */
export function ReasonDialog({
  open,
  title,
  description,
  confirmLabel,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  busy?: boolean;
  error?: string;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const tooShort = reason.trim().length < 3;
  return (
    <Dialog open={open} onClose={onClose} title={title} description={description}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!tooShort) onConfirm(reason.trim());
        }}
      >
        <Textarea
          label="Reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          error={error}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Back
          </Button>
          <Button type="submit" variant="danger" disabled={tooShort} loading={busy}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
