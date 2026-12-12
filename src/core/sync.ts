import type { BannerStyle, GroupConfig } from './types';
import { sanitizeGroup } from './store';

/**
 * A group sign lives entirely in its link: `#g=<code>`. There is no server.
 * Every phone that opens the link gets identical settings, and each phone
 * works out what to draw from its own clock, so no connection is needed
 * during the show. The hash is never sent to the web host.
 *
 * Short keys keep the QR code small, so it scans off another phone's screen.
 */
const STYLE_KEYS: [keyof BannerStyle, string][] = [
  ['fg', 'f'], ['bg', 'b'], ['font', 'F'], ['size', 'z'], ['motion', 'm'], ['dir', 'd'],
  ['speed', 's'], ['glow', 'g'], ['led', 'l'], ['ledRows', 'r'], ['effect', 'e'], ['orient', 'o'],
];
const GROUP_KEYS: [keyof GroupConfig, string][] = [
  ['mode', 'M'], ['text', 't'], ['n', 'n'], ['gap', 'G'], ['heart', 'h'], ['reveal', 'R'], ['wave', 'w'], ['bpm', 'B'],
];

function toB64url(bytes: Uint8Array): string {
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s: string): Uint8Array {
  let b = s.replace(/-/g, '+').replace(/_/g, '/');
  while (b.length % 4) b += '=';
  return Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
}
const round = (v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);

export function encodeGroup(cfg: GroupConfig): string {
  const o: Record<string, unknown> = { v: 1 };
  for (const [k, s] of GROUP_KEYS) o[s] = round(cfg[k]);
  const st: Record<string, unknown> = {};
  for (const [k, s] of STYLE_KEYS) st[s] = round(cfg.style[k]);
  o.S = st;
  return toB64url(new TextEncoder().encode(JSON.stringify(o)));
}

export function decodeGroup(code: string): GroupConfig | null {
  try {
    const o = JSON.parse(new TextDecoder().decode(fromB64url(code)));
    if (!o || o.v !== 1) return null;
    const g: Record<string, unknown> = {};
    for (const [k, s] of GROUP_KEYS) g[k] = o[s];
    const st: Record<string, unknown> = {};
    for (const [k, s] of STYLE_KEYS) st[k] = o.S?.[s];
    g.style = st;
    return sanitizeGroup(g);
  } catch {
    return null;
  }
}

export function groupCodeFromHash(hash: string): string | null {
  const m = /^#g=([A-Za-z0-9_-]+)$/.exec(hash);
  return m ? m[1] : null;
}
