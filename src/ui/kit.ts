import type { Account } from '../account/account';
import type { Banner } from '../core/types';
import type { Clock } from '../platform';
import type { Scene } from '../render';

export type Tab = 'sign' | 'saved' | 'group';

export interface ShowOptions {
  scene: Scene;
  /** Solo signs: swipe between these. */
  playlist?: Banner[];
  index?: number;
}

/** What every screen can reach. */
export interface App {
  banner: Banner;
  saved: Banner[];
  clock: Clock;
  account: Account;
  setBanner(b: Banner): void;
  setSaved(list: Banner[]): void;
  show(o: ShowOptions): void;
  go(tab: Tab): void;
  openAccount(): void;
  toast(msg: string): void;
}

export interface View {
  enter(): void;
  leave(): void;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

export const $ = <T extends Element = HTMLElement>(root: ParentNode, sel: string) => root.querySelector(sel) as T;

/* Control builders. data-k = setting key, data-v = value. */

export const seg = (k: string, label: string, opts: [string, string][], cur: string) => `
  <div class="field"><span class="lbl">${label}</span>
    <div class="seg" role="group" aria-label="${esc(label)}">${opts
      .map(([v, l]) => `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`)
      .join('')}</div></div>`;

export const range = (k: string, label: string, min: number, max: number, step: number, val: number, show: string) => `
  <div class="field"><label class="lbl" for="r-${k}">${label} <output id="o-${k}">${show}</output></label>
    <input type="range" id="r-${k}" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${val}"></div>`;

export const toggle = (k: string, label: string, on: boolean, hint = '') => `
  <label class="toggle"><input type="checkbox" data-k="${k}" ${on ? 'checked' : ''}>
    <span class="tg-txt">${label}${hint ? `<small>${hint}</small>` : ''}</span><span class="tg" aria-hidden="true"></span></label>`;

export const swatches = (k: string, label: string, list: string[], cur: string) => `
  <div class="field"><span class="lbl">${label}</span><div class="sw">${list
    .map((c) => `<button type="button" class="dot" style="--c:${c}" data-k="${k}" data-v="${c}" aria-pressed="${c === cur}" aria-label="${c}"></button>`)
    .join('')}<label class="dot custom" style="--c:${cur}" aria-label="Custom colour"><input type="color" data-k="${k}" value="${cur}"></label></div></div>`;

export const stepper = (k: string, label: string, val: number, note = '') => `
  <div class="field"><span class="lbl">${label}</span>
    <div class="stepper"><button type="button" data-step="${k}" data-d="-1" aria-label="Fewer">−</button>
    <output>${val}</output><button type="button" data-step="${k}" data-d="1" aria-label="More">+</button>${note ? `<small>${note}</small>` : ''}</div></div>`;

export const ICONS = {
  sign: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 12h11"/></svg>',
  saved: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-6-4-6 4z"/></svg>',
  group: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="8" width="6" height="9" rx="1.3"/><rect x="9" y="8" width="6" height="9" rx="1.3"/><rect x="16.5" y="8" width="6" height="9" rx="1.3"/></svg>',
};
