import { AWAY } from './i18n/away.ts';
import { LIFT_EN, LIFT_RULES } from './i18n/lift.ts';
import { MINIGAMES } from './i18n/minigames.ts';
import { PROMPTS } from './i18n/prompts.ts';
import type { Dictionary, Rule } from './i18n/rule.ts';
import { CLIENT_RULES } from './i18n/rulesClient.ts';
import { AWAY_RULES } from './i18n/rulesAway.ts';
import { SERVER_RULES } from './i18n/rulesServer.ts';
import { SCENES } from './i18n/scenes.ts';
import { STORY } from './i18n/story.ts';
import { SUBWAY, SUBWAY_RULES } from './i18n/subway.ts';
import { TASKS_EN } from './i18n/tasks.ts';
import { TOASTS } from './i18n/toasts.ts';
import { UI } from './i18n/ui.ts';
import { MAP_SHORT, WORLD } from './i18n/world.ts';

export type Lang = 'zh' | 'en';

const DEFAULT_LANG: Lang = 'zh';
const STORAGE_KEY = 'zhuanzheng.lang';
const QUERY_PARAM = 'lang';
/** Lines with a countdown in them are all different; the cache is emptied rather than left to grow. */
const CACHE_LIMIT = 4000;
const CJK = /[一-鿿]/;

/** Every English dictionary, by domain. The game's own text (Chinese) is the key. */
export const DICTIONARIES: Readonly<Record<string, Dictionary>> = { ui: UI, world: WORLD, tasks: TASKS_EN, minigames: MINIGAMES, prompts: PROMPTS, toasts: TOASTS, scenes: SCENES, story: STORY, subway: SUBWAY, away: AWAY, lift: LIFT_EN };

const EXACT: ReadonlyMap<string, string> = new Map(Object.values(DICTIONARIES).flatMap((dict) => Object.entries(dict)));
/** Server lines first; the generic shapes at the end of the client rules catch what is left. */
const RULES: readonly Rule[] = [...LIFT_RULES, ...SUBWAY_RULES, ...SERVER_RULES, ...AWAY_RULES, ...CLIENT_RULES];

const isLang = (value: unknown): value is Lang => value === 'zh' || value === 'en';

/** `?lang=en` on the page address, when there is a page. */
function langFromQuery(): Lang | null {
  try {
    if (typeof location === 'undefined') return null;
    const value = new URLSearchParams(location.search).get(QUERY_PARAM);
    return isLang(value) ? value : null;
  } catch {
    return null;
  }
}

/** Private windows and node have no usable storage; the choice then lasts for this page only. */
function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function langFromStorage(): Lang | null {
  try {
    const value = storage()?.getItem(STORAGE_KEY);
    return isLang(value) ? value : null;
  } catch {
    return null;
  }
}

function remember(lang: Lang): void {
  try {
    storage()?.setItem(STORAGE_KEY, lang);
  } catch {
    // Nothing to do: the language still applies until the page is closed.
  }
}

function initialLang(): Lang {
  const asked = langFromQuery();
  // The game rewrites the address when a room opens, so a choice made there is kept.
  if (asked) remember(asked);
  return asked ?? langFromStorage() ?? DEFAULT_LANG;
}

let current: Lang = initialLang();
const cache = new Map<string, string>();

export const getLang = (): Lang => current;

export function setLang(lang: Lang): void {
  current = lang;
  cache.clear();
  remember(lang);
}

function translate(text: string): string {
  const exact = EXACT.get(text);
  if (exact !== undefined) return exact;
  for (const { re, to } of RULES) {
    const match = re.exec(text);
    if (match) return to(match, tr);
  }
  return text;
}

/**
 * The game's text is written in Chinese, and the server only ever sends Chinese.
 * `tr` turns a line into the chosen language at the moment it is shown: a
 * dictionary hit first, then the template rules. Unknown text comes back as it is.
 */
export function tr(text: string): string {
  if (current === 'zh' || !CJK.test(text)) return text;
  const cached = cache.get(text);
  if (cached !== undefined) return cached;
  const out = translate(text);
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(text, out);
  return out;
}

/** Room names as drawn on the minimap, where space is tight. */
export function trMap(text: string): string {
  return current === 'en' ? (MAP_SHORT[text] ?? tr(text)) : text;
}
