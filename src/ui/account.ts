import type { SyncStatus } from '../account/sync';
import { $, esc, type App, type View } from './kit';

const PROVIDER: Record<string, string> = { apple: 'Apple', google: 'Google', email: 'email' };

export function ago(t: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return new Date(t).toLocaleDateString();
}

export function statusText(s: SyncStatus): { tone: 'ok' | 'busy' | 'warn'; text: string } {
  switch (s.state) {
    case 'ok':
      return { tone: 'ok', text: `Your signs are backed up · ${ago(s.at)}` };
    case 'syncing':
      return { tone: 'busy', text: 'Backing up…' };
    case 'offline':
      return { tone: 'warn', text: 'No connection. Your signs are safe on this phone and will back up when you’re online.' };
    case 'error':
      return { tone: 'warn', text: `Couldn’t back up just now. ${s.message}` };
    default:
      return { tone: 'busy', text: '' };
  }
}

const APPLE =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="none" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>';
const GOOGLE =
  '<svg viewBox="0 0 48 48" aria-hidden="true"><g stroke="none"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></g></svg>';

type Step = { kind: 'start' } | { kind: 'code'; email: string; sentAt: number };

export function accountView(app: App, root: HTMLElement, back: () => void): View {
  const acct = app.account;
  let step: Step = { kind: 'start' };
  let shown: string | null = null; // which screen is drawn: redraw only when it changes
  let off: (() => void) | null = null;
  let tick = 0;

  const err = (msg = '') => {
    const e = root.querySelector<HTMLElement>('.err');
    if (e) {
      e.textContent = msg;
      e.hidden = !msg;
    }
  };

  async function busy<T>(btn: HTMLButtonElement | null, work: () => Promise<T>): Promise<T | undefined> {
    err();
    if (btn) btn.disabled = true;
    try {
      return await work();
    } catch (e) {
      err(e instanceof Error ? e.message : String(e));
      return undefined;
    } finally {
      if (btn?.isConnected) btn.disabled = false;
    }
  }

  const head = `<button type="button" class="link back" data-act="back">‹ Back</button>`;

  function drawSignedOut() {
    if (step.kind === 'code') {
      root.innerHTML = `${head}
        <h1>Check your email</h1>
        <p class="note">We sent a code to <b>${esc(step.email)}</b>. It can take a minute to arrive.</p>
        <form class="acct-form" data-form="code">
          <label class="lbl" for="a-code">Code</label>
          <input id="a-code" class="txt code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="10" required>
          <p class="err" role="alert" hidden></p>
          <button type="submit" class="btn primary big">Sign in</button>
        </form>
        <div class="row">
          <button type="button" class="btn sm ghost" data-act="resend" disabled>Send a new code</button>
          <button type="button" class="btn sm ghost" data-act="restart">Use a different email</button>
        </div>`;
      const resend = $<HTMLButtonElement>(root, '[data-act="resend"]');
      const sentAt = step.sentAt;
      clearInterval(tick);
      const update = () => {
        const left = Math.ceil(60 - (Date.now() - sentAt) / 1000);
        resend.disabled = left > 0;
        resend.textContent = left > 0 ? `Send a new code (${left}s)` : 'Send a new code';
        if (left <= 0) clearInterval(tick);
      };
      update();
      tick = window.setInterval(update, 1000);
      $<HTMLInputElement>(root, '#a-code').focus();
      return;
    }
    root.innerHTML = `${head}
      <h1>Your account</h1>
      <p class="note">Optional. Sign in to back up your saved signs and get them on any phone. Everything else works without an account.</p>
      <div class="providers" hidden>
        <button type="button" class="btn big social apple" data-provider="apple" hidden>${APPLE}Continue with Apple</button>
        <button type="button" class="btn big social" data-provider="google" hidden>${GOOGLE}Continue with Google</button>
        <p class="or"><span>or</span></p>
      </div>
      <form class="acct-form" data-form="email">
        <label class="lbl" for="a-email">Email</label>
        <input id="a-email" class="txt" type="email" name="email" autocomplete="email" inputmode="email" placeholder="you@example.com" required>
        <p class="err" role="alert" hidden></p>
        <button type="submit" class="btn primary big">Email me a code</button>
        <small>We’ll email you a code to sign in. No password needed.</small>
      </form>`;
    const redirectErr = acct.takeRedirectError();
    if (redirectErr) err(redirectErr);
    void acct.providers().then((p) => {
      if (!p.apple && !p.google) return;
      $(root, '.providers').hidden = false;
      $(root, '[data-provider="apple"]').hidden = !p.apple;
      $(root, '[data-provider="google"]').hidden = !p.google;
    });
  }

  function drawSignedIn() {
    const u = acct.user!;
    root.innerHTML = `${head}
      <h1>Your account</h1>
      <p class="sync-status" role="status"></p>
      <div class="field">
        <label class="lbl" for="a-name">Your name <small>optional, only you see it</small></label>
        <input id="a-name" class="txt" maxlength="40" autocomplete="nickname" placeholder="e.g. Minji">
      </div>
      <p class="note">Signed in with ${PROVIDER[u.provider] ?? esc(u.provider)}${u.email ? ` · ${esc(u.email)}` : ''}</p>
      <p class="err" role="alert" hidden></p>
      <div class="row">
        <button type="button" class="btn sm" data-act="sync">Back up now</button>
        <button type="button" class="btn sm ghost" data-act="signout">Sign out</button>
      </div>
      <h2>DELETE ACCOUNT</h2>
      <p class="note">Deletes your account and the backup of your signs for good. Signs on this phone stay.</p>
      <button type="button" class="btn sm ghost danger" data-act="ask-delete">Delete my account…</button>
      <form class="confirm" data-form="delete" hidden>
        <label class="lbl" for="a-del">Type DELETE to confirm</label>
        <input id="a-del" class="txt" autocomplete="off" autocapitalize="characters" spellcheck="false">
        <button type="submit" class="btn danger" disabled>Delete my account</button>
      </form>`;
    drawStatus();
    const name = $<HTMLInputElement>(root, '#a-name');
    void acct.displayName().then((n) => {
      if (document.activeElement !== name) name.value = n;
    }, () => {});
  }

  function drawStatus() {
    const el = root.querySelector<HTMLElement>('.sync-status');
    if (!el) return;
    const s = statusText(acct.status);
    el.className = `sync-status ${s.tone}`;
    el.textContent = s.text;
  }

  function draw() {
    const key = !acct.ready ? 'loading' : acct.user ? `in:${acct.user.id}` : `out:${step.kind}`;
    if (key === shown) return drawStatus();
    shown = key;
    clearInterval(tick);
    if (key === 'loading') root.innerHTML = `${head}<h1>Your account</h1><p class="note">One moment…</p>`;
    else if (acct.user) drawSignedIn();
    else drawSignedOut();
  }

  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const btn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (form.dataset.form === 'email') {
      const email = (form.elements.namedItem('email') as HTMLInputElement).value.trim();
      const ok = await busy(btn, () => acct.sendCode(email).then(() => true));
      if (ok) {
        step = { kind: 'code', email, sentAt: Date.now() };
        draw();
      }
    } else if (form.dataset.form === 'code' && step.kind === 'code') {
      const code = (form.elements.namedItem('code') as HTMLInputElement).value.replace(/\D/g, '');
      const ok = await busy(btn, () => acct.verifyCode((step as { email: string }).email, code).then(() => true));
      if (ok) {
        step = { kind: 'start' };
        app.toast('Signed in. Backing up your signs…');
      }
    } else if (form.dataset.form === 'delete') {
      const ok = await busy(btn, () => acct.deleteAccount().then(() => true));
      if (ok) app.toast('Your account was deleted. Your signs are still on this phone.');
    }
  });

  root.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === 'a-del') $<HTMLButtonElement>(root, '[data-form="delete"] button').disabled = el.value.trim().toUpperCase() !== 'DELETE';
    if (el.id === 'a-code' && el.value.replace(/\D/g, '').length >= 6 && el.value.length === el.maxLength) el.form?.requestSubmit();
  });

  root.addEventListener('change', async (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id !== 'a-name') return;
    const ok = await busy(null, () => acct.setDisplayName(el.value).then(() => true));
    if (ok) app.toast('Name saved');
  });

  root.addEventListener('click', async (e) => {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'back') back();
    else if (el.dataset.provider) await busy(el, () => acct.signInWith(el.dataset.provider as 'apple' | 'google'));
    else if (act === 'restart') {
      step = { kind: 'start' };
      draw();
    } else if (act === 'resend' && step.kind === 'code') {
      const email = step.email;
      const ok = await busy(el, () => acct.sendCode(email).then(() => true));
      if (ok) {
        step = { kind: 'code', email, sentAt: Date.now() };
        shown = null;
        draw();
        app.toast('New code sent');
      }
    } else if (act === 'sync') await busy(el, () => acct.syncNow());
    else if (act === 'signout') {
      const ok = await busy(el, () => acct.signOut().then(() => true));
      if (ok) app.toast('Signed out. Your signs are still on this phone.');
    } else if (act === 'ask-delete') {
      el.hidden = true;
      $(root, '[data-form="delete"]').hidden = false;
      $<HTMLInputElement>(root, '#a-del').focus();
    }
  });

  return {
    enter() {
      shown = null;
      draw();
      off = acct.on(draw);
      void acct.open().catch(() => {});
    },
    leave() {
      off?.();
      off = null;
      clearInterval(tick);
    },
  };
}
