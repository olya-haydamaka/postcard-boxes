import type { Affine3, Region, Solid } from '@boxes/core';
import type { CrossSection, Kernel, Manifold } from './kernel.ts';

type Mat4 = [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];

/** Row-major 3 × 4 → manifold's column-major 4 × 4. */
export function toMat4(m: Affine3): Mat4 {
  return [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, m[3], m[7], m[11], 1];
}

// prism axis 'y': the region's (X, Y) are (x, z) and the extrusion Z becomes y = to − Z (oracle: extrude_uz)
const alongY = (to: number): Affine3 => [1, 0, 0, 0, 0, 0, -1, to, 0, 1, 0, 0];
// prism axis 'x': the region's (X, Y) are (y, z) and the extrusion Z becomes x = from + Z (oracle: _extrude_yz)
const alongX = (from: number): Affine3 => [0, 0, 1, from, 1, 0, 0, 0, 0, 1, 0, 0];

export interface Evaluated {
  readonly manifold: Manifold;
  /** originalID of every tagged sub-solid → its tag (rail, slot, flap…), for colouring the mesh. */
  readonly tags: ReadonlyMap<number, string>;
}

/**
 * Turns IR into a manifold. Every intermediate WASM object is freed; the caller owns (and must delete) the result.
 */
export function evaluate(k: Kernel, s: Solid): Evaluated {
  const made: { delete(): void }[] = [];
  const keep = <T extends { delete(): void }>(o: T): T => {
    made.push(o);
    return o;
  };
  const tags = new Map<number, string>();

  const region = (r: Region): CrossSection => {
    switch (r.op) {
      case 'polygon':
        return keep(new k.CrossSection(r.rings.map((ring) => ring.map(([x, y]) => [x, y] as [number, number])), 'Positive'));
      case 'union':
        return keep(k.CrossSection.union(r.of.map(region)));
      case 'difference': {
        const from = region(r.from);
        if (r.minus.length === 0) return from;
        const minus = r.minus.length === 1 ? region(r.minus[0]!) : keep(k.CrossSection.union(r.minus.map(region)));
        return keep(from.subtract(minus));
      }
      case 'intersection':
        return keep(k.CrossSection.intersection(r.of.map(region)));
    }
  };

  const solid = (n: Solid): Manifold => {
    switch (n.op) {
      case 'prism': {
        const ext = keep(k.Manifold.extrude(region(n.region), n.to - n.from));
        if (n.axis === 'z') return keep(ext.translate([0, 0, n.from]));
        return keep(ext.transform(toMat4(n.axis === 'y' ? alongY(n.to) : alongX(n.from))));
      }
      case 'box': {
        const [x0, y0, z0] = n.min;
        const [x1, y1, z1] = n.max;
        return keep(keep(k.Manifold.cube([x1 - x0, y1 - y0, z1 - z0])).translate([x0, y0, z0]));
      }
      case 'cone':
        return keep(k.Manifold.cylinder(n.height, n.radius, 0, n.sections));
      case 'transform':
        return keep(solid(n.solid).transform(toMat4(n.m)));
      case 'union':
        return n.of.length === 1 ? solid(n.of[0]!) : keep(k.Manifold.union(n.of.map(solid)));
      case 'difference': {
        const from = solid(n.from);
        if (n.minus.length === 0) return from;
        const minus = n.minus.length === 1 ? solid(n.minus[0]!) : keep(k.Manifold.union(n.minus.map(solid)));
        return keep(from.subtract(minus));
      }
      case 'tag': {
        const m = keep(solid(n.solid).asOriginal());
        tags.set(m.originalID(), n.tag);
        return m;
      }
    }
  };

  const result = solid(s);
  for (const o of made) if (o !== result) o.delete();
  return { manifold: result, tags };
}
