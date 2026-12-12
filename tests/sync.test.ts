import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_STYLE, stampChanges } from '../src/core/store';
import { memoryKV, useStorage } from '../src/core/storage';
import type { Banner } from '../src/core/types';
import { merge, type RemoteState, type SignRow } from '../src/account/merge';
import { Sync, type Remote, type SyncStatus } from '../src/account/sync';

const sign = (id: string, text = id, updatedAt?: number): Banner => ({ id, text, style: { ...DEFAULT_STYLE }, ...(updatedAt ? { updatedAt } : {}) });
const texts = (list: Banner[]) => list.map((b) => b.text);
const empty: RemoteState = { rows: [], order: [], orderAt: 0 };

/** Behaves like the signs + profiles tables for one user. */
class FakeServer {
  rows = new Map<string, SignRow>();
  order: string[] = [];
  orderAt = 0;
  down = false;
  pulls = 0;
  remote(userId = 'u1'): Remote {
    return {
      userId,
      pull: async () => {
        if (this.down) throw new TypeError('Failed to fetch');
        this.pulls++;
        return { rows: [...this.rows.values()].map((r) => ({ ...r })), order: [...this.order], orderAt: this.orderAt };
      },
      push: async (rows, order) => {
        if (this.down) throw new TypeError('Failed to fetch');
        for (const r of rows) this.rows.set(r.id, { ...r });
        if (order) [this.order, this.orderAt] = [order.ids, order.at];
      },
    };
  }
}

/** One phone: its saved list wired the way main.ts wires it. */
class Phone {
  saved: Banner[] = [];
  statuses: SyncStatus[] = [];
  sync: Sync;
  clock: () => number;
  constructor(name: string, clock: () => number, online = () => true) {
    this.clock = clock;
    this.sync = new Sync({
      getSigns: () => this.saved,
      setSigns: (l) => (this.saved = l),
      onStatus: (s) => this.statuses.push(s),
      now: clock,
      debounceMs: 60_000, // tests call run() themselves
      isOnline: online,
      metaKey: 'meta.' + name,
    });
  }
  set(next: Banner[]) {
    const prev = this.saved;
    this.saved = stampChanges(prev, next, this.clock());
    return this.sync.noteChange(prev, this.saved);
  }
  get status() {
    return this.statuses.at(-1)?.state;
  }
}

describe('merge', () => {
  it('first sign-in uploads this phone’s signs, including ones saved before accounts existed', () => {
    const r = merge({ signs: [sign('a', 'OLD'), sign('b', 'B', 5)], tombs: {}, orderAt: 0 }, empty, true);
    expect(texts(r.signs)).toEqual(['OLD', 'B']);
    expect(r.pushRows.map((x) => x.id).sort()).toEqual(['a', 'b']);
    expect(r.pushOrder?.ids).toEqual(['a', 'b']);
  });

  it('first sign-in does not double a sign the account already has', () => {
    const remote: RemoteState = { rows: [{ id: 'x', text: '사랑해', style: { ...DEFAULT_STYLE }, updated_at: 3, deleted_at: null }], order: ['x'], orderAt: 3 };
    const r = merge({ signs: [sign('a', '사랑해', 9), sign('b', 'NEW', 9)], tombs: {}, orderAt: 9 }, remote, true);
    expect(texts(r.signs).sort()).toEqual(['NEW', '사랑해']);
    expect(r.pushRows.map((x) => x.id)).toEqual(['b']);
  });

  it('the newer edit wins either way', () => {
    const remote: RemoteState = { rows: [{ id: 'a', text: 'SERVER', style: {}, updated_at: 5, deleted_at: null }], order: ['a'], orderAt: 1 };
    expect(texts(merge({ signs: [sign('a', 'PHONE', 4)], tombs: {}, orderAt: 1 }, remote).signs)).toEqual(['SERVER']);
    const newer = merge({ signs: [sign('a', 'PHONE', 6)], tombs: {}, orderAt: 1 }, remote);
    expect(texts(newer.signs)).toEqual(['PHONE']);
    expect(newer.pushRows).toHaveLength(1);
  });

  it('cleans what comes from the server like any other saved sign', () => {
    const remote: RemoteState = {
      rows: [{ id: 'a', text: 'x'.repeat(500), style: { fg: 'javascript:alert(1)', size: 99 }, updated_at: 5, deleted_at: null }],
      order: ['a', 'a', 'ghost'],
      orderAt: 5,
    };
    const [b] = merge({ signs: [], tombs: {}, orderAt: 0 }, remote).signs;
    expect(b.text).toHaveLength(120);
    expect(b.style.fg).toBe(DEFAULT_STYLE.fg);
    expect(b.style.size).toBe(0.95);
  });

  it('forgets a deletion of a sign the account never had', () => {
    const r = merge({ signs: [], tombs: { gone: 5 }, orderAt: 5 }, empty);
    expect(r.tombs).toEqual({});
    expect(r.pushRows).toEqual([]);
  });
});

describe('two phones, one account', () => {
  let t: number;
  const clock = () => t;
  let server: FakeServer;
  let a: Phone, b: Phone;

  beforeEach(() => {
    useStorage(memoryKV());
    t = 1000;
    server = new FakeServer();
    a = new Phone('a', clock);
    b = new Phone('b', clock);
    a.sync.connect(server.remote());
    b.sync.connect(server.remote());
  });

  it('a sign saved on one phone appears on the other', async () => {
    await a.set([sign('s1', '사랑해')]);
    await a.sync.run();
    await b.sync.run();
    expect(texts(b.saved)).toEqual(['사랑해']);
    expect(a.status).toBe('ok');
  });

  it('deletions and reordering reach the other phone; the tombstone clears', async () => {
    await a.set([sign('x', 'X'), sign('y', 'Y'), sign('z', 'Z')]);
    await a.sync.run();
    await b.sync.run();
    t = 2000;
    await b.set([b.saved[2], b.saved[0]]); // delete Y, move Z to the top
    await b.sync.run();
    await a.sync.run();
    expect(texts(a.saved)).toEqual(['Z', 'X']);
    expect(server.rows.get('y')).toMatchObject({ deleted_at: 2000, text: '' });
    await b.sync.run();
    expect(b['sync']['meta'].tombs).toEqual({});
  });

  it('signs added on both phones at once all survive, and both phones agree on the order', async () => {
    await a.set([sign('x', 'X')]);
    await a.sync.run();
    await b.sync.run();
    t = 2000;
    await a.set([sign('fromA', 'A'), ...a.saved]);
    t = 3000;
    await b.set([sign('fromB', 'B'), ...b.saved]);
    await a.sync.run();
    await b.sync.run();
    await a.sync.run();
    expect([...texts(a.saved)].sort()).toEqual(['A', 'B', 'X']);
    expect(texts(a.saved).at(-1)).toBe('X');
    expect(texts(b.saved)).toEqual(texts(a.saved));
  });

  it('keeps working offline and catches up when the connection returns', async () => {
    server.down = true;
    const off = new Phone('off', clock, () => false);
    off.sync.connect(server.remote());
    await off.set([sign('s', 'SAVED AT THE VENUE')]);
    await off.sync.run();
    expect(off.status).toBe('offline');
    expect(texts(off.saved)).toEqual(['SAVED AT THE VENUE']);
    server.down = false;
    await off.sync.run();
    expect(off.status).toBe('ok');
    expect([...server.rows.values()].map((r) => r.text)).toEqual(['SAVED AT THE VENUE']);
  });

  it('a sign saved while a sync is downloading is not lost', async () => {
    const slow = server.remote();
    const pull = slow.pull;
    slow.pull = async () => {
      const s = await pull();
      await a.set([sign('late', 'SAVED MID-SYNC'), ...a.saved]);
      return s;
    };
    a.sync.connect(slow);
    await a.sync.run();
    expect(texts(a.saved)).toEqual(['SAVED MID-SYNC']);
    await a.sync.run();
    expect(server.rows.has('late')).toBe(true);
  });

  it('runs one sync at a time and queues one more', async () => {
    await Promise.all([a.sync.run(), a.sync.run(), a.sync.run()]);
    await new Promise((r) => setTimeout(r, 0));
    expect(server.pulls).toBe(2);
  });

  it('after signing out, nothing is sent and the signs stay on the phone', async () => {
    await a.set([sign('s', 'MINE')]);
    a.sync.connect(null);
    await a.sync.run();
    expect(server.pulls).toBe(0);
    expect(texts(a.saved)).toEqual(['MINE']);
    expect(a.status).toBe('off');
  });
});
