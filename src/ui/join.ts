import type { GroupConfig } from '../core/types';
import { Renderer } from '../render';
import { $, esc, type App, type View } from './kit';

const seatKey = (code: string) => 'lightwall.seat.' + code.slice(-24);

export function joinView(app: App, root: HTMLElement, leave: () => void): View & { load(code: string, cfg: GroupConfig | null): void } {
  let cfg: GroupConfig | null = null;
  let code = '';
  let seat = -1;
  const r = new Renderer(document.createElement('canvas'), { maxDpr: 2, clock: app.clock });

  const describe = (c: GroupConfig) =>
    c.mode === 'spell' ? `Spell “${c.text.trim()}”` : c.mode === 'wall' ? `Wall: “${c.text.trim()}”` : c.wave === 'beat' ? `Wave: flash at ${c.bpm} bpm` : 'Wave: ripple down the row';

  const render = () => {
    if (!cfg) {
      root.innerHTML = `<h1>Group sign</h1><div class="empty"><p>This group link is incomplete or damaged.</p>
        <p>Ask whoever made it to send it again, or scan their QR code.</p>
        <button type="button" class="btn" data-act="leave">Back to my sign</button></div>`;
      return;
    }
    const c = cfg;
    const held = c.mode === 'wall' || c.style.orient === 'landscape' ? 'sideways' : 'upright';
    root.innerHTML = `
      <h1>Join group sign</h1>
      <p class="sum"><b>${esc(describe(c))}</b> · ${c.n} phones</p>
      <div class="ovw"><canvas aria-label="All phones together, as the stage sees them"></canvas></div>

      <h2>Pick your spot</h2>
      <p class="note">Line up facing the stage. <b>#1 is on the far right</b>, then count leftwards. The stage sees it mirrored, so it reads correctly for them.</p>
      <div class="stage" aria-hidden="true">Stage</div>
      <div class="seats" role="radiogroup" aria-label="Your spot">${Array.from(
        { length: c.n },
        (_, i) => `<button type="button" role="radio" data-seat="${i}" aria-checked="${i === seat}">${i + 1}</button>`,
      ).join('')}</div>
      <p class="you" aria-hidden="true">You are here, facing the stage</p>

      <button type="button" class="btn primary big" data-act="start" ${seat < 0 ? 'disabled' : ''}>
        ${seat < 0 ? 'Pick your spot first' : `Hold it up: I’m #${seat + 1}`}</button>
      <p class="note">Hold your phone <b>${held}</b>, screen facing the stage, at the same height as everyone else.
        Turn brightness all the way up. If the picture comes out upside down, tap the screen and press <b>Flip</b>.</p>
      <button type="button" class="btn ghost" data-act="leave">Leave group</button>`;
    r.attach($<HTMLCanvasElement>(root, '.ovw canvas'));
    r.set({ kind: 'overview', cfg: c });
  };

  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!el) return;
    if (el.dataset.seat) {
      seat = Number(el.dataset.seat);
      try {
        sessionStorage.setItem(seatKey(code), String(seat));
      } catch {
        /* ignore */
      }
      render();
    } else if (el.dataset.act === 'start' && cfg && seat >= 0) {
      app.show({ scene: { kind: 'seat', cfg, seat } });
    } else if (el.dataset.act === 'leave') {
      leave();
    }
  });

  return {
    load(c: string, g: GroupConfig | null) {
      code = c;
      cfg = g;
      let saved = -1;
      try {
        saved = Number(sessionStorage.getItem(seatKey(code)) ?? -1);
      } catch {
        /* ignore */
      }
      seat = g && saved >= 0 && saved < g.n ? saved : -1;
    },
    enter() {
      render();
      r.start();
    },
    leave() {
      r.stop();
    },
  };
}
