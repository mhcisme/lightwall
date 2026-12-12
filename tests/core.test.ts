import { describe, expect, it } from 'vitest';
import { cellLayout, graphemes } from '../src/core/text';
import {
  PHONE_W, scrollBase, seatWindow, slotWidth, wallWidth, spellGlyph, spellCount, revealAlpha, waveIntensity, effectState,
} from '../src/core/motion';
import { encodeGroup, decodeGroup, groupCodeFromHash } from '../src/core/sync';
import { DEFAULT_GROUP, DEFAULT_STYLE, sanitizeStyle } from '../src/core/store';
import type { GroupConfig } from '../src/core/types';

const cfg = (over: Partial<GroupConfig> = {}): GroupConfig => ({
  ...DEFAULT_GROUP, text: '사랑해 ARMY ♥', style: { ...DEFAULT_STYLE }, ...over,
});

describe('text', () => {
  it('keeps Hangul syllables and emoji whole', () => {
    expect(graphemes('사랑해')).toEqual(['사', '랑', '해']);
    expect(graphemes('👍🏽♥')).toEqual(['👍🏽', '♥']);
  });
  it('lays out cells without any font, so every phone agrees', () => {
    const a = cellLayout('LOOK HERE 사랑해 ♥');
    const b = cellLayout('LOOK HERE 사랑해 ♥');
    expect(a).toEqual(b);
    expect(a.ws[a.gs.indexOf('사')]).toBe(1);
    expect(a.ws[a.gs.indexOf('♥')]).toBe(1);
    expect(a.width).toBeGreaterThan(0);
  });
});

describe('wall', () => {
  it('gives each phone the slice right next to its neighbour', () => {
    const c = cfg({ mode: 'wall', n: 5, gap: 0 });
    for (let s = 0; s < 4; s++) expect(seatWindow(c, s + 1, PHONE_W) - seatWindow(c, s, PHONE_W)).toBeCloseTo(PHONE_W);
    expect(wallWidth(c)).toBeCloseTo(5 * PHONE_W);
  });
  it('accounts for the space between people', () => {
    const c = cfg({ mode: 'wall', n: 3, gap: 2 });
    expect(slotWidth(c)).toBeCloseTo(PHONE_W * 3);
    expect(seatWindow(c, 1, PHONE_W) - (seatWindow(c, 0, PHONE_W) + PHONE_W)).toBeCloseTo(PHONE_W * 2);
  });
  it('wider phones show a little extra on both sides, centred on their slot', () => {
    const c = cfg({ gap: 0 });
    expect(seatWindow(c, 2, PHONE_W + 0.2)).toBeCloseTo(2 * PHONE_W - 0.1);
  });
  it('scrolls continuously and repeats with a period', () => {
    const a = scrollBase(10, 6, 3, 'left');
    expect(a.period).toBe(11);
    expect(a.base).toBe(3);
    expect(scrollBase(10, 6, 3 + a.period, 'left').base).toBeCloseTo(a.base);
    const r = scrollBase(10, 6, 0, 'right');
    expect(r.base).toBe(-10); // starts just off the left edge
  });
});

describe('spell', () => {
  it('maps one character to each seat and hearts for spaces', () => {
    const c = cfg({ text: 'I ♥ U', heart: false });
    expect(spellCount(c.text)).toBe(5);
    expect([0, 1, 2, 3, 4].map((s) => spellGlyph(c, s))).toEqual(['I', ' ', '♥', ' ', 'U']);
    expect(spellGlyph({ ...c, heart: true }, 1)).toBe('♥');
    expect(spellGlyph(c, 9)).toBe('');
  });
  it('reveal lights seats in order', () => {
    expect(revealAlpha(4, 0, 0.3)).toBe(1);
    expect(revealAlpha(4, 3, 0.3)).toBe(0);
    expect(revealAlpha(4, 3, 4 * 0.45)).toBe(1);
  });
});

describe('effects stay under 3 flashes per second', () => {
  it('blink and flash', () => {
    const changes = (fn: (t: number) => number) => {
      let n = 0;
      let prev = fn(0);
      for (let t = 0.001; t < 10; t += 0.001) {
        const v = fn(t);
        if (v !== prev) n++;
        prev = v;
      }
      return n / 10 / 2; // full on/off cycles per second
    };
    expect(changes((t) => effectState('blink', t).alpha)).toBeLessThan(3);
    expect(changes((t) => (effectState('flash', t).swap ? 1 : 0))).toBeLessThan(3);
  });
  it('beat wave is capped at 150 bpm', () => {
    const c = cfg({ mode: 'wave', wave: 'beat', bpm: 999 });
    expect(waveIntensity(c, 0, 0)).toBeCloseTo(1);
    expect(waveIntensity(c, 0, 0.39)).toBeLessThan(0.01); // still dark just before 0.4s (150 bpm)
  });
});

describe('group links', () => {
  it('round-trips through the link, Korean included', () => {
    const c = cfg({ mode: 'wall', n: 7, gap: 1, style: { ...DEFAULT_STYLE, led: true, fg: '#ff5fa2' } });
    const code = encodeGroup(c);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeGroup(code)).toEqual(c);
    expect(groupCodeFromHash('#g=' + code)).toBe(code);
  });
  it('stays short enough for an easy QR code', () => {
    expect(encodeGroup(cfg({ text: 'WE LOVE YOU SO MUCH ♥ 사랑해' })).length).toBeLessThan(400);
  });
  it('rejects junk and repairs bad values', () => {
    expect(decodeGroup('nonsense!!')).toBeNull();
    expect(groupCodeFromHash('#other')).toBeNull();
    const s = sanitizeStyle({ fg: 'red', size: 99, speed: -3, effect: 'explode' });
    expect(s.fg).toBe(DEFAULT_STYLE.fg);
    expect(s.size).toBe(0.95);
    expect(s.speed).toBe(1);
    expect(s.effect).toBe('none');
  });
});
