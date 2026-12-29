import { flapRing, railRings, resolveFamily, ringArea, roundedRect, slitRing, slotRings, CONSTRUCTION, type Family, type Ring } from '@boxes/core';
import { separatorRing, separatorYs, compartmentDepth } from '@boxes/kinds';
import { describe, expect, it } from 'vitest';
import { ctx, family, fixture, reg, sideSet } from './helpers.ts';

interface Derived {
  derived: Record<string, number>;
  presets: Record<
    string,
    {
      wall_w: number;
      unit_d: number;
      wall_d: number;
      inner_d: number;
      height: number;
      lockable_sides: string;
      separator_ys: number[];
      compartment_depth: number;
      connector_sets: Record<'front' | 'right' | 'back' | 'left', [number, number][]>;
    }
  >;
}
type Rings = { exterior: [number, number][]; holes: [number, number][][] }[];

const D = fixture<Derived>('derived');
const P = fixture<Record<string, Rings | number[]>>('polygons');

/** Same vertices, in any order and from any start point. */
function sameVertices(ours: Ring, theirs: readonly (readonly [number, number])[], tol = 1e-9) {
  expect(ours.length).toBe(theirs.length);
  for (const [x, y] of theirs) {
    expect(ours.some(([u, v]) => Math.abs(u - x) < tol && Math.abs(v - y) < tol), `vertex ${x}, ${y}`).toBe(true);
  }
}

describe('derived rules equal the oracle bit for bit', () => {
  for (const [k, v] of Object.entries(D.derived)) {
    it(k, () => expect((ctx.d as unknown as Record<string, number>)[k]).toBe(v));
  }
});

describe('presets match the oracle', () => {
  const WALL = { front: 'N', right: 'E', back: 'S', left: 'W' } as const;
  for (const [id, want] of Object.entries(D.presets)) {
    it(id, () => {
      const rf = family(id);
      expect(rf.issues.filter((i) => i.level === 'error')).toEqual([]);
      const [w, d, h] = rf.shape.size;
      expect(w).toBe(want.wall_w);
      expect(d).toBe(want.wall_d);
      expect(h).toBe(want.height);
      expect(sideSet(rf.shape.faces.filter((f) => f.lockable).map((f) => f.id))).toBe(sideSet(want.lockable_sides));
      for (const [wall, side] of Object.entries(WALL)) {
        const face = rf.shape.faces.find((f) => f.id === side)!;
        expect(face.sets.map((s) => [s.offset, s.length])).toEqual(want.connector_sets[wall as keyof typeof WALL]);
      }
      const sep = rf.features.find((f) => f.feature.id === 'separators');
      if (sep) {
        expect(separatorYs(sep.params as { count: number }, rf.shape, ctx.d)).toEqual(want.separator_ys);
        expect(compartmentDepth(sep.params as { count: number }, rf.shape, ctx.d)).toBe(want.compartment_depth);
      } else {
        expect(want.separator_ys).toEqual([]);
      }
    });
  }
});

describe('2D outlines match the oracle', () => {
  it('rounded rectangles (shapely buffer(r, 8))', () => {
    for (const id of ['postcard_a6', 'envelope_119']) {
      const [w, d] = family(id).shape.size;
      const r = ctx.profile.print.cornerR;
      const T = ctx.d.T;
      sameVertices(roundedRect(0, 0, w, d, r, CONSTRUCTION.arcQuadSegs), (P[`${id}.outer`] as Rings)[0]!.exterior);
      sameVertices(roundedRect(T, T, w - T, d - T, r - T, CONSTRUCTION.arcQuadSegs), (P[`${id}.inner`] as Rings)[0]!.exterior);
    }
  });

  it('flap and slit (mitred offset, analytic)', () => {
    const c = (P['flap_center@front'] as number[])[0]!;
    sameVertices(flapRing(c, ctx.profile, ctx.d), (P['flap@front'] as Rings)[0]!.exterior);
    sameVertices(slitRing(c, ctx.profile, ctx.d), (P['slit@front'] as Rings)[0]!.exterior);
    expect(ringArea(slitRing(c, ctx.profile, ctx.d))).toBeGreaterThan(0);
  });

  it('rails and slots have the oracle area on every wall', () => {
    const rf = family('postcard_a6');
    const WALL = { N: 'front', E: 'right', S: 'back', W: 'left' } as const;
    for (const face of rf.shape.faces) {
      const s = face.sets[0]!;
      const rail = railRings(face.frame, s.offset + s.length / 4, ctx.profile, ctx.d).reduce((a, r) => a + ringArea(r), 0);
      const slot = slotRings(face.frame, s.offset + (3 * s.length) / 4, ctx.d).reduce((a, r) => a + ringArea(r), 0);
      const area = (key: string) => (P[key] as Rings).reduce((a, g) => a + Math.abs(ringArea(g.exterior)), 0);
      expect(rail).toBeCloseTo(area(`postcard_a6.${WALL[face.id as keyof typeof WALL]}.rail`), 9);
      expect(slot).toBeCloseTo(area(`postcard_a6.${WALL[face.id as keyof typeof WALL]}.slot`), 9);
    }
  });

  it('separator sheets (union of sheet and ties, simplify 0.01)', () => {
    for (const id of ['postcard_a6', 'postcard_a6_triple']) {
      const rf = family(id);
      const sep = rf.features.find((f) => f.feature.id === 'separators')!;
      sameVertices(separatorRing(sep.params as { count: number }, rf.shape, ctx.d), (P[`${id}.separator`] as Rings)[0]!.exterior);
    }
  });
});

describe('validation', () => {
  it('a box below the flap height is an error; a separator box below the tie height too', () => {
    const fam = family('postcard_a6').family;
    const low = { ...fam, params: { ...fam.params, height: 30 } };
    const codes = (f: typeof fam) => familyIssues(f).map((i) => i.code);
    expect(codes(low)).toContain('box.height.belowMin');
    expect(codes(low)).toContain('separators.tooLow');
  });

  it('compartments under 10 mm are an error (oracle message)', () => {
    const fam = family('postcard_a6').family;
    const shallow = { ...fam, params: { ...fam.params, innerDUnit: 22 }, features: [{ id: 'separators', params: { count: 2 } }] };
    const issue = familyIssues(shallow).find((i) => i.code === 'separators.shallow');
    expect(issue?.message).toBe('compartments only 6.5 mm deep (< 10 mm)');
  });

  it('a separator that reaches into the lock keep-out is refused', () => {
    const fam = family('postcard_a6').family;
    const close = { ...fam, features: [{ id: 'separators', params: { count: 1, endGap: 1.0 } }] };
    const issue = familyIssues(close).find((i) => i.code === 'feature.keepOut');
    expect(issue?.message).toContain('within 2 mm of a lockable wall below 30.0 mm');
  });

  it('the printed separator keeps the amended D16 rule, not its old wording (tie chamfer at z 34–36)', () => {
    // Within 2 mm of the end wall the tie's 45° underside runs from z = 34 (2.0 mm out) to z = 36 (at the wall):
    // "nothing within 2 mm below z = 36" is false for the printed box, "below flapTop + 1 = 30.0" holds.
    const rf = family('postcard_a6');
    const sep = rf.features.find((f) => f.feature.id === 'separators')!;
    const ring = separatorRing(sep.params as { count: number }, rf.shape, ctx.d);
    // the west tie: every vertex within 2.0 mm of the west wall's inner face, above the floor
    const near = ring.filter(([x, z]) => x <= ctx.d.T + 2.0 + 1e-9 && z > 1);
    const lowestNearWall = Math.min(...near.map(([, z]) => z));
    expect(lowestNearWall).toBeCloseTo(34.0, 9);
    expect(near.some(([x, z]) => Math.abs(x - ctx.d.T) < 1e-9 && Math.abs(z - 36.0) < 1e-9)).toBe(true);
    expect(lowestNearWall).toBeGreaterThanOrEqual(ctx.d.flapTop + ctx.profile.limits.keepOutAboveFlapTop);
  });

  it('a box under 60 mm is flagged untested; a 52.52 mm wall is the shortest printed connector set', () => {
    const fam = family('postcard_a6_open').family;
    const codes = (f: Family) => familyIssues(f).map((i) => i.code);
    expect(codes({ ...fam, params: { ...fam.params, height: 59 } })).toContain('box.height.untested');
    expect(codes({ ...fam, params: { ...fam.params, height: 61 } })).not.toContain('box.height.untested');
    expect(codes(fam)).not.toContain('face.set.untested');
    // 44.0 inner → 46.52 mm walls: lockable (≥ 45.24) but shorter than any printed set
    const short = familyIssues({ ...fam, params: { ...fam.params, innerDUnit: 44 } }).find((i) => i.code === 'face.set.untested');
    expect(short?.level).toBe('warning');
    expect(short?.data).toMatchObject({ length: 46.52, faces: 'E,W' });
  });
});

describe('the connector-wall minimum, measured on the real outlines (D32 as amended)', () => {
  // The oracle's test asserts 3L/4 − iw/2 − T = L/2 + flapLen/2 + slitW at L = 45.24, which is the formula itself.
  // The slit is clipped at the flap root (u ≤ c + flapLen/2), so on the slot side it ends at L/2 + 5.0: at 45.24 mm
  // one slit width (0.8 mm) of wall is left between the flap root and the slot leg; they would touch at 42.04 mm.
  const id = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 } as const;
  const gap = (L: number) => {
    const slitMaxU = Math.max(...slitRing(L / 2, ctx.profile, ctx.d).map(([u]) => u));
    const slotLeg = slotRings(id, (3 * L) / 4, ctx.d)[0]!;
    return Math.min(...slotLeg.map(([u]) => u)) - slitMaxU;
  };

  it('keeps one slit width between the flap root and the slot leg at 45.24 mm', () => {
    expect(ctx.d.minConnectorWall).toBeCloseTo(45.24, 9);
    expect(gap(ctx.d.minConnectorWall)).toBeCloseTo(ctx.profile.lock.slitW, 9);
  });

  it('the parts would touch only at 42.04 mm; the printed 52.52 mm wall leaves 2.62 mm', () => {
    expect(gap(42.04)).toBeCloseTo(0, 9);
    expect(gap(52.52)).toBeCloseTo(2.62, 9);
  });

  it('the rail side is never the limit (the stem clears the slit from 25.72 mm)', () => {
    const rail = railRings(id, 25.72 / 4, ctx.profile, ctx.d)[0]!;
    const slitMinU = Math.min(...slitRing(25.72 / 2, ctx.profile, ctx.d).map(([u]) => u));
    expect(slitMinU - Math.max(...rail.map(([u]) => u))).toBeCloseTo(0, 9);
  });
});

function familyIssues(f: Family) {
  return resolveFamily(reg, f, ctx).issues;
}
