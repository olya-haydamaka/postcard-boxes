/**
 * Geometry IR. Plugins return this plain data instead of meshes: it is testable and cacheable without the WASM kernel,
 * and packages/geometry is the only place that turns it into a mesh (with manifold).
 *
 * Prism axes and the plane their region is drawn in:
 *   'z': region in (x, y), extruded over z ∈ [from, to]
 *   'y': region in (x, z), extruded over y ∈ [from, to]   (oracle: extrude_uz)
 *   'x': region in (y, z), extruded over x ∈ [from, to]   (oracle: _extrude_yz, bump_local)
 */
export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];
/** Closed polygon ring; counter-clockwise rings add area, clockwise rings remove it (positive fill rule). */
export type Ring = readonly Vec2[];

export type Region =
  | { readonly op: 'polygon'; readonly rings: readonly Ring[] }
  | { readonly op: 'union'; readonly of: readonly Region[] }
  | { readonly op: 'difference'; readonly from: Region; readonly minus: readonly Region[] }
  | { readonly op: 'intersection'; readonly of: readonly Region[] };

/** Row-major 3 × 4 affine transform: x' = m0·x + m1·y + m2·z + m3, y' = m4·x + … */
export type Affine3 = readonly [
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
];

export type Axis = 'x' | 'y' | 'z';

export type Solid =
  | { readonly op: 'prism'; readonly axis: Axis; readonly region: Region; readonly from: number; readonly to: number }
  | { readonly op: 'box'; readonly min: Vec3; readonly max: Vec3 }
  /** Cone with its base (radius) at z = 0 and its apex at z = height. */
  | { readonly op: 'cone'; readonly radius: number; readonly height: number; readonly sections: number }
  | { readonly op: 'transform'; readonly m: Affine3; readonly solid: Solid }
  | { readonly op: 'union'; readonly of: readonly Solid[] }
  | { readonly op: 'difference'; readonly from: Solid; readonly minus: readonly Solid[] }
  /** Provenance for the viewer: a solid's faces keep this tag through later booleans. */
  | { readonly op: 'tag'; readonly tag: string; readonly solid: Solid };

export const polygon = (...rings: Ring[]): Region => ({ op: 'polygon', rings });
export const union2 = (...of: Region[]): Region => ({ op: 'union', of });
export const difference2 = (from: Region, ...minus: Region[]): Region => ({ op: 'difference', from, minus });
export const intersection2 = (...of: Region[]): Region => ({ op: 'intersection', of });

export const prism = (axis: Axis, region: Region, from: number, to: number): Solid => ({ op: 'prism', axis, region, from, to });
export const block = (min: Vec3, max: Vec3): Solid => ({ op: 'box', min, max });
export const cone = (radius: number, height: number, sections: number): Solid => ({ op: 'cone', radius, height, sections });
export const transform = (m: Affine3, solid: Solid): Solid => ({ op: 'transform', m, solid });
export const union3 = (...of: Solid[]): Solid => ({ op: 'union', of });
export const difference3 = (from: Solid, ...minus: Solid[]): Solid => ({ op: 'difference', from, minus });
export const tag = (name: string, solid: Solid): Solid => ({ op: 'tag', tag: name, solid });

export const IDENTITY: Affine3 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export function translation(x: number, y: number, z: number): Affine3 {
  return [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
}

/** a ∘ b: apply b first, then a. */
export function compose(a: Affine3, b: Affine3): Affine3 {
  const r = (i: number, j: number) => a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j];
  const t = (i: number) => a[i * 4] * b[3] + a[i * 4 + 1] * b[7] + a[i * 4 + 2] * b[11] + a[i * 4 + 3];
  return [r(0, 0), r(0, 1), r(0, 2), t(0), r(1, 0), r(1, 1), r(1, 2), t(1), r(2, 0), r(2, 1), r(2, 2), t(2)];
}

export function applyAffine(m: Affine3, p: Vec3): Vec3 {
  return [
    m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
    m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
    m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
  ];
}

/** Signed area of a ring (positive = counter-clockwise). */
export function ringArea(ring: Ring): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[(i + 1) % ring.length]!;
    s += x0 * y1 - x1 * y0;
  }
  return s / 2;
}
