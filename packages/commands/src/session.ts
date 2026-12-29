import type { Evidence, Issue } from '@boxes/core';
import type { TSchema } from 'typebox';
import Value from 'typebox/value';
import { COMMAND_BY_NAME, CommandError, QUERY_BY_NAME } from './catalogue.ts';
import { defaultEnvironment, deriveProject, MAX_BOXES, newProject, type DerivedProject, type Environment, type Project } from './project.ts';

/** Who did it: the person in the UI, or an agent (named after its MCP client). */
export interface Actor {
  readonly kind: 'human' | 'agent';
  readonly name: string;
}

export interface DispatchRequest {
  readonly name: string;
  readonly args?: unknown;
  readonly actor: Actor;
  /** Steps with the same txn id are undone together ("Fit drawer 518 × 455 — agent"). */
  readonly txn?: string;
  /** Report what would happen without changing anything. */
  readonly dryRun?: boolean;
  /** Reject if the document moved on since the caller looked at it. */
  readonly baseRev?: number;
}

/** A box whose variant or turn changes: adding a neighbour changes the print list (D36). */
export interface VariantChange {
  readonly index: number;
  /** The box's id (indices change when boxes are removed). */
  readonly id: number;
  readonly family: string;
  readonly from: string;
  readonly to: string;
}

/** A box that moved: by the command itself, or as its consequence (the plan off a wall, a box pushed aside). */
export interface BoxMove {
  readonly id: number;
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
}

export type DispatchResult =
  | {
      readonly ok: true;
      readonly rev: number;
      readonly summary: string;
      readonly issues: readonly Issue[];
      readonly variantChanges: readonly VariantChange[];
      /** Every box whose position changed, so nothing moves without the caller knowing. */
      readonly moves: readonly BoxMove[];
      readonly evidence: Evidence;
    }
  | { readonly ok: false; readonly rev: number; readonly code: string; readonly error: string; readonly issues: readonly Issue[] };

export interface JournalEntry {
  readonly rev: number;
  readonly actor: Actor;
  readonly at: string;
  readonly name: string;
  readonly args: unknown;
  readonly summary: string;
  readonly txn?: string;
}

export type SessionEvent = { readonly type: 'changed'; readonly rev: number; readonly entry: JournalEntry };

interface Step {
  readonly entry: JournalEntry;
  readonly before: Project;
  readonly after: Project;
}

const label = (c: { variant: { stem: string; turn: number } }) => `${c.variant.stem}${c.variant.turn ? `@${c.variant.turn}` : ''}`;

/** Boxes (same id, same type) whose corner changed between two documents of one project. */
function movesBetween(a: Project, b: Project): BoxMove[] {
  const before = new Map(a.boxes.map((x) => [x.id, x]));
  return b.boxes.flatMap((x) => {
    const p = before.get(x.id);
    if (!p || p.family !== x.family || !p.tray !== !x.tray) return [];
    return Math.abs(p.x - x.x) > 0.005 || Math.abs(p.y - x.y) > 0.005 ? [{ id: x.id, from: [p.x, p.y] as const, to: [x.x, x.y] as const }] : [];
  });
}

/** Steps that replace the whole project: its boxes are not the same boxes moved. */
const REPLACES = new Set(['project.new', 'project.load']);

function argIssues(schema: TSchema, args: unknown): Issue[] {
  if (Value.Check(schema, args)) return [];
  return [...Value.Errors(schema, args)].map((e) => ({ level: 'error' as const, code: 'args.invalid', message: `${e.instancePath || 'args'}: ${e.message}` }));
}

/**
 * The single writer of a project. The UI, the MCP server and the live session all call `dispatch`; nothing else
 * changes the document, so whatever a person can do an agent can do, and both see the same journal and undo history.
 */
export class Session {
  #doc: Project;
  #derived: DerivedProject | undefined;
  #rev = 0;
  #done: Step[] = [];
  #undone: Step[] = [];
  #journal: JournalEntry[] = [];
  #listeners = new Set<(e: SessionEvent) => void>();
  readonly env: Environment;

  constructor(env: Environment = defaultEnvironment(), doc?: Project) {
    this.env = env;
    this.#doc = doc ?? newProject(env);
  }

  get project(): Project {
    return this.#doc;
  }

  get rev(): number {
    return this.#rev;
  }

  get derived(): DerivedProject {
    this.#derived ??= deriveProject(this.#doc, this.env);
    return this.#derived;
  }

  get journal(): readonly JournalEntry[] {
    return this.#journal;
  }

  /** The steps the next undo (or redo) would take back: what the UI names in its Undo/Redo buttons. */
  get nextUndo(): readonly JournalEntry[] {
    return this.#topGroup(this.#done).map((s) => s.entry);
  }

  get nextRedo(): readonly JournalEntry[] {
    return this.#topGroup(this.#undone).map((s) => s.entry);
  }

  subscribe(fn: (e: SessionEvent) => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  query(name: string, args: unknown = {}): unknown {
    if (name === 'history.list') return { rev: this.#rev, entries: this.#journal, canUndo: this.#done.length > 0, canRedo: this.#undone.length > 0 };
    const q = QUERY_BY_NAME.get(name);
    if (!q) throw new CommandError('query.unknown', `no query "${name}"`);
    const issues = argIssues(q.args, args);
    if (issues.length) throw new CommandError('args.invalid', issues.map((i) => i.message).join('; '), issues);
    return q.run(this.#doc, this.derived, Value.Default(q.args, Value.Clone(args)) as never, this.env);
  }

  dispatch(req: DispatchRequest): DispatchResult {
    const reject = (code: string, error: string, issues: readonly Issue[] = []): DispatchResult => ({ ok: false, rev: this.#rev, code, error, issues });
    if (req.baseRev !== undefined && req.baseRev !== this.#rev) return reject('rev.stale', `the project changed (rev ${this.#rev}, you saw ${req.baseRev})`);
    if (req.name === 'history.undo') return this.#undo(req);
    if (req.name === 'history.redo') return this.#redo(req);
    const cmd = COMMAND_BY_NAME.get(req.name);
    if (!cmd) return reject('command.unknown', `no command "${req.name}"`);
    const args = req.args ?? {};
    const issues = argIssues(cmd.args, args);
    if (issues.length) return reject('args.invalid', issues.map((i) => i.message).join('; '), issues);
    let next: Project;
    let summary: string;
    try {
      ({ doc: next, summary } = cmd.apply(this.#doc, Value.Default(cmd.args, Value.Clone(args)) as never, this.env));
    } catch (e) {
      if (e instanceof CommandError) return reject(e.code, e.message, e.issues);
      throw e;
    }
    const count = next.boxes.length;
    if (count > MAX_BOXES) {
      const message = `a plan holds at most ${MAX_BOXES} boxes; this would make ${count}`;
      return reject('project.tooManyBoxes', message, [{ level: 'error', code: 'project.tooManyBoxes', message, data: { count, max: MAX_BOXES } }]);
    }
    let derived: DerivedProject;
    try {
      derived = deriveProject(next, this.env);
    } catch (e) {
      return reject('project.invalid', e instanceof Error ? e.message : String(e));
    }
    const variantChanges = this.#variantChanges(derived);
    const moves = REPLACES.has(req.name) ? [] : movesBetween(this.#doc, next);
    if (req.dryRun) return { ok: true, rev: this.#rev, summary: `(dry run) ${summary}`, issues: derived.issues, variantChanges, moves, evidence: derived.evidence };
    const entry = this.#commit(req, next, derived, summary, args);
    return { ok: true, rev: entry.rev, summary, issues: derived.issues, variantChanges, moves, evidence: derived.evidence };
  }

  #variantChanges(next: DerivedProject): VariantChange[] {
    const before = new Map(this.derived.layout.cells.map((c) => [c.id, c]));
    return next.layout.cells.flatMap((c) => {
      const b = before.get(c.id);
      if (!b || b.rf.family.id !== c.rf.family.id || label(b) === label(c)) return [];
      return [{ index: c.index, id: c.id ?? c.index + 1, family: c.rf.family.id, from: label(b), to: label(c) }];
    });
  }

  #commit(req: DispatchRequest, next: Project, derived: DerivedProject, summary: string, args: unknown): JournalEntry {
    const entry: JournalEntry = { rev: this.#rev + 1, actor: req.actor, at: new Date().toISOString(), name: req.name, args, summary, ...(req.txn ? { txn: req.txn } : {}) };
    this.#done.push({ entry, before: this.#doc, after: next });
    this.#undone = [];
    this.#set(next, derived, entry);
    return entry;
  }

  #set(doc: Project, derived: DerivedProject | undefined, entry: JournalEntry) {
    this.#doc = doc;
    this.#derived = derived;
    this.#rev = entry.rev;
    this.#journal.push(entry);
    for (const fn of this.#listeners) fn({ type: 'changed', rev: this.#rev, entry });
  }

  /** The steps the next undo takes back: the top step, or its whole transaction. */
  #topGroup(stack: Step[]): Step[] {
    const top = stack[stack.length - 1];
    if (!top) return [];
    if (!top.entry.txn) return [top];
    const group: Step[] = [];
    for (let i = stack.length - 1; i >= 0 && stack[i]!.entry.txn === top.entry.txn; i--) group.push(stack[i]!);
    return group;
  }

  #undo(req: DispatchRequest): DispatchResult {
    const group = this.#topGroup(this.#done);
    if (!group.length) return { ok: false, rev: this.#rev, code: 'history.empty', error: 'nothing to undo', issues: [] };
    const owner = group[0]!.entry.actor;
    if (req.actor.kind === 'agent' && (owner.kind !== 'agent' || owner.name !== req.actor.name)) {
      return { ok: false, rev: this.#rev, code: 'history.notYours', error: `the last step was made by ${owner.kind === 'agent' ? owner.name : 'the person using the app'}; an agent may only undo its own steps`, issues: [] };
    }
    this.#done.length -= group.length;
    this.#undone.push(...group);
    const doc = group[group.length - 1]!.before;
    const summary = `undid ${group.map((s) => s.entry.summary).reverse().join('; ')}`;
    const derived = deriveProject(doc, this.env);
    const variantChanges = this.#variantChanges(derived);
    const moves = group.some((st) => REPLACES.has(st.entry.name)) ? [] : movesBetween(this.#doc, doc);
    this.#set(doc, derived, { rev: this.#rev + 1, actor: req.actor, at: new Date().toISOString(), name: 'history.undo', args: {}, summary });
    return { ok: true, rev: this.#rev, summary, issues: derived.issues, variantChanges, moves, evidence: derived.evidence };
  }

  #redo(req: DispatchRequest): DispatchResult {
    const group = this.#topGroup(this.#undone);
    if (!group.length) return { ok: false, rev: this.#rev, code: 'history.empty', error: 'nothing to redo', issues: [] };
    this.#undone.length -= group.length;
    const steps = group; // the undone stack's top is the earliest step of the group: already in chronological order
    this.#done.push(...steps);
    const doc = steps[steps.length - 1]!.after;
    const summary = `redid ${steps.map((s) => s.entry.summary).join('; ')}`;
    const derived = deriveProject(doc, this.env);
    const variantChanges = this.#variantChanges(derived);
    const moves = steps.some((st) => REPLACES.has(st.entry.name)) ? [] : movesBetween(this.#doc, doc);
    this.#set(doc, derived, { rev: this.#rev + 1, actor: req.actor, at: new Date().toISOString(), name: 'history.redo', args: {}, summary });
    return { ok: true, rev: this.#rev, summary, issues: derived.issues, variantChanges, moves, evidence: derived.evidence };
  }
}
