export type Translate = (text: string) => string;

/** A pattern for a string the game builds from a template, and how to say it in English. */
export interface Rule {
  readonly re: RegExp;
  readonly to: (match: RegExpExecArray, tr: Translate) => string;
}

export const rule = (re: RegExp, to: Rule['to']): Rule => ({ re, to });

export type Dictionary = Readonly<Record<string, string>>;

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
