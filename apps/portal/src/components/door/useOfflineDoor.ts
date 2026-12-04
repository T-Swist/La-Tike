'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type {
  RegisterDeviceInput,
  RosterEntry,
  ScanInput,
  ScanOutcome,
  SyncInput,
  SyncReceipt,
} from '@latike/types';
import { connectionProblem, errorMessage } from '@latike/utils/client';
import {
  checkLocally,
  doorStorage,
  indexRoster,
  offlineSupported,
  searchLocally,
  sha256Hex,
  type Admitted,
  type DoorDevice,
  type DoorOutcome,
  type QueuedOp,
  type RosterIndex,
} from '@/lib/offline-door';
import { showError } from '@/lib/notify';
import type { AppDispatch } from '@/store';
import { checkinApi, type SearchHit } from '@/store/checkinApi';
import { useAppDispatch, useAppSelector } from '@/store/hooks';

/** While there's a connection: send waiting scans this often. */
const SYNC_EVERY_MS = 15_000;
/** …and download the date's tickets again this often, to see other doors' check-ins. */
const REFRESH_EVERY_MS = 5 * 60_000;
/** The server takes at most this many scans per sync. */
const BATCH = 500;

export interface OfflineState {
  supported: boolean;
  loaded: boolean;
  deviceName: string | null;
  /** This date's tickets are on the phone. */
  ready: boolean;
  ticketCount: number;
  downloadedAt: string | null;
  connected: boolean;
  pending: number;
  syncing: boolean;
  problem: string | null;
}

type FlushResult = 'done' | 'offline' | 'failed';

interface DoorApi {
  register(body: RegisterDeviceInput): Promise<{ id: string; name: string }>;
  roster(arg: { sessionId: string; deviceId: string }): Promise<RosterEntry[]>;
  sync(body: SyncInput): Promise<SyncReceipt[]>;
}

const INITIAL: OfflineState = {
  supported: true,
  loaded: false,
  deviceName: null,
  ready: false,
  ticketCount: 0,
  downloadedAt: null,
  connected: true,
  pending: 0,
  syncing: false,
  problem: null,
};
const UNSUPPORTED: OfflineState = { ...INITIAL, supported: false, loaded: true };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * One door phone's offline state for one date. Kept outside React so the
 * timers and the sync never act on a stale copy; the hook below subscribes.
 */
export class OfflineDoor {
  private state = INITIAL;
  private readonly listeners = new Set<() => void>();
  private device: DoorDevice | null = null;
  private index: RosterIndex | null = null;
  private queue: QueuedOp[] = [];
  private admitted: Admitted = {};
  private flushing: Promise<FlushResult> | null = null;
  private lastDownload = 0;
  /** Bumped by stop(), so a start() still loading after it does nothing. */
  private run = 0;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly orgId: string,
    private readonly sessionId: string,
    private readonly api: DoorApi,
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getSnapshot = () => this.state;

  async start() {
    const run = ++this.run;
    const [device, queue, roster, admitted] = await Promise.all([
      doorStorage.device(this.orgId),
      doorStorage.queue(this.orgId),
      doorStorage.roster(this.orgId),
      doorStorage.admitted(this.orgId),
    ]);
    if (run !== this.run) return;
    this.device = device ?? null;
    this.queue = queue;
    if (roster?.sessionId === this.sessionId) {
      this.index = indexRoster(roster);
      this.admitted = admitted;
    }
    this.emit({ loaded: true, connected: navigator.onLine });
    window.addEventListener('online', this.wentOnline);
    window.addEventListener('offline', this.wentOffline);
    this.timer = setInterval(() => void this.tick(), SYNC_EVERY_MS);
    void this.tick();
  }

  stop() {
    this.run++;
    clearInterval(this.timer);
    window.removeEventListener('online', this.wentOnline);
    window.removeEventListener('offline', this.wentOffline);
  }

  /** Registers this phone and downloads the date's tickets. Throws if registering fails. */
  async prepare(name: string) {
    const installationId = crypto.randomUUID();
    const registered = await this.api.register({ installationId, name });
    this.device = { installationId, deviceId: registered.id, name: registered.name };
    await doorStorage.saveDevice(this.orgId, this.device);
    // Ask the browser not to clear the list when the phone is low on space.
    void navigator.storage?.persist?.().catch(() => undefined);
    this.emit({ problem: null });
    await this.refresh();
  }

  /** Downloads the date's tickets again (also the "Try again" button). */
  async refresh() {
    try {
      await this.download();
    } catch (error) {
      await this.failed(error, "We couldn't download this date's tickets.");
    }
  }

  /** Sends the waiting scans. One sync at a time; callers share it. */
  flush(): Promise<FlushResult> {
    this.flushing ??= this.sendQueue().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  /** The server answered (or didn't): drives the "No connection" banner and the offline path. */
  noteConnection(ok: boolean) {
    if (ok === this.state.connected) return;
    this.emit({ connected: ok });
    if (ok) void this.tick();
  }

  /** Answers a scan from the phone's list and queues it for the server. Null if there's no list. */
  async check(input: ScanInput): Promise<DoorOutcome | null> {
    const index = this.index;
    if (!index) return null;
    const lookup = input.token
      ? { tokenHash: await sha256Hex(input.token) }
      : input.code
        ? { code: input.code }
        : { ticketId: input.ticketId! };
    const scannedAt = new Date().toISOString();
    const { outcome, entry } = checkLocally(index, this.admitted, lookup);
    if (outcome.result === 'ACCEPTED' && entry) await this.admit(entry.ticketId, scannedAt);
    // A QR that isn't on the list can't be checked or sent: the phone can't verify it.
    if (entry || input.code) {
      const target = entry ? { ticketId: entry.ticketId } : { code: input.code! };
      await this.saveQueue([
        ...this.queue,
        {
          opId: crypto.randomUUID(),
          sessionId: this.sessionId,
          method: input.method,
          scannedAt,
          local: outcome.result,
          ...target,
        },
      ]);
    }
    return outcome;
  }

  /** An online scan let someone in: the phone's list learns it too, in case the connection drops next. */
  remember(outcome: ScanOutcome) {
    if (outcome.result === 'ACCEPTED' && outcome.ticket && this.index?.byId.has(outcome.ticket.id))
      void this.admit(outcome.ticket.id, new Date().toISOString());
  }

  search(q: string): SearchHit[] {
    return this.index ? searchLocally(this.index, this.admitted, q) : [];
  }

  // ----------------------------------------------------------- private

  private wentOnline = () => this.noteConnection(true);
  private wentOffline = () => this.noteConnection(false);

  private emit(patch: Partial<OfflineState> = {}) {
    this.state = {
      ...this.state,
      ...patch,
      deviceName: this.device?.name ?? null,
      ready: this.index !== null,
      ticketCount: this.index?.roster.entries.length ?? 0,
      downloadedAt: this.index?.roster.downloadedAt ?? null,
      pending: this.queue.length,
    };
    this.listeners.forEach((l) => l());
  }

  /** Sends waiting scans, then keeps the list fresh. */
  private async tick() {
    if (!this.device || !navigator.onLine) return;
    if ((await this.flush()) !== 'done') return;
    if (!this.index || Date.now() - this.lastDownload > REFRESH_EVERY_MS) await this.refresh();
  }

  private async download() {
    const device = this.device;
    // Scans this phone made for this date go first, or the new list would forget them.
    if (!device || this.queue.some((o) => o.sessionId === this.sessionId)) return;
    const startedAt = new Date().toISOString();
    const entries = await this.api.roster({ sessionId: this.sessionId, deviceId: device.deviceId });
    const roster = { sessionId: this.sessionId, downloadedAt: new Date().toISOString(), entries };
    // Admissions made while the list was downloading aren't in it yet; keep those.
    const admitted = Object.fromEntries(
      Object.entries(this.admitted).filter(([, at]) => at >= startedAt),
    );
    await doorStorage.saveRoster(this.orgId, roster);
    await doorStorage.saveAdmitted(this.orgId, admitted);
    this.index = indexRoster(roster);
    this.admitted = admitted;
    this.lastDownload = Date.now();
    this.emit({ problem: null, connected: true });
  }

  private async sendQueue(): Promise<FlushResult> {
    const device = this.device;
    if (!device || !this.queue.length) return 'done';
    this.emit({ syncing: true });
    try {
      while (this.queue.length) {
        const batch = this.queue.slice(0, BATCH);
        const receipts = await this.api.sync({
          deviceId: device.deviceId,
          operations: batch.map(({ opId, sessionId, ticketId, code, method, scannedAt }) => ({
            opId,
            sessionId,
            method,
            scannedAt,
            ...(ticketId ? { ticketId } : { code }),
          })),
        });
        const byOp = new Map(receipts.map((r) => [r.opId, r]));
        // Let in here while offline, but another door had already let the same ticket in.
        const clashes = batch.filter((o) => {
          const r = byOp.get(o.opId);
          return o.local === 'ACCEPTED' && r && !r.duplicate && r.result === 'ALREADY_USED';
        }).length;
        const sent = new Set(batch.map((o) => o.opId));
        await this.saveQueue(this.queue.filter((o) => !sent.has(o.opId)));
        if (clashes)
          showError(
            `${plural(clashes, 'ticket', 'tickets')} let in while offline had already been used at another door.`,
            'Check-ins synced',
          );
      }
      this.emit({ problem: null, connected: true });
      return 'done';
    } catch (error) {
      return this.failed(error, "We couldn't send this phone's offline check-ins.");
    } finally {
      this.emit({ syncing: false });
    }
  }

  private async failed(error: unknown, fallback: string): Promise<FlushResult> {
    if (connectionProblem(error)) {
      this.noteConnection(false);
      return 'offline';
    }
    const status = (error as { status?: unknown } | null)?.status;
    if (status === 403 || status === 404) {
      // Turned off by the organizer (or no longer registered): nothing here can be used or sent.
      const lost = this.queue.length;
      await doorStorage.forgetOrganizer(this.orgId);
      this.device = null;
      this.index = null;
      this.queue = [];
      this.admitted = {};
      const note = lost
        ? ` ${plural(lost, 'offline scan', 'offline scans')} couldn't be sent.`
        : '';
      this.emit({ problem: errorMessage(error, fallback) + note });
      return 'failed';
    }
    this.emit({ problem: errorMessage(error, fallback) });
    return 'failed';
  }

  private async admit(ticketId: string, at: string) {
    this.admitted = { ...this.admitted, [ticketId]: at };
    await doorStorage.saveAdmitted(this.orgId, this.admitted);
  }

  private async saveQueue(ops: QueuedOp[]) {
    this.queue = ops;
    this.emit();
    await doorStorage.saveQueue(this.orgId, ops);
  }
}

function doorApi(dispatch: AppDispatch): DoorApi {
  const { registerDevice, doorRoster, syncCheckIns } = checkinApi.endpoints;
  return {
    register: (body) => dispatch(registerDevice.initiate(body)).unwrap(),
    roster: (arg) =>
      dispatch(doorRoster.initiate(arg, { subscribe: false, forceRefetch: true })).unwrap(),
    sync: (body) => dispatch(syncCheckIns.initiate(body)).unwrap(),
  };
}

const noSubscription = () => () => undefined;

/** The offline door for this date, or null where the browser can't do it (plain http). */
export function useOfflineDoor(sessionId: string) {
  const orgId = useAppSelector((s) => s.auth.user?.organizerId ?? null);
  const dispatch = useAppDispatch();
  const door = useMemo(
    () =>
      orgId && offlineSupported() ? new OfflineDoor(orgId, sessionId, doorApi(dispatch)) : null,
    [orgId, sessionId, dispatch],
  );
  useEffect(() => {
    if (!door) return;
    void door.start();
    return () => door.stop();
  }, [door]);
  const state = useSyncExternalStore(
    door?.subscribe ?? noSubscription,
    door ? door.getSnapshot : () => UNSUPPORTED,
    () => INITIAL,
  );
  return { door, state };
}
