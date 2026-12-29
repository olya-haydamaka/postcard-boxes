import type { ConnectorSet } from './connector-set.ts';
import type { Face } from './faces.ts';
import { applyFrame, frameNormal, frameTangent } from './frame.ts';
import type { PartShape } from './plugin.ts';

/**
 * The contact graph: which faces of placed parts touch, and whether they can lock. Needs, the joint check, the
 * BOM and the lift advisor all read this one graph (the oracle detected neighbours three times, layout.py:103-115,
 * 146-155 and loads.py:19-32, and the lift model counted touching trays as load paths).
 *
 *   joint          facing at gap G, both faces lockable, connector sets aligned, same flap height
 *   loose          facing at gap G, but a face is too short for connectors: the parts only touch (narrow trays)
 *   misaligned     both lockable, but the connector sets do not line up (a 113.52 wall facing a 128.32 wall):
 *                  connectors there would collide, so this is an error, found without any mesh
 *   datumMismatch  aligned, but the flaps sit at different heights (a column standing on a yoke's ledge)
 */
export type ContactKind = 'joint' | 'loose' | 'misaligned' | 'datumMismatch';

export interface Placed {
  readonly shape: PartShape;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** A part made to measure for this layout (a tray, D51): every face follows the fitted rule. */
  readonly madeToMeasure?: boolean;
}

export interface Contact {
  /** Indices of the two parts, a < b. */
  readonly a: number;
  readonly b: number;
  readonly faceA: string;
  readonly faceB: string;
  readonly kind: ContactKind;
  /** Length of the shared stretch of wall. */
  readonly overlap: number;
}

const EPS = 1e-6;
/** Float noise off a derived length (27.47999999999999 → 27.48): every size in the system is far coarser. */
const tidy = (v: number) => Math.round(v * 1e9) / 1e9;

type Interval = readonly [number, number];

function worldPoint(p: Placed, f: Face, u: number, v = 0): readonly [number, number] {
  const [x, y] = applyFrame(f.frame, u, v);
  return [x + p.x, y + p.y];
}

/** Coordinate along the axis a face runs on (frames are axis-aligned). */
function along(f: Face, pt: readonly [number, number]): number {
  const [tx, ty] = frameTangent(f.frame);
  return Math.abs(tx) * pt[0] + Math.abs(ty) * pt[1];
}

function interval(p: Placed, f: Face, u0: number, u1: number): Interval {
  const a = along(f, worldPoint(p, f, u0));
  const b = along(f, worldPoint(p, f, u1));
  return a < b ? [a, b] : [b, a];
}

function overlapOf(a: Interval, b: Interval): number {
  return Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
}

/** Set intervals of a face that lie (with positive length) inside the shared stretch, sorted. */
function setsWithin(p: Placed, f: Face, shared: Interval): Interval[] {
  return f.sets
    .map((s) => interval(p, f, s.offset, s.offset + s.length))
    .filter((iv) => overlapOf(iv, shared) > EPS)
    .sort((x, y) => x[0] - y[0]);
}

/** Set intervals of a face that lie entirely inside the shared stretch, sorted. */
function setsFullyWithin(p: Placed, f: Face, shared: Interval): Interval[] {
  return f.sets
    .map((s) => interval(p, f, s.offset, s.offset + s.length))
    .filter((iv) => iv[0] >= shared[0] - EPS && iv[1] <= shared[1] + EPS)
    .sort((x, y) => x[0] - y[0]);
}

function sameIntervals(a: readonly Interval[], b: readonly Interval[]): boolean {
  return a.length > 0 && a.length === b.length && a.every((iv, i) => Math.abs(iv[0] - b[i]![0]) < EPS && Math.abs(iv[1] - b[i]![1]) < EPS);
}

/** Two faces that face each other at gap G over a positive stretch (and share some height): that stretch. */
function facing(pa: Placed, fa: Face, pb: Placed, fb: Face, G: number): { shared: Interval; overlap: number } | undefined {
  const [nax, nay] = frameNormal(fa.frame);
  const [nbx, nby] = frameNormal(fb.frame);
  if (nax !== -nbx || nay !== -nby) return undefined;
  const oa = worldPoint(pa, fa, 0);
  const ob = worldPoint(pb, fb, 0);
  const gap = (ob[0] - oa[0]) * nax + (ob[1] - oa[1]) * nay;
  if (Math.abs(gap - G) > EPS) return undefined;
  const ia = interval(pa, fa, 0, fa.length);
  const ib = interval(pb, fb, 0, fb.length);
  const overlap = overlapOf(ia, ib);
  if (overlap <= EPS) return undefined;
  const za: Interval = [pa.z, pa.z + pa.shape.size[2]];
  const zb: Interval = [pb.z, pb.z + pb.shape.size[2]];
  if (overlapOf(za, zb) <= EPS) return undefined;
  return { shared: [Math.max(ia[0], ib[0]), Math.min(ia[1], ib[1])], overlap };
}

export function faceContact(pa: Placed, fa: Face, pb: Placed, fb: Face, G: number): { kind: ContactKind; overlap: number } | undefined {
  const f = facing(pa, fa, pb, fb, G);
  if (!f) return undefined;
  const { shared, overlap } = f;
  if (!fa.lockable || !fb.lockable) return { kind: 'loose', overlap };
  if (fa.fitted || fb.fitted || pa.madeToMeasure || pb.madeToMeasure) {
    // a face made to measure locks where its sets mirror the neighbour's; elsewhere the two only touch (D51)
    if (!sameIntervals(setsFullyWithin(pa, fa, shared), setsFullyWithin(pb, fb, shared))) return { kind: 'loose', overlap };
  } else if (!sameIntervals(setsWithin(pa, fa, shared), setsWithin(pb, fb, shared))) {
    return { kind: 'misaligned', overlap };
  }
  if (Math.abs(pa.z + fa.zDatum - (pb.z + fb.zDatum)) > EPS) return { kind: 'datumMismatch', overlap };
  return { kind: 'joint', overlap };
}

/**
 * The connector sets face `fa` of part `pa` needs to lock to face `fb` of part `pb`: every set of `fb` that lies
 * fully inside the stretch the two faces share, mirrored onto `fa` (in `fa`'s own u coordinates). Undefined when
 * the faces do not face each other at gap G; empty when `fb` cannot lock. This is how a part made to measure (a
 * tray, D51) gets its sets: from its neighbours, so rail meets slot by construction.
 */
export function mirroredSets(pa: Placed, fa: Face, pb: Placed, fb: Face, G: number): ConnectorSet[] | undefined {
  const f = facing(pa, fa, pb, fb, G);
  if (!f) return undefined;
  if (!fb.lockable) return [];
  const a0 = along(fa, worldPoint(pa, fa, 0));
  const slope = along(fa, worldPoint(pa, fa, 1)) - a0; // ±1: frames are axis-aligned
  return setsFullyWithin(pb, fb, f.shared)
    .map(([w0, w1]) => {
      const u0 = (w0 - a0) / slope;
      const u1 = (w1 - a0) / slope;
      return { offset: tidy(Math.min(u0, u1)), length: tidy(Math.abs(u1 - u0)) };
    })
    .sort((x, y) => x.offset - y.offset);
}

/** Every contact between faces of different parts. */
export function contacts(parts: readonly Placed[], G: number): Contact[] {
  const out: Contact[] = [];
  for (let a = 0; a < parts.length; a++) {
    for (let b = a + 1; b < parts.length; b++) {
      for (const fa of parts[a]!.shape.faces) {
        for (const fb of parts[b]!.shape.faces) {
          const c = faceContact(parts[a]!, fa, parts[b]!, fb, G);
          if (c) out.push({ a, b, faceA: fa.id, faceB: fb.id, ...c });
        }
      }
    }
  }
  return out;
}

/** Faces of part i that need connectors: those in a joint. */
export function needsOf(i: number, cs: readonly Contact[]): string[] {
  const out = new Set<string>();
  for (const c of cs) {
    if (c.kind !== 'joint') continue;
    if (c.a === i) out.add(c.faceA);
    if (c.b === i) out.add(c.faceB);
  }
  return [...out];
}
