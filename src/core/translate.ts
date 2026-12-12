import { PHRASES, type Lang } from '../data/content';

export const LANGS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'ko', label: '한국어' },
  { id: 'ja', label: '日本語' },
];

/** Which language a sign is written in, by its script. */
export function detectLang(text: string): Lang | null {
  if (/[぀-ヿ]/.test(text)) return 'ja'; // kana
  if (/[가-힯ᄀ-ᇿ㄰-㆏]/.test(text)) return 'ko';
  if (/[一-鿿]/.test(text)) return 'ja'; // kanji with no kana: most likely Japanese here
  if (/[A-Za-z]/.test(text)) return 'en';
  return null;
}

const norm = (s: string) => s.normalize('NFC').toUpperCase().replace(/\s+/g, ' ').trim();

/**
 * Translate using the built-in phrasebook only (offline). Symbols around the
 * phrase are kept: "사랑해 ♥" → "I LOVE YOU ♥". Returns null if not a phrase.
 */
export function fromPhrasebook(text: string, to: Lang): string | null {
  const m = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su.exec(text.trim());
  if (!m || !m[2]) return null;
  const core = norm(m[2]);
  const hit = PHRASES.find((p) => (Object.values(p) as string[]).some((v) => norm(v) === core));
  return hit ? m[1] + hit[to] + m[3] : null;
}

/* Remembered machine translations, so switching back and forth is free and works offline. */
const KEY = 'idoled.translations.v1';
type Triple = Record<Lang, string>;
function loadCache(): Record<string, Triple> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}
function remember(t: Triple) {
  const c = loadCache();
  for (const v of Object.values(t)) c[norm(v)] = t;
  const keys = Object.keys(c);
  for (const k of keys.slice(0, Math.max(0, keys.length - 300))) delete c[k];
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* ignore */
  }
}

export type TranslateResult =
  | { ok: true; text: string; source: 'phrasebook' | 'saved' | 'ai' }
  | { ok: false; reason: string };

export async function translate(text: string, to: Lang): Promise<TranslateResult> {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, reason: 'Type a message first' };
  const local = fromPhrasebook(trimmed, to);
  if (local) return { ok: true, text: local, source: 'phrasebook' };
  const saved = loadCache()[norm(trimmed)];
  if (saved) return { ok: true, text: saved[to], source: 'saved' };

  if (!navigator.onLine) return { ok: false, reason: 'No internet. Built-in phrases still translate offline.' };
  let res: Response;
  try {
    res = await fetch(new URL('api/translate', document.baseURI), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: trimmed }),
    });
  } catch {
    return { ok: false, reason: 'Couldn’t reach the translator. Check your connection.' };
  }
  const body = (await res.json().catch(() => null)) as (Triple & { error?: string }) | null;
  if (!res.ok || !body || typeof body[to] !== 'string') {
    return { ok: false, reason: body?.error || 'Translation isn’t available here yet.' };
  }
  const triple = { en: body.en, ko: body.ko, ja: body.ja };
  remember(triple);
  return { ok: true, text: triple[to], source: 'ai' };
}
