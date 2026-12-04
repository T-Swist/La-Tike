'use client';

import { CloudOff, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button, Input } from '@latike/ui';
import { errorMessage } from '@latike/utils/client';
import type { OfflineDoor, OfflineState } from './useOfflineDoor';

const time = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const waiting = (n: number) => `${count(n, 'scan')} waiting to sync`;

/** Sets the phone up for offline scanning, then says whether it's online and what's waiting. */
export function OfflinePanel({ door, state }: { door: OfflineDoor | null; state: OfflineState }) {
  if (!state.supported || !door) {
    return (
      <p className="text-xs text-foreground-muted">
        Offline mode needs a secure (https) connection.
      </p>
    );
  }
  if (!state.loaded) return null;
  if (!state.deviceName) return <SetUp door={door} problem={state.problem} />;

  if (!state.ready) {
    return (
      <div role="status" className="flex items-center gap-2 text-sm text-foreground-secondary">
        {state.problem ? (
          <>
            <span className="text-error">{state.problem}</span>
            <Button size="sm" variant="ghost" onClick={() => void door.refresh()}>
              Try again
            </Button>
          </>
        ) : (
          "Getting this date's tickets onto this phone…"
        )}
      </div>
    );
  }

  if (!state.connected) {
    return (
      <div
        role="status"
        className="flex items-start gap-2 rounded-md border border-warning bg-warning/15 p-3 text-sm"
      >
        <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <p>
          <span className="font-semibold">No connection.</span> Checking tickets from this
          phone&apos;s list ({count(state.ticketCount, 'ticket')}, updated{' '}
          {time(state.downloadedAt!)}).
          {state.pending > 0 && ` ${waiting(state.pending)}.`}
        </p>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-foreground-secondary"
    >
      <Wifi className="h-4 w-4" aria-hidden />
      <span>
        Works offline: {count(state.ticketCount, 'ticket')} on {state.deviceName}, updated{' '}
        {time(state.downloadedAt!)}
      </span>
      {state.pending > 0 && (
        <>
          <span>· {waiting(state.pending)}</span>
          <Button
            size="sm"
            variant="ghost"
            loading={state.syncing}
            onClick={() => void door.flush()}
          >
            <RefreshCw className="h-4 w-4" aria-hidden /> Sync now
          </Button>
        </>
      )}
      {state.problem && <span className="w-full text-error">{state.problem}</span>}
    </div>
  );
}

function SetUp({ door, problem }: { door: OfflineDoor; problem: string | null }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('Door phone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await door.prepare(name.trim());
    } catch (err) {
      setError(errorMessage(err, "We couldn't set up this phone."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-md border border-border bg-card p-3 text-sm">
      {problem && (
        <p role="alert" className="mb-2 text-error">
          {problem}
        </p>
      )}
      {!open ? (
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-foreground-secondary">
            <CloudOff className="h-4 w-4 shrink-0" aria-hidden />
            Keep checking people in if the connection drops.
          </p>
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
            Set up offline mode
          </Button>
        </div>
      ) : (
        <form className="flex flex-col gap-3" onSubmit={(e) => void submit(e)}>
          <p className="text-foreground-secondary">
            This phone downloads this date&apos;s tickets (names, ticket codes and types). Scans
            made without a connection are sent when it&apos;s back. The owner can turn this phone
            off at any time.
          </p>
          <Input
            label="Name this phone"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            error={error ?? undefined}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Not now
            </Button>
            <Button type="submit" loading={busy} disabled={!name.trim()}>
              Download tickets
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
