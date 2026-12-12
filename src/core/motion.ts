import type { Effect, GroupConfig } from './types';
import { graphemes } from './text';

/**
 * All positions are in "screen heights" (H), so a phone with a bigger or
 * sharper screen moves text at the same visual pace as everyone else.
 */

/** A landscape phone is about 2.1 screen-heights wide. */
export const PHONE_W = 2.1;
/** Blank space between repeats of a scrolling message, in H. */
export const GAP = 1;

export const mod = (a: number, b: number) => ((a % b) + b) % b;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Speed slider (1–10) to screen heights per second. */
export function speedHps(level: number): number {
  return 0.35 * Math.pow(1.3, level - 1);
}

/**
 * Where a scrolling message is, given how far it has travelled.
 * Copies of the text start at base + k * period for every integer k.
 */
export function scrollBase(textW: number, viewW: number, dist: number, dir: 'left' | 'right') {
  const period = Math.max(textW + GAP, viewW);
  const shift = mod(dist, period);
  return { period, base: dir === 'left' ? viewW - shift : shift - textW };
}

/** Width each phone takes up in a wall, including the space beside it. */
export const slotWidth = (cfg: Pick<GroupConfig, 'gap'>) => PHONE_W * (1 + cfg.gap);
export const wallWidth = (cfg: Pick<GroupConfig, 'gap' | 'n'>) => cfg.n * slotWidth(cfg);

/** Left edge of the part of the wall this seat shows (seat 0 = stage's left). */
export function seatWindow(cfg: Pick<GroupConfig, 'gap'>, seat: number, aspect: number): number {
  const s = slotWidth(cfg);
  return seat * s + (s - aspect) / 2;
}

/** Blink and pulse stay under 3 flashes a second (photosensitivity guidance). */
export function effectState(effect: Effect, t: number): { alpha: number; swap: boolean } {
  switch (effect) {
    case 'blink':
      return { alpha: mod(t, 0.9) < 0.6 ? 1 : 0, swap: false };
    case 'pulse':
      return { alpha: 0.35 + 0.65 * (0.5 + 0.5 * Math.cos((t * Math.PI * 2) / 1.6)), swap: false };
    case 'flash':
      return { alpha: 1, swap: mod(t, 1) >= 0.5 };
    default:
      return { alpha: 1, swap: false };
  }
}

/** 0–1 brightness of a seat in wave mode. */
export function waveIntensity(cfg: GroupConfig, seat: number, t: number): number {
  if (cfg.wave === 'beat') {
    const p = 60 / clamp(cfg.bpm, 40, 150);
    return Math.exp((-mod(t, p) / p) * 5);
  }
  const seatsPerSec = 3 * speedHps(cfg.style.speed);
  const span = cfg.n + 4;
  const cycle = span / seatsPerSec;
  const front = (mod(t, cycle) / cycle) * span - 2;
  const d = seat - front;
  return Math.exp(-(d * d) / 1.6);
}

/** Spell + reveal: letters light up one by one, hold, then all go dark. */
export function revealAlpha(n: number, seat: number, t: number): number {
  const step = 0.45;
  const cycle = n * step + 2.5;
  const p = mod(t, cycle);
  const on = clamp((p - seat * step) / 0.2, 0, 1);
  const off = clamp((cycle - p) / 0.4, 0, 1);
  return Math.min(on, off);
}

/** The character a seat holds in spell mode. */
export function spellGlyph(cfg: Pick<GroupConfig, 'text' | 'heart'>, seat: number): string {
  const g = graphemes(cfg.text.trim())[seat] ?? '';
  return g === ' ' && cfg.heart ? '♥' : g;
}

export const spellCount = (text: string) => graphemes(text.trim()).length;
