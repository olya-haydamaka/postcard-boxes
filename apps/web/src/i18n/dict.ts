import type { ExportWords } from '@boxes/commands';

/**
 * The shape of a language (D40: English is the key source). The words are design v2's, copied verbatim from
 * docs/prototype/src/pb2-i18n.js, pb-i18n.js (what v2 reuses) and pb2-about.js. What docs/decisions.md amends (A7, A8,
 * A11, A13, A14) and what it adds (A12 – A18, the last block) are the only differences: tests/i18n.test.ts holds every
 * string to the prototype.
 */
export interface Fmt {
  /** A number in the reader's locale, at most `d` decimals, no grouping. */
  n(v: number, d?: number): string;
  /** One decimal, always. */
  n1(v: number): string;
  mm(v: number, d?: number): string;
  g(v: number): string;
  kg(v: number): string;
  /** The plural form for n: uk one/few/many/other, en one/other. */
  pl(n: number, forms: readonly string[]): string;
  /** Side letters as words: N, E → Пн, Сх. */
  sides(s: readonly string[]): string;
  /** A box type's title. */
  fam(id: string): string;
  field(k: string): string;
}

/** What the issue texts read (the stand-in engine's names, A9); the app fills them from the engine's issues. */
export interface IssueVars {
  readonly ai: number;
  readonly bi: number;
  readonly wa: number;
  readonly wb: number;
  readonly i: number;
  readonly want: string;
  readonly got: string;
  readonly lw: number;
  readonly ld: number;
  readonly dw: number;
  readonly dd: number;
  readonly bh: number;
  readonly dh: number;
  readonly fam: string;
  readonly ph: number;
  readonly above: number;
  readonly min: number;
  readonly n: number;
  readonly max: number;
  readonly len: number;
  readonly sides: readonly string[];
  readonly w: number;
  readonly d: number;
  readonly h: number;
  readonly field: string;
  readonly face: string;
}

/** The undoable steps, as the header's Undo/Redo tooltips name them (the prototype's cmd2, and opening a project). */
export type StepKind = 'resize' | 'copy' | 'type' | 'lock' | 'place' | 'move' | 'remove' | 'clear' | 'fill' | 'mode' | 'drawer' | 'open';

/** What only the ZIP's README says (A13); the rest of its words are the app's own (`exportWords`). */
export type ReadmeWords = Pick<ExportWords, 'counts' | 'rules' | 'printNote' | 'turned' | 'planNote' | 'untested' | 'untestedNote' | 'untestedLine'>;

/** The texts that name the mouse, a key or «праворуч», as a phone or a tablet shows them (A17). */
export type TouchWords = Pick<
  Dict,
  'cleared' | 'emptyPlan' | 'emptyPlanFree' | 'armedHint' | 'hintIdle' | 'hintEmptyDrawer' | 'hintEmptyFree' | 'selMore' | 'removedN' | 'boxesHint' | 'errNote' | 'v3Hint'
>;

export interface Totals {
  readonly boxes: number;
  readonly files: number;
  readonly massG: number;
}

export interface Dict {
  readonly title: string;
  readonly subtitle: string;
  readonly source: string;
  readonly undo: string;
  readonly redo: string;
  readonly undoTip: (s?: string) => string;
  readonly redoTip: (s?: string) => string;
  readonly zip: (n: number) => string;
  readonly zipBusy: (k: number, n: number, F: Fmt) => string;
  readonly zipDone: (n: number, F: Fmt) => string;
  readonly zipOffEmpty: string;
  readonly zipOffErr: (n: number, F: Fmt) => string;
  readonly tabPlan: string;
  readonly tab3d: string;
  readonly tabPrint: string;
  readonly clear: string;
  readonly cleared: string;
  readonly legend: { readonly rail: string; readonly slot: string; readonly joint: string; readonly loose: string; readonly problem: string };
  readonly fit: string;
  readonly fitTip: string;
  readonly front: string;
  readonly back: string;
  readonly drawerLabel: (dr: { readonly width: number; readonly depth: number; readonly height?: number }, F: Fmt) => string;
  readonly freeDims: (w: number, d: number, F: Fmt) => string;
  readonly emptyPlan: readonly string[];
  readonly emptyPlanFree: readonly string[];
  readonly armed: (t: string) => string;
  readonly armedHint: string;
  readonly stop: string;
  readonly hintIdle: string;
  readonly hintEmptyDrawer: string;
  readonly hintEmptyFree: string;
  readonly selN: (n: number, F: Fmt) => string;
  readonly selBox: (i: number) => string;
  readonly selMore: string;
  readonly multiShort: string;
  readonly multiHint: string;
  readonly remove: string;
  readonly removeAll: string;
  readonly done: string;
  readonly removedN: (n: number, F: Fmt) => string;
  readonly copied: (n: number, F: Fmt) => string;
  readonly gCopy: string;
  readonly gGroup: (n: number, F: Fmt) => string;
  readonly gJoints: (j: number, F: Fmt) => string;
  readonly rOccupied: string;
  readonly rOutside: string;
  readonly rNarrow: string;
  readonly snapRow: string;
  readonly snapAlign: string;
  readonly snapEdge: string;
  readonly secSpace: string;
  readonly modeDrawer: string;
  readonly modeFree: string;
  readonly dW: string;
  readonly dD: string;
  readonly dH: string;
  readonly optional: string;
  readonly fillEnv: string;
  readonly fill: string;
  readonly fillNote: string;
  readonly freeNote: string;
  readonly filled: (n: number, F: Fmt) => string;
  readonly secBoxes: string;
  readonly boxesHint: string;
  readonly trayTitle: string;
  readonly traySize: string;
  readonly trayTip: string;
  /** Box types as the palette names them. */
  readonly fam: Readonly<Record<string, string>>;
  readonly typeLabel: string;
  readonly sizeLabel: string;
  readonly trayW: string;
  readonly trayD: string;
  readonly resizeHint: string;
  readonly lockLabel: string;
  readonly lockAuto: string;
  readonly lockAll: string;
  readonly lockNone: string;
  readonly lockNote: string;
  readonly lockTooShort: string;
  readonly lockTooShortShort: string;
  readonly side: Readonly<Record<'N' | 'E' | 'S' | 'W', string>>;
  readonly secCheck: string;
  readonly badge2: (c: { readonly boxes: number; readonly joints: number; readonly loose: number }, F: Fmt) => string;
  readonly noProblems: string;
  readonly errNote: string;
  readonly empty: string;
  readonly secPrint: string;
  readonly openList: string;
  readonly totals: (t: Totals, F: Fmt) => string;
  readonly thFile: string;
  readonly thQty: string;
  readonly thEach: string;
  readonly thTotal: string;
  readonly stl: string;
  readonly dlStl: (f: string) => string;
  readonly share: string;
  readonly linkCopied: string;
  readonly saveProj: string;
  readonly projSaved: string;
  readonly openProj: string;
  readonly projOpened: string;
  readonly printSettings: string;
  readonly settingsLines: readonly string[];
  readonly assembly: string;
  readonly assemblyLines: readonly string[];
  readonly cmd2: Readonly<Record<StepKind, string>>;
  readonly issue: Readonly<Record<string, (v: IssueVars, F: Fmt) => string>>;
  readonly v3Front: string;
  readonly v3Side: string;
  readonly v3ShowContents: string;
  readonly v3ViewFront: string;
  readonly v3ViewIso: string;
  readonly v3ViewTop: string;
  readonly v3Hint: string;
  readonly v3FrontLbl: string;
  readonly v3Box: string;
  readonly v3Contents: string;
  readonly v3Clear: string;
  readonly v3FrontCap: string;
  readonly v3SideCap: string;
  readonly v3Empty: string;
  readonly v3NoH: string;
  readonly v3Ok: (v: string) => string;
  readonly v3Over: (v: string) => string;
  readonly v3BoxOver: (v: string) => string;
  /** No WebGL. */
  readonly failT: string;
  readonly about: {
    readonly btn: string;
    readonly title: string;
    readonly lead: string;
    readonly whyH: string;
    readonly why: readonly string[];
    readonly boxH: string;
    readonly boxP: string;
    readonly joinH: string;
    readonly joinP: string;
    readonly cap1: string;
    readonly cap2: string;
    readonly lockH: string;
    readonly lockP: string;
    readonly numH: string;
    readonly numP: string;
    readonly holdH: string;
    readonly holdV: string;
    readonly holdNote: string;
    readonly limitsH: string;
  };
  readonly sym: readonly (readonly [string, string, string])[];
  readonly limits: readonly string[];
  readonly rLockCap: string;
  readonly rTabCap: string;
  readonly lockHead: (h: string, s: string) => string;
  readonly wallA: string;
  readonly wallB: string;
  readonly protr: string;
  readonly stem: string;
  readonly minH: string;
  readonly tabAxis: string;
  readonly tabLabel: string;
  readonly tabTop: string;

  /** Opening a link or a project file (A12). */
  readonly openedOver: string;
  readonly linkBad: string;
  readonly fileBad: string;
  readonly unread: string;
  readonly readme: (F: Fmt) => ReadmeWords;
  /** A size out of range (A15). */
  readonly range: (label: string, min: number, max: number, F: Fmt) => string;
  /** What did not load or start (A16). */
  readonly buildFailed: string;
  readonly mf: string;
  readonly mfTip: string;
  readonly mfDone: (boxes: number, F: Fmt) => string;
  readonly v3Failed: string;
  readonly failed: { readonly title: string; readonly text: string; readonly button: string };
  readonly touch: TouchWords;
}
