import { LANGS, detectLang, translate } from '../core/translate';
import type { Lang } from '../data/content';
import type { App } from './kit';

/** "Translate to: English | 한국어 | 日本語", with the message's current language marked. */
export function langRow(text: string): string {
  const cur = detectLang(text);
  return `<div class="langs" role="group" aria-label="Translate the message">
    <span>Translate</span>${LANGS.map(
      (l) => `<button type="button" data-lang="${l.id}" aria-pressed="${l.id === cur}" lang="${l.id}">${l.label}</button>`,
    ).join('')}</div>`;
}

export function refreshLangRow(root: ParentNode, text: string) {
  const cur = detectLang(text);
  root.querySelectorAll<HTMLElement>('.langs [data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === cur)));
}

/** Handle a click on a language button. Returns true if it was one. */
export async function onLangClick(
  el: HTMLElement, app: App, getText: () => string, setText: (t: string) => void,
): Promise<boolean> {
  const to = el.dataset.lang as Lang | undefined;
  if (!to) return false;
  const text = getText();
  if (detectLang(text) === to) return true;
  const row = el.closest('.langs');
  row?.classList.add('busy');
  el.setAttribute('aria-busy', 'true');
  const res = await translate(text, to);
  row?.classList.remove('busy');
  el.removeAttribute('aria-busy');
  if (!res.ok) {
    app.toast(res.reason);
    return true;
  }
  setText(res.text);
  if (res.source === 'ai') app.toast('Translated by AI. If you can, ask a fluent friend to check it');
  return true;
}
