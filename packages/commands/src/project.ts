import {
  bom,
  context,
  evidence,
  mirroredSets,
  placeStacks,
  resolveFamily,
  resolveLayout,
  weakest,
  type BomRow,
  type ConnectorSet,
  type Evidence,
  type Face,
  type Family,
  type Issue,
  type KindContext,
  type Layout,
  type Placed,
  type Placement,
  type Rect,
  type Registry,
  type ResolvedFamily,
  type Side,
  type SystemProfile,
} from '@boxes/core';
import { builtinRegistry, drawerIssues, k1PetgFirm, MIN_TRAY_INNER, presets, trayFamily, UNIT_INNER_D, type FittedSets } from '@boxes/kinds';
import Type from 'typebox';
import Value from 'typebox/value';

/**
 * The project document holds intent only: which profile, which families, which boxes stand where, and the space
 * they stand in (D50). Variants, contacts, the sets of trays made to measure and the print list are always derived
 * from it (D36 holds by construction). It is what the URL, autosave, the agent and an export share.
 */
export interface DrawerSize {
  /** Inner width (mm). */
  readonly width: number;
  /** Inner depth, front to back (mm). */
  readonly depth: number;
  /** Usable height: drawer floor to whatever is above it when closed (D47). Optional. */
  readonly height?: number;
  /** Width left free on the east side; trays fill up to it (default 4.5). */
  readonly slackW?: number;
  /** Depth left free on the north side (default 3.0). */
  readonly slackD?: number;
}

export interface TraySize {
  /** Inner width (mm). */
  readonly innerW: number;
  /** Outer depth (mm): 108.31 is two units. */
  readonly depth: number;
}

export interface PlacedBox {
  /** Stable id: selections, the journal and agents refer to boxes by it. */
  readonly id: number;
  /** A family of the project (a preset is copied in when first placed). Absent for a tray. */
  readonly family?: string;
  /** A tray made to measure (D51). */
  readonly tray?: TraySize;
  /** Outer corner of the bare walls (mm; x east, y north = the front). */
  readonly x: number;
  readonly y: number;
  /** Lock choice (D52): the world sides that carry connectors. Absent = Auto. */
  readonly lock?: readonly Side[];
}

export type SpaceMode = 'drawer' | 'free';

export interface Project {
  readonly schemaVersion: 2;
  readonly name: string;
  readonly profile: string;
  /** Families the boxes use (presets are copied in, so a project survives preset changes) and custom ones. */
  readonly families: readonly Family[];
  /** A drawer (checked on every change, D47) or free space. */
  readonly space: SpaceMode;
  /** The drawer; kept while the space is free, so switching back restores it. */
  readonly drawer: DrawerSize;
  readonly boxes: readonly PlacedBox[];
  readonly nextId: number;
}

/** Design v2's starting drawer: 518 × 455 mm, 160 mm usable height, the drawer the system was designed for. */
export const DEFAULT_DRAWER: DrawerSize = { width: 518, depth: 455, height: 160 };
export const DEFAULT_SLACK_W = 4.5;
export const DEFAULT_SLACK_D = 3.0;

/**
 * The most boxes a plan holds (D56). The largest drawer the app takes, 2 × 2 m, holds about 600; there is a limit
 * because every change checks every pair of boxes.
 */
export const MAX_BOXES = 1000;

const evidenceSchema = Type.Object({
  level: Type.Union([Type.Literal('printed'), Type.Literal('simulated'), Type.Literal('derived')]),
  note: Type.String(),
  refs: Type.Array(Type.String()),
});

export const familySchema = Type.Object({
  id: Type.String({ pattern: '^[a-z0-9][a-z0-9_.-]{0,63}$' }),
  title: Type.String({ maxLength: 120 }),
  kind: Type.String(),
  params: Type.Record(Type.String(), Type.Unknown()),
  features: Type.Array(Type.Object({ id: Type.String(), params: Type.Record(Type.String(), Type.Unknown()) })),
  evidence: evidenceSchema,
  payload: Type.Optional(Type.Object({ w: Type.Number(), h: Type.Optional(Type.Number()) })),
});

export const sideSchema = Type.Union([Type.Literal('N'), Type.Literal('E'), Type.Literal('S'), Type.Literal('W')]);

export const drawerSchema = Type.Object({
  width: Type.Number({ exclusiveMinimum: 0, maximum: 2000 }),
  depth: Type.Number({ exclusiveMinimum: 0, maximum: 2000 }),
  height: Type.Optional(Type.Number({ exclusiveMinimum: 0, maximum: 1000 })),
  slackW: Type.Optional(Type.Number({ minimum: 0, maximum: 50 })),
  slackD: Type.Optional(Type.Number({ minimum: 0, maximum: 50 })),
});

export const traySchema = Type.Object({
  innerW: Type.Number({ minimum: MIN_TRAY_INNER, maximum: 600, description: 'Inner width (mm), at least 15' }),
  depth: Type.Number({ minimum: MIN_TRAY_INNER, maximum: 600, description: 'Outer depth (mm); 108.31 = two units' }),
});

export const placedBoxSchema = Type.Object({
  id: Type.Integer({ minimum: 1 }),
  family: Type.Optional(Type.String()),
  tray: Type.Optional(traySchema),
  x: Type.Number({ minimum: -5000, maximum: 5000 }),
  y: Type.Number({ minimum: -5000, maximum: 5000 }),
  lock: Type.Optional(Type.Array(sideSchema, { maxItems: 4, uniqueItems: true })),
});

export const projectSchema = Type.Object({
  schemaVersion: Type.Literal(2),
  name: Type.String({ maxLength: 120 }),
  profile: Type.String(),
  families: Type.Array(familySchema, { maxItems: 64 }),
  space: Type.Union([Type.Literal('drawer'), Type.Literal('free')]),
  drawer: drawerSchema,
  boxes: Type.Array(placedBoxSchema, { maxItems: MAX_BOXES }),
  nextId: Type.Integer({ minimum: 1 }),
});

/** The first document format (before design v2): columns of family ids. Still opened, by migration. */
export const projectSchemaV1 = Type.Object({
  schemaVersion: Type.Literal(1),
  name: Type.String({ maxLength: 120 }),
  profile: Type.String(),
  families: Type.Array(familySchema, { maxItems: 64 }),
  columns: Type.Array(Type.Array(Type.String(), { maxItems: 32 }), { maxItems: 32 }),
  drawer: Type.Optional(
    Type.Object({
      width: Type.Number({ exclusiveMinimum: 0 }),
      depth: Type.Number({ exclusiveMinimum: 0 }),
      height: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
      envelopeColumns: Type.Optional(Type.Integer({ minimum: 0 })),
      trays: Type.Optional(Type.Boolean()),
      slackW: Type.Optional(Type.Number({ minimum: 0 })),
      slackD: Type.Optional(Type.Number({ minimum: 0 })),
    }),
  ),
});

/** Everything a session needs besides the document: plugins, profiles, presets. */
export interface Environment {
  readonly registry: Registry;
  readonly profiles: ReadonlyMap<string, SystemProfile>;
  readonly presets: (profile: SystemProfile) => readonly Family[];
}

export function defaultEnvironment(): Environment {
  return { registry: builtinRegistry(), profiles: new Map([[k1PetgFirm.id, k1PetgFirm]]), presets };
}

/** The name of a project until someone gives it one. */
export const UNTITLED = 'Untitled';

export function newProject(env: Environment, name = UNTITLED): Project {
  return { schemaVersion: 2, name, profile: [...env.profiles.keys()][0]!, families: [], space: 'drawer', drawer: DEFAULT_DRAWER, boxes: [], nextId: 1 };
}

export class ProjectError extends Error {}

const r2 = (v: number) => Math.round(v * 100) / 100 + 0;

/** A copy of an object without some keys. */
export function omit<T extends object, K extends keyof T>(o: T, ...keys: readonly K[]): Omit<T, K> {
  return Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k as K))) as Omit<T, K>;
}

/** The first value that comes twice. */
const twice = <T>(list: readonly T[]): T | undefined => list.find((v, i) => list.indexOf(v) < i);

/**
 * A project document of any version, checked and brought to the current one. Whatever this returns can be shown, saved
 * and opened again (D55), so the right shape is not enough: a document may name a profile, a part kind or a feature
 * this version doesn't have, or contradict itself. Throws a `ProjectError` that says what is wrong.
 */
export function loadProject(input: unknown, env: Environment): Project {
  try {
    const doc = currentVersion(input, env);
    const family = twice(doc.families.map((f) => f.id));
    if (family !== undefined) throw new ProjectError(`two families with id "${family}"`);
    const box = twice(doc.boxes.map((b) => b.id));
    if (box !== undefined) throw new ProjectError(`two boxes with id ${box}`);
    const d = deriveProject(doc, env);
    for (const f of doc.families) {
      const rf = d.families.get(f.id) ?? resolveFamily(env.registry, f, d.ctx);
      // outside its schema a part has no shape at all; any other problem shows in the plan
      const bad = rf.issues.find((i) => i.code === 'params.invalid');
      if (bad) throw new ProjectError(bad.message);
    }
    const lost = d.issues.find((i) => i.code === 'layout.family.unknown');
    if (lost) throw new ProjectError(lost.message);
    const nextId = Math.max(doc.nextId, ...doc.boxes.map((b) => b.id + 1));
    return nextId === doc.nextId ? doc : { ...doc, nextId };
  } catch (e) {
    throw e instanceof ProjectError ? e : new ProjectError(e instanceof Error ? e.message : String(e));
  }
}

/**
 * The document in the current format. Version 1 (columns) becomes placed boxes where `placeStacks` put them; its trays
 * become trays made to measure of the same size.
 */
function currentVersion(input: unknown, env: Environment): Project {
  if (Value.Check(projectSchema, input)) return input as Project;
  if (Value.Check(projectSchemaV1, input)) {
    const v1 = input as { name: string; profile: string; families: Family[]; columns: string[][]; drawer?: DrawerSize & { envelopeColumns?: number; trays?: boolean } };
    const profile = env.profiles.get(v1.profile);
    if (!profile) throw new ProjectError(`unknown profile "${v1.profile}"`);
    const ctx = context(profile);
    const byId = new Map(v1.families.map((f) => [f.id, f]));
    const isTray = (f: Family) => /^utility_tray_/.test(f.id) && f.kind === 'box' && !f.features.length;
    const resolved = v1.columns.map((col) =>
      col.map((id) => {
        const f = byId.get(id);
        if (!f) throw new ProjectError(`no family "${id}" in the project`);
        return resolveFamily(env.registry, f, ctx);
      }),
    );
    const placed = placeStacks(resolved, ctx.d.G).placements;
    const boxes: PlacedBox[] = placed.map((p, i) => {
      const f = p.rf.family;
      const at = { id: i + 1, x: r2(p.x), y: r2(p.y) };
      return isTray(f) ? { ...at, tray: { innerW: f.params['innerW'] as number, depth: r2(p.rf.shape.size[1]) } } : { ...at, family: f.id };
    });
    const used = new Set(boxes.flatMap((b) => (b.family ? [b.family] : [])));
    const drawer: DrawerSize = v1.drawer ? omit(v1.drawer, 'envelopeColumns', 'trays') : DEFAULT_DRAWER;
    return {
      schemaVersion: 2,
      name: v1.name,
      profile: v1.profile,
      families: v1.families.filter((f) => used.has(f.id) || !isTray(f)),
      space: v1.drawer ? 'drawer' : 'free',
      drawer,
      boxes,
      nextId: boxes.length + 1,
    };
  }
  const errors = [...Value.Errors(projectSchema, input)].slice(0, 3).map((e) => `${e.instancePath || 'project'}: ${e.message}`);
  throw new ProjectError(`not a project document: ${errors.join('; ')}`);
}

/** Everything that follows from a project. */
export interface DerivedProject {
  readonly ctx: KindContext;
  /** Every family the boxes use, trays made to measure included, by id. */
  readonly families: ReadonlyMap<string, ResolvedFamily>;
  /** The cells follow the document's box order (cell.id = box id). */
  readonly layout: Layout;
  readonly bom: readonly BomRow[];
  readonly issues: readonly Issue[];
  /** The weakest evidence of anything the layout uses. */
  readonly evidence: Evidence;
  /** Each box's footprint: its walls plus the connectors no neighbour uses (they stick out 3.02 mm). */
  readonly footprints: readonly Rect[];
  /** Row pitch: one depth unit plus G (55.79 mm). */
  readonly pitch: number;
  /** The drawer the plan is checked against; undefined in free space. */
  readonly drawer?: DrawerSize;
}

const EPS = 1e-6;

function sameSet(a: ConnectorSet, b: ConnectorSet): boolean {
  return Math.abs(a.offset - b.offset) < EPS && Math.abs(a.length - b.length) < EPS;
}

function placedOf(rf: ResolvedFamily, b: PlacedBox): Placed {
  return { shape: rf.shape, x: b.x, y: b.y, z: 0 };
}

/**
 * The sets each tray gets from its neighbours (D51): first from the boxes it faces, then between trays, where the
 * shorter wall leads and the other mirrors it. A tray whose sets all belong to its own standard pattern stays the
 * standard tray; otherwise it becomes a part of its own.
 */
function fitTrays(boxes: readonly PlacedBox[], base: readonly (ResolvedFamily | undefined)[], G: number): (FittedSets | undefined)[] {
  const fitted: Record<string, ConnectorSet[]>[] = boxes.map(() => ({}));
  const faceSets = (i: number, f: Face): readonly ConnectorSet[] => fitted[i]![f.id] ?? f.sets;
  const add = (i: number, side: string, sets: readonly ConnectorSet[]) => {
    const have = (fitted[i]![side] ??= []);
    for (const s of sets) if (!have.some((h) => sameSet(h, s))) have.push(s);
    have.sort((a, b) => a.offset - b.offset);
  };
  const trays = boxes.flatMap((b, i) => (b.tray && base[i] ? [i] : []));
  for (const i of trays) {
    for (const fa of base[i]!.shape.faces) {
      boxes.forEach((b, j) => {
        if (j === i || b.tray || !base[j]) return;
        for (const fb of base[j]!.shape.faces) {
          const m = mirroredSets(placedOf(base[i]!, boxes[i]!), fa, placedOf(base[j]!, b), fb, G);
          if (m?.length) add(i, fa.id, m);
        }
      });
    }
  }
  for (const i of trays) {
    for (const j of trays) {
      if (j <= i) continue;
      for (const fa of base[i]!.shape.faces) {
        for (const fb of base[j]!.shape.faces) {
          const lead = fa.length < fb.length - EPS || (Math.abs(fa.length - fb.length) < EPS) ? i : j;
          const [li, lf, fi, ff] = lead === i ? [i, fa, j, fb] : [j, fb, i, fa];
          const leadFace: Face = { ...lf, sets: faceSets(li, lf) };
          const m = mirroredSets(placedOf(base[fi]!, boxes[fi]!), ff, placedOf(base[li]!, boxes[li]!), leadFace, G);
          if (m?.length) add(fi, ff.id, m);
        }
      }
    }
  }
  return fitted.map((sets, i) => {
    const rf = base[i];
    if (!boxes[i]!.tray || !rf) return undefined;
    const standard = Object.entries(sets).every(([side, list]) => {
      const own = rf.shape.faces.find((f) => f.id === side)?.sets ?? [];
      return list.every((s) => own.some((o) => sameSet(o, s)));
    });
    return standard ? undefined : (sets as FittedSets);
  });
}

/** The footprint of a cell: its walls, plus 3.02 mm on each side whose connectors no neighbour uses. */
export function footprintOf(c: { x: number; y: number; rf: ResolvedFamily; ext: readonly string[] }, top: number): Rect {
  const [w, d] = c.rf.shape.size;
  const e = (s: string) => (c.ext.includes(s) ? top : 0);
  const q = (v: number) => Math.round(v * 1e6) / 1e6;
  return { x: q(c.x - e('W')), y: q(c.y - e('S')), w: q(w + e('W') + e('E')), d: q(d + e('S') + e('N')) };
}

function intersects(a: Rect, b: Rect): boolean {
  return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.01 && Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y) > 0.01;
}

export function deriveProject(project: Project, env: Environment): DerivedProject {
  const profile = env.profiles.get(project.profile);
  if (!profile) throw new Error(`unknown profile "${project.profile}"`);
  const ctx = context(profile);
  const { G, top } = ctx.d;
  const families = new Map<string, ResolvedFamily>();
  const resolve = (f: Family) => {
    let rf = families.get(f.id);
    if (!rf) families.set(f.id, (rf = resolveFamily(env.registry, f, ctx)));
    return rf;
  };
  const byId = new Map(project.families.map((f) => [f.id, f]));
  const issues: Issue[] = [];
  const boxes = project.boxes;
  const base = boxes.map((b) => {
    if (b.tray) return resolve(trayFamily(profile, ctx.d, b.tray.innerW, b.tray.depth));
    const f = b.family === undefined ? undefined : byId.get(b.family);
    if (!f) {
      issues.push({ level: 'error', code: 'layout.family.unknown', message: `box ${b.id}: no family "${b.family ?? ''}" in the project`, data: { family: b.family ?? '', id: b.id } });
      return undefined;
    }
    return resolve(f);
  });
  const fitted = fitTrays(boxes, base, G);
  const rfs = boxes.map((b, i) => (b.tray && fitted[i] ? resolve(trayFamily(profile, ctx.d, b.tray.innerW, b.tray.depth, fitted[i])) : base[i]));
  const kept = boxes.flatMap((b, i) => (rfs[i] ? [{ b, rf: rfs[i]! }] : []));
  const placements: Placement[] = kept.map(({ b, rf }) => ({ rf, x: b.x, y: b.y, z: 0, id: b.id, ...(b.lock ? { lock: b.lock } : {}), ...(b.tray ? { madeToMeasure: true } : {}) }));
  const layout = resolveLayout(placements, G);
  const cells = layout.cells;
  // family problems only for families in use (a family left over from an earlier fit says nothing about the layout)
  const usedBy = new Map<ResolvedFamily, number[]>();
  for (const c of cells) usedBy.set(c.rf, [...(usedBy.get(c.rf) ?? []), c.index]);
  for (const [rf, idx] of usedBy) issues.push(...rf.issues.map((i) => ({ ...i, cells: idx })));
  issues.push(...layout.issues);
  const footprints = cells.map((c) => footprintOf(c, top));
  for (let a = 0; a < cells.length; a++) {
    for (let b = a + 1; b < cells.length; b++) {
      const ca = cells[a]!, cb = cells[b]!;
      const [wa, da] = ca.rf.shape.size, [wb, db] = cb.rf.shape.size;
      const sx = Math.max(cb.x - (ca.x + wa), ca.x - (cb.x + wb));
      const sy = Math.max(cb.y - (ca.y + da), ca.y - (cb.y + db));
      if ((sx < G - 0.01 && sy < G - 0.01) || intersects(footprints[a]!, footprints[b]!)) {
        issues.push({ level: 'error', code: 'layout.overlap', message: `boxes ${a + 1} and ${b + 1} overlap: boxes need ${G} mm between them`, data: { a, b }, cells: [a, b] });
      }
    }
  }
  if (project.space === 'drawer') issues.push(...drawerIssues(project.drawer, cells, profile, footprints));
  const ev = weakest([profile.evidence, ...[...usedBy.keys()].map((rf) => rf.evidence)]);
  return {
    ctx,
    families,
    layout,
    bom: bom(cells),
    issues,
    evidence: cells.length ? ev : evidence('derived', 'empty layout'),
    footprints,
    pitch: unitDepth(ctx) + G,
    ...(project.space === 'drawer' ? { drawer: project.drawer } : {}),
  };
}

/** Outer depth of one depth unit (52.52 mm): the row pitch is this plus G. */
export function unitDepth(ctx: KindContext): number {
  return UNIT_INNER_D + 2 * ctx.d.T;
}

/** A family by id: the project's own, or a preset. */
export function familyFor(doc: Project, env: Environment, id: string): Family | undefined {
  return doc.families.find((f) => f.id === id) ?? env.presets(env.profiles.get(doc.profile)!).find((f) => f.id === id);
}

