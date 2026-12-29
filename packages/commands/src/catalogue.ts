import { context, derive, evidence, r2, resolveFamily, snapBox, snapTray, variantsOf, blocked, outside, type Family, type Issue, type Side } from '@boxes/core';
import { drawerOptions, MIN_TRAY_INNER, planDrawer, type DrawerRoles } from '@boxes/kinds';
import Type, { type Static, type TSchema } from 'typebox';
import { boxSize, lockableSides, normalize, planSpace, rectOf, retype, trayRules } from './edit.ts';
import { renderPlanSvg } from './plan-svg.ts';
import {
  DEFAULT_SLACK_D,
  DEFAULT_SLACK_W,
  deriveProject,
  familyFor,
  loadProject,
  MAX_BOXES,
  newProject,
  omit,
  ProjectError,
  sideSchema,
  type DerivedProject,
  type DrawerSize,
  type Environment,
  type PlacedBox,
  type Project,
} from './project.ts';

/** A rejected command: the document stays as it was. */
export class CommandError extends Error {
  readonly code: string;
  readonly issues: readonly Issue[];

  constructor(code: string, message: string, issues: readonly Issue[] = []) {
    super(message);
    this.code = code;
    this.issues = issues;
  }
}

export interface CommandDef {
  readonly name: string;
  readonly title: string;
  /** What it does, written for a person and an agent alike (it is the MCP tool description). */
  readonly description: string;
  readonly args: TSchema;
  readonly apply: (doc: Project, args: never, env: Environment) => { doc: Project; summary: string };
}

export interface QueryDef {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly args: TSchema;
  readonly run: (doc: Project, derived: DerivedProject, args: never, env: Environment) => unknown;
}

function command<S extends TSchema>(d: Omit<CommandDef, 'args' | 'apply'> & { args: S; apply: (doc: Project, args: Static<S>, env: Environment) => { doc: Project; summary: string } }): CommandDef {
  return d as unknown as CommandDef;
}

function query<S extends TSchema>(d: Omit<QueryDef, 'args' | 'run'> & { args: S; run: (doc: Project, derived: DerivedProject, args: Static<S>, env: Environment) => unknown }): QueryDef {
  return d as unknown as QueryDef;
}

const mm = (description: string, min: number, max: number) => Type.Number({ minimum: min, maximum: max, description, unit: 'mm' });

function profileOf(doc: Project, env: Environment) {
  const p = env.profiles.get(doc.profile);
  if (!p) throw new CommandError('profile.unknown', `unknown profile "${doc.profile}"`);
  return p;
}

/** Copy the presets a change uses into the project (a project keeps the families it was made with). */
function withPresets(doc: Project, env: Environment, ids: Iterable<string>): Project {
  const have = new Set(doc.families.map((f) => f.id));
  const add: Family[] = [];
  for (const id of ids) {
    if (have.has(id)) continue;
    const p = env.presets(profileOf(doc, env)).find((f) => f.id === id);
    if (!p) throw new CommandError('family.unknown', `no family or preset "${id}" (see catalog.list)`);
    add.push(p);
    have.add(id);
  }
  return add.length ? { ...doc, families: [...doc.families, ...add] } : doc;
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : /(s|x|sh|ch)$/.test(word) ? 'es' : 's'}`;
}

const REFUSED: Record<string, string> = {
  occupied: 'that space is taken: boxes need G (3.27 mm) between them',
  outside: 'that is outside the drawer',
  narrow: 'there is not enough room for a tray (at least 15 mm inside)',
};

function boxById(doc: Project, id: number): PlacedBox {
  const b = doc.boxes.find((x) => x.id === id);
  if (!b) throw new CommandError('box.unknown', `no box with id ${id} (see layout.get)`);
  return b;
}

const trayArgs = {
  innerW: Type.Optional(mm('Tray only: inner width (at least 15)', MIN_TRAY_INNER, 600)),
  depth: Type.Optional(mm('Tray only: outer depth (108.31 = two units)', MIN_TRAY_INNER, 600)),
};

const ids = Type.Array(Type.Integer({ minimum: 1 }), { minItems: 1, maxItems: MAX_BOXES, uniqueItems: true, description: 'Box ids (see layout.get)' });

const moveItem = Type.Object({
  id: Type.Integer({ minimum: 1, description: 'Box id' }),
  x: mm('New x of its south-west corner', -5000, 5000),
  y: mm('New y of its south-west corner', -5000, 5000),
  ...trayArgs,
});

/** Where a moved or copied box goes, checked against the boxes that stay: never onto used space, never outside. */
function checkTargets(doc: Project, env: Environment, items: readonly PlacedBox[], keep: ReadonlySet<number>, verb: string) {
  const d = deriveProject(doc, env);
  const space = planSpace(doc, env, d, keep);
  for (const b of items) {
    const r = rectOf(doc, env, d, b);
    if (outside(space, r)) throw new CommandError(`${verb}.outside`, `box ${b.id} would stand outside the drawer`);
    if (blocked(space, r)) throw new CommandError(`${verb}.occupied`, `box ${b.id}: ${REFUSED['occupied']}`);
  }
}

export const COMMANDS: readonly CommandDef[] = [
  command({
    name: 'project.new',
    title: 'New project',
    description: 'Start an empty project: the default printer/material profile, the 518 × 455 mm drawer (160 mm usable height).',
    args: Type.Object({ name: Type.Optional(Type.String({ maxLength: 120 })) }),
    apply: (_doc, a, env) => ({ doc: newProject(env, a.name), summary: 'new project' }),
  }),
  command({
    name: 'project.load',
    title: 'Open project',
    description: 'Replace the project with a project document (as returned by project.get or saved by the app; older documents are converted).',
    args: Type.Object({ project: Type.Unknown({ description: 'A project document' }) }),
    apply: (_doc, a, env) => {
      try {
        const doc = loadProject(a.project, env);
        return { doc, summary: `opened "${doc.name}"` };
      } catch (e) {
        if (e instanceof ProjectError) throw new CommandError('project.invalid', e.message);
        throw e;
      }
    },
  }),
  command({
    name: 'project.rename',
    title: 'Rename project',
    description: 'Change the project name.',
    args: Type.Object({ name: Type.String({ minLength: 1, maxLength: 120 }) }),
    apply: (doc, a) => ({ doc: { ...doc, name: a.name }, summary: `renamed to "${a.name}"` }),
  }),
  command({
    name: 'family.create',
    title: 'New box family',
    description:
      'Create a custom box family from what it stores: payload width/height standing in the box, how much shows above the rim, free width (mm, or a ratio such as 0.0571 = the A6 postcards\' 5.71 %), depth units and separators. Then place it with box.place. Derived from the rules; not printed.',
    args: Type.Object({
      id: Type.String({ pattern: '^[a-z0-9][a-z0-9_.-]{0,63}$', description: 'Family id, e.g. playing_cards' }),
      title: Type.Optional(Type.String({ maxLength: 120 })),
      payloadW: mm('Width of the item standing in the box', 10, 210),
      payloadH: mm('Height of the item', 20, 300),
      visible: mm('How much of the item shows above the rim', 0, 250),
      freeW: Type.Optional(mm('Free width beside the item (default 6)', 0, 50)),
      freeRatio: Type.Optional(Type.Number({ minimum: 0, maximum: 0.5, description: 'Free width as a ratio of the payload width (overrides freeW)' })),
      height: Type.Optional(mm('Height override (default floor + payload height − visible)', 10, 300)),
      innerDUnit: Type.Optional(mm('Inner depth of one depth unit (default 50)', 5, 200)),
      depthUnits: Type.Optional(Type.Integer({ minimum: 1, maximum: 4, description: 'Depth units (default 1)' })),
      separators: Type.Optional(Type.Integer({ minimum: 0, maximum: 2, description: 'Solid separators (default 0)' })),
    }),
    apply: (doc, a, env) => {
      const profile = profileOf(doc, env);
      if (doc.families.some((f) => f.id === a.id) || env.presets(profile).some((f) => f.id === a.id)) throw new CommandError('family.exists', `a family "${a.id}" already exists`);
      const innerW = a.freeRatio !== undefined ? a.payloadW * (1 + a.freeRatio) : a.payloadW + (a.freeW ?? 6);
      const family: Family = {
        id: a.id,
        title: a.title ?? a.id,
        kind: 'box',
        params: { innerW, height: a.height ?? profile.print.floor + a.payloadH - a.visible, innerDUnit: a.innerDUnit ?? 50, depthUnits: a.depthUnits ?? 1 },
        features: a.separators ? [{ id: 'separators', params: { count: a.separators } }] : [],
        evidence: evidence('derived', 'custom family: follows the rules, not printed'),
        payload: { w: a.payloadW, h: a.payloadH },
      };
      const rf = resolveFamily(env.registry, family, context(profile));
      const errors = rf.issues.filter((i) => i.level === 'error');
      if (errors.length) throw new CommandError('family.invalid', errors.map((i) => i.message).join('; '), rf.issues);
      return { doc: { ...doc, families: [...doc.families, family] }, summary: `created ${a.id} (${innerW.toFixed(1)} mm inner width)` };
    },
  }),
  command({
    name: 'family.remove',
    title: 'Remove family',
    description: 'Remove a family that no box uses.',
    args: Type.Object({ id: Type.String() }),
    apply: (doc, a) => {
      if (doc.boxes.some((b) => b.family === a.id)) throw new CommandError('family.inUse', `${a.id} is used in the layout`);
      if (!doc.families.some((f) => f.id === a.id)) throw new CommandError('family.unknown', `no family "${a.id}"`);
      return { doc: { ...doc, families: doc.families.filter((f) => f.id !== a.id) }, summary: `removed ${a.id}` };
    },
  }),
  command({
    name: 'space.set',
    title: 'Drawer or free space',
    description: 'Plan inside the drawer (checked against its size and usable height) or in free space (no limits; the drawer is kept for later).',
    args: Type.Object({ mode: Type.Union([Type.Literal('drawer'), Type.Literal('free')]) }),
    apply: (doc, a, env) => {
      if (doc.space === a.mode) throw new CommandError('space.same', `the space is already ${a.mode}`);
      return { doc: normalize({ ...doc, space: a.mode }, env), summary: a.mode === 'drawer' ? `planning in the ${doc.drawer.width} × ${doc.drawer.depth} mm drawer` : 'planning in free space' };
    },
  }),
  command({
    name: 'drawer.set',
    title: 'Drawer size',
    description: 'Set the drawer: inner width and depth, and the usable height (drawer floor to whatever is above it when closed; null forgets it). Switches to the drawer. The boxes stay where they are; check the problems.',
    args: Type.Object({
      width: Type.Optional(mm('Inner width', 60, 2000)),
      depth: Type.Optional(mm('Inner depth (front to back)', 60, 2000)),
      height: Type.Optional(Type.Union([mm('Usable height', 20, 1000), Type.Null()])),
      slackW: Type.Optional(mm('Width left free on the east side (default 4.5)', 0, 50)),
      slackD: Type.Optional(mm('Depth left free on the north side (default 3.0)', 0, 50)),
    }),
    apply: (doc, a, env) => {
      const { height, ...rest } = a;
      const base = { ...doc.drawer, ...rest };
      const drawer: DrawerSize = height === null ? omit(base, 'height') : height === undefined ? base : { ...base, height };
      const next = normalize({ ...doc, space: 'drawer', drawer }, env);
      return { doc: next, summary: `drawer ${drawer.width} × ${drawer.depth}${drawer.height === undefined ? '' : ` × ${drawer.height}`} mm` };
    },
  }),
  command({
    name: 'drawer.fit',
    title: 'Fill the drawer',
    description:
      'Replace the boxes with the densest set for the drawer: envelope columns on the west (2-unit boxes, an adapter if needed), as many postcard columns as fit, and trays made to measure in the strip left. Give width/depth/height to set the drawer first. The result is an ordinary plan to edit.',
    args: Type.Object({
      envelopeColumns: Type.Optional(Type.Integer({ minimum: 0, maximum: 8, description: 'Envelope columns (default 1)' })),
      width: Type.Optional(mm('Drawer inner width', 60, 2000)),
      depth: Type.Optional(mm('Drawer inner depth (front to back)', 60, 2000)),
      height: Type.Optional(mm('Usable height: drawer floor to whatever is above it when closed', 20, 1000)),
      trays: Type.Optional(Type.Boolean({ description: 'Fill the strip left with trays (default true)' })),
      slackW: Type.Optional(mm('Width left free on the east side (default 4.5)', 0, 50)),
      slackD: Type.Optional(mm('Depth left free on the north side (default 3.0)', 0, 50)),
    }),
    apply: (doc, a, env) => {
      const drawer = {
        ...doc.drawer,
        ...(a.width === undefined ? {} : { width: a.width }),
        ...(a.depth === undefined ? {} : { depth: a.depth }),
        ...(a.height === undefined ? {} : { height: a.height }),
        ...(a.slackW === undefined ? {} : { slackW: a.slackW }),
        ...(a.slackD === undefined ? {} : { slackD: a.slackD }),
      };
      const d0 = withPresets(doc, env, ['postcard_a6', 'envelope_119', 'envelope_119_1u']);
      const derived = deriveProject(d0, env);
      const fam = (id: string) => resolveFamily(env.registry, familyFor(d0, env, id)!, derived.ctx);
      const roles: DrawerRoles = { post: fam('postcard_a6'), env: fam('envelope_119'), adapter: fam('envelope_119_1u') };
      const params = { width: drawer.width, depth: drawer.depth, envelopeColumns: a.envelopeColumns ?? 1, trays: a.trays ?? true, slackW: drawer.slackW ?? DEFAULT_SLACK_W, slackD: drawer.slackD ?? DEFAULT_SLACK_D };
      const { plan, issues } = planDrawer(params, roles, env.registry, derived.ctx);
      if (!plan) throw new CommandError(issues[0]?.code ?? 'drawer.failed', issues.map((i) => i.message).join('; '), issues);
      const { G } = derived.ctx.d;
      const boxes: PlacedBox[] = [];
      for (const col of plan.columns) {
        let y = 0;
        for (const rf of col.stack) {
          const at = { id: doc.nextId + boxes.length, x: r2(col.x), y: r2(y) };
          boxes.push(col.role === 'tray' ? { ...at, tray: { innerW: rf.family.params['innerW'] as number, depth: r2(rf.shape.size[1]) } } : { ...at, family: rf.family.id });
          y += rf.shape.size[1] + G;
        }
      }
      const used = new Set(boxes.flatMap((b) => (b.family ? [b.family] : [])));
      const presetIds = new Set(env.presets(profileOf(doc, env)).map((f) => f.id));
      const families = d0.families.filter((f) => used.has(f.id) || !presetIds.has(f.id));
      const next = normalize({ ...d0, families, space: 'drawer', drawer, boxes, nextId: doc.nextId + boxes.length }, env);
      return {
        doc: next,
        summary: `drawer ${drawer.width} × ${drawer.depth}${drawer.height === undefined ? '' : ` × ${drawer.height}`}: ${plan.units} units deep, ${plural(plan.columns.length, 'column')}, ${plural(boxes.length, 'box')}, spare ${plan.spareW} × ${plan.spareD} mm`,
      };
    },
  }),
  command({
    name: 'box.place',
    title: 'Place a box',
    description:
      'Put a box on the plan: a family (catalog.list → presets, or a custom family) or "tray". x, y is its south-west corner (mm; y grows to the front); it snaps to the unit rows (55.79 mm) and, within 28 mm, to a neighbour\'s edge at gap G or a wall. A tray without innerW/depth fills the gap that x, y lies in (between columns, to the wall, or in front of a column). count stacks more of the same northwards. Refused on used space or outside the drawer. Locks follow the neighbours unless lock names the sides.',
    args: Type.Object({
      type: Type.String({ description: 'Family id, or "tray"' }),
      x: mm('Corner x (or, for a tray without a size, a point in the gap)', -5000, 5000),
      y: mm('Corner y (or, for a tray without a size, a point in the gap)', -5000, 5000),
      count: Type.Optional(Type.Integer({ minimum: 1, maximum: 16, description: 'How many, stacked northwards (default 1)' })),
      ...trayArgs,
      lock: Type.Optional(Type.Array(sideSchema, { maxItems: 4, uniqueItems: true, description: 'Sides that carry locks even without a neighbour (default: Auto)' })),
    }),
    apply: (doc, a, env) => {
      const isTray = a.type === 'tray';
      let next = isTray ? doc : withPresets(doc, env, [a.type].filter((id) => !doc.families.some((f) => f.id === id)));
      const placed: PlacedBox[] = [];
      for (let k = 0; k < (a.count ?? 1); k++) {
        const d = deriveProject(next, env);
        const space = planSpace(next, env, d);
        const prev = placed[placed.length - 1];
        const py = prev ? prev.y + boxSize(next, env, d, prev)[1] + d.ctx.d.G : a.y;
        let box: PlacedBox;
        if (isTray && (a.innerW === undefined || a.depth === undefined)) {
          const s = snapTray(space, [a.x, py], trayRules(d));
          if (s.refusal) throw new CommandError(`place.${s.refusal}`, `tray at ${a.x}, ${py}: ${REFUSED[s.refusal]}`);
          box = { id: next.nextId, tray: { innerW: s.innerW, depth: s.depth }, x: s.rect.x, y: s.rect.y };
        } else {
          const proto: Pick<PlacedBox, 'family' | 'tray'> = isTray ? { tray: { innerW: a.innerW!, depth: a.depth! } } : { family: a.type };
          const size = boxSize(next, env, d, proto);
          const s = snapBox(space, size, [a.x, py], [0, 0]);
          if (s.refusal) throw new CommandError(`place.${s.refusal}`, `${a.type} at ${a.x}, ${py}: ${REFUSED[s.refusal]}`);
          box = { id: next.nextId, ...proto, x: s.rect.x, y: s.rect.y };
        }
        if (a.lock) {
          const can = lockableSides(next, env, d, box);
          const bad = a.lock.filter((s) => !can.includes(s));
          if (bad.length) throw new CommandError('lock.notLockable', `${a.type} cannot carry locks on ${bad.join(', ')}: the wall is shorter than 45.24 mm`);
          box = { ...box, lock: a.lock };
        }
        placed.push(box);
        next = normalize({ ...next, boxes: [...next.boxes, box], nextId: next.nextId + 1 }, env);
      }
      // as it stands after the clean-up (a tray against the east wall is re-fitted; the plan may have moved)
      const at = next.boxes.find((b) => b.id === placed[0]!.id) ?? placed[0]!;
      return { doc: next, summary: `placed ${placed.length > 1 ? `${placed.length} × ` : ''}${isTray ? `a tray ${at.tray!.innerW} × ${at.tray!.depth} mm` : a.type} at ${at.x}, ${at.y} (id ${placed.map((p) => p.id).join(', ')})` };
    },
  }),
  command({
    name: 'box.move',
    title: 'Move boxes',
    description: 'Move one or more boxes to new corner positions (mm), as a group; a tray can change its size on the way. Refused if any would stand on used space or outside the drawer. Locks follow the new neighbours.',
    args: Type.Object({ moves: Type.Array(moveItem, { minItems: 1, maxItems: MAX_BOXES }) }),
    apply: (doc, a, env) => {
      const by = new Map(a.moves.map((m) => [m.id, m]));
      for (const m of a.moves) boxById(doc, m.id);
      const moved = doc.boxes.filter((b) => by.has(b.id)).map((b): PlacedBox => {
        const m = by.get(b.id)!;
        const tray = b.tray && (m.innerW !== undefined || m.depth !== undefined) ? { innerW: m.innerW ?? b.tray.innerW, depth: m.depth ?? b.tray.depth } : b.tray;
        return { ...b, x: r2(m.x), y: r2(m.y), ...(tray ? { tray } : {}) };
      });
      checkTargets(doc, env, moved, new Set(by.keys()), 'move');
      const map = new Map(moved.map((b) => [b.id, b]));
      const next = normalize({ ...doc, boxes: doc.boxes.map((b) => map.get(b.id) ?? b) }, env);
      return { doc: next, summary: `moved ${plural(moved.length, 'box')}` };
    },
  }),
  command({
    name: 'box.copy',
    title: 'Copy boxes',
    description: 'Copy boxes to new corner positions (mm); a copy keeps the type, tray size and lock choice of its original. Refused on used space or outside the drawer.',
    args: Type.Object({ copies: Type.Array(moveItem, { minItems: 1, maxItems: MAX_BOXES }) }),
    apply: (doc, a, env) => {
      let id = doc.nextId;
      const copies = a.copies.map((c): PlacedBox => {
        const b = boxById(doc, c.id);
        const tray = b.tray && (c.innerW !== undefined || c.depth !== undefined) ? { innerW: c.innerW ?? b.tray.innerW, depth: c.depth ?? b.tray.depth } : b.tray;
        return { ...b, id: id++, x: r2(c.x), y: r2(c.y), ...(tray ? { tray } : {}) };
      });
      checkTargets(doc, env, copies, new Set(), 'copy');
      const next = normalize({ ...doc, boxes: [...doc.boxes, ...copies], nextId: id }, env);
      return { doc: next, summary: `copied ${plural(copies.length, 'box')} (id ${copies.map((c) => c.id).join(', ')})` };
    },
  }),
  command({
    name: 'box.remove',
    title: 'Remove boxes',
    description: 'Remove boxes by id.',
    args: Type.Object({ ids }),
    apply: (doc, a, env) => {
      for (const id of a.ids) boxById(doc, id);
      const gone = new Set(a.ids);
      const next = normalize({ ...doc, boxes: doc.boxes.filter((b) => !gone.has(b.id)) }, env);
      return { doc: next, summary: `removed ${plural(gone.size, 'box')}` };
    },
  }),
  command({
    name: 'box.lock',
    title: 'Choose locks',
    description:
      'Choose where boxes carry locks: sides lists the world sides (N = front, E, S, W) that get a lock even without a neighbour; leave it out for Auto (locks only where neighbours lock). Locks no neighbour uses stick out 3.02 mm; at the west or south drawer wall the whole plan moves off the wall to make room. A box that cannot carry all the sides keeps its locks.',
    args: Type.Object({ ids, sides: Type.Optional(Type.Array(sideSchema, { maxItems: 4, uniqueItems: true })) }),
    apply: (doc, a, env) => {
      const d = deriveProject(doc, env);
      const targets = a.ids.map((id) => boxById(doc, id));
      const changed = new Set<number>();
      const boxes = doc.boxes.map((b) => {
        if (!targets.includes(b)) return b;
        if (!a.sides) {
          if (!b.lock) return b;
          changed.add(b.id);
          return omit(b, 'lock');
        }
        const can = lockableSides(doc, env, d, b);
        const cell = d.layout.cells.find((c) => c.id === b.id);
        const missing = (cell?.needs ?? []).filter((s) => !a.sides!.includes(s as Side));
        const bad = a.sides.filter((s) => !can.includes(s));
        if (bad.length || missing.length) {
          if (targets.length === 1) {
            throw new CommandError(
              bad.length ? 'lock.notLockable' : 'lock.missesNeighbour',
              bad.length ? `box ${b.id} cannot carry locks on ${bad.join(', ')}: the wall is shorter than 45.24 mm` : `box ${b.id} locks to a neighbour on ${missing.join(', ')}; the choice must include it`,
            );
          }
          return b;
        }
        changed.add(b.id);
        return { ...b, lock: a.sides };
      });
      const next = normalize({ ...doc, boxes }, env);
      return { doc: next, summary: `${a.sides ? `locks on ${a.sides.join(', ') || 'no side'}` : 'Auto locks'} for ${plural(changed.size, 'box')}` };
    },
  }),
  command({
    name: 'box.retype',
    title: 'Change box type',
    description: 'Change a box\'s family in place. The boxes east of it shift by the change in width, the boxes north of it in its column by the change in depth; trays against the east wall are re-fitted. Its lock choice is dropped.',
    args: Type.Object({ id: Type.Integer({ minimum: 1 }), type: Type.String({ description: 'Family id' }) }),
    apply: (doc, a, env) => {
      const b = boxById(doc, a.id);
      if (b.family === a.type) throw new CommandError('box.sameType', `box ${a.id} is already ${a.type}`);
      const d0 = withPresets(doc, env, [a.type].filter((id) => !doc.families.some((f) => f.id === id)));
      const next = normalize(retype(d0, env, a.id, a.type), env, { before: d0 });
      return { doc: next, summary: `box ${a.id} is now ${a.type}` };
    },
  }),
  command({
    name: 'tray.resize',
    title: 'Resize a tray',
    description: 'Give a tray a new corner and/or size (inner width at least 15 mm, outer depth; it must fit the bed). It is not checked against its neighbours; overlaps show as problems.',
    args: Type.Object({
      id: Type.Integer({ minimum: 1 }),
      x: Type.Optional(mm('New corner x', -5000, 5000)),
      y: Type.Optional(mm('New corner y', -5000, 5000)),
      ...trayArgs,
    }),
    apply: (doc, a, env) => {
      const b = boxById(doc, a.id);
      if (!b.tray) throw new CommandError('tray.notTray', `box ${a.id} is not a tray`);
      const tray = { innerW: r2(a.innerW ?? b.tray.innerW), depth: r2(a.depth ?? b.tray.depth) };
      const nb: PlacedBox = { ...b, tray, x: r2(a.x ?? b.x), y: r2(a.y ?? b.y) };
      const next = normalize({ ...doc, boxes: doc.boxes.map((x) => (x.id === a.id ? nb : x)) }, env, { keep: new Set([a.id]) });
      return { doc: next, summary: `tray ${a.id} is ${tray.innerW} × ${tray.depth} mm` };
    },
  }),
  command({
    name: 'layout.clear',
    title: 'Clear the plan',
    description: 'Remove every box (the drawer and the families stay).',
    args: Type.Object({}),
    apply: (doc) => {
      if (!doc.boxes.length) throw new CommandError('layout.empty', 'the plan is already empty');
      return { doc: { ...doc, boxes: [] }, summary: `cleared ${plural(doc.boxes.length, 'box')}` };
    },
  }),
];

export const QUERIES: readonly QueryDef[] = [
  query({
    name: 'catalog.list',
    title: 'Catalogue',
    description: 'Profiles, part kinds, features and presets with their parameter schemas and evidence (printed / simulated / derived). Besides the presets, box.place takes "tray": a tray made to measure.',
    args: Type.Object({}),
    run: (doc, derived, _a, env) => ({
      profiles: [...env.profiles.values()].map((p) => ({ id: p.id, title: p.title, evidence: p.evidence })),
      kinds: [...env.registry.kinds.values()].map((k) => ({ id: k.id, title: k.title, params: k.params, evidence: k.evidence })),
      features: [...env.registry.features.values()].map((f) => ({ id: f.id, title: f.title, params: f.params })),
      presets: env.presets(derived.ctx.profile).map((f) => {
        const rf = resolveFamily(env.registry, f, derived.ctx);
        return { id: f.id, title: f.title, kind: f.kind, size: rf.shape.size, variants: variantsOf(rf).length, evidence: rf.evidence, inProject: doc.families.some((x) => x.id === f.id) };
      }),
      custom: doc.families.filter((f) => !env.presets(derived.ctx.profile).some((p) => p.id === f.id)).map((f) => ({ id: f.id, title: f.title, evidence: f.evidence })),
    }),
  }),
  query({
    name: 'project.get',
    title: 'Project document',
    description: 'The project document (intent only; everything else is derived from it).',
    args: Type.Object({}),
    run: (doc) => doc,
  }),
  query({
    name: 'layout.get',
    title: 'Layout',
    description:
      'The space (drawer or free) and every box: id, family or tray size, corner (mm), size, the sides that lock to a neighbour, its lock choice and unused locks, the variant file it needs and whether it stands turned 180°; joints, loose contacts and problems (cells = box indices).',
    args: Type.Object({}),
    run: (doc, d) => ({
      space: doc.space,
      drawer: doc.drawer,
      pitch: +d.pitch.toFixed(2),
      cells: d.layout.cells.map((c) => {
        const b = doc.boxes.find((x) => x.id === c.id);
        return {
          index: c.index,
          id: c.id,
          family: c.rf.family.id,
          ...(b?.tray ? { tray: b.tray } : {}),
          x: +c.x.toFixed(3),
          y: +c.y.toFixed(3),
          size: c.rf.shape.size.map((v) => +v.toFixed(3)),
          needs: c.needs,
          ...(c.lock ? { lock: c.lock } : {}),
          unusedLocks: c.ext,
          variant: c.variant.stem,
          turn: c.variant.turn,
        };
      }),
      joints: d.layout.contacts.filter((c) => c.kind === 'joint').length,
      loose: d.layout.contacts.filter((c) => c.kind === 'loose').length,
      problems: d.issues,
      evidence: d.evidence,
    }),
  }),
  query({
    name: 'bom.get',
    title: 'Print list',
    description: 'What to print: one row per variant file and placement, with quantities and evidence. Always from the final layout.',
    args: Type.Object({}),
    run: (_doc, d) => ({ rows: d.bom, boxes: d.layout.cells.length, files: new Set(d.bom.map((r) => r.file)).size, evidence: d.evidence }),
  }),
  query({
    name: 'drawer.options',
    title: 'Drawer options',
    description: 'Every mix of envelope and postcard columns for a drawer (default: the project\'s), with spare width/depth and coverage (without trays).',
    args: Type.Object({
      width: Type.Optional(mm('Drawer inner width', 60, 2000)),
      depth: Type.Optional(mm('Drawer inner depth', 60, 2000)),
      slackW: Type.Optional(mm('Width left free', 0, 50)),
      slackD: Type.Optional(mm('Depth left free', 0, 50)),
    }),
    run: (doc, d, a, env) => {
      const fam = (id: string) => resolveFamily(env.registry, familyFor(doc, env, id)!, d.ctx);
      const roles = { post: fam('postcard_a6'), env: fam('envelope_119'), adapter: fam('envelope_119_1u') };
      return drawerOptions(a.width ?? doc.drawer.width, a.depth ?? doc.drawer.depth, roles, d.ctx, a.slackW ?? doc.drawer.slackW, a.slackD ?? doc.drawer.slackD);
    },
  }),
  query({
    name: 'rules.get',
    title: 'Rules',
    description: 'The profile (printer, material, lock) and every derived rule: wall T, gap G, flap top, minimum connector wall…',
    args: Type.Object({}),
    run: (_doc, d) => ({ profile: d.ctx.profile, derived: derive(d.ctx.profile) }),
  }),
  query({
    name: 'plan.render',
    title: 'Top view',
    description: 'The layout as an SVG top view (N up, mm): every box with its variant number, ↻ for a 180° turn, problems in red.',
    args: Type.Object({}),
    run: (_doc, d) => ({ svg: renderPlanSvg(d) }),
  }),
];

export const COMMAND_BY_NAME = new Map(COMMANDS.map((c) => [c.name, c]));
export const QUERY_BY_NAME = new Map(QUERIES.map((q) => [q.name, q]));
