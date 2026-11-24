import { getLang, setLang, tr } from '../i18n.ts';
import type { Lang } from '../i18n.ts';

const PAGE_TITLE = '转正倒计时';
const HTML_LANG: Record<Lang, string> = { zh: 'zh-CN', en: 'en' };

/**
 * Text written straight into index.html. An element marked `data-i18n` keeps its
 * original (Chinese) text in that attribute the first time through, so it can be
 * shown in either language afterwards; `data-i18n-placeholder` holds the original placeholder.
 */
export function localizeStatic(): void {
  document.documentElement.lang = HTML_LANG[getLang()];
  document.title = tr(PAGE_TITLE);
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const source = el.dataset.i18n || el.textContent || '';
    el.dataset.i18n = source;
    el.textContent = tr(source);
  }
  for (const el of document.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')) {
    el.placeholder = tr(el.dataset.i18nPlaceholder ?? '');
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === getLang()));
  }
}

/** Wire the 中文 / English buttons on the menu; `onChange` runs after the page text has been redone. */
export function initLanguageSwitch(onChange: () => void): void {
  localizeStatic();
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) {
    button.addEventListener('click', () => {
      const lang = button.dataset.lang;
      if ((lang !== 'zh' && lang !== 'en') || lang === getLang()) return;
      setLang(lang);
      localizeStatic();
      onChange();
    });
  }
}
