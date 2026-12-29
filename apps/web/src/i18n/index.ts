import type { ExportWords } from '@boxes/commands';
import type { Dict, Fmt } from './dict.ts';
import { en } from './en.ts';
import { uk } from './uk.ts';

export type { Dict, Fmt, IssueVars, StepKind } from './dict.ts';

/** Ukrainian by default, English second: the pair postcard-fronts checks (D40). */
export const LANGS = { uk, en } as const satisfies Record<string, Dict>;
export type Lang = keyof typeof LANGS;
/** The same words on a screen used by hand: no mouse, no keyboard (A17). */
export const TOUCH_LANGS: Readonly<Record<Lang, Dict>> = { uk: { ...uk, ...uk.touch }, en: { ...en, ...en.touch } };
export const LANG_NAMES: Readonly<Record<Lang, string>> = { uk: 'Українська', en: 'English' };
/** The design's storage key for the language (docs/spec.md "Storage"). */
export const LANG_KEY = 'haydamaka-boxes-lang';

export const isLang = (v: unknown): v is Lang => typeof v === 'string' && Object.hasOwn(LANGS, v);

export function readLang(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return isLang(v) ? v : 'uk';
  } catch {
    return 'uk';
  }
}

export function storeLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // private mode: the choice lasts for this page only
  }
}

const NBSP = '\u00a0';

/** Numbers, units and plurals as the prototype writes them (pb2-app.js F): no grouping, a no-break space before units. */
export function fmt(lang: Lang): Fmt {
  const T = LANGS[lang];
  const loc = lang === 'uk' ? 'uk-UA' : 'en-GB';
  const num = (o: Intl.NumberFormatOptions) => new Intl.NumberFormat(loc, { useGrouping: false, ...o });
  const rules = new Intl.PluralRules(lang);
  const F: Fmt = {
    n: (v, d = 2) => num({ maximumFractionDigits: d }).format(+v),
    n1: (v) => num({ minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(+v),
    mm: (v, d = 2) => `${F.n(v, d)}${NBSP}${lang === 'uk' ? 'мм' : 'mm'}`,
    g: (v) => `${F.n(v, 0)}${NBSP}${lang === 'uk' ? 'г' : 'g'}`,
    kg: (v) => `${num({ minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v / 1000)}${NBSP}${lang === 'uk' ? 'кг' : 'kg'}`,
    pl: (n, forms) => {
      const r = rules.select(n);
      if (lang === 'uk') return forms[{ one: 0, few: 1, many: 2, other: 3, zero: 2, two: 1 }[r]] ?? forms[2] ?? '';
      return (r === 'one' ? forms[0] : forms[1]) ?? '';
    },
    sides: (s) => s.map((x) => T.side[x as 'N'] ?? x).join(', '),
    fam: (id) => T.fam[id] ?? id,
    field: (k) => k,
  };
  return F;
}

/** The words of the print files' README and drawing, in the reader's language (A13). */
export function exportWords(T: Dict, F: Fmt): ExportWords {
  return {
    ...T.readme(F),
    title: T.title,
    printList: T.tabPrint,
    plan: T.tabPlan,
    settings: T.printSettings,
    settingsLines: T.settingsLines,
    assembly: T.assembly,
    assemblyLines: T.assemblyLines,
    front: T.front,
    back: T.back,
  };
}
