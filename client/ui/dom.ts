import { tr } from '../i18n.ts';

type Child = Node | string | null | false;

const present = (child: Child): child is Node | string => child !== null && child !== false;
/** Every piece of text put on screen passes here, so this is where it is translated. */
const localized = (child: Node | string): Node | string => (typeof child === 'string' ? tr(child) : child);

/** Build an element. Text always goes through textContent, never innerHTML. */
export function h(tag: string, className = '', ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.append(...children.filter(present).map(localized));
  return el;
}

/** Text shown exactly as given: player names are never translated. */
export const raw = (text: string): Text => document.createTextNode(text);

export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id} in index.html`);
  return el as T;
}

export function setChildren(parent: HTMLElement, children: readonly Child[]): void {
  parent.replaceChildren(...children.filter(present).map(localized));
}
