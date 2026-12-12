import type { BannerStyle, FontId, GroupConfig } from './core/types';
import { cellLayout, graphemes } from './core/text';
import {
  GAP, PHONE_W, mod, speedHps, scrollBase, seatWindow, wallWidth, slotWidth,
  effectState, waveIntensity, revealAlpha, spellGlyph,
} from './core/motion';
import type { Clock } from './platform';

export const FONTS: Record<FontId, { label: string; weight: number; stack: string }> = {
  sans: {
    label: 'Bold',
    weight: 800,
    stack: 'system-ui,-apple-system,"Segoe UI",Roboto,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif',
  },
  rounded: {
    label: 'Rounded',
    weight: 800,
    stack: 'ui-rounded,"SF Pro Rounded","Arial Rounded MT Bold","Apple SD Gothic Neo","Noto Sans KR",sans-serif',
  },
  serif: {
    label: 'Serif',
    weight: 700,
    stack: 'ui-serif,Georgia,"AppleMyungjo","Noto Serif KR","Nanum Myeongjo",serif',
  },
  mono: {
    label: 'Mono',
    weight: 700,
    stack: 'ui-monospace,"SF Mono",Menlo,Consolas,"D2Coding","Noto Sans Mono CJK KR",monospace',
  },
};
const fontStr = (f: FontId, px: number) => `${FONTS[f].weight} ${px}px ${FONTS[f].stack}`;

/* ---------- small caches ---------- */

class Cache<V> {
  private m = new Map<string, V>();
  constructor(private max: number) {}
  get(k: string, make: () => V): V {
    let v = this.m.get(k);
    if (v === undefined) {
      v = make();
      this.m.set(k, v);
      if (this.m.size > this.max) this.m.delete(this.m.keys().next().value as string);
    }
    return v;
  }
}

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};
const mctx = canvas(8, 8).getContext('2d')!;

/* ---------- text layout, in em ---------- */

interface Layout {
  gs: string[];
  xs: number[];
  ws: number[];
  /** Natural width of each glyph (to squeeze ones too wide for their cell). */
  mw: number[];
  width: number;
  asc: number;
  desc: number;
  cells: boolean;
}

const metricCache = new Cache<{ asc: number; desc: number }>(8);
function metrics(font: FontId) {
  return metricCache.get(font, () => {
    mctx.font = fontStr(font, 100);
    const m = mctx.measureText('H가');
    const asc = m.actualBoundingBoxAscent / 100;
    const desc = m.actualBoundingBoxDescent / 100;
    return Number.isFinite(asc) && asc > 0 ? { asc, desc: desc || 0 } : { asc: 0.72, desc: 0.02 };
  });
}

const layoutCache = new Cache<Layout>(48);
/**
 * cells=true: font-independent character cells, used for group walls so every
 * phone agrees where each letter is. cells=false: natural spacing for solo signs.
 */
function layout(text: string, font: FontId, cells: boolean): Layout {
  return layoutCache.get(`${cells ? 1 : 0}|${font}|${text}`, () => {
    mctx.font = fontStr(font, 100);
    const w = (s: string) => mctx.measureText(s).width / 100;
    const { asc, desc } = metrics(font);
    if (cells) {
      const c = cellLayout(text);
      return { ...c, mw: c.gs.map(w), asc, desc, cells };
    }
    const gs = graphemes(text);
    const xs: number[] = [];
    const ws: number[] = [];
    let acc = '';
    let prev = 0;
    for (const g of gs) {
      acc += g;
      const x = w(acc); // prefix widths keep the font's kerning
      xs.push(prev);
      ws.push(x - prev);
      prev = x;
    }
    return { gs, xs, ws, mw: ws, width: prev, asc, desc, cells };
  });
}

/** Best way to fit still text into a box: 1–3 lines, as big as possible. */
function fitLines(text: string, font: FontId, W: number, H: number, size: number) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  mctx.font = fontStr(font, 100);
  const w = (s: string) => mctx.measureText(s).width / 100;
  let best = { lines: [words.join(' ')], px: 0 };
  const consider = (lines: string[]) => {
    const k = lines.length;
    const widest = Math.max(...lines.map(w), 0.01);
    const cap = Math.min(H * size, (H * 0.92) / (k * 1.12));
    const px = Math.min(cap, (W * 0.92) / widest);
    if (px > best.px * 1.06) best = { lines, px };
  };
  consider([words.join(' ')]);
  const n = words.length;
  if (n >= 2 && n <= 40) {
    for (let i = 1; i < n; i++) consider([words.slice(0, i).join(' '), words.slice(i).join(' ')]);
  }
  if (n >= 3 && n <= 16) {
    for (let i = 1; i < n - 1; i++)
      for (let j = i + 1; j < n; j++)
        consider([words.slice(0, i).join(' '), words.slice(i, j).join(' '), words.slice(j).join(' ')]);
  }
  return best;
}

/* ---------- drawing ---------- */

export interface RC {
  ctx: CanvasRenderingContext2D;
  dpr: number;
}

/** Hue in 12° steps so the LED bulb sprites stay a small, cached set. */
const hue = (h: number) => `hsl(${Math.round(mod(h, 360) / 12) * 12} 100% 62%)`;
const rainbow = (worldX: number, t: number) => hue(worldX * 45 - t * 120);

function drawGlyphs(
  rc: RC, L: Layout, font: FontId, fontPx: number, x0: number, H: number, W: number,
  glow: number, color: (worldEm: number) => string,
) {
  const { ctx } = rc;
  ctx.font = fontStr(font, fontPx);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowBlur = glow * fontPx * 0.22 * rc.dpr;
  const y = H / 2 + ((L.asc - L.desc) / 2) * fontPx;
  const pad = fontPx * 0.6;
  let last = '';
  for (let i = 0; i < L.gs.length; i++) {
    const g = L.gs[i];
    const cw = L.ws[i] * fontPx;
    const cx = x0 + L.xs[i] * fontPx + cw / 2;
    if (g === ' ' || cx + cw / 2 + pad < 0 || cx - cw / 2 - pad > W) continue;
    const c = color(L.xs[i] + L.ws[i] / 2);
    if (c !== last) {
      ctx.fillStyle = c;
      ctx.shadowColor = c;
      last = c;
    }
    const natural = L.mw[i] * fontPx;
    if (L.cells && natural > cw * 1.02) {
      ctx.save();
      ctx.translate(cx, y);
      ctx.scale(cw / natural, 1);
      ctx.fillText(g, 0, 0);
      ctx.restore();
    } else {
      ctx.fillText(g, cx, y);
    }
  }
  ctx.shadowBlur = 0;
}

/* LED: text is drawn into a tiny mask (one pixel per bulb), then each lit
   pixel is painted as a glowing dot. Scrolling moves a whole bulb at a time,
   like a real LED sign. */

interface Mask {
  cols: number;
  rows: number;
  bits: Uint8Array;
}
function maskFrom(c: HTMLCanvasElement): Mask {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  const bits = new Uint8Array(c.width * c.height);
  for (let i = 0; i < bits.length; i++) bits[i] = d[i * 4 + 3] > 100 ? 1 : 0;
  return { cols: c.width, rows: c.height, bits };
}

const maskCache = new Cache<Mask>(24);
function scrollMask(text: string, st: BannerStyle, cells: boolean): Mask {
  const R = st.ledRows;
  return maskCache.get(`s|${cells}|${st.font}|${st.size}|${R}|${text}`, () => {
    const L = layout(text, st.font, cells);
    const em = st.size * R;
    const c = canvas(L.width * em + 1, R);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.shadowColor = '#fff';
    drawGlyphs({ ctx, dpr: 1 }, L, st.font, em, 0, R, c.width, 0, () => '#fff');
    return maskFrom(c);
  });
}
function stillMask(text: string, st: BannerStyle, cols: number): Mask {
  const R = st.ledRows;
  return maskCache.get(`t|${st.font}|${st.size}|${R}|${cols}|${text}`, () => {
    const c = canvas(cols, R);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    stillLines(ctx, text, st.font, cols, R, st.size, () => '#fff');
    return maskFrom(c);
  });
}

const gridCache = new Cache<HTMLCanvasElement>(6);
function dimGrid(rc: RC, W: number, H: number, R: number, color: string) {
  return gridCache.get(`${W}|${H}|${R}|${color}|${rc.dpr}`, () => {
    const pd = (H / R) * rc.dpr;
    const c = canvas(W * rc.dpr, H * rc.dpr);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.13;
    ctx.beginPath();
    for (let x = 0; x * pd < c.width; x++)
      for (let y = 0; y < R; y++) {
        ctx.moveTo((x + 0.5) * pd + pd * 0.38, (y + 0.5) * pd);
        ctx.arc((x + 0.5) * pd, (y + 0.5) * pd, pd * 0.38, 0, Math.PI * 2);
      }
    ctx.fill();
    return c;
  });
}

const dotCache = new Cache<{ c: HTMLCanvasElement; pad: number }>(96);
function dot(color: string, pdDev: number, glow: number) {
  const q = Math.max(2, Math.round(pdDev));
  return dotCache.get(`${color}|${q}|${glow}`, () => {
    const pad = Math.ceil(q * (0.2 + glow * 0.9));
    const c = canvas(q + pad * 2, q + pad * 2);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = q * glow * 0.9;
    ctx.beginPath();
    ctx.arc(pad + q / 2, pad + q / 2, q * 0.42, 0, Math.PI * 2);
    ctx.fill();
    return { c, pad };
  });
}

function paintDots(
  rc: RC, W: number, H: number, R: number, fg: string, glow: number, alpha: number,
  lit: (col: number, row: number) => boolean, colorAt?: (col: number) => string,
) {
  const { ctx, dpr } = rc;
  const pd = H / R;
  // Unlit bulbs: tinted like the text, neutral when the colour keeps changing.
  ctx.drawImage(dimGrid(rc, W, H, R, colorAt ? '#ffffff' : fg), 0, 0, W, H);
  if (alpha <= 0.01) return;
  ctx.globalAlpha = alpha;
  const across = Math.ceil(W / pd) + 1;
  let sprite = dot(fg, pd * dpr, glow);
  for (let j = 0; j < across; j++) {
    if (colorAt) sprite = dot(colorAt(j), pd * dpr, glow);
    const s = (sprite.c.width / dpr), off = sprite.pad / dpr;
    for (let r = 0; r < R; r++) if (lit(j, r)) ctx.drawImage(sprite.c, j * pd - off, r * pd - off, s, s);
  }
  ctx.globalAlpha = 1;
}

/** A scrolling message. win/view are in screen heights (H): this screen shows [win, win + W/H] of a view `view` wide. */
function scroll(
  rc: RC, W: number, H: number, text: string, st: BannerStyle, fg: string, t: number,
  win: number, view: number, cells: boolean, alpha: number,
) {
  if (!text.trim()) return;
  const v = speedHps(st.speed);
  const isRainbow = st.effect === 'rainbow';

  if (st.led) {
    const R = st.ledRows;
    const M = scrollMask(text, st, cells);
    const viewD = Math.round(view * R);
    const periodD = Math.max(M.cols + R * GAP, viewD);
    const shiftD = Math.floor(mod(t * v * R, periodD));
    const baseD = st.dir === 'left' ? viewD - shiftD : shiftD - M.cols;
    const startD = Math.round(win * R);
    paintDots(
      rc, W, H, R, fg, st.glow, alpha,
      (j, r) => {
        const u = mod(startD + j - baseD, periodD);
        return u < M.cols && M.bits[r * M.cols + u] === 1;
      },
      isRainbow ? (j) => rainbow((startD + j) / R, t) : undefined,
    );
    return;
  }

  const L = layout(text, st.font, cells);
  const fontPx = st.size * H;
  const textW = L.width * st.size;
  const { base, period } = scrollBase(textW, view, t * v, st.dir);
  const end = win + W / H;
  const k0 = Math.floor((win - textW - base) / period);
  const k1 = Math.ceil((end - base) / period);
  rc.ctx.globalAlpha = alpha;
  for (let k = k0; k <= k1; k++) {
    const start = base + k * period;
    drawGlyphs(rc, L, st.font, fontPx, (start - win) * H, H, W, st.glow,
      isRainbow ? (em) => rainbow(start + em * st.size, t) : () => fg);
  }
  rc.ctx.globalAlpha = 1;
}

function stillLines(
  ctx: CanvasRenderingContext2D, text: string, font: FontId, W: number, H: number, size: number,
  color: (line: number) => string,
) {
  const { lines, px } = fitLines(text, font, W, H, size);
  if (!px) return;
  const { asc, desc } = metrics(font);
  const lh = px * 1.12;
  ctx.font = fontStr(font, px);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  lines.forEach((line, i) => {
    const c = color(i);
    ctx.fillStyle = c;
    ctx.shadowColor = c;
    ctx.fillText(line, W / 2, H / 2 - (lines.length * lh) / 2 + lh / 2 + i * lh + ((asc - desc) / 2) * px);
  });
  return px;
}

function still(rc: RC, W: number, H: number, text: string, st: BannerStyle, fg: string, t: number, alpha: number) {
  if (!text.trim()) return;
  const isRainbow = st.effect === 'rainbow';
  if (st.led) {
    const R = st.ledRows;
    const cols = Math.ceil(W / (H / R));
    const M = stillMask(text, st, cols);
    paintDots(rc, W, H, R, fg, st.glow, alpha, (j, r) => j < M.cols && M.bits[r * M.cols + j] === 1,
      isRainbow ? (j) => rainbow(j / R, t) : undefined);
    return;
  }
  const { ctx } = rc;
  ctx.globalAlpha = alpha;
  ctx.shadowBlur = st.glow * H * st.size * 0.2 * rc.dpr;
  stillLines(ctx, text, st.font, W, H, st.size, isRainbow ? (i) => rainbow(i * 1.5, t) : () => fg);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}

/* ---------- scenes ---------- */

export type Scene =
  | { kind: 'solo'; text: string; style: BannerStyle }
  | { kind: 'seat'; cfg: GroupConfig; seat: number }
  | { kind: 'overview'; cfg: GroupConfig };

export function sceneOrient(s: Scene): 'landscape' | 'portrait' {
  if (s.kind === 'solo') return s.style.orient;
  return s.cfg.mode === 'wall' ? 'landscape' : s.cfg.style.orient;
}

function colors(st: BannerStyle, t: number) {
  const fx = effectState(st.effect, t);
  return { alpha: fx.alpha, fg: fx.swap ? st.bg : st.fg, bg: fx.swap ? st.fg : st.bg };
}

export function drawSolo(rc: RC, W: number, H: number, text: string, st: BannerStyle, t: number) {
  const { alpha, fg, bg } = colors(st, t);
  rc.ctx.fillStyle = bg;
  rc.ctx.fillRect(0, 0, W, H);
  if (st.motion === 'scroll') scroll(rc, W, H, text, st, fg, t, 0, W / H, false, alpha);
  else still(rc, W, H, text, st, fg, t, alpha);
}

export function drawSeat(rc: RC, W: number, H: number, cfg: GroupConfig, seat: number, t: number) {
  const st = cfg.style;
  const { alpha, fg, bg } = colors(st, t);
  const { ctx } = rc;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  if (seat < 0 || seat >= cfg.n) return;

  if (cfg.mode === 'wall') {
    scroll(rc, W, H, cfg.text, st, fg, t, seatWindow(cfg, seat, W / H), wallWidth(cfg), true, alpha);
  } else if (cfg.mode === 'spell') {
    const a = alpha * (cfg.reveal ? revealAlpha(cfg.n, seat, t) : 1);
    still(rc, W, H, spellGlyph(cfg, seat), { ...st, size: Math.max(st.size, 0.85) }, fg, t, a);
  } else {
    const I = waveIntensity(cfg, seat, t) * alpha;
    const rb = st.effect === 'rainbow';
    const c = rb ? hue(t * 60) : fg;
    if (st.led) {
      const R = Math.min(st.ledRows, 20);
      paintDots(rc, W, H, R, fg, st.glow, I, () => true, rb ? () => c : undefined);
    } else {
      ctx.globalAlpha = I;
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }
}

/** Every phone in the row side by side, as the stage sees them. */
export function drawOverview(rc: RC, W: number, H: number, cfg: GroupConfig, t: number) {
  const { ctx } = rc;
  ctx.clearRect(0, 0, W, H);
  const n = cfg.n;
  const aspect = cfg.mode === 'wall' ? PHONE_W : sceneOrient({ kind: 'overview', cfg }) === 'portrait' ? 0.5 : PHONE_W;
  // Walls: show the real spacing so people see what gaps do. Others: small fixed gap.
  const gapH = cfg.mode === 'wall' ? slotWidth(cfg) - PHONE_W : 0.15;
  const labelH = 16;
  const cellH = Math.max(4, Math.min(H - labelH - 4, (W - 8) / (n * aspect + (n - 1) * gapH)));
  const cellW = cellH * aspect;
  const total = n * cellW + (n - 1) * gapH * cellH;
  const x0 = (W - total) / 2;
  const y0 = (H - labelH - cellH) / 2;
  for (let k = 0; k < n; k++) {
    const x = x0 + k * (cellW + gapH * cellH);
    ctx.save();
    ctx.translate(x, y0);
    ctx.beginPath();
    ctx.rect(0, 0, cellW, cellH);
    ctx.clip();
    drawSeat(rc, cellW, cellH, cfg, k, t);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y0 + 0.5, cellW - 1, cellH - 1);
    if (cellW >= 12) {
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.font = `600 11px system-ui,sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(String(k + 1), x + cellW / 2, y0 + cellH + 4);
    }
  }
}

/* ---------- the animation loop ---------- */

export interface RendererOpts {
  /** Fills the screen: rotate the drawing when the phone is held the other way. */
  full?: boolean;
  /** Cap on pixel density; a sign is seen from metres away, so 1.5 saves battery. */
  maxDpr?: number;
  clock?: Clock;
}

export class Renderer {
  flip = false;
  rotated = false;
  onLayout?: (rotated: boolean) => void;
  private ctx: CanvasRenderingContext2D;
  private scene: Scene | null = null;
  private raf = 0;
  private t0 = performance.now();

  constructor(public canvas: HTMLCanvasElement, private opts: RendererOpts = {}) {
    this.ctx = canvas.getContext('2d', { alpha: !opts.full })!;
  }

  /** Draw into a different canvas (views that rebuild their HTML). */
  attach(c: HTMLCanvasElement) {
    this.canvas = c;
    this.ctx = c.getContext('2d', { alpha: !this.opts.full })!;
  }
  set(scene: Scene) {
    this.scene = scene;
  }
  restart() {
    this.t0 = performance.now();
  }
  start() {
    if (!this.raf) this.raf = requestAnimationFrame(this.loop);
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    this.draw();
  };

  draw(tOverride?: number) {
    const s = this.scene;
    const c = this.canvas;
    const cw = c.clientWidth;
    const ch = c.clientHeight;
    if (!s || !cw || !ch) return;
    const dpr = Math.min(window.devicePixelRatio || 1, this.opts.maxDpr ?? 2);
    const bw = Math.round(cw * dpr);
    const bh = Math.round(ch * dpr);
    if (c.width !== bw || c.height !== bh) {
      c.width = bw;
      c.height = bh;
    }

    const wantPortrait = s.kind !== 'overview' && sceneOrient(s) === 'portrait';
    const rotated = !!this.opts.full && ch > cw !== wantPortrait;
    if (rotated !== this.rotated) {
      this.rotated = rotated;
      this.onLayout?.(rotated);
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let W = cw;
    let H = ch;
    if (rotated) {
      // Phone held sideways with rotation lock on: turn the drawing instead.
      if (this.flip) {
        ctx.translate(0, ch);
        ctx.rotate(-Math.PI / 2);
      } else {
        ctx.translate(cw, 0);
        ctx.rotate(Math.PI / 2);
      }
      W = ch;
      H = cw;
    }

    const rc = { ctx, dpr };
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    if (s.kind === 'solo') {
      const t = tOverride ?? (performance.now() - this.t0) / 1000;
      drawSolo(rc, W, H, s.text, s.style, t);
    } else {
      const t = tOverride ?? (this.opts.clock ? this.opts.clock.now() : Date.now()) / 1000;
      if (s.kind === 'seat') drawSeat(rc, W, H, s.cfg, s.seat, t);
      else drawOverview(rc, W, H, s.cfg, t);
    }
  }
}
