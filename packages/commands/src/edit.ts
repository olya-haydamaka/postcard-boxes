import { floorTo, r2, resolveFamily, SIDES, type PlanSpace, type Rect, type Side, type TrayRules } from '@boxes/core';
import { MIN_TRAY_INNER } from '@boxes/kinds';
import {
  DEFAULT_SLACK_D,
  DEFAULT_SLACK_W,
  deriveProject,
  familyFor,
  omit,
  unitDepth,
  type DerivedProject,
  type Environment,
  type PlacedBox,
  type Project,
} from './project.ts';

/**
 * Editing a plan of placed boxes (D50 – D52): the plan space the placement rules work in, and the clean-up every
 * change ends with. The rules themselves are in @boxes/core (placement.ts), shared with the UI's ghost.
 */

/** A tray dropped where nothing bounds it: the reference's narrow tray, 29 mm inside, two units deep. */
export const TRAY_FREE_INNER = 29.0;
/** A dragged tray edge within this of the east slack line counts as standing against the wall (prototype). */
const FLUSH = 1.5;

export function trayRules(d: DerivedProject): TrayRules {
  const { T, top, G } = d.ctx.d;
  const [bx, by] = d.ctx.profile.print.bed;
  return { T, minInner: MIN_TRAY_INNER, maxOuter: r2(Math.min(bx, by) - 2 * top), freeInner: TRAY_FREE_INNER, freeDepth: r2(2 * unitDepth(d.ctx) + G) };
}

/** The walls of a box (w × d), from its family or its tray size. */
export function boxSize(doc: Project, env: Environment, d: DerivedProject, b: Pick<PlacedBox, 'family' | 'tray'>): readonly [number, number] {
  if (b.tray) return [r2(b.tray.innerW + 2 * d.ctx.d.T), b.tray.depth];
  const f = b.family === undefined ? undefined : familyFor(doc, env, b.family);
  if (!f) return [0, 0];
  const rf = d.families.get(f.id) ?? resolveFamily(env.registry, f, d.ctx);
  return [rf.shape.size[0], rf.shape.size[1]];
}

export function rectOf(doc: Project, env: Environment, d: DerivedProject, b: PlacedBox): Rect {
  const [w, dd] = boxSize(doc, env, d, b);
  return { x: b.x, y: b.y, w, d: dd };
}

/**
 * Where the plan starts (A1). Rows follow the boxes already placed: the phase in the row pitch that most of them
 * share (a box pushed aside does not drag the grid along). In a drawer the west-wall position is where the plan's west
 * edge is when it stands at the wall (0, or 3.02 mm when unused locks moved it off). A box placed later lines up with
 * the others.
 */
export function planOrigin(doc: Project, d: DerivedProject): readonly [number, number] {
  const top = d.ctx.d.top;
  const boxes = doc.boxes;
  const phases = new Map<number, number>();
  for (const b of boxes.some((x) => !x.tray) ? boxes.filter((x) => !x.tray) : boxes) {
    const ph = r2((((b.y % d.pitch) + d.pitch) % d.pitch) % d.pitch);
    phases.set(ph, (phases.get(ph) ?? 0) + 1);
  }
  const oy = [...phases].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
  if (doc.space !== 'drawer' || !boxes.length) return [0, r2(oy)];
  const minX = Math.min(...boxes.map((b) => b.x));
  return [minX <= top + 0.5 ? minX : 0, r2(oy)];
}

export function planSpace(doc: Project, env: Environment, d: DerivedProject, ignore: ReadonlySet<number> = new Set()): PlanSpace {
  const dr = doc.drawer;
  return {
    G: d.ctx.d.G,
    pitch: d.pitch,
    ...(doc.space === 'drawer' ? { drawer: { width: dr.width, depth: dr.depth, slackW: dr.slackW ?? DEFAULT_SLACK_W, slackD: dr.slackD ?? DEFAULT_SLACK_D } } : {}),
    origin: planOrigin(doc, d),
    others: doc.boxes.filter((b) => !ignore.has(b.id)).map((b) => rectOf(doc, env, d, b)),
  };
}

/** World sides of a box that can carry connectors (a wall shorter than 45.24 mm cannot). */
export function lockableSides(doc: Project, env: Environment, d: DerivedProject, b: PlacedBox): Side[] {
  const cell = d.layout.cells.find((c) => c.id === b.id);
  const rf = cell?.rf ?? (b.family ? d.families.get(b.family) : undefined);
  if (!rf) {
    const [w, dd] = boxSize(doc, env, d, b);
    const min = d.ctx.d.minConnectorWall;
    return SIDES.filter((s) => (s === 'N' || s === 'S' ? w : dd) >= min - 1e-6);
  }
  // boxes turn only by 180°, which keeps N/S and E/W walls where they were
  return SIDES.filter((s) => rf.shape.faces.find((f) => f.id === s)?.lockable === true);
}

function trayFlushEast(doc: Project, env: Environment, d: DerivedProject): Set<number> {
  const dr = doc.drawer;
  const line = dr.width - (dr.slackW ?? DEFAULT_SLACK_W);
  const top = d.ctx.d.top;
  const out = new Set<number>();
  for (const b of doc.boxes) {
    if (!b.tray) continue;
    const cell = d.layout.cells.find((c) => c.id === b.id);
    const ext = cell?.ext.includes('E') ? top : 0;
    const r = rectOf(doc, env, d, b);
    if (Math.abs(r.x + r.w + ext - line) < FLUSH) out.add(b.id);
  }
  return out;
}

/**
 * Push boxes apart, east and then north, so that none stands closer than G to the box west (south) of it, and two
 * unused locks that face each other both have room (2 × 3.02 mm). In a drawer, a box whose unused lock faces the
 * west or south wall stands at least 3.02 mm off it. It never pulls a box back, and it leaves boxes that really
 * overlap where they are: those are reported as `layout.overlap`. This is the design's rule (A10; its copy promises
 * «набір посунеться, щоб їм вистачило місця»), ported from the prototype's `relax`; here it applies in free space
 * too.
 */
function relax(doc: Project, env: Environment, d: DerivedProject, ext: ReadonlyMap<number | undefined, readonly string[]>): Project {
  const { G, top } = d.ctx.d;
  const drawer = doc.space === 'drawer';
  const eP = (id: number, side: Side) => (ext.get(id)?.includes(side) ? top : 0);
  const pos = new Map(doc.boxes.map((b) => [b.id, { x: b.x, y: b.y }]));
  const size = new Map(doc.boxes.map((b) => [b.id, boxSize(doc, env, d, b)]));
  const rect = (id: number): Rect => {
    const p = pos.get(id)!;
    const [w, dd] = size.get(id)!;
    return { x: p.x, y: p.y, w, d: dd };
  };
  for (const ax of ['x', 'y'] as const) {
    const order = doc.boxes.map((b) => b.id).sort((a, b) => pos.get(a)![ax] - pos.get(b)![ax]);
    order.forEach((id, i) => {
      const rb = rect(id);
      let need = drawer ? eP(id, ax === 'x' ? 'W' : 'S') : -Infinity;
      for (let k = 0; k < i; k++) {
        const a = order[k]!;
        const ra = rect(a);
        if (ax === 'x') {
          if (Math.min(ra.y + ra.d, rb.y + rb.d) - Math.max(ra.y, rb.y) <= 1 || ra.x + ra.w > rb.x + 0.05) continue;
          need = Math.max(need, ra.x + ra.w + Math.max(G, eP(a, 'E') + eP(id, 'W')));
        } else {
          if (Math.min(ra.x + ra.w, rb.x + rb.w) - Math.max(ra.x, rb.x) <= 1 || ra.y + ra.d > rb.y + 0.05) continue;
          need = Math.max(need, ra.y + ra.d + Math.max(G, eP(a, 'N') + eP(id, 'S')));
        }
      }
      const p = pos.get(id)!;
      if (p[ax] < need - 0.01) p[ax] = r2(need);
    });
  }
  const moved = (b: PlacedBox) => pos.get(b.id)!.x !== b.x || pos.get(b.id)!.y !== b.y;
  if (!doc.boxes.some(moved)) return doc;
  return { ...doc, boxes: doc.boxes.map((b) => (moved(b) ? { ...b, ...pos.get(b.id)! } : b)) };
}

/**
 * The clean-up after every change, so the plan is always valid to build on:
 * 1. a lock choice the box can no longer carry (a wall too short after a change of type or size) is dropped;
 * 2. in a drawer, boxes at the west or south wall with unused locks facing it move the whole plan 3.02 mm off that
 *    wall (and back when the locks go), so columns and rows stay aligned (D52);
 * 3. boxes that came too close are pushed apart (`relax`, A10);
 * 4. trays that stand against the east wall (or stood there before a change of type, `before`) are re-fitted to it,
 *    except the one being resized.
 */
export function normalize(doc: Project, env: Environment, opts: { before?: Project; keep?: ReadonlySet<number> } = {}): Project {
  let d = deriveProject(doc, env);
  const boxes = doc.boxes.map((b) => {
    if (!b.lock) return b;
    const can = lockableSides(doc, env, d, b);
    if (b.lock.every((s) => can.includes(s))) return b;
    return omit(b, 'lock');
  });
  let next: Project = boxes.some((b, i) => b !== doc.boxes[i]) ? { ...doc, boxes } : doc;
  if (!next.boxes.length) return next;
  if (next !== doc) d = deriveProject(next, env);
  const top = d.ctx.d.top;
  const ext = new Map(d.layout.cells.map((c) => [c.id, c.ext]));
  if (next.space !== 'drawer') return relax(next, env, d, ext);
  const flush = trayFlushEast(next, env, d);
  if (opts.before?.space === 'drawer') {
    const bd = deriveProject(opts.before, env);
    for (const id of trayFlushEast(opts.before, env, bd)) flush.add(id);
  }
  for (const id of opts.keep ?? []) flush.delete(id);
  const shift = (pos: (b: PlacedBox) => number, side: Side): number => {
    const mn = Math.min(...next.boxes.map(pos));
    if (mn > top + 0.5) return 0; // the plan does not stand at this wall
    const edge = next.boxes.filter((b) => pos(b) <= mn + 0.5);
    const need = Math.max(0, ...edge.map((b) => (ext.get(b.id)?.includes(side) ? top : 0)));
    return r2(need - mn);
  };
  const dx = shift((b) => b.x, 'W');
  const dy = shift((b) => b.y, 'S');
  if (Math.abs(dx) > 0.005 || Math.abs(dy) > 0.005) {
    next = { ...next, boxes: next.boxes.map((b) => ({ ...b, x: r2(b.x + dx), y: r2(b.y + dy) })) };
  }
  next = relax(next, env, d, ext);
  if (flush.size) {
    const dr = next.drawer;
    const line = dr.width - (dr.slackW ?? DEFAULT_SLACK_W);
    const T = d.ctx.d.T;
    next = {
      ...next,
      boxes: next.boxes.map((b) => {
        if (!b.tray || !flush.has(b.id)) return b;
        const e = ext.get(b.id)?.includes('E') ? top : 0;
        const innerW = Math.max(MIN_TRAY_INNER, floorTo(line - b.x - e - 2 * T, 2));
        return innerW === b.tray.innerW ? b : { ...b, tray: { ...b.tray, innerW } };
      }),
    };
  }
  return next;
}

/**
 * Change a box's type in place: the boxes east of it shift by the change in width, the boxes north of it in its
 * column by the change in depth (the design's rule). Its lock choice goes with the old type.
 */
export function retype(doc: Project, env: Environment, id: number, family: string): Project {
  const d = deriveProject(doc, env);
  const b = doc.boxes.find((x) => x.id === id)!;
  const o = rectOf(doc, env, d, b);
  const nb: PlacedBox = { id: b.id, family, x: b.x, y: b.y };
  const [nw, nd] = boxSize(doc, env, d, nb);
  const dw = r2(nw - o.w);
  const dd = r2(nd - o.d);
  const east = new Set(dw ? doc.boxes.filter((x) => x.id !== id && x.x >= o.x + o.w - 0.05).map((x) => x.id) : []);
  const north = new Set<number>();
  if (dd) {
    const queue: Rect[] = [o];
    while (queue.length) {
      const r = queue.shift()!;
      for (const x of doc.boxes) {
        if (x.id === id || north.has(x.id) || east.has(x.id)) continue;
        const s = rectOf(doc, env, d, x);
        if (s.y >= r.y + r.d - 0.05 && Math.min(s.x + s.w, r.x + r.w) - Math.max(s.x, r.x) > 1) {
          north.add(x.id);
          queue.push(s);
        }
      }
    }
  }
  return {
    ...doc,
    boxes: doc.boxes.map((x) => (x.id === id ? nb : east.has(x.id) ? { ...x, x: r2(x.x + dw) } : north.has(x.id) ? { ...x, y: r2(x.y + dd) } : x)),
  };
}
