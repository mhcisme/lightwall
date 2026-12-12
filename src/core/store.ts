import type { Banner, BannerStyle, GroupConfig } from './types';
import { readJSON, writeJSON } from './storage';

export const DEFAULT_STYLE: BannerStyle = {
  fg: '#ff3d8b',
  bg: '#000000',
  font: 'sans',
  size: 0.78,
  motion: 'scroll',
  dir: 'left',
  speed: 5,
  glow: 0, // glow is opt-in
  led: false,
  ledRows: 24,
  effect: 'none',
  orient: 'landscape',
};

export const DEFAULT_GROUP: Omit<GroupConfig, 'text' | 'style'> = {
  mode: 'spell',
  n: 6,
  gap: 0,
  heart: false,
  reveal: false,
  wave: 'ripple',
  bpm: 120,
};

const HEX = /^#[0-9a-fA-F]{6}$/;
type Rec = Record<string, unknown>;

const oneOf = <T extends string>(v: unknown, opts: readonly T[], d: T): T =>
  (opts as readonly unknown[]).includes(v) ? (v as T) : d;
const num = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
const color = (v: unknown, d: string) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : d);

/** Accept anything (old saves, a hand-edited link) and return a valid style. */
export function sanitizeStyle(o: unknown): BannerStyle {
  const s = (o && typeof o === 'object' ? o : {}) as Rec;
  const d = DEFAULT_STYLE;
  return {
    fg: color(s.fg, d.fg),
    bg: color(s.bg, d.bg),
    font: oneOf(s.font, ['sans', 'rounded', 'serif', 'mono'] as const, d.font),
    size: num(s.size, 0.3, 0.95, d.size),
    motion: oneOf(s.motion, ['scroll', 'static'] as const, d.motion),
    dir: oneOf(s.dir, ['left', 'right'] as const, d.dir),
    speed: Math.round(num(s.speed, 1, 10, d.speed)),
    glow: num(s.glow, 0, 1, d.glow),
    led: typeof s.led === 'boolean' ? s.led : d.led,
    ledRows: Math.round(num(s.ledRows, 12, 40, d.ledRows)),
    effect: oneOf(s.effect, ['none', 'blink', 'pulse', 'rainbow', 'flash'] as const, d.effect),
    orient: oneOf(s.orient, ['landscape', 'portrait'] as const, d.orient),
  };
}

export const MAX_TEXT = 120;
export const cleanText = (v: unknown) => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : '');

export function sanitizeGroup(o: unknown): GroupConfig {
  const g = (o && typeof o === 'object' ? o : {}) as Rec;
  const d = DEFAULT_GROUP;
  return {
    mode: oneOf(g.mode, ['wall', 'spell', 'wave'] as const, d.mode),
    text: cleanText(g.text),
    n: Math.round(num(g.n, 1, 60, d.n)),
    style: sanitizeStyle(g.style),
    gap: num(g.gap, 0, 3, d.gap),
    heart: typeof g.heart === 'boolean' ? g.heart : d.heart,
    reveal: typeof g.reveal === 'boolean' ? g.reveal : d.reveal,
    wave: oneOf(g.wave, ['ripple', 'beat'] as const, d.wave),
    bpm: Math.round(num(g.bpm, 40, 150, d.bpm)),
  };
}

export const newId = () => Math.random().toString(36).slice(2, 10);

export function sanitizeBanner(o: unknown): Banner | null {
  if (!o || typeof o !== 'object') return null;
  const b = o as Rec;
  const out: Banner = { id: typeof b.id === 'string' ? b.id : newId(), text: cleanText(b.text), style: sanitizeStyle(b.style) };
  // Signs saved before syncing existed have no time; they count as older than any other copy.
  if (typeof b.updatedAt === 'number' && Number.isFinite(b.updatedAt) && b.updatedAt > 0) out.updatedAt = b.updatedAt;
  return out;
}

const sameSign = (a: Banner, b: Banner) => a.text === b.text && JSON.stringify(a.style) === JSON.stringify(b.style);

/**
 * Stamp the saved signs that changed between two versions of the list: new
 * signs, edited signs and signs that moved. Unchanged signs keep their time,
 * so syncing only sends what really changed.
 */
export function stampChanges(prev: readonly Banner[], next: readonly Banner[], now = Date.now()): Banner[] {
  const before = new Map(prev.map((b) => [b.id, b]));
  // A sign "moved" when the sign before it changed, looking only at signs in
  // both lists. Adding or deleting a sign elsewhere doesn't count as moving.
  const both = (list: readonly Banner[]) => list.filter((b) => before.has(b.id) && next.some((n) => n.id === b.id));
  const predecessors = (list: readonly Banner[]) => new Map(both(list).map((b, i, a) => [b.id, i ? a[i - 1].id : '']));
  const was = predecessors(prev);
  const is = predecessors(next);
  return next.map((b) => {
    const old = before.get(b.id);
    const changed = !old || was.get(b.id) !== is.get(b.id) || !sameSign(old, b);
    return changed ? { ...b, updatedAt: now } : b;
  });
}

/* ---- persistence: see storage.ts ---- */

const KEY_DRAFT = 'idoled.draft.v1';
const KEY_SAVED = 'idoled.saved.v1';

export const loadDraft = async (): Promise<Banner | null> => sanitizeBanner(await readJSON(KEY_DRAFT));
export const saveDraft = (b: Banner) => writeJSON(KEY_DRAFT, b);
export async function loadSaved(): Promise<Banner[]> {
  const v = await readJSON(KEY_SAVED);
  return Array.isArray(v) ? v.map(sanitizeBanner).filter((b): b is Banner => !!b) : [];
}
export const storeSaved = (list: Banner[]) => writeJSON(KEY_SAVED, list);

/*
 * Small per-device settings (install tip dismissed, display flipped) stay
 * synchronous in localStorage: they are read while drawing, and losing them
 * costs nothing.
 */
export function readFlag(key: string): string | null {
  try {
    return localStorage.getItem('idoled.' + key);
  } catch {
    return null;
  }
}
export function writeFlag(key: string, v: string) {
  try {
    localStorage.setItem('idoled.' + key, v);
  } catch {
    /* ignore */
  }
}
