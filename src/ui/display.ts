import { Renderer, sceneOrient } from '../render';
import { platform, type Clock } from '../platform';
import { readFlag, writeFlag } from '../core/store';
import { $, esc, type ShowOptions } from './kit';

/** The fullscreen sign. Tap for controls, swipe for the next saved sign. */
export function createDisplay(host: HTMLElement, clock: Clock, onClose: () => void) {
  host.innerHTML = `
    <canvas></canvas>
    <div class="ov" aria-live="polite">
      <div class="ov-top">
        <button type="button" data-d="close">Done</button>
        <span class="ov-label"></span>
        <button type="button" data-d="flip" class="flip">Flip</button>
      </div>
      <div class="ov-bot"></div>
    </div>`;
  const canvas = $<HTMLCanvasElement>(host, 'canvas');
  const ov = $(host, '.ov');
  const label = $(host, '.ov-label');
  const bot = $(host, '.ov-bot');
  const r = new Renderer(canvas, { full: true, maxDpr: 1.5, clock });
  r.flip = readFlag('flip') === '1';

  let opts: ShowOptions | null = null;
  let hideTimer = 0;

  const place = () => {
    // When the drawing is rotated, rotate the controls with it.
    const w = host.clientWidth;
    const h = host.clientHeight;
    ov.classList.toggle('rot', r.rotated);
    ov.style.width = (r.rotated ? h : w) + 'px';
    ov.style.height = (r.rotated ? w : h) + 'px';
    ov.style.transform = r.rotated ? (r.flip ? `translateY(${h}px) rotate(-90deg)` : `translateX(${w}px) rotate(90deg)`) : '';
    $(host, '.flip').hidden = !r.rotated;
  };
  r.onLayout = place;
  window.addEventListener('resize', () => !host.hidden && place());

  const controls = () => {
    if (!opts) return;
    const s = opts.scene;
    if (s.kind === 'seat') {
      label.textContent = `Spot #${s.seat + 1} of ${s.cfg.n}`;
      bot.innerHTML = `
        <div class="nudge">
          <button type="button" data-d="early" aria-label="Show earlier">−</button>
          <span>Timing ${clock.nudgeMs > 0 ? '+' : ''}${clock.nudgeMs} ms</span>
          <button type="button" data-d="late" aria-label="Show later">+</button>
        </div>
        <small>Out of step with the others? Ahead: tap −. Behind: tap +.</small>`;
    } else {
      const list = opts.playlist ?? [];
      const many = list.length > 1;
      label.textContent = many ? `${(opts.index ?? 0) + 1} / ${list.length}` : '';
      bot.innerHTML = many
        ? `<button type="button" data-d="prev" aria-label="Previous sign">‹</button>
           <span class="cur">${esc(s.kind === 'solo' ? s.text : '')}</span>
           <button type="button" data-d="next" aria-label="Next sign">›</button>`
        : `<small>Swipe between signs after saving a few.</small>`;
    }
  };

  const showControls = () => {
    controls();
    ov.classList.add('on');
    clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => ov.classList.remove('on'), 3500);
  };

  const go = (d: number) => {
    if (!opts?.playlist || opts.playlist.length < 2) return;
    const n = opts.playlist.length;
    const i = (((opts.index ?? 0) + d) % n + n) % n;
    const b = opts.playlist[i];
    opts = { ...opts, index: i, scene: { kind: 'solo', text: b.text, style: b.style } };
    r.set(opts.scene);
    r.restart();
    controls();
  };

  const close = async () => {
    r.stop();
    host.hidden = true;
    document.documentElement.classList.remove('showing');
    platform.keepAwake(false);
    platform.unlockOrientation();
    await platform.exitFullscreen();
    onClose();
  };

  ov.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) {
      ov.classList.remove('on');
      return;
    }
    e.stopPropagation();
    const d = b.dataset.d;
    if (d === 'close') close();
    else if (d === 'flip') {
      r.flip = !r.flip;
      writeFlag('flip', r.flip ? '1' : '0');
      place();
    } else if (d === 'prev') go(-1);
    else if (d === 'next') go(1);
    else if (d === 'early' || d === 'late') {
      clock.nudgeMs += d === 'early' ? -50 : 50;
      controls();
    }
    if (d !== 'close') showControls();
  });

  // Tap = controls. Swipe = next/previous sign (in the direction the text reads).
  let sx = 0;
  let sy = 0;
  canvas.addEventListener('pointerdown', (e) => {
    sx = e.clientX;
    sy = e.clientY;
  });
  canvas.addEventListener('pointerup', (e) => {
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    const along = r.rotated ? (r.flip ? -dy : dy) : dx;
    const across = r.rotated ? dx : dy;
    if (Math.abs(along) > 50 && Math.abs(along) > Math.abs(across)) go(along < 0 ? 1 : -1);
    else if (Math.abs(dx) < 12 && Math.abs(dy) < 12) showControls();
  });
  document.addEventListener('keydown', (e) => {
    if (host.hidden) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight') go(1);
    if (e.key === 'ArrowLeft') go(-1);
  });

  return {
    /** Call from a tap: fullscreen and wake lock need a user gesture. */
    open(o: ShowOptions) {
      opts = o;
      host.hidden = false;
      document.documentElement.classList.add('showing');
      platform.fullscreen(host).then(() => platform.lockOrientation(sceneOrient(o.scene)));
      platform.keepAwake(true);
      r.set(o.scene);
      r.restart();
      r.start();
      place();
      showControls();
    },
    close,
  };
}
