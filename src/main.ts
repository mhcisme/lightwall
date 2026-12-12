import './styles.css';
import type { Banner } from './core/types';
import { DEFAULT_STYLE, loadDraft, loadSaved, newId, readFlag, saveDraft, stampChanges, storeSaved, writeFlag } from './core/store';
import { decodeGroup, groupCodeFromHash } from './core/sync';
import { Clock, platform } from './platform';
import { $, ICONS, type App, type Tab, type View } from './ui/kit';
import { editorView } from './ui/editor';
import { savedView } from './ui/saved';
import { groupView } from './ui/group';
import { joinView } from './ui/join';
import { createDisplay } from './ui/display';
import { accountView } from './ui/account';
import { createAccount } from './account/account';

const root = document.getElementById('app')!;
root.innerHTML = `
  <header class="top"><b class="logo"><i aria-hidden="true"></i><span>ido<span class="led">LED</span></span></b>
    <span>Fan signs for your phone</span>
    <button type="button" class="acct-btn" data-act="account" hidden></button></header>
  <div class="install" hidden>
    <p><b>Tip for iPhone:</b> tap <b>Share → Add to Home Screen</b>. Opened from there, your sign fills the whole screen with no browser bars.</p>
    <button type="button" class="btn sm ghost" data-act="dismiss">Got it</button>
  </div>
  <main>
    <section class="view" id="v-sign"></section>
    <section class="view" id="v-saved" hidden></section>
    <section class="view" id="v-group" hidden></section>
    <section class="view" id="v-join" hidden></section>
    <section class="view" id="v-account" hidden></section>
  </main>
  <nav class="tabs" aria-label="Sections">
    <button type="button" data-tab="sign">${ICONS.sign}<span>Sign</span></button>
    <button type="button" data-tab="saved">${ICONS.saved}<span>Saved</span></button>
    <button type="button" data-tab="group">${ICONS.group}<span>Group</span></button>
  </nav>
  <div class="toast" role="status" aria-live="polite"></div>
  <div class="display" hidden></div>`;

/** Build the app once the signs on this device have loaded (storage may be async, e.g. native). */
function start(draft: Banner | null, saved: Banner[]) {
  const clock = new Clock();
  let toastTimer = 0;

  const account = createAccount({
    getSigns: () => app.saved,
    // A sync brought changes from the account: keep them, and refresh the list if it's showing.
    setSigns(list) {
      app.saved = list;
      storeSaved(list);
      if (current === 'saved') views.saved.enter();
    },
  });

  const app: App = {
    banner: draft ?? { id: newId(), text: '사랑해 ♥', style: { ...DEFAULT_STYLE } },
    saved,
    clock,
    account,
    setBanner(b: Banner) {
      app.banner = b;
      saveDraft(b);
    },
    setSaved(list: Banner[]) {
      const prev = app.saved;
      app.saved = stampChanges(prev, list);
      storeSaved(app.saved);
      account.noteChange(prev, app.saved);
    },
    show(o) {
      display.open(o);
    },
    go(tab: Tab) {
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
      switchTo(tab);
    },
    openAccount() {
      if (current !== 'account' && current !== 'join') lastTab = current ?? 'sign';
      switchTo('account');
    },
    toast(msg: string) {
      const t = $(root, '.toast');
      t.textContent = msg;
      t.classList.add('on');
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => t.classList.remove('on'), 2600);
    },
  };

  const join = joinView(app, $(root, '#v-join'), () => app.go('sign'));
  const views: Record<Tab | 'join' | 'account', View> = {
    sign: editorView(app, $(root, '#v-sign')),
    saved: savedView(app, $(root, '#v-saved')),
    group: groupView(app, $(root, '#v-group'), (code) => {
      location.hash = 'g=' + code;
    }),
    join,
    account: accountView(app, $(root, '#v-account'), () => app.go(lastTab)),
  };
  type ViewId = keyof typeof views;
  let current: ViewId | null = null;
  let lastTab: Tab = 'sign';

  function switchTo(v: ViewId) {
    if (current) views[current].leave();
    for (const id of Object.keys(views)) $(root, `#v-${id}`).hidden = id !== v;
    root.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.setAttribute('aria-current', String(b.dataset.tab === v)));
    current = v;
    views[v].enter();
    window.scrollTo(0, 0);
  }

  const display = createDisplay($(root, '.display'), clock, () => current && views[current].enter());

  function route() {
    const code = groupCodeFromHash(location.hash);
    if (code) {
      join.load(code, decodeGroup(code));
      switchTo('join');
    } else if (!current || current === 'join') switchTo('sign');
  }

  // Header: "Sign in", or the signed-in person's initial.
  const acctBtn = $<HTMLButtonElement>(root, '.acct-btn');
  const drawAcctBtn = () => {
    acctBtn.hidden = !account.enabled || !account.ready;
    const u = account.user;
    acctBtn.classList.toggle('in', !!u);
    acctBtn.textContent = u ? (u.email?.[0] ?? '♥').toUpperCase() : 'Sign in';
    acctBtn.setAttribute('aria-label', u ? 'Your account' : 'Sign in to back up your signs');
  };
  account.on(() => {
    drawAcctBtn();
    if (current === 'saved') views.saved.enter(); // the backup nudge depends on it
  });
  drawAcctBtn();
  acctBtn.addEventListener('click', () => app.openAccount());
  window.addEventListener('hashchange', route);

  root.querySelector('.tabs')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
    if (b) app.go(b.dataset.tab as Tab);
  });

  const install = $(root, '.install');
  install.hidden = !(platform.isIOS && !platform.isInstalled && readFlag('installTip') !== 'off');
  install.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-act="dismiss"]')) {
      install.hidden = true;
      writeFlag('installTip', 'off');
    }
  });

  route();
}

Promise.all([loadDraft(), loadSaved()]).then(([draft, saved]) => start(draft, saved));

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    /* offline support unavailable here; the app still works online */
  });
}
