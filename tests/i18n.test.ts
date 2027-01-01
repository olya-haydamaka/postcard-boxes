import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { EXPORT_WORDS } from '@boxes/commands';
import type { Dict, Fmt, IssueVars } from '../apps/web/src/i18n/dict.ts';
import { en } from '../apps/web/src/i18n/en.ts';
import { exportWords, TOUCH_LANGS } from '../apps/web/src/i18n/index.ts';
import { uk } from '../apps/web/src/i18n/uk.ts';

/**
 * The app's words are design v2's, verbatim (docs/spec.md: "Copy the look, the copy and the behaviour exactly"). The
 * prototype's own string files run in a sandbox here; every string and every string function of the app must give
 * the same text for the same input. The amendments A7, A8, A11, A13 and A14 (docs/decisions.md), the texts for what the
 * prototype never had (A12 – A17) and two engine messages are the only differences, and they are asserted as such.
 */
const SRC = resolve(import.meta.dirname, '../docs/prototype/src');
const read = (f: string) => readFileSync(resolve(SRC, f), 'utf8');

type Any = Record<string, unknown>;
const sandbox: { window: Any; PB3D: Any; PBE: Any; PBD: Any } = { window: {}, PB3D: { mini: () => '' }, PBE: {}, PBD: {} };
vm.createContext(sandbox);
for (const f of ['pb-i18n.js', 'pb2-i18n.js', 'pb2-about.js']) vm.runInContext(read(f), sandbox);
const W = sandbox.window as { PB_I18N: Record<string, Any>; PB2_I18N: Record<string, Any>; PB2_ABOUT: { S: Record<string, Any> } };

/** The prototype's formatter (pb2-app.js F), so both sides format numbers the same way. */
function protoF(lang: 'uk' | 'en', T: Dict): Fmt {
  const loc = lang === 'uk' ? 'uk-UA' : 'en-GB';
  const F: Fmt = {
    n: (v, d = 2) => new Intl.NumberFormat(loc, { maximumFractionDigits: d, useGrouping: false }).format(+v),
    n1: (v) => new Intl.NumberFormat(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false }).format(+v),
    mm: (v, d = 2) => `${F.n(v, d)}\u00a0${lang === 'uk' ? 'мм' : 'mm'}`,
    g: (v) => `${F.n(v, 0)}\u00a0${lang === 'uk' ? 'г' : 'g'}`,
    kg: (v) => `${new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).format(v / 1000)}\u00a0${lang === 'uk' ? 'кг' : 'kg'}`,
    pl: (n, forms) => {
      const r = new Intl.PluralRules(lang).select(n);
      if (lang === 'uk') return forms[{ one: 0, few: 1, many: 2, other: 3 }[r as 'one'] ?? 2]!;
      return r === 'one' ? forms[0]! : forms[1]!;
    },
    sides: (s) => s.map((x) => T.side[x as 'N']).join(', '),
    fam: (id) => T.fam[id] ?? id,
    field: (k) => k,
  };
  return F;
}

const V: IssueVars = { ai: 3, bi: 7, wa: 113.52, wb: 128.32, i: 5, want: '07', got: '09', lw: 630.27, ld: 443.05, dw: 518, dd: 455, bh: 104.2, dh: 100, fam: 'postcard_a6', ph: 149.2, above: 45, min: 58.8, n: 4, max: 3, len: 46.52, sides: ['E', 'W'], w: 230.5, d: 120, h: 104.2, field: 'width', face: 'N' };

/** Sample arguments for every string function (both languages get the same, with each language's formatter). */
const ARGS: Record<string, (F: Fmt) => unknown[][]> = {
  undoTip: () => [['Поставлено коробку'], [undefined]],
  redoTip: () => [['x'], [undefined]],
  zip: () => [[6], [0]],
  zipBusy: (F) => [[2, 6, F], [1, 1, F]],
  zipDone: (F) => [[6, F], [1, F]],
  zipOffErr: (F) => [[1, F], [2, F], [5, F]],
  drawerLabel: (F) => [[{ width: 518, depth: 455, height: 160 }, F], [{ width: 518.5, depth: 400 }, F]],
  freeDims: (F) => [[513.48, 443.05, F]],
  armed: () => [['Конверти 119 мм']],
  selN: (F) => [[1, F], [2, F], [5, F], [21, F]],
  selBox: () => [[3]],
  removedN: (F) => [[1, F], [3, F], [5, F]],
  copied: (F) => [[1, F], [2, F], [5, F]],
  gGroup: (F) => [[2, F], [5, F]],
  gJoints: (F) => [[0, F], [1, F], [2, F], [5, F]],
  filled: (F) => [[1, F], [32, F]],
  badge2: (F) => [[{ boxes: 32, joints: 56, loose: 3 }, F], [{ boxes: 1, joints: 1, loose: 1 }, F], [{ boxes: 2, joints: 0, loose: 5 }, F]],
  totals: (F) => [[{ boxes: 32, files: 6, massG: 2790 }, F], [{ boxes: 1, files: 1, massG: 89 }, F]],
  dlStl: () => [['postcard_a6_09_interior.stl']],
  v3Ok: () => [['10,8 мм']],
  v3Over: () => [['3,2 мм']],
  v3BoxOver: () => [['4,2 мм']],
  lockHead: () => [['8,0', '8,5']],
};

/** Words that sit inline in the prototype's code, not in its string files. */
function inline(lang: 'uk' | 'en') {
  const app = read('pb2-app.js');
  const legend: Record<string, string> = {};
  const key: Record<string, string> = { rail: 'rail', slot: 'slot', jt: 'joint', lo: 'loose', pr: 'problem' };
  for (const m of app.matchAll(/<i class="(\w+)"><\/i>\$\{uk\(\)\?'([^']+)':'([^']+)'\}/g)) legend[key[m[1]!]!] = lang === 'uk' ? m[2]! : m[3]!;
  const fam: Record<string, string> = {};
  for (const m of read('pb-engine.js').matchAll(/(\w+):\{kind:'\w+',uk:'([^']+)',en:'([^']+)'/g)) fam[m[1]!] = lang === 'uk' ? m[2]! : m[3]!;
  const tray = /famTitle\(f\)\{return f\.type==='tray'\?`\$\{uk\(\)\?'([^']+)':'([^']+)'\}/.exec(app)!;
  fam['tray'] = lang === 'uk' ? tray[1]! : tray[2]!;
  return { legend, fam };
}

const AMENDED: Record<string, Record<string, string>> = {
  // docs/decisions.md A7 and A8
  uk: {
    boxP: 'Одна коробка — тонкі стінки, дно й перегородка всередині. На кожній стінці із замком — зелена Т-рейка ближче до одного краю й коралевий Т-паз ближче до другого: дві коробки сходяться рейкою до паза. Інструмент сам вирішує, на яких стінках вони потрібні.',
    holdNote: 'Оцінка, не виміряно. Замок не розрахований на те, щоб переносити з’єднані коробки, коли вони повні: піднімайте набір знизу.',
  },
  en: {
    boxP: 'One box: thin walls, a floor and a separator inside. Each wall with a lock carries a green T-rail near one end and a coral T-slot near the other, so two boxes meet rail to slot. The tool decides which walls need them.',
    holdNote: 'Estimate, unverified. The lock is not made to carry joined boxes when they are full: lift the set from below.',
  },
};
/** docs/decisions.md A11: design v2 has no columns to add. */
const AMENDED_COPY: Record<string, Record<string, string>> = {
  uk: { zipOffEmpty: 'Розкладка порожня: додайте коробку або заповніть шухляду.' },
  en: { zipOffEmpty: 'The layout is empty: add a box or fill the drawer.' },
};
/** docs/decisions.md A13: the ZIP also holds a drawing of the plan. */
const AMENDED_FN: Record<string, (theirs: string) => string> = { zipDone: (s) => s.replace('README.txt, ', 'README.txt, plan.svg, ') };
/** Texts for what the prototype never had (docs/decisions.md A12 – A18). */
const ADDED = ['openedOver', 'linkBad', 'fileBad', 'unread', 'readme', 'range', 'buildFailed', 'mf', 'mfTip', 'mfDone', 'v3Failed', 'failed', 'touch'];
/** Engine checks the prototype never showed (D51, D56), in the app's words, for the sample data below (wall N, max 3). */
const NEW_ISSUES: Record<string, Record<string, string>> = {
  uk: { 'box.sets.invalid': 'Замки на стінці Пн накладаються або виходять за її межі.', 'project.tooManyBoxes': 'План вміщує щонайбільше 3 коробок.' },
  en: { 'box.sets.invalid': 'The locks on wall N overlap or run past it.', 'project.tooManyBoxes': 'A plan holds at most 3 boxes.' },
};

describe.each([
  ['uk', uk],
  ['en', en],
] as const)('the %s copy is the prototype\'s', (lang, T) => {
  const proto = { ...W.PB_I18N[lang], ...W.PB2_I18N[lang] } as Any;
  const F = protoF(lang, T);

  it('every string and list, word for word (A11 amends one)', () => {
    for (const k of ADDED) expect([k, k in T, proto[k]]).toEqual([k, true, undefined]);
    for (const [k, v] of Object.entries(T)) {
      if ([...ADDED, 'legend', 'fam', 'about', 'issue', 'cmd2', 'side', 'sym'].includes(k) || typeof v === 'function') continue;
      expect([k, v], k).toEqual([k, AMENDED_COPY[lang]![k] ?? proto[k]]);
    }
    for (const [k, v] of Object.entries(AMENDED_COPY[lang]!)) expect([k, v]).not.toEqual([k, proto[k]]);
    const { open, ...steps } = T.cmd2; // opening a project is a step of the app's own (A12)
    expect(open).not.toBe('');
    expect(steps).toEqual(proto['cmd2']);
    expect(T.side).toEqual(proto['side']);
    expect(T.sym).toEqual(proto['sym']);
    const { legend, fam } = inline(lang);
    expect(T.legend).toEqual(legend);
    // the type names the app shows (v2 titles a tray «Лоток» plus its size, never the v1 stock tray's name)
    for (const [id, title] of Object.entries(T.fam)) expect([id, title]).toEqual([id, fam[id]]);
  });

  it('every string function gives the same text for the same input', () => {
    for (const [k, v] of Object.entries(T)) {
      if (typeof v !== 'function' || ADDED.includes(k)) continue;
      const args = ARGS[k];
      expect(args, `sample arguments for ${k}`).toBeDefined();
      const theirs = proto[k] as (...a: unknown[]) => string;
      const want = AMENDED_FN[k] ?? ((s: string) => s);
      for (const a of args!(F)) expect([k, (v as (...x: unknown[]) => string)(...a)]).toEqual([k, want(theirs(...a))]);
      if (AMENDED_FN[k]) expect(want(theirs(...args!(F)[0]!))).not.toBe(theirs(...args!(F)[0]!));
    }
  });

  it('every issue text, for the same data (the app maps the engine\'s fields to these, A9)', () => {
    const theirs = { ...(proto['issue'] as Any), ...(proto['issue2'] as Any) } as Record<string, (v: IssueVars, F: Fmt) => string>;
    for (const [code, fn] of Object.entries(T.issue)) {
      const confirmed = NEW_ISSUES[lang]![code];
      if (confirmed !== undefined) {
        expect([code, theirs[code]]).toEqual([code, undefined]);
        expect([code, fn(V, F)]).toEqual([code, confirmed]);
        continue;
      }
      expect(theirs[code], code).toBeDefined();
      expect([code, fn(V, F)]).toEqual([code, theirs[code]!(V, F)]);
    }
    for (const code of Object.keys(NEW_ISSUES[lang]!)) expect(T.issue, code).toHaveProperty([code]);
    // A14: the prototype's one form of the verb is wrong for one column
    const one = T.issue['drawer.tooManyEnvelopeColumns']!({ ...V, n: 1, max: 0 }, F);
    expect(one).toBe(lang === 'uk' ? '1 колонка конвертів не вміщається; щонайбільше — 0.' : '1 envelope column doesn’t fit; at most 0.');
  });

  it('on a touch screen no text names a key, the mouse or the panel on the right (A17)', () => {
    const MOUSE = /Shift|Ctrl|Esc|Delete|[Кк]олес|[Кк]ла[цс]|праворуч|[Cc]lick|[Ww]heel|[Ss]croll|on the right/;
    // only a mouse and a keyboard reach these: several boxes at once, a copy, a tooltip; the rest is about the locks' click
    const SKIP = ['fitTip', 'multiShort', 'multiHint', 'copied', 'about', 'rTabCap', 'v3SideCap', 'tabLabel', 'sym', 'settingsLines', 'assemblyLines', 'touch'];
    const say = (k: string, v: unknown): string[] =>
      typeof v === 'string' ? [v] : typeof v === 'function' ? (ARGS[k]?.(F) ?? []).map((a) => (v as (...x: unknown[]) => string)(...a)) : v && typeof v === 'object' ? Object.values(v).flatMap((x) => say(k, x)) : [];
    for (const [k, v] of Object.entries(TOUCH_LANGS[lang])) if (!SKIP.includes(k)) for (const text of say(k, v)) expect([k, MOUSE.test(text), text]).toEqual([k, false, text]);
    // and each of its texts replaces one that does
    for (const k of Object.keys(T.touch)) expect([k, say(k, T[k as keyof Dict]).some((t) => MOUSE.test(t) || /Перетягніть сюди|Drag/.test(t))]).toEqual([k, true]);
  });

  it('the ZIP\'s README is in the reader\'s language; in English it is the one agents get (A13)', () => {
    const w = exportWords(T, F);
    const text = JSON.stringify([w, w.counts(32, 6), w.rules('x', '1'), w.turned(180), w.untestedLine('utility_tray_29_2u', '')]);
    if (lang === 'uk') expect(text.replace(/plan\.svg|postcard-boxes|utility_tray_29_2u|PETG/g, '')).not.toMatch(/[a-z]{4,}.*[a-z]{4,} [a-z]{4,}/);
    else {
      expect(JSON.stringify(w)).toBe(JSON.stringify({ ...w, ...EXPORT_WORDS }));
      expect([w.counts(1, 1), w.counts(32, 6)]).toEqual(['1 box · 1 file', '32 boxes · 6 files']);
    }
  });

  it('«Про систему», with the two amendments (A7, A8)', () => {
    const S = W.PB2_ABOUT.S[lang] as Any;
    for (const [k, v] of Object.entries(T.about)) {
      const want = AMENDED[lang]![k] ?? S[k];
      expect([k, v]).toEqual([k, want]);
    }
    expect(AMENDED[lang]!['boxP']).not.toBe(S['boxP']);
    expect(AMENDED[lang]!['holdNote']).not.toBe(S['holdNote']);
  });
});
