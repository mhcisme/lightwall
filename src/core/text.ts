type Segmenter = { segment(s: string): Iterable<{ segment: string }> };
const IntlAny = Intl as unknown as { Segmenter?: new (l?: string, o?: object) => Segmenter };
const segmenter = IntlAny.Segmenter ? new IntlAny.Segmenter(undefined, { granularity: 'grapheme' }) : null;

/** Split into user-visible characters, so emoji and combined marks stay whole. */
export function graphemes(s: string): string[] {
  return segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : Array.from(s);
}

const WIDE =
  /[ᄀ-ᇿ☀-➿⺀-鿿가-힯豈-﫿︰-﹏＀-｠￠-￦]|\p{Extended_Pictographic}/u;

/**
 * Width of one character cell, in em, decided by the kind of character only
 * and never by the font. Phones in a group have different fonts (iPhone vs
 * Android), so measuring would put the letters in slightly different places on
 * each phone and the message would break apart at the edges between phones.
 */
export function cellWidth(g: string): number {
  if (g === ' ') return 0.32;
  if (WIDE.test(g)) return 1.0; // Hangul, CJK, emoji, ♥
  if (/^[iIl1!|.,:;'`]$/.test(g)) return 0.34;
  if (/^[MWmw@%]$/.test(g)) return 0.86;
  if (/^[a-z]$/.test(g)) return 0.58;
  if (/^[A-Z0-9]$/.test(g)) return 0.7;
  if (/^[\p{P}\p{S}]$/u.test(g)) return 0.5;
  return 0.7;
}

/** Extra space between characters, in em. */
export const TRACK = 0.06;

export interface CellLayout {
  gs: string[];
  /** Left edge of each character, em. */
  xs: number[];
  /** Width of each character cell, em. */
  ws: number[];
  width: number;
}

/** Font-independent layout used for group (synced) signs. */
export function cellLayout(text: string): CellLayout {
  const gs = graphemes(text);
  const xs: number[] = [];
  const ws: number[] = [];
  let x = 0;
  for (const g of gs) {
    const w = cellWidth(g);
    xs.push(x);
    ws.push(w);
    x += w + TRACK;
  }
  return { gs, xs, ws, width: Math.max(0, x - TRACK) };
}
