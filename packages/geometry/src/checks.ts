import { compose, frameNormal, partSolid, translation, type Affine3, type Cell, type KindContext, type Layout, type Turn } from '@boxes/core';
import { evaluate, toMat4 } from './evaluate.ts';
import type { Kernel, Manifold } from './kernel.ts';
import { overlapVolume } from './metrics.ts';

/** Turn a part of outer size w × d clockwise about its vertical centre axis (it keeps its footprint). */
export function turnAffine(turn: Turn, w: number, d: number): Affine3 {
  const cx = w / 2, cy = d / 2;
  switch (turn) {
    case 0:
      return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
    case 180:
      return [-1, 0, 0, w, 0, -1, 0, d, 0, 0, 1, 0];
    case 90: // (dx, dy) → (dy, −dx)
      return [0, 1, 0, cx - cy, -1, 0, 0, cy + cx, 0, 0, 1, 0];
    case 270: // (dx, dy) → (−dy, dx)
      return [0, -1, 0, cx + cy, 1, 0, 0, cy - cx, 0, 0, 1, 0];
  }
}

/** Where a cell's part sits in the world. */
export function cellAffine(c: Cell, extra: readonly [number, number, number] = [0, 0, 0]): Affine3 {
  const [w, d] = c.rf.shape.size;
  return compose(translation(c.x + extra[0], c.y + extra[1], c.z + extra[2]), turnAffine(c.variant.turn, w, d));
}

/** Meshes of every (family, variant) a layout uses, built once. The caller deletes them (`deleteAll`). */
export function variantMeshes(k: Kernel, layout: Layout, ctx: KindContext): Map<string, Manifold> {
  const out = new Map<string, Manifold>();
  for (const c of layout.cells) {
    const key = `${c.rf.family.id}/${c.variant.stem}`;
    if (!out.has(key)) out.set(key, evaluate(k, partSolid(c.rf, new Set(c.variant.sides), ctx)).manifold);
  }
  return out;
}

export function deleteAll(meshes: Map<string, Manifold>): void {
  for (const m of meshes.values()) m.delete();
  meshes.clear();
}

export interface LayoutCheck {
  readonly parts: number;
  readonly joints: number;
  /** Pairs of parts whose meshes overlap. Must be empty. */
  readonly collisions: readonly (readonly [number, number])[];
  /** Joints whose partner, nudged 0.3 mm away, no longer overlaps: the T-lock would not hold. Must be empty. */
  readonly unlocked: readonly (readonly [number, number])[];
  /** Parts that touch without connectors (a face too short to lock). */
  readonly loose: readonly (readonly [number, number])[];
  /** Footprint of the meshes, of the bare walls, and how far connectors stick out (must be 0). */
  readonly footprint: readonly [number, number];
  readonly bareWalls: readonly [number, number];
  readonly protrusion: readonly [number, number];
}

/**
 * Mesh check of a resolved layout (oracle: layout.check_layout): collisions between all parts, lock engagement of
 * every joint (nudge the partner `nudge` mm away along the face normal: the rail must still catch in the slot), and
 * the outline (connectors stay inside the gaps).
 */
export function checkLayout(layout: Layout, meshes: ReadonlyMap<string, Manifold>, nudge = 0.3): LayoutCheck {
  const made: Manifold[] = [];
  const place = (c: Cell, extra?: readonly [number, number, number]) => {
    const m = meshes.get(`${c.rf.family.id}/${c.variant.stem}`)!.transform(toMat4(cellAffine(c, extra)));
    made.push(m);
    return m;
  };
  try {
    const placed = layout.cells.map((c) => place(c));
    const collisions: [number, number][] = [];
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) if (overlapVolume(placed[i]!, placed[j]!) > 1e-6) collisions.push([i, j]);
    }
    const unlocked: [number, number][] = [];
    const joints = layout.contacts.filter((c) => c.kind === 'joint');
    for (const j of joints) {
      const a = layout.cells[j.a]!;
      const face = a.rf.shape.faces.find((f) => f.id === j.faceA)!;
      const [nx, ny] = frameNormal(face.frame);
      // the face normal in the world: turning the part turns its faces, but contacts use world sides already
      const moved = place(layout.cells[j.b]!, [nx * nudge, ny * nudge, 0]);
      if (overlapVolume(placed[j.a]!, moved) < 1e-6) unlocked.push([j.a, j.b]);
    }
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const m of placed) {
      const b = m.boundingBox();
      for (let i = 0; i < 2; i++) {
        lo[i] = Math.min(lo[i]!, b.min[i]!);
        hi[i] = Math.max(hi[i]!, b.max[i]!);
      }
    }
    const bx0 = Math.min(...layout.cells.map((c) => c.x)), by0 = Math.min(...layout.cells.map((c) => c.y));
    const bx1 = Math.max(...layout.cells.map((c) => c.x + c.rf.shape.size[0]));
    const by1 = Math.max(...layout.cells.map((c) => c.y + c.rf.shape.size[1]));
    const footprint: [number, number] = [hi[0]! - lo[0]!, hi[1]! - lo[1]!];
    const bareWalls: [number, number] = [bx1 - bx0, by1 - by0];
    return {
      parts: layout.cells.length,
      joints: joints.length,
      collisions,
      unlocked,
      loose: layout.contacts.filter((c) => c.kind === 'loose').map((c) => [c.a, c.b] as const),
      footprint,
      bareWalls,
      protrusion: [footprint[0] - bareWalls[0], footprint[1] - bareWalls[1]],
    };
  } finally {
    for (const m of made) m.delete();
  }
}
