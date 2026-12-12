import qrcode from 'qrcode-generator';
import type { GroupConfig, GroupMode } from '../core/types';
import { DEFAULT_GROUP, MAX_TEXT } from '../core/store';
import { spellCount } from '../core/motion';
import { encodeGroup } from '../core/sync';
import { Renderer } from '../render';
import { platform } from '../platform';
import { $, esc, seg, stepper, toggle, type App, type View } from './kit';
import { langRow, onLangClick, refreshLangRow } from './langs';

const MODES: { id: GroupMode; name: string; what: string }[] = [
  { id: 'spell', name: 'Spell', what: 'One big letter per phone. Easiest to read from the stage.' },
  { id: 'wall', name: 'Wall', what: 'Your message scrolls across every phone as if they were one long screen.' },
  { id: 'wave', name: 'Wave', what: 'Colour ripples down the row, or everyone flashes on the beat.' },
];

/** Public address for group links. Set VITE_PUBLIC_URL when the app is hosted (a native build must). */
export function linkBase(): string {
  const env = import.meta.env.VITE_PUBLIC_URL as string | undefined;
  return env || location.href.split('#')[0];
}

export function groupView(app: App, root: HTMLElement, join: (code: string) => void): View {
  let g: Omit<GroupConfig, 'style' | 'text'> & { orient: 'landscape' | 'portrait' } = { ...DEFAULT_GROUP, orient: 'portrait' };
  let text = '';
  let link = '';
  const r = new Renderer(document.createElement('canvas'), { maxDpr: 2, clock: app.clock });

  const cfg = (): GroupConfig => {
    const s = app.banner.style;
    const n = g.mode === 'spell' ? Math.max(1, spellCount(text)) : g.n;
    return {
      ...g,
      n,
      text: g.mode === 'wave' ? '' : text,
      style: {
        ...s,
        motion: g.mode === 'wall' ? 'scroll' : 'static',
        orient: g.mode === 'wall' ? 'landscape' : g.orient,
      },
    };
  };

  const render = () => {
    const c = cfg();
    root.innerHTML = `
      <h1>Group sign</h1>
      <p class="note">Friends hold their phones up side by side to make one giant sign. Everyone scans one QR code and picks their spot.
        Each phone keeps time with its own clock, so it keeps working with no signal at the venue.</p>
      <div class="modes" role="radiogroup" aria-label="Kind of group sign">${MODES.map(
        (m) => `<button type="button" role="radio" class="mode" data-mode="${m.id}" aria-checked="${m.id === g.mode}">
          <b>${m.name}</b><span>${m.what}</span></button>`,
      ).join('')}</div>

      ${g.mode === 'wave' ? '' : `<div class="field"><label class="lbl" for="gtxt">Message</label>
        <input id="gtxt" class="txt" maxlength="${MAX_TEXT}" autocomplete="off" autocapitalize="characters" value="${esc(text)}" placeholder="${g.mode === 'spell' ? 'e.g. 사랑해 or OPPA' : 'e.g. WE LOVE YOU ♥'}">${langRow(text)}</div>`}

      ${g.mode === 'spell'
        ? `<div class="field"><span class="lbl">Phones</span><p class="big-num">${c.n} <small>one per letter${spellCount(text) > 12 ? ': that’s a lot of friends, try fewer letters' : ''}</small></p></div>`
        : stepper('n', 'Phones in the row', g.n)}

      ${g.mode === 'wall' ? seg('gap', 'How far apart', [['0', 'Touching'], ['1', 'A little'], ['2', 'Shoulder to shoulder']], String(g.gap)) : ''}
      ${g.mode === 'spell' ? `
        ${seg('orient', 'Hold phones', [['portrait', 'Upright'], ['landscape', 'Sideways']], g.orient)}
        ${toggle('heart', 'Spaces become ♥', g.heart)}
        ${toggle('reveal', 'Reveal letters one by one', g.reveal, 'Lights up left to right, then all together')}` : ''}
      ${g.mode === 'wave' ? `
        ${seg('wave', 'Pattern', [['ripple', 'Ripple down the row'], ['beat', 'Flash on the beat']], g.wave)}
        ${g.wave === 'beat' ? stepper('bpm', 'Beats per minute', g.bpm, 'Tap ± to match the song') : ''}` : ''}

      <div class="field"><span class="lbl">Look</span>
        <p class="uses"><i class="mini" style="--fg:${c.style.fg};--bg:${c.style.bg}"></i>
          <span>Uses the colours and style from your sign${c.style.led ? ' (LED dots)' : ''}. <button type="button" class="link" data-act="look">Change</button></span></p></div>

      <div class="field"><span class="lbl">How the stage will see you</span>
        <div class="ovw"><canvas aria-label="Preview of all phones together"></canvas></div></div>

      <button type="button" class="btn primary big" data-act="make">Make group link</button>
      <div class="result" ${link ? '' : 'hidden'}></div>`;

    const canvas = $<HTMLCanvasElement>(root, '.ovw canvas');
    r.attach(canvas);
    r.set({ kind: 'overview', cfg: c });
    if (link) showLink();
  };

  const refresh = () => {
    link = '';
    render();
  };

  const showLink = () => {
    const box = $(root, '.result');
    const qr = qrcode(0, 'M');
    qr.addData(link);
    qr.make();
    const c = cfg();
    box.hidden = false;
    box.innerHTML = `
      <h2>Share with your group</h2>
      <div class="qr">${qr.createSvgTag({ cellSize: 4, margin: 3, scalable: true })}</div>
      <p class="note">Friends point their camera at this code. Open it <b>before</b> the show while there’s signal: it then works offline.</p>
      <input class="txt link-out" readonly value="${esc(link)}" aria-label="Group link">
      <div class="row">
        <button type="button" class="btn" data-act="copy">Copy link</button>
        <button type="button" class="btn" data-act="share">Share…</button>
        <button type="button" class="btn primary" data-act="join">Join on this phone</button>
      </div>
      <p class="note">${c.n} phones · if you change anything above, make a new link.</p>`;
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  root.addEventListener('click', async (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!el) return;
    const d = el.dataset;
    if (d.lang) {
      await onLangClick(el, app, () => text, (t) => {
        text = t;
        refresh(); // the phone count can change with the text
      });
    } else if (d.mode) {
      g.mode = d.mode as GroupMode;
      refresh();
    } else if (d.k && d.v !== undefined) {
      const k = d.k as 'gap' | 'orient' | 'wave';
      (g as Record<string, unknown>)[k] = k === 'gap' ? Number(d.v) : d.v;
      refresh();
    } else if (d.step) {
      const k = d.step as 'n' | 'bpm';
      const step = k === 'bpm' ? 2 : 1;
      g[k] = k === 'bpm' ? Math.min(150, Math.max(40, g.bpm + step * Number(d.d))) : Math.min(40, Math.max(2, g.n + Number(d.d)));
      refresh();
    } else if (d.act === 'look') {
      app.go('sign');
    } else if (d.act === 'make') {
      const c = cfg();
      if (c.mode !== 'wave' && !c.text.trim()) {
        app.toast('Type the message first');
        return;
      }
      link = `${linkBase()}#g=${encodeGroup(c)}`;
      showLink();
    } else if (d.act === 'copy') {
      app.toast((await platform.copy(link)) ? 'Link copied' : 'Press and hold the link to copy it');
    } else if (d.act === 'share') {
      const res = await platform.share(link, 'Join our group sign');
      if (res === 'copied') app.toast('Link copied');
    } else if (d.act === 'join') {
      join(link.split('#g=')[1]);
    }
  });

  root.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === 'gtxt') {
      text = el.value;
      link = '';
      $(root, '.result').hidden = true;
      // Keep focus while typing: only the parts that depend on the text update.
      r.set({ kind: 'overview', cfg: cfg() });
      const num = root.querySelector('.big-num');
      if (num) num.innerHTML = `${cfg().n} <small>one per letter</small>`;
      refreshLangRow(root, text);
    } else if (el.dataset.k === 'heart' || el.dataset.k === 'reveal') {
      g[el.dataset.k] = el.checked;
      refresh();
    }
  });

  return {
    enter() {
      if (!text) text = app.banner.text;
      render();
      r.start();
    },
    leave() {
      r.stop();
    },
  };
}
