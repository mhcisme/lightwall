/**
 * Merging this device's saved signs with the account's copy.
 *
 * Pure functions, no network: sync.ts feeds them, tests exercise them.
 *
 * Rules:
 * - Each sign is kept or deleted by whichever copy changed last
 *   (its updatedAt, or the time it was deleted). On a tie, the account's copy wins.
 * - The order of the list is one value with its own time; the newer order wins.
 *   Signs missing from that order go on top, newest first, like a fresh save.
 * - Deleted signs leave a "tombstone" (id + time) so the deletion reaches other devices.
 */
import { sanitizeBanner } from '../core/store';
import type { Banner } from '../core/types';

/** A row of the `signs` table, as the app reads and writes it. */
export interface SignRow {
  id: string;
  text: string;
  style: unknown;
  updated_at: number;
  deleted_at: number | null;
}

export interface RemoteState {
  rows: SignRow[];
  order: string[];
  orderAt: number;
}

export interface LocalState {
  signs: Banner[];
  /** id → when it was deleted on this device */
  tombs: Record<string, number>;
  /** When this device last changed the order (adding and deleting count). */
  orderAt: number;
}

export interface MergeResult extends LocalState {
  /** Rows the account needs: this device has a newer copy. */
  pushRows: SignRow[];
  /** The order, if this device's is newer. */
  pushOrder: { ids: string[]; at: number } | null;
}

const sameContent = (a: Banner, b: Banner) => a.text === b.text && JSON.stringify(a.style) === JSON.stringify(b.style);

export const toRow = (b: Banner): SignRow => ({ id: b.id, text: b.text, style: b.style, updated_at: b.updatedAt ?? 0, deleted_at: null });
export const tombRow = (id: string, at: number): SignRow => ({ id, text: '', style: {}, updated_at: at, deleted_at: at });

/**
 * @param firstSync this device has not synced with this account before: signs
 *   identical to one already in the account are dropped instead of doubled.
 */
export function merge(local: LocalState, remote: RemoteState, firstSync = false): MergeResult {
  const remoteById = new Map(remote.rows.map((r) => [r.id, r]));
  let mine = local.signs;
  if (firstSync) {
    const theirs = remote.rows.filter((r) => r.deleted_at == null).map((r) => sanitizeBanner(r)!);
    mine = mine.filter((b) => remoteById.has(b.id) || !theirs.some((t) => sameContent(t, b)));
  }
  const mineById = new Map(mine.map((b) => [b.id, b]));

  const live = new Map<string, Banner>();
  const tombs: Record<string, number> = {};
  const pushRows: SignRow[] = [];
  const ids = new Set([...mineById.keys(), ...Object.keys(local.tombs), ...remoteById.keys()]);

  for (const id of ids) {
    const b = mineById.get(id);
    const t = local.tombs[id];
    const r = remoteById.get(id);
    const localAt = t ?? b?.updatedAt ?? 0;
    const hasLocal = t != null || b != null;
    const remoteAt = r ? (r.deleted_at ?? r.updated_at) : -1;

    if (hasLocal && (!r || localAt > remoteAt)) {
      // This device's copy wins.
      if (t != null) {
        // A sign that never reached the account needs no tombstone.
        if (r) {
          tombs[id] = t;
          pushRows.push(tombRow(id, t));
        }
      } else {
        live.set(id, b!);
        pushRows.push(toRow(b!));
      }
    } else if (r) {
      // The account's copy wins.
      if (r.deleted_at != null) continue; // deleted everywhere now; the account remembers it
      const incoming = sanitizeBanner(r);
      if (!incoming) continue;
      const keep: Banner = { ...incoming, updatedAt: r.updated_at };
      live.set(id, b && sameContent(b, keep) && b.updatedAt === r.updated_at ? b : keep);
    }
  }

  // Order: the newer list wins, then fix it up to hold exactly the live signs.
  // An account that has never stored an order (a new account) takes this phone's.
  const useMine = local.orderAt > remote.orderAt || remote.orderAt === 0;
  const base = useMine ? local.signs.map((b) => b.id) : remote.order;
  const seen = new Set<string>();
  const ordered = base.filter((id) => live.has(id) && !seen.has(id) && seen.add(id));
  const missing = [...live.values()]
    .filter((b) => !seen.has(b.id))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .map((b) => b.id);
  const order = [...missing, ...ordered];
  const orderAt = Math.max(local.orderAt, remote.orderAt);
  const changed = order.length !== remote.order.length || order.some((id, i) => id !== remote.order[i]);

  return {
    signs: order.map((id) => live.get(id)!),
    tombs,
    orderAt,
    pushRows,
    pushOrder: changed || orderAt > remote.orderAt ? { ids: order, at: orderAt } : null,
  };
}

/** What changed on this device, for the sync bookkeeping: deletions and order changes. */
export function noteLocalChange(prev: readonly Banner[], next: readonly Banner[], state: Omit<LocalState, 'signs'>, now = Date.now()) {
  const nextIds = new Set(next.map((b) => b.id));
  const tombs = { ...state.tombs };
  for (const b of prev) if (!nextIds.has(b.id)) tombs[b.id] = now;
  for (const id of nextIds) delete tombs[id];
  const sameOrder = prev.length === next.length && prev.every((b, i) => b.id === next[i].id);
  return { tombs, orderAt: sameOrder ? state.orderAt : now };
}
