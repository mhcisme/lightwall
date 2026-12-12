import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_STYLE, loadDraft, loadSaved, saveDraft, stampChanges, storeSaved } from '../src/core/store';
import { memoryKV, useStorage, type KV } from '../src/core/storage';
import type { Banner } from '../src/core/types';

const sign = (id: string, text = id, updatedAt?: number): Banner => ({ id, text, style: { ...DEFAULT_STYLE }, ...(updatedAt ? { updatedAt } : {}) });
const times = (list: Banner[]) => Object.fromEntries(list.map((b) => [b.id, b.updatedAt ?? 0]));

describe('device storage', () => {
  let kv: ReturnType<typeof memoryKV>;
  beforeEach(() => {
    kv = memoryKV();
    useStorage(kv);
  });

  it('loads signs saved before timestamps existed, under the same keys', async () => {
    kv.data.set('idoled.saved.v1', JSON.stringify([{ id: 'a', text: '사랑해', style: { fg: '#00ff00' } }, 'junk', null]));
    const list = await loadSaved();
    expect(list).toHaveLength(1);
    expect(list[0]).toEqual({ id: 'a', text: '사랑해', style: { ...DEFAULT_STYLE, fg: '#00ff00' } });
  });

  it('round-trips the draft and saved signs', async () => {
    saveDraft(sign('d', 'hi'));
    storeSaved([sign('a', 'one', 5), sign('b', 'two', 7)]);
    expect(await loadDraft()).toEqual(sign('d', 'hi'));
    expect(times(await loadSaved())).toEqual({ a: 5, b: 7 });
  });

  it('keeps the newest write when writes overlap', async () => {
    const slow: KV = {
      ...kv,
      set: (k, v) => new Promise((r) => setTimeout(() => r(kv.set(k, v)), v.includes('first') ? 20 : 0)),
    };
    useStorage(slow);
    storeSaved([sign('a', 'first')]);
    storeSaved([sign('a', 'second')]);
    expect((await loadSaved())[0].text).toBe('second');
  });

  it('still works when storage fails', async () => {
    const broken: KV = {
      get: () => Promise.reject(new Error('nope')),
      set: () => Promise.reject(new Error('full')),
      remove: () => Promise.reject(new Error('nope')),
    };
    useStorage(broken);
    await expect(storeSaved([sign('a')])).resolves.toBeUndefined();
    expect(await loadSaved()).toEqual([]);
    expect(await loadDraft()).toBeNull();
  });
});

describe('stampChanges', () => {
  const prev = [sign('a', 'a', 1), sign('b', 'b', 1), sign('c', 'c', 1), sign('d', 'd', 1)];

  it('stamps only a sign added at the top', () => {
    expect(times(stampChanges(prev, [sign('n'), ...prev], 9))).toEqual({ n: 9, a: 1, b: 1, c: 1, d: 1 });
  });

  it('stamps nothing when a sign is deleted', () => {
    expect(times(stampChanges(prev, [prev[0], prev[2], prev[3]], 9))).toEqual({ a: 1, c: 1, d: 1 });
  });

  it('stamps the signs whose order changed when one moves up', () => {
    const t = times(stampChanges(prev, [prev[0], prev[2], prev[1], prev[3]], 9));
    expect(t.a).toBe(1);
    expect(t.c).toBe(9);
    expect(t.b).toBe(9);
  });

  it('stamps an edited sign', () => {
    const edited = { ...prev[1], style: { ...prev[1].style, glow: 0.5 } };
    expect(times(stampChanges(prev, [prev[0], edited, prev[2], prev[3]], 9))).toEqual({ a: 1, b: 9, c: 1, d: 1 });
  });
});
