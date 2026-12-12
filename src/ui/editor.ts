import type { BannerStyle } from '../core/types';
import { newId } from '../core/store';
import { PHRASES, TEXT_SWATCHES, BG_SWATCHES } from '../data/content';
import { FONTS, Renderer } from '../render';
import { $, esc, range, seg, swatches, toggle, type App, type View } from './kit';
import { langRow, onLangClick, refreshLangRow } from './langs';

const NUMERIC = new Set(['size', 'speed', 'glow', 'ledRows']);

export function editorView(app: App, root: HTMLElement): View {
  root.innerHTML = `
    <div class="pv-wrap"><canvas class="pv" aria-label="Preview of your sign"></canvas></div>
    <button type="button" class="btn primary big" data-act="show">Hold it up</button>
    <div class="field">
      <label class="lbl" for="txt">Message</label>
      <div class="txtrow">
        <input id="txt" class="txt" maxlength="120" autocomplete="off" autocapitalize="characters" enterkeyhint="done" placeholder="Type your sign">
        <button type="button" class="clear" data-act="clear" aria-label="Clear message">×</button>
      </div>
      ${langRow('')}
    </div>
    <div class="chips" aria-label="Fan phrases">${PHRASES.map(
      (p, i) => `<button type="button" class="chip" data-phrase="${i}" lang="ko">${esc(p.ko)}<small lang="en">${esc(p.en)}</small></button>`,
    ).join('')}</div>
    <div class="ctl"></div>
    <div class="actions"><button type="button" class="btn" data-act="save">Save to my signs</button></div>`;

  const pv = $<HTMLCanvasElement>(root, '.pv');
  const txt = $<HTMLInputElement>(root, '#txt');
  const ctl = $(root, '.ctl');
  const r = new Renderer(pv, { maxDpr: 2 });
  let lastGlow = 0.6;

  const sync = () => {
    const b = app.banner;
    r.set({ kind: 'solo', text: b.text, style: b.style });
    root.classList.toggle('portrait', b.style.orient === 'portrait');
    refreshLangRow(root, b.text);
  };

  const controls = () => {
    const s = app.banner.style;
    ctl.innerHTML = `
      <h2>Motion</h2>
      ${seg('motion', 'Text', [['scroll', 'Scrolls'], ['static', 'Stays still']], s.motion)}
      ${s.motion === 'scroll' ? seg('dir', 'Direction', [['left', '← Leftward'], ['right', 'Rightward →']], s.dir) : ''}
      ${s.motion === 'scroll' ? range('speed', 'Speed', 1, 10, 1, s.speed, String(s.speed)) : ''}
      ${seg('orient', 'Hold phone', [['landscape', 'Sideways'], ['portrait', 'Upright']], s.orient)}

      <h2>Colours</h2>
      ${swatches('fg', 'Text', TEXT_SWATCHES, s.fg)}
      ${swatches('bg', 'Background', BG_SWATCHES, s.bg)}

      <h2>Look</h2>
      ${range('size', 'Text size', 0.3, 0.95, 0.01, s.size, Math.round(s.size * 100) + '%')}
      ${seg('font', 'Font', (Object.keys(FONTS) as (keyof typeof FONTS)[]).map((f) => [f, FONTS[f].label]), s.font)}
      ${toggle('led', 'LED dots', s.led, 'Looks like a real light-up sign')}
      ${s.led ? range('ledRows', 'Dot rows', 12, 40, 1, s.ledRows, String(s.ledRows)) : ''}

      <h2>Effects</h2>
      ${toggle('glowOn', 'Glow', s.glow > 0, 'Neon halo around the text. Works with any effect below')}
      ${s.glow > 0 ? range('glow', 'Glow strength', 0.1, 1, 0.05, s.glow, Math.round(s.glow * 100) + '%') : ''}
      ${seg('effect', 'Animation', [['none', 'None'], ['blink', 'Blink'], ['pulse', 'Pulse'], ['rainbow', 'Rainbow'], ['flash', 'Flash']], s.effect)}`;
  };

  const setStyle = (patch: Partial<BannerStyle>, redraw: boolean) => {
    app.setBanner({ ...app.banner, style: { ...app.banner.style, ...patch } });
    sync();
    if (redraw) controls();
  };

  const value = (k: string, v: string): unknown => (NUMERIC.has(k) ? Number(v) : v);

  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!el) return;
    if (el.dataset.lang) {
      onLangClick(el, app, () => app.banner.text, (t) => {
        txt.value = t;
        app.setBanner({ ...app.banner, text: t });
        sync();
      });
    } else if (el.dataset.k && el.dataset.v !== undefined) {
      setStyle({ [el.dataset.k]: value(el.dataset.k, el.dataset.v) }, true);
    } else if (el.dataset.phrase) {
      const p = PHRASES[Number(el.dataset.phrase)];
      app.setBanner({ ...app.banner, text: p.ko });
      txt.value = p.ko;
      sync();
    } else if (el.dataset.act === 'show') {
      app.show({ scene: { kind: 'solo', text: app.banner.text, style: app.banner.style }, playlist: [app.banner], index: 0 });
    } else if (el.dataset.act === 'clear') {
      txt.value = '';
      app.setBanner({ ...app.banner, text: '' });
      sync();
      txt.focus();
    } else if (el.dataset.act === 'save') {
      if (!app.banner.text.trim()) return app.toast('Type a message first');
      const exists = app.saved.find((b) => b.text === app.banner.text && JSON.stringify(b.style) === JSON.stringify(app.banner.style));
      if (exists) return app.toast('Already in your signs');
      app.setSaved([{ ...app.banner, id: newId() }, ...app.saved]);
      app.toast('Saved. Swipe between saved signs while one is up');
    }
  });

  root.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el === txt) {
      app.setBanner({ ...app.banner, text: txt.value });
      sync();
      return;
    }
    const k = el.dataset.k;
    if (!k) return;
    if (el.type === 'range') {
      setStyle({ [k]: Number(el.value) }, false);
      const o = root.querySelector(`#o-${k}`);
      const v = Number(el.value);
      if (o) o.textContent = k === 'size' || k === 'glow' ? Math.round(v * 100) + '%' : String(v);
    } else if (el.type === 'color') {
      setStyle({ [k]: el.value }, false);
      (el.parentElement as HTMLElement).style.setProperty('--c', el.value);
    } else if (k === 'glowOn') {
      // Off is stored as strength 0; turning it back on restores the last strength.
      if (!el.checked) lastGlow = app.banner.style.glow || lastGlow;
      setStyle({ glow: el.checked ? lastGlow : 0 }, true);
    } else if (el.type === 'checkbox') {
      setStyle({ [k]: el.checked }, true);
    }
  });
  // Colour pickers: redraw the swatch row once the picker closes.
  root.addEventListener('change', (e) => {
    if ((e.target as HTMLInputElement).type === 'color') controls();
  });
  txt.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') txt.blur();
  });

  return {
    enter() {
      txt.value = app.banner.text;
      controls();
      sync();
      r.start();
    },
    leave() {
      r.stop();
    },
  };
}
