import type { Banner, BannerStyle, GroupConfig } from './types';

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
  return { id: typeof b.id === 'string' ? b.id : newId(), text: cleanText(b.text), style: sanitizeStyle(b.style) };
}

/* ---- persistence (localStorage now; swap for native storage later) ---- */

const KEY_DRAFT = 'lightwall.draft.v1';
const KEY_SAVED = 'lightwall.saved.v1';

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode or full: the app still works, it just won't remember */
  }
}

export const loadDraft = (): Banner | null => sanitizeBanner(read(KEY_DRAFT));
export const saveDraft = (b: Banner) => write(KEY_DRAFT, b);
export function loadSaved(): Banner[] {
  const v = read(KEY_SAVED);
  return Array.isArray(v) ? v.map(sanitizeBanner).filter((b): b is Banner => !!b) : [];
}
export const storeSaved = (list: Banner[]) => write(KEY_SAVED, list);
export function readFlag(key: string): string | null {
  try {
    return localStorage.getItem('lightwall.' + key);
  } catch {
    return null;
  }
}
export function writeFlag(key: string, v: string) {
  try {
    localStorage.setItem('lightwall.' + key, v);
  } catch {
    /* ignore */
  }
}
