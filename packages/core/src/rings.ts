import { applyFrame, type Frame2 } from './frame.ts';
import type { Ring, Vec2 } from './ir.ts';

/**
 * Rounded rectangle as the oracle builds it: box(x0 + r, y0 + r, x1 − r, y1 − r).buffer(r, quadSegs). GEOS puts
 * quadSegs + 1 points on every corner arc, the arc ends exactly on the straight edges. Counter-clockwise.
 */
export function roundedRect(x0: number, y0: number, x1: number, y1: number, r: number, quadSegs: number): Ring {
  // corner centre, and the unit vector to the arc's start (the arc turns 90° counter-clockwise from there)
  const corners: readonly (readonly [number, number, number, number])[] = [
    [x1 - r, y0 + r, 0, -1], // bottom right
    [x1 - r, y1 - r, 1, 0], // top right
    [x0 + r, y1 - r, 0, 1], // top left
    [x0 + r, y0 + r, -1, 0], // bottom left
  ];
  const out: Vec2[] = [];
  const inc = Math.PI / 2 / quadSegs;
  for (const [cx, cy, ux, uy] of corners) {
    const a0 = Math.atan2(uy, ux);
    out.push([cx + r * ux, cy + r * uy]);
    for (let k = 1; k < quadSegs; k++) {
      const a = a0 + k * inc;
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    out.push([cx - r * uy, cy + r * ux]);
  }
  return out;
}

/** Axis-aligned rectangle in wall-local (u, v), mapped through a frame. Counter-clockwise when u1 > u0, v1 > v0. */
export function rectUV(f: Frame2, u0: number, u1: number, v0: number, v1: number): Ring {
  return [applyFrame(f, u0, v0), applyFrame(f, u1, v0), applyFrame(f, u1, v1), applyFrame(f, u0, v1)];
}

export function rect(x0: number, y0: number, x1: number, y1: number): Ring {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

/** The ring counter-clockwise (positive fill: a clockwise ring would subtract). */
export function ccw(ring: Ring): Ring {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[(i + 1) % ring.length]!;
    s += x0 * y1 - x1 * y0;
  }
  return s < 0 ? [...ring].reverse() : ring;
}
