'use client';

import { ArrowLeft, Camera, Keyboard, ScanLine, Search } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ScanInput } from '@latike/types';
import { Badge, Button, cn, EmptyState, Input, Spinner } from '@latike/ui';
import { connectionProblem, errorMessage } from '@latike/utils/client';
import { PageHeader, ReasonDialog } from '@/components/common';
import { CameraScanner } from '@/components/door/CameraScanner';
import { DoorDevices } from '@/components/door/DoorDevices';
import { OfflinePanel } from '@/components/door/OfflinePanel';
import { ScanResultCard } from '@/components/door/ScanResultCard';
import { useOfflineDoor } from '@/components/door/useOfflineDoor';
import { isRepeat, toneOf, vibrateFor } from '@/lib/door';
import type { DoorOutcome } from '@/lib/offline-door';
import { formatDateTime } from '@/lib/format';
import { showError, showSuccess } from '@/lib/notify';
import {
  useDoorSearchQuery,
  useDoorSessionsQuery,
  useDoorStatsQuery,
  useScanMutation,
  useUndoCheckInMutation,
  type DoorSession,
  type SearchHit,
} from '@/store/checkinApi';

type Mode = 'camera' | 'code' | 'search';
const STORAGE_KEY = 'latike:door-session';
/** "Let them in" clears itself so the queue keeps moving; anything else waits for staff. */
const AUTO_NEXT_MS = 2500;

function readSaved(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function ChooseDate({ onChoose }: { onChoose: (s: DoorSession) => void }) {
  const { data, error, isLoading } = useDoorSessionsQuery();
  if (isLoading) return <Spinner label="Loading dates" />;
  if (error) {
    return (
      <p role="alert" className="text-error">
        {errorMessage(error, "We couldn't load your event dates.")}
      </p>
    );
  }
  if (!data?.length) {
    return (
      <div className="rounded-card border border-border bg-card">
        <EmptyState
          icon={<ScanLine className="h-10 w-10" aria-hidden />}
          title="Nothing to check in today"
          description="Dates of published events show up here from 12 hours before they start."
        />
      </div>
    );
  }
  return (
    <ul className="divide-y divide-border rounded-card border border-border bg-card">
      {data.map((s) => (
        <li key={s.id}>
          <button
            type="button"
            onClick={() => onChoose(s)}
            className="flex w-full flex-col p-4 text-left hover:bg-surface"
          >
            <span className="font-semibold">{s.event.title}</span>
            <span className="text-sm text-foreground-muted">
              {formatDateTime(s.startsAt, s.event.timeZone)}
              {s.label && ` · ${s.label}`}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function SearchPanel({
  sessionId,
  onScan,
  offlineSearch,
}: {
  sessionId: string;
  onScan: (input: ScanInput) => void;
  /** Search on the phone's list; set when the phone has one and there's no connection. */
  offlineSearch: ((q: string) => SearchHit[]) | null;
}) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const query = useDoorSearchQuery({ sessionId, q }, { skip: q.length < 2 || !!offlineSearch });
  const offline = !!offlineSearch && q.length >= 2;
  const data = offline ? offlineSearch(q) : query.data;
  const error = offline ? null : query.error;
  const isFetching = !offline && query.isFetching;
  const [undo, undoing] = useUndoCheckInMutation();
  const [undoFor, setUndoFor] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-3">
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(text.trim());
        }}
      >
        <Input
          aria-label="Name, code or phone"
          placeholder="Name, code or phone"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" variant="secondary" aria-label="Search">
          <Search className="h-4 w-4" aria-hidden />
        </Button>
      </form>
      {offline && (
        <p className="text-sm text-foreground-muted">
          No connection: searching this phone&apos;s list (names and codes).
        </p>
      )}
      {isFetching && <Spinner label="Searching" />}
      {error && <p className="text-sm text-error">{errorMessage(error, "We couldn't search.")}</p>}
      {data && data.length === 0 && (
        <p className="text-sm text-foreground-muted">No tickets match.</p>
      )}
      <ul className="divide-y divide-border">
        {data?.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{t.holderName}</p>
              <p className="text-sm text-foreground-muted">
                {t.ticketTypeName} · <span className="font-mono">{t.code}</span>
                {t.paymentState === 'PAY_AT_DOOR' && (
                  <Badge variant="warning" className="ml-2">
                    Pays at door
                  </Badge>
                )}
              </p>
            </div>
            {t.status === 'VALID' && (
              <Button
                size="sm"
                onClick={() => onScan({ sessionId, ticketId: t.id, method: 'SEARCH' })}
              >
                Check in
              </Button>
            )}
            {t.status === 'CHECKED_IN' && !offline && (
              <Button size="sm" variant="ghost" onClick={() => setUndoFor(t.id)}>
                Undo
              </Button>
            )}
            {t.status === 'VOID' && <Badge variant="error">Cancelled</Badge>}
          </li>
        ))}
      </ul>
      <ReasonDialog
        open={undoFor !== null}
        title="Undo this check-in?"
        description="Only if it was a mistake: the ticket can then be used again. This is recorded."
        confirmLabel="Undo check-in"
        busy={undoing.isLoading}
        onClose={() => setUndoFor(null)}
        onConfirm={async (reason) => {
          try {
            await undo({ ticketId: undoFor!, sessionId, reason }).unwrap();
            setUndoFor(null);
            showSuccess('Check-in undone.');
          } catch (err) {
            showError(errorMessage(err, "We couldn't undo it."));
          }
        }}
      />
    </div>
  );
}

function DoorScreen({ session, onBack }: { session: DoorSession; onBack: () => void }) {
  const [mode, setMode] = useState<Mode>('camera');
  const [outcome, setOutcome] = useState<DoorOutcome | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [scan] = useScanMutation();
  const stats = useDoorStatsQuery(session.id, { pollingInterval: 10_000 });
  const { door, state: offline } = useOfflineDoor(session.id);
  const last = useRef<{ token: string; at: number } | null>(null);

  // The counter's polling doubles as the connection check.
  useEffect(() => {
    if (stats.fulfilledTimeStamp) door?.noteConnection(true);
  }, [door, stats.fulfilledTimeStamp]);
  useEffect(() => {
    if (connectionProblem(stats.error)) door?.noteConnection(false);
  }, [door, stats.error]);

  async function online(input: ScanInput) {
    const result = await scan(input).unwrap();
    door?.noteConnection(true);
    door?.remember(result);
    return result;
  }

  /** The server answers if it can; otherwise a phone set up for offline answers from its list. */
  async function answer(input: ScanInput): Promise<DoorOutcome | null> {
    const local = door?.getSnapshot().ready ? door : null;
    try {
      if (!local) return await online(input);
      if (local.getSnapshot().connected) {
        // The server hears about this phone's offline admissions before it answers.
        if (local.getSnapshot().pending > 0 && (await local.flush()) === 'offline')
          return await local.check(input);
        return await online(input);
      }
    } catch (error) {
      if (!local || !connectionProblem(error)) {
        showError(errorMessage(error, "We couldn't check that ticket. Try again."));
        return null;
      }
      local.noteConnection(false);
    }
    return local.check(input);
  }

  async function submit(input: ScanInput) {
    setBusy(true);
    try {
      const result = await answer(input);
      if (!result) return;
      vibrateFor(toneOf(result));
      setOutcome(result);
    } catch {
      showError("We couldn't check that ticket on this phone. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function onDecode(token: string) {
    const now = Date.now();
    if (outcome || busy || isRepeat(last.current, token, now)) return;
    last.current = { token, at: now };
    void submit({ sessionId: session.id, token, method: 'QR' });
  }

  // "Let them in" clears itself; refusals stay until staff tap "Next ticket".
  useEffect(() => {
    if (!outcome || toneOf(outcome) !== 'go') return;
    const timer = setTimeout(() => setOutcome(null), AUTO_NEXT_MS);
    return () => clearTimeout(timer);
  }, [outcome]);

  const modes: Array<{ id: Mode; label: string; Icon: typeof Camera }> = [
    { id: 'camera', label: 'Scan', Icon: Camera },
    { id: 'code', label: 'Type code', Icon: Keyboard },
    { id: 'search', label: 'Search', Icon: Search },
  ];

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 self-start text-sm text-foreground-secondary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> Change date
      </button>
      <header>
        <h1 className="font-display text-xl font-bold">{session.event.title}</h1>
        <p className="text-sm text-foreground-muted">
          {formatDateTime(session.startsAt, session.event.timeZone)}
        </p>
        {stats.data && (
          <p className="mt-2 text-lg" aria-live="polite">
            <span className="font-display text-2xl font-bold">{stats.data.checkedIn}</span>
            <span className="text-foreground-secondary"> of {stats.data.issued} checked in</span>
          </p>
        )}
      </header>
      <OfflinePanel door={door} state={offline} />

      {outcome && <ScanResultCard outcome={outcome} onNext={() => setOutcome(null)} />}
      {!outcome && (
        <>
          <div
            role="tablist"
            aria-label="How to check in"
            className="grid grid-cols-3 rounded-md bg-input p-1"
          >
            {modes.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={mode === id}
                onClick={() => setMode(id)}
                className={cn(
                  'flex h-10 items-center justify-center gap-1 rounded text-sm font-semibold',
                  mode === id ? 'bg-card shadow-sm' : 'text-foreground-secondary',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden /> {label}
              </button>
            ))}
          </div>
          {mode === 'code' && (
            <form
              className="flex flex-col gap-3"
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                if (code.trim())
                  void submit({ sessionId: session.id, code: code.trim(), method: 'CODE' }).then(
                    () => setCode(''),
                  );
              }}
            >
              <Input
                label="Ticket code"
                placeholder="7KQ4-M2XP9"
                autoCapitalize="characters"
                autoComplete="off"
                className="font-mono text-lg tracking-wider"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <Button type="submit" size="lg" loading={busy}>
                Check in
              </Button>
            </form>
          )}
          {mode === 'search' && (
            <SearchPanel
              sessionId={session.id}
              onScan={(input) => void submit(input)}
              offlineSearch={
                door && offline.ready && !offline.connected ? (q) => door.search(q) : null
              }
            />
          )}
        </>
      )}
      {/* The camera stays on (hidden, paused) under a result, so the next scan starts instantly. */}
      {mode === 'camera' && (
        <div className={outcome ? 'hidden' : undefined}>
          <CameraScanner onDecode={onDecode} paused={busy || outcome !== null} />
        </div>
      )}
    </div>
  );
}

export default function CheckInPage() {
  const sessions = useDoorSessionsQuery();
  const [session, setSession] = useState<DoorSession | null>(null);

  // Reopen the date chosen last time on this device, if it's still on the list.
  useEffect(() => {
    if (session || !sessions.data) return;
    const saved = readSaved();
    const found = sessions.data.find((s) => s.id === saved);
    if (found) setSession(found);
  }, [sessions.data, session]);

  function choose(s: DoorSession | null) {
    setSession(s);
    try {
      if (s) localStorage.setItem(STORAGE_KEY, s.id);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Remembering the date is a convenience only.
    }
  }

  if (session) return <DoorScreen session={session} onBack={() => choose(null)} />;
  return (
    <>
      <PageHeader title="Check-in" description="Choose the date you're checking people in for." />
      <ChooseDate onChoose={choose} />
      <DoorDevices />
    </>
  );
}
