import type { Affine3, Vec2 } from './ir.ts';

/**
 * A wall frame maps wall-local (u, v) to part (x, y): u runs along the wall, CLOCKWISE around the part in the top
 * view (= left → right seen from inside), v runs outward from the skin (D31). Every frame is a proper
 * rotation plus a translation, so mapped polygons keep their orientation.
 *
 *   x = a·u + b·v + tx,   y = c·u + d·v + ty
 */
export interface Frame2 {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly tx: number;
  readonly ty: number;
}

/** Sides of a rectangular part in the true top view: N = front (y max), E = right (x max). Clockwise from north. */
export type Side = 'N' | 'E' | 'S' | 'W';
export const SIDES: readonly Side[] = ['N', 'E', 'S', 'W'];
export const OPPOSITE: Readonly<Record<Side, Side>> = { N: 'S', E: 'W', S: 'N', W: 'E' };

export function applyFrame(f: Frame2, u: number, v: number): Vec2 {
  return [f.a * u + f.b * v + f.tx, f.c * u + f.d * v + f.ty];
}

/** The frame as a 3-D transform that also lifts z by `dz`. */
export function frameAffine(f: Frame2, dz = 0): Affine3 {
  return [f.a, f.b, 0, f.tx, f.c, f.d, 0, f.ty, 0, 0, 1, dz];
}

/** Wall frames of a rectangle with outer size w × d and its corner at the origin (oracle: box.frames). */
export function rectFrames(w: number, d: number): Readonly<Record<Side, Frame2>> {
  return {
    N: { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: d },
    E: { a: 0, b: 1, c: -1, d: 0, tx: w, ty: d },
    S: { a: -1, b: 0, c: 0, d: -1, tx: w, ty: 0 },
    W: { a: 0, b: -1, c: 1, d: 0, tx: 0, ty: 0 },
  };
}

/** Outward unit normal of a frame (the direction of +v). */
export function frameNormal(f: Frame2): Vec2 {
  return [f.b, f.d];
}

/** Unit direction of +u. */
export function frameTangent(f: Frame2): Vec2 {
  return [f.a, f.c];
}

export const IDENTITY_FRAME: Frame2 = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };

/**
 * The mating law as a frame: a part whose own face frame is the identity, placed against face `f` (length L) at gap G,
 * sits at f ∘ (u, v) ↦ (L − u, G − v) — rail meets slot, flap meets flap. This replaces the oracle's hand-written
 * plate_pose table (accessories.py:211-220) for every side and every kind.
 */
export function mateFrame(f: Frame2, L: number, G: number): Frame2 {
  return { a: -f.a, b: -f.b, c: -f.c, d: -f.d, tx: f.a * L + f.b * G + f.tx, ty: f.c * L + f.d * G + f.ty };
}

export function offsetFrame(f: Frame2, x: number, y: number): Frame2 {
  return { ...f, tx: f.tx + x, ty: f.ty + y };
}
