import { Renderer } from '../render';
import { readFlag, writeFlag } from '../core/store';
import { esc, type App, type View } from './kit';

export function savedView(app: App, root: HTMLElement): View {
  const render = () => {
    const list = app.saved;
    const acct = app.account;
    const nudge = acct.enabled && acct.ready && !acct.user && list.length > 0 && readFlag('backupTip') !== 'off';
    root.innerHTML = `
      <h1>My signs</h1>
      ${
        nudge
          ? `<div class="install nudge"><p><b>Back up your signs.</b> Sign in to keep them safe and get them on any phone.</p>
             <button type="button" class="btn sm" data-act="account">Sign in</button>
             <button type="button" class="x" data-act="nudge-off" aria-label="Hide this">×</button></div>`
          : ''
      }
      ${
        list.length
          ? `<p class="note">While a sign is up, swipe to move to the next one: handy between songs.</p>
             <ul class="saved">${list
               .map(
                 (b, i) => `<li>
                   <button type="button" class="thumb" data-show="${i}" aria-label="Hold up: ${esc(b.text)}"><canvas></canvas></button>
                   <div class="meta"><b>${esc(b.text)}</b>
                     <div class="row">
                       <button type="button" class="btn sm" data-edit="${i}">Edit</button>
                       <button type="button" class="btn sm ghost" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
                       <button type="button" class="btn sm ghost" data-del="${i}" aria-label="Delete">Delete</button>
                     </div></div></li>`,
               )
               .join('')}</ul>`
          : `<div class="empty"><p>No saved signs yet.</p><p>Make a sign, then tap <b>Save to my signs</b>. Save one per song and swipe through them at the show.</p>
             <button type="button" class="btn primary" data-go="sign">Make a sign</button></div>`
      }`;
    // Draw still thumbnails once layout exists.
    requestAnimationFrame(() =>
      root.querySelectorAll('canvas').forEach((c, i) => {
        const b = list[i];
        const r = new Renderer(c, { maxDpr: 2 });
        r.set({ kind: 'solo', text: b.text, style: { ...b.style, motion: 'static', effect: 'none', orient: 'landscape' } });
        r.draw(0);
      }),
    );
  };

  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!el) return;
    const d = el.dataset;
    const list = [...app.saved];
    if (d.show) {
      const i = Number(d.show);
      app.show({ scene: { kind: 'solo', text: list[i].text, style: list[i].style }, playlist: list, index: i });
    } else if (d.edit) {
      app.setBanner({ ...list[Number(d.edit)] });
      app.go('sign');
    } else if (d.up) {
      const i = Number(d.up);
      [list[i - 1], list[i]] = [list[i], list[i - 1]];
      app.setSaved(list);
      render();
    } else if (d.del) {
      const [gone] = list.splice(Number(d.del), 1);
      app.setSaved(list);
      render();
      app.toast(`Deleted “${gone.text}”`);
    } else if (d.go) app.go('sign');
    else if (d.act === 'account') app.openAccount();
    else if (d.act === 'nudge-off') {
      writeFlag('backupTip', 'off');
      render();
    }
  });

  return { enter: render, leave() {} };
}
