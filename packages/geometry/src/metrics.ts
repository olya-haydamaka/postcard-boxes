import type { SystemProfile } from '@boxes/core';
import type { Manifold } from './kernel.ts';

export interface Metrics {
  readonly status: string;
  readonly volume: number;
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
  readonly triangles: number;
  readonly genus: number;
}

export function metrics(m: Manifold): Metrics {
  const b = m.boundingBox();
  return {
    status: m.status(),
    volume: m.volume(),
    min: [b.min[0], b.min[1], b.min[2]],
    max: [b.max[0], b.max[1], b.max[2]],
    triangles: m.numTri(),
    genus: m.genus(),
  };
}

/**
 * Faces that overhang more than 45° above the bed: normal z < −limit and centroid z > 0.05. Zero-area slivers left by
 * booleans have meaningless normals and are ignored (oracle: checks.steep_faces).
 */
export function steepFaces(m: Manifold, limit: number, minArea = 1e-3): number {
  const mesh = m.getMesh();
  const p = mesh.vertProperties;
  const np = mesh.numProp;
  const t = mesh.triVerts;
  let n = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i]! * np, b = t[i + 1]! * np, c = t[i + 2]! * np;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    const area = len / 2;
    const zc = (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3;
    if (area > minArea && nz / len < -limit && zc > 0.05) n++;
  }
  return n;
}

/** Fits the bed in either orientation on the plate. */
export function fitsBed(x: Metrics, bed: SystemProfile['print']['bed']): boolean {
  const ex = x.max[0] - x.min[0], ey = x.max[1] - x.min[1], ez = x.max[2] - x.min[2];
  return ((ex <= bed[0] && ey <= bed[1]) || (ey <= bed[0] && ex <= bed[1])) && ez <= bed[2];
}

/** Volume of (a − b) ∪ (b − a). */
export function symmetricDifference(a: Manifold, b: Manifold): number {
  const i = a.intersect(b);
  const v = a.volume() + b.volume() - 2 * i.volume();
  i.delete();
  return v;
}

/** Volume a and b share (oracle: layout.overlap_volume), with a bounding-box pre-filter. */
export function overlapVolume(a: Manifold, b: Manifold): number {
  const ba = a.boundingBox(), bb = b.boundingBox();
  for (let k = 0; k < 3; k++) {
    if (ba.max[k]! < bb.min[k]! - 1e-6 || bb.max[k]! < ba.min[k]! - 1e-6) return 0;
  }
  const i = a.intersect(b);
  const v = i.isEmpty() ? 0 : Math.abs(i.volume());
  i.delete();
  return v;
}

export interface Hygiene {
  readonly watertight: boolean;
  readonly steepFaces: number;
  readonly fitsBed: boolean;
  readonly volume: number;
}

/** Export gate: every mesh that leaves the tool must pass this. */
export function hygiene(m: Manifold, profile: SystemProfile): Hygiene {
  const x = metrics(m);
  return {
    watertight: x.status === 'NoError' && !m.isEmpty(),
    steepFaces: steepFaces(m, profile.print.overhangNz),
    fitsBed: fitsBed(x, profile.print.bed),
    volume: x.volume,
  };
}
