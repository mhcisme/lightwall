/**
 * Keeps this device's saved signs and the account's copy the same.
 *
 * A sync is: download everything (a few KB), merge (merge.ts), save the result
 * on the phone, upload whatever the account is missing. Anything that fails is
 * simply picked up by the next sync, which runs when the app comes back into
 * view, when the connection returns, and shortly after every change.
 */
import { readJSON, writeJSON } from '../core/storage';
import type { Banner } from '../core/types';
import { merge, noteLocalChange, type RemoteState, type SignRow } from './merge';

export interface Remote {
  userId: string;
  pull(): Promise<RemoteState>;
  push(rows: SignRow[], order: { ids: string[]; at: number } | null): Promise<void>;
}

export type SyncStatus =
  | { state: 'off' }
  | { state: 'syncing'; at?: number }
  | { state: 'ok'; at: number }
  | { state: 'offline'; at?: number }
  | { state: 'error'; at?: number; message: string };

interface Meta {
  /** The account this device last synced with. */
  user: string | null;
  tombs: Record<string, number>;
  orderAt: number;
  syncedAt?: number;
}

const KEY_META = 'idoled.sync.v1';

function cleanMeta(v: unknown): Meta {
  const m = (v && typeof v === 'object' ? v : {}) as Partial<Meta>;
  const tombs: Record<string, number> = {};
  if (m.tombs && typeof m.tombs === 'object')
    for (const [k, t] of Object.entries(m.tombs)) if (typeof t === 'number' && Number.isFinite(t)) tombs[k] = t;
  return {
    user: typeof m.user === 'string' ? m.user : null,
    tombs,
    orderAt: typeof m.orderAt === 'number' && Number.isFinite(m.orderAt) ? m.orderAt : 0,
    syncedAt: typeof m.syncedAt === 'number' ? m.syncedAt : undefined,
  };
}

const sameList = (a: readonly Banner[], b: readonly Banner[]) =>
  a.length === b.length && a.every((x, i) => x.id === b[i].id && x.updatedAt === b[i].updatedAt);

export interface SyncOptions {
  getSigns(): Banner[];
  /** Replace the saved signs with the merged list (store them; don't record it as a local change). */
  setSigns(list: Banner[]): void;
  onStatus(s: SyncStatus): void;
  now?: () => number;
  /** Wait after a change before syncing, so a burst of edits goes up together. */
  debounceMs?: number;
  isOnline?: () => boolean;
  /** Where the bookkeeping is kept (tests run two "devices" side by side). */
  metaKey?: string;
}

export class Sync {
  private meta: Meta = cleanMeta(null);
  private loaded: Promise<void>;
  private remote: Remote | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  status: SyncStatus = { state: 'off' };

  constructor(private o: SyncOptions) {
    this.loaded = readJSON(this.o.metaKey ?? KEY_META).then((v) => {
      this.meta = cleanMeta(v);
    });
  }

  private now() {
    return (this.o.now ?? Date.now)();
  }

  private setStatus(s: SyncStatus) {
    this.status = s;
    this.o.onStatus(s);
  }

  private save() {
    return writeJSON(this.o.metaKey ?? KEY_META, this.meta);
  }

  /** Record a change made on this device (deletions and order), then sync soon. */
  async noteChange(prev: readonly Banner[], next: readonly Banner[]) {
    await this.loaded;
    Object.assign(this.meta, noteLocalChange(prev, next, this.meta, this.now()));
    this.save();
    this.schedule();
  }

  schedule(ms = this.o.debounceMs ?? 1500) {
    if (!this.remote) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), ms);
  }

  /** Signed in (a Remote) or signed out (null). */
  connect(remote: Remote | null) {
    this.remote = remote;
    clearTimeout(this.timer);
    this.setStatus(remote ? { state: 'syncing', at: this.meta.syncedAt } : { state: 'off' });
  }

  /** Sync now. Calls while a sync is running queue exactly one more. */
  run(): Promise<void> {
    if (!this.remote) return Promise.resolve();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.once().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        void this.run();
      }
    });
    return this.running;
  }

  private async once() {
    const remote = this.remote!;
    await this.loaded;
    clearTimeout(this.timer);
    this.setStatus({ state: 'syncing', at: this.meta.syncedAt });
    try {
      const state = await remote.pull();
      if (this.remote !== remote) return; // signed out meanwhile

      // Merge against the signs as they are *now*, so edits made during the download aren't lost.
      const before = this.o.getSigns();
      const res = merge({ signs: before, tombs: this.meta.tombs, orderAt: this.meta.orderAt }, state, this.meta.user !== remote.userId);
      this.meta = { ...this.meta, user: remote.userId, tombs: res.tombs, orderAt: res.orderAt };
      if (!sameList(before, res.signs)) this.o.setSigns(res.signs);
      await this.save();

      if (res.pushRows.length || res.pushOrder) await remote.push(res.pushRows, res.pushOrder);
      if (this.remote !== remote) return;
      this.meta.syncedAt = this.now();
      await this.save();
      this.setStatus({ state: 'ok', at: this.meta.syncedAt });
    } catch (e) {
      if (this.remote !== remote) return;
      const offline = !(this.o.isOnline ?? (() => navigator.onLine))();
      this.setStatus(
        offline
          ? { state: 'offline', at: this.meta.syncedAt }
          : { state: 'error', at: this.meta.syncedAt, message: e instanceof Error ? e.message : String(e) },
      );
    }
  }
}
