import type { Side } from './frame.ts';

/**
 * Placing boxes on a plan (design v2, docs/spec.md "Placement rules"; D50 – D52). The UI's ghost and an agent's
 * `box.place` share these rules, so both put a box in the same spot. Plan coordinates in mm, x east, y north (the
 * front); a rectangle is a box's bare walls. Pure rectangle math: no kinds, no meshes. The prototype's stand-in
 * (docs/prototype/src/pb2-engine.js) is the reference, with the amendments of docs/decisions.md (A1 – A4).
 */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly d: number;
}

export interface DrawerBounds {
  readonly width: number;
  readonly depth: number;
  /** Width the planner leaves free on the east side (4.5 mm): trays fill up to it. */
  readonly slackW: number;
  /** Depth left free on the north side (3.0 mm). */
  readonly slackD: number;
}

export interface PlanSpace {
  /** Gap between boxes (G = 3.27 mm). */
  readonly G: number;
  /** Row pitch: one depth unit plus G (52.52 + 3.27 = 55.79 mm). */
  readonly pitch: number;
  /** The drawer, or undefined for free space. */
  readonly drawer?: DrawerBounds;
  /**
   * Where the plan starts. Rows sit at origin.y + k·pitch and the west-wall position is origin.x, so a box placed
   * after unused locks moved the plan off a wall still lines up with the others (A1).
   */
  readonly origin: readonly [number, number];
  /** Every box already placed, except the ones being moved. */
  readonly others: readonly Rect[];
}

export type Refusal = 'occupied' | 'outside' | 'narrow';

export interface TrayRules {
  /** Wall thickness T. */
  readonly T: number;
  /** Smallest inner width and depth a tray may have (15 mm, D51). */
  readonly minInner: number;
  /** Largest outer width or depth: the bed less the connectors on both sides (D51, A2). */
  readonly maxOuter: number;
  /** Size of a tray dropped where nothing bounds it: inner width and outer depth (29 × 108.31). */
  readonly freeInner: number;
  readonly freeDepth: number;
}

/** How far a dropped box jumps to a neighbour's edge or a wall (mm), as in the prototype. */
export const SNAP_DISTANCE = 28;
/** How far a dragged tray edge catches on an edge, a wall or a row (mm). */
export const EDGE_SNAP = 6;
/** A drop point further than this outside the drawer is refused instead of pulled in (mm). */
export const OUTSIDE_TOLERANCE = 40;

const TOL = 0.01;
/** v rounded down to a step of 1/per (0.5 mm: per = 2), forgiving float noise just below a step. */
export const floorTo = (v: number, per: number): number => Math.floor(v * per + 1e-6) / per;

/** Positions are kept to 0.01 mm, like every size in the system. */
export const r2 = (v: number): number => Math.round(v * 100) / 100 + 0;

export function separation(a: Rect, b: Rect): { x: number; y: number } {
  return { x: Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w)), y: Math.max(b.y - (a.y + a.d), a.y - (b.y + b.d)) };
}

/** Closer than G to a box in both directions: the walls (and their connectors) would collide. */
export function blocked(space: PlanSpace, r: Rect): boolean {
  return space.others.some((o) => {
    const s = separation(r, o);
    return s.x < space.G - TOL && s.y < space.G - TOL;
  });
}

export function outside(space: PlanSpace, r: Rect): boolean {
  const dr = space.drawer;
  return !!dr && (r.x < -TOL || r.y < -TOL || r.x + r.w > dr.width + TOL || r.y + r.d > dr.depth + TOL);
}

function farOutside(space: PlanSpace, px: number, py: number): boolean {
  const dr = space.drawer;
  const t = OUTSIDE_TOLERANCE;
  return !!dr && (px < -t || py < -t || px > dr.width + t || py > dr.depth + t);
}

function nearest(cands: readonly number[], v: number, within: number): number | undefined {
  let best: number | undefined;
  let bd = within;
  for (const c of cands) {
    const dd = Math.abs(c - v);
    if (dd <= bd) {
      bd = dd;
      best = c;
    }
  }
  return best;
}

function rowY(space: PlanSpace, y: number): number {
  const oy = space.origin[1];
  return oy + Math.round((y - oy) / space.pitch) * space.pitch;
}

export interface Snapped {
  readonly rect: Rect;
  /** Pulled onto a neighbour's edge or a wall. */
  readonly snapped: boolean;
  readonly refusal?: Refusal;
}

/**
 * A box of size w × d dropped at point p, held at `grab` (offset from its corner; default its centre): it lands on
 * a unit row and, within 28 mm, on a neighbour's edge (gap G) or a wall. Refused on used space or outside.
 */
export function snapBox(space: PlanSpace, size: readonly [number, number], p: readonly [number, number], grab?: readonly [number, number]): Snapped {
  const [w, d] = size;
  const [px, py] = p;
  const [gx, gy] = grab ?? [w / 2, d / 2];
  const { G, pitch, drawer: dr } = space;
  const [ox, oy] = space.origin;
  let row = Math.round((py - gy - oy) / pitch);
  if (dr) row = Math.max(0, Math.min(Math.floor((dr.depth - d - oy) / pitch + 1e-6), row));
  const y = r2(oy + row * pitch);
  const raw = px - gx;
  const cands = dr ? [ox, dr.width - w, dr.width - dr.slackW - w] : [ox];
  for (const o of space.others) cands.push(o.x, o.x + o.w + G, o.x - G - w);
  const best = nearest(cands, raw, SNAP_DISTANCE);
  let x = best ?? Math.round(raw);
  if (dr) x = Math.max(0, Math.min(dr.width - w, x));
  const rect = { x: r2(x), y, w, d };
  const refusal: Refusal | undefined =
    farOutside(space, px, py) || outside(space, rect) ? 'outside' : blocked(space, rect) ? 'occupied' : undefined;
  return { rect, snapped: best !== undefined, ...(refusal ? { refusal } : {}) };
}

/** The free stretch around a point: the nearest walls or boxes (at gap G) west, east, south and north of it. */
export function freeAt(space: PlanSpace, p: readonly [number, number]): { w0: number; e0: number; s0: number; n0: number; inside: boolean } {
  const [px, py] = p;
  const { G, drawer: dr } = space;
  let w0 = dr ? 0 : -Infinity;
  let e0 = dr ? dr.width - dr.slackW : Infinity;
  let s0 = dr ? 0 : -Infinity;
  let n0 = dr ? dr.depth - dr.slackD : Infinity;
  let inside = false;
  for (const b of space.others) {
    if (px > b.x && px < b.x + b.w && py > b.y && py < b.y + b.d) inside = true;
    if (py > b.y - G && py < b.y + b.d + G) {
      if (b.x + b.w <= px) w0 = Math.max(w0, b.x + b.w + G);
      else if (b.x >= px) e0 = Math.min(e0, b.x - G);
    }
    if (px > b.x - G && px < b.x + b.w + G) {
      if (b.y + b.d <= py) s0 = Math.max(s0, b.y + b.d + G);
      else if (b.y >= py) n0 = Math.min(n0, b.y - G);
    }
  }
  return { w0, e0, s0, n0, inside };
}

export interface SnappedTray extends Snapped {
  readonly innerW: number;
  /** Outer depth. */
  readonly depth: number;
}

/**
 * A tray dropped at p fills the gap it lands in: at the side (between columns or to the wall, two units deep, on a
 * row) or at the front or back (as wide as the column there). Where nothing bounds it, it is 29 × 108.31 mm. Never
 * larger than the bed allows; narrower than 15 mm inside is refused.
 */
export function snapTray(space: PlanSpace, p: readonly [number, number], rules: TrayRules): SnappedTray {
  const [px, py] = p;
  const { pitch } = space;
  const { T, maxOuter } = rules;
  const fr = freeAt(space, p);
  let refusal: Refusal | undefined = fr.inside ? 'occupied' : undefined;
  const hw = fr.e0 - fr.w0;
  const vh = fr.n0 - fr.s0;
  let x: number;
  let y: number;
  let ow: number;
  let od: number;
  if (Number.isFinite(hw) && Number.isFinite(vh) && vh < hw) {
    // in front of or behind a column: as wide as that column
    const nb = space.others
      .filter((b) => px >= b.x && px <= b.x + b.w && (b.y + b.d <= py || b.y >= py))
      .sort((a, b) => Math.abs(a.y + a.d / 2 - py) - Math.abs(b.y + b.d / 2 - py))[0];
    if (nb && nb.x >= fr.w0 - 0.05 && nb.x + nb.w <= fr.e0 + 0.05 && nb.w <= maxOuter) {
      x = nb.x;
      ow = nb.w;
    } else {
      ow = Math.min(hw, maxOuter);
      x = Math.max(fr.w0, Math.min(fr.e0 - ow, px - ow / 2));
    }
    od = Math.min(vh, maxOuter);
    y = fr.s0;
  } else if (Number.isFinite(hw)) {
    // at the side: across the gap, two units deep, on a row
    ow = Math.min(hw, maxOuter);
    x = hw > maxOuter ? Math.max(fr.w0, Math.min(fr.e0 - ow, px - ow / 2)) : fr.w0;
    od = Math.min(rules.freeDepth, maxOuter);
    y = rowY(space, py - od / 2);
    const lo = fr.s0;
    const hi = fr.n0;
    if (hi - lo < od) {
      od = hi - lo;
      y = lo;
    } else {
      const oy = space.origin[1];
      if (y < lo - TOL) y = oy + Math.ceil((lo - TOL - oy) / pitch) * pitch;
      if (y + od > hi + TOL) y = oy + Math.floor((hi - od + TOL - oy) / pitch) * pitch;
      if (y < lo - TOL || y + od > hi + TOL) y = lo;
    }
  } else {
    // nothing around: the stock size, snapped like a box
    ow = rules.freeInner + 2 * T;
    od = rules.freeDepth;
    const s = snapBox(space, [ow, od], p);
    x = s.rect.x;
    y = s.rect.y;
  }
  let innerW = floorTo(ow - 2 * T, 100);
  let depth = floorTo(od, 100);
  if (innerW < rules.minInner - 1e-9 || depth < rules.minInner + 2 * T - 1e-9) {
    refusal ??= 'narrow';
    innerW = Math.max(innerW, rules.minInner);
    depth = Math.max(depth, r2(rules.minInner + 2 * T));
  }
  const rect = { x: r2(x), y: r2(y), w: r2(innerW + 2 * T), d: depth };
  if (!refusal && (farOutside(space, px, py) || outside(space, rect))) refusal = 'outside';
  if (!refusal && blocked(space, rect)) refusal = 'occupied';
  return { rect, innerW, depth, snapped: true, ...(refusal ? { refusal } : {}) };
}

export type EdgeSnap = 'align' | 'edge' | 'row';

/**
 * Drag one edge of a tray to p. The edge catches on the edges of the boxes in front of and behind it («по краю
 * коробки»), on obstacles and walls («впритул») and on rows («по ряду»); otherwise the inner size moves in 0.5 mm
 * steps. The tray never grows past its neighbours, the wall, the bed or below 15 mm inside.
 */
export function resizeTray(space: PlanSpace, r: Rect, side: Side, p: readonly [number, number], rules: TrayRules): { rect: Rect; snapTo?: EdgeSnap } {
  const { G, pitch, drawer: dr } = space;
  const { T, maxOuter } = rules;
  const oy = space.origin[1];
  let x0 = r.x, x1 = r.x + r.w, y0 = r.y, y1 = r.y + r.d;
  const minW = rules.minInner + 2 * T;
  const minD = rules.minInner + 2 * T;
  const os = space.others;
  const ovY = (o: Rect) => Math.min(o.y + o.d, y1) - Math.max(o.y, y0) > 0.5;
  const ovX = (o: Rect) => Math.min(o.x + o.w, x1) - Math.max(o.x, x0) > 0.5;
  const nsNeighbours = os.filter((o) => Math.abs(o.y - (y1 + G)) < 0.1 || Math.abs(y0 - (o.y + o.d + G)) < 0.1);
  const ewNeighbours = os.filter((o) => Math.abs(o.x - (x1 + G)) < 0.1 || Math.abs(x0 - (o.x + o.w + G)) < 0.1);
  const align = (v: number, cands: readonly number[], lo: number, hi: number) => nearest(cands.filter((c) => c >= lo - TOL && c <= hi + TOL), v, EDGE_SNAP);
  let snapTo: EdgeSnap | undefined;
  const [px, py] = p;
  if (side === 'E') {
    let lim = dr ? dr.width - dr.slackW : Infinity;
    for (const o of os) if (ovY(o) && o.x >= x1 - 0.05) lim = Math.min(lim, o.x - G);
    const max = Math.min(lim, x0 + maxOuter);
    let nx = Math.min(px, max);
    const al = align(nx, nsNeighbours.map((o) => o.x + o.w), x0 + minW, max);
    if (al !== undefined) [nx, snapTo] = [al, 'align'];
    else if (lim - nx < EDGE_SNAP) [nx, snapTo] = [max, 'edge'];
    nx = Math.max(nx, x0 + minW);
    x1 = snapTo ? nx : x0 + 2 * T + floorTo(nx - x0 - 2 * T, 2);
  } else if (side === 'W') {
    let lim = dr ? 0 : -Infinity;
    for (const o of os) if (ovY(o) && o.x + o.w <= x0 + 0.05) lim = Math.max(lim, o.x + o.w + G);
    const min = Math.max(lim, x1 - maxOuter);
    let nx = Math.max(px, min);
    const al = align(nx, nsNeighbours.map((o) => o.x), min, x1 - minW);
    if (al !== undefined) [nx, snapTo] = [al, 'align'];
    else if (nx - lim < EDGE_SNAP) [nx, snapTo] = [min, 'edge'];
    nx = Math.min(nx, x1 - minW);
    x0 = snapTo ? nx : x1 - 2 * T - floorTo(x1 - nx - 2 * T, 2);
  } else if (side === 'N') {
    let lim = dr ? dr.depth - dr.slackD : Infinity;
    for (const o of os) if (ovX(o) && o.y >= y1 - 0.05) lim = Math.min(lim, o.y - G);
    const max = Math.min(lim, y0 + maxOuter);
    let ny = Math.min(py, max);
    const al = align(ny, ewNeighbours.map((o) => o.y + o.d), y0 + minD, max);
    const row = oy + Math.round((ny + G - oy) / pitch) * pitch - G;
    if (al !== undefined) [ny, snapTo] = [al, 'align'];
    else if (Math.abs(ny - row) < EDGE_SNAP && row <= max + TOL && row - y0 >= minD) [ny, snapTo] = [row, 'row'];
    else if (lim - ny < EDGE_SNAP) [ny, snapTo] = [max, 'edge'];
    else ny = y0 + Math.round((ny - y0) * 2) / 2;
    y1 = Math.max(ny, y0 + minD);
  } else {
    let lim = dr ? 0 : -Infinity;
    for (const o of os) if (ovX(o) && o.y + o.d <= y0 + 0.05) lim = Math.max(lim, o.y + o.d + G);
    const min = Math.max(lim, y1 - maxOuter);
    let ny = Math.max(py, min);
    const al = align(ny, ewNeighbours.map((o) => o.y), min, y1 - minD);
    const row = oy + Math.round((ny - oy) / pitch) * pitch;
    if (al !== undefined) [ny, snapTo] = [al, 'align'];
    else if (Math.abs(ny - row) < EDGE_SNAP && row >= min - TOL && y1 - row >= minD) [ny, snapTo] = [row, 'row'];
    else if (ny - lim < EDGE_SNAP) [ny, snapTo] = [min, 'edge'];
    else ny = y1 - Math.round((y1 - ny) * 2) / 2;
    y0 = Math.min(ny, y1 - minD);
  }
  const rect = { x: r2(x0), y: r2(y0), w: r2(x1 - x0), d: r2(y1 - y0) };
  return snapTo ? { rect, snapTo } : { rect };
}
