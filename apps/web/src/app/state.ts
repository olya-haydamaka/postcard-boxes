import {
  defaultEnvironment,
  loadProject,
  newProject,
  readLink,
  Session,
  type Actor,
  type DerivedProject,
  type DispatchResult,
  type JournalEntry,
  type Project,
} from '@boxes/commands';
import { fmt, LANGS, readLang, storeLang, TOUCH_LANGS, type Dict, type Fmt, type Lang, type StepKind } from '../i18n/index.ts';

/** The design's storage key for the project (docs/spec.md "Storage"). */
export const PROJECT_KEY = 'haydamaka-boxes-v2';
/** Where a saved plan this version can't open is kept, so the next save doesn't lose it (D55). */
const UNREAD_KEY = `${PROJECT_KEY}-unread`;
/** The palette, in the design's order; a tray of any size comes last. */
export const PALETTE = ['postcard_a6', 'postcard_a6_open', 'envelope_119', 'envelope_119_1u'] as const;
/** The person in the app; an agent would be named after its MCP client. */
export const ME: Actor = { kind: 'human', name: 'app' };

export type Tab = 'plan' | '3d' | 'print';
export type Section = 'space' | 'boxes' | 'check' | 'print' | 'sel';

/** The step each command is, as the Undo/Redo tooltips name it (the prototype's cmd2). */
const STEP: Readonly<Record<string, StepKind>> = {
  'box.place': 'place',
  'box.move': 'move',
  'box.copy': 'copy',
  'box.remove': 'remove',
  'box.lock': 'lock',
  'box.retype': 'type',
  'tray.resize': 'resize',
  'layout.clear': 'clear',
  'drawer.fit': 'fill',
  'space.set': 'mode',
  'drawer.set': 'drawer',
  'project.load': 'open',
};

/** What the reader sees and is doing; nothing here is part of the project. */
export interface View {
  tab: Tab;
  /** 1 = the whole plan fits the stage. */
  zoom: number;
  /** Selected box ids; `sel` is the one the inspector shows. */
  sels: number[];
  sel: number | null;
  /** A palette tile armed for placing with clicks. */
  armed: string | null;
  /** The problem whose boxes are highlighted. */
  selIssue: number | null;
  open: Record<Section, boolean>;
  about: boolean;
  /** The fill's envelope-column stepper (0 – 3). */
  env: number;
  /** What is being built for a download, the ZIP or the 3MF, and how far it is. */
  exporting: { what: 'zip' | '3mf'; k: number; n: number } | null;
}

interface Saved {
  readonly project: unknown;
  readonly env?: number;
}

/** What the browser keeps; null when it keeps nothing (private mode, storage turned off). */
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // private mode or full storage: the plan lasts for this page only
  }
}

const LINK = /#p=/;
/** Takes the link out of the address: the plan in view is no longer the one it holds. */
const dropLink = () => history.replaceState(null, '', location.pathname + location.search);

/** Makes room for an empty plan when the app can't start with the saved one, or with the one in the address. */
export function setAside(): void {
  const raw = read(PROJECT_KEY);
  if (raw !== null) {
    store(UNREAD_KEY, raw);
    localStorage.removeItem(PROJECT_KEY);
  }
  dropLink();
}

export class App {
  readonly session: Session;
  lang: Lang;
  readonly view: View;
  /** The saved plan could not be opened; the app started with an empty one. */
  unread = false;
  /** The transaction that opened the link in the address, while its plan is only looked at: in view, not saved. */
  #link: string | null = null;
  #listeners = new Set<() => void>();

  constructor(project: Project, env = 1) {
    this.session = new Session(defaultEnvironment(), project);
    this.lang = readLang();
    this.view = {
      tab: 'plan',
      zoom: 1,
      sels: [],
      sel: null,
      armed: null,
      selIssue: null,
      open: { space: true, boxes: true, check: true, print: true, sel: true },
      about: false,
      env,
      exporting: null,
    };
  }

  /** The plan to start with: the saved one, or an empty drawer. A link in the address opens over it (`openLink`). */
  static boot(): App {
    const env = defaultEnvironment();
    const raw = read(PROJECT_KEY);
    if (raw === null) return new App(newProject(env));
    try {
      const saved = JSON.parse(raw) as Saved;
      return new App(loadProject(saved.project, env), typeof saved.env === 'number' ? saved.env : 1);
    } catch (e) {
      console.warn('the saved plan does not open', e);
      store(UNREAD_KEY, raw);
      const app = new App(newProject(env));
      app.unread = true;
      return app;
    }
  }

  /**
   * Opens the project in the address, if it holds one (D55): the plan before it is one Undo away, and nothing is saved
   * until the first change. Returns what to tell the reader.
   */
  async openLink(): Promise<string | null> {
    if (!LINK.test(location.hash)) return null;
    const had = this.doc.boxes.length > 0;
    // links opened one after another are one step: Undo goes back to the reader's own plan
    const txn = this.#link ?? `link-${this.session.rev}`;
    try {
      const project = await readLink(location.href);
      const r = this.session.dispatch({ name: 'project.load', args: { project }, actor: ME, txn });
      if (!r.ok) throw new Error(r.error);
    } catch (e) {
      console.warn('the link does not open', e);
      dropLink();
      return this.t.linkBad;
    }
    this.#link = txn;
    this.setSel([]);
    this.changed();
    return had ? this.t.openedOver : this.t.projOpened;
  }

  /** The address changed: a link pasted into this tab opens; going back from one returns to the plan before it. */
  async followAddress(): Promise<string | null> {
    if (!LINK.test(location.hash) && this.#link) this.undo();
    return this.openLink();
  }

  /** Opens the text of a project file. It has no address to come back to, so it is saved at once. */
  openFile(text: string): string {
    const had = this.doc.boxes.length > 0;
    let project: unknown;
    try {
      project = JSON.parse(text);
    } catch {
      return this.t.fileBad;
    }
    const r = this.run('project.load', { project });
    if (!r.ok) {
      console.warn('the file does not open', r.error);
      return this.t.fileBad;
    }
    this.setSel([]);
    this.changed();
    return had ? this.t.openedOver : this.t.projOpened;
  }

  get doc(): Project {
    return this.session.project;
  }

  get d(): DerivedProject {
    return this.session.derived;
  }

  get t(): Dict {
    return (window.matchMedia('(hover: none) and (pointer: coarse)').matches ? TOUCH_LANGS : LANGS)[this.lang];
  }

  /** Numbers, units and names in the reader's language; a type of the project's own goes by the title it came with. */
  get F(): Fmt {
    return { ...fmt(this.lang), fam: (id) => this.t.fam[id] ?? this.doc.families.find((f) => f.id === id)?.title ?? id };
  }

  setLang(lang: Lang): void {
    this.lang = lang;
    storeLang(lang);
    this.changed();
  }

  onChange(fn: () => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  changed(): void {
    for (const fn of this.#listeners) fn();
  }

  /** Saves the plan. A plan from a link becomes the reader's own here, and the link leaves the address. */
  persist(): void {
    if (this.#link) {
      this.#link = null;
      dropLink();
    }
    store(PROJECT_KEY, JSON.stringify({ project: this.doc, env: this.view.env } satisfies Saved));
  }

  /** The fill's stepper. It is not a change to the plan, so it does not save one that is only looked at. */
  setEnv(n: number): void {
    this.view.env = Math.max(0, Math.min(3, n));
    if (!this.#link) this.persist();
    this.changed();
  }

  /** Every change goes through the engine's commands, exactly as an agent's would. */
  run(name: string, args: unknown): DispatchResult {
    const r = this.session.dispatch({ name, args, actor: ME });
    if (r.ok) {
      this.dropStaleSelection();
      this.persist();
    }
    this.changed();
    return r;
  }

  undo(): void {
    if (!this.session.nextUndo.length) return;
    this.session.dispatch({ name: 'history.undo', actor: ME });
    this.setSel([]);
    this.persist();
    this.changed();
  }

  redo(): void {
    if (!this.session.nextRedo.length) return;
    this.session.dispatch({ name: 'history.redo', actor: ME });
    this.setSel([]);
    this.persist();
    this.changed();
  }

  /** The tooltip name of the step the next undo (redo) takes back. */
  stepName(entries: readonly JournalEntry[]): string | undefined {
    const e = entries[0];
    const kind = e ? STEP[e.name] : undefined;
    return kind ? this.t.cmd2[kind] : e?.summary;
  }

  sels(): number[] {
    const have = new Set(this.doc.boxes.map((b) => b.id));
    return this.view.sels.filter((id) => have.has(id));
  }

  setSel(ids: readonly number[], primary?: number | null): void {
    this.view.sels = [...ids];
    this.view.sel = primary !== undefined ? primary : ids.length ? ids[ids.length - 1]! : null;
  }

  private dropStaleSelection(): void {
    const sels = this.sels();
    if (sels.length !== this.view.sels.length) this.setSel(sels, sels.includes(this.view.sel ?? -1) ? this.view.sel : null);
  }
}
