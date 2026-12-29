import {
  block,
  ccw,
  context,
  defineFeature,
  evidence,
  keepOutBox,
  partSolid,
  polygon,
  prism,
  resolveFamily,
  variantsOf,
  type Family,
  type PartKind,
  type Registry,
  type ResolvedFamily,
} from '@boxes/core';
import { evaluate, hygiene, loadKernel, symmetricDifference, toMat4, turnAffine, type Kernel, type Manifold } from '@boxes/geometry';
import { box, builtinRegistry, carryYokeFamily, k1PetgFirm, presets, trayFamily, wallPlateFamily } from '@boxes/kinds';
import Type from 'typebox';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Contract tests: every registered plugin, built-in or not, must satisfy the central invariants.
 *   1. every variant builds a watertight mesh with no face past the overhang limit and fits the bed
 *   2. no feature's real mesh enters the lock keep-out of a lockable face (not only its declared occupancy)
 *   3. every turn the family allows maps the part (without connectors) onto itself
 * Two test-only plugins prove the variant machinery is general: a square box (4-fold symmetry → 6 variants) and an
 * asymmetric tab (no symmetry → 16 variants, generated names).
 */
const squareBox: PartKind = { ...box, id: 'square_box', title: 'Square box (test only)', turns: () => [0, 90, 180, 270], variantNames: undefined };

const tab = defineFeature({
  id: 'tab',
  version: 1,
  title: 'Inside tab on the N wall (test only)',
  params: Type.Object({ z0: Type.Number(), depth: Type.Number({ default: 1.5 }) }),
  evidence: () => evidence('derived', 'test only'),
  // a ledge inside the N wall with a 45° underside (printable without supports), fused 0.1 mm into the skin
  build: (p, host, { d }) => {
    const [w, dd] = host.size;
    const y1 = dd - d.T + 0.1, y0 = dd - d.T - p.depth;
    const ring: [number, number][] = [[y1, p.z0], [y1, p.z0 + 10], [y0, p.z0 + 10], [y0, p.z0 + p.depth], [dd - d.T, p.z0]];
    return prism('x', polygon(ccw(ring)), w / 2 - 10, w / 2 + 10);
  },
  occupancy: (p, host, { d }) => {
    const [w, dd] = host.size;
    return [{ min: [w / 2 - 10, dd - d.T - p.depth, p.z0], max: [w / 2 + 10, dd - d.T, p.z0 + 10] }];
  },
  validate: () => [],
  turns: () => [0],
});

const base = builtinRegistry();
const reg: Registry = {
  kinds: new Map([...base.kinds, [squareBox.id, squareBox]]),
  features: new Map([...base.features, [tab.id, tab]]),
};
const ctx = context(k1PetgFirm);
const resolve = (f: Family) => resolveFamily(reg, f, ctx);
const P = resolve(presets(k1PetgFirm).find((f) => f.id === 'postcard_a6')!);

const square: Family = {
  id: 'square_test',
  title: 'square',
  kind: 'square_box',
  params: { innerW: 60, height: 70, innerDUnit: 60, depthUnits: 1 },
  features: [],
  evidence: evidence('derived', 'test only'),
};
const tabbed = (z0: number): Family => ({ ...P.family, id: `tabbed_${z0}`, features: [{ id: 'tab', params: { z0 } }] });

const SAMPLES: Family[] = [
  ...presets(k1PetgFirm),
  wallPlateFamily(P),
  wallPlateFamily(P, 'E'),
  carryYokeFamily(2, P, ctx),
  square,
  tabbed(50),
  // trays made to measure (D51): a set fitted to one neighbour, the front tray at the bed limit, two sets at offsets
  trayFamily(k1PetgFirm, ctx.d, 30, 80, { W: [{ offset: 0, length: 52.52 }] }),
  trayFamily(k1PetgFirm, ctx.d, 111, 213.96),
  trayFamily(k1PetgFirm, ctx.d, 40, 130, { W: [{ offset: 10, length: 52.52 }, { offset: 65.79, length: 52.52 }] }),
];

let k: Kernel;
const made: Manifold[] = [];
const keep = (m: Manifold) => (made.push(m), m);
beforeAll(async () => {
  k = await loadKernel();
});
afterAll(() => {
  for (const m of made) m.delete();
});

function plain(rf: ResolvedFamily): Manifold {
  return keep(evaluate(k, partSolid(rf, new Set(), ctx)).manifold);
}

describe('contract: every variant of every sample family is printable', () => {
  for (const f of SAMPLES) {
    it(f.id, () => {
      const rf = resolve(f);
      expect(rf.issues.filter((i) => i.level === 'error')).toEqual([]);
      for (const v of variantsOf(rf)) {
        const m = keep(evaluate(k, partSolid(rf, new Set(v.sides), ctx)).manifold);
        const h = hygiene(m, ctx.profile);
        expect([v.stem, h.watertight, h.steepFaces, h.fitsBed]).toEqual([v.stem, true, 0, true]);
      }
    });
  }
});

describe('contract: features stay out of the lock keep-out (real mesh, not only the declaration)', () => {
  for (const f of SAMPLES) {
    const rf = resolve(f);
    if (!rf.features.length) continue;
    it(f.id, () => {
      for (const { feature, params } of rf.features) {
        const ir = feature.build(params, rf.shape, ctx);
        if (!ir) continue;
        const mesh = keep(evaluate(k, ir).manifold);
        rf.shape.faces.forEach((face, i) => {
          if (!face.lockable) return;
          const b = keepOutBox(rf.shape, i, ctx);
          const slab = keep(evaluate(k, block(b.min, b.max)).manifold);
          const inside = keep(mesh.intersect(slab));
          // coplanar touching (the separator ends exactly at the keep-out inset) leaves a sliver of ~1e-7 mm³
          expect([face.id, inside.volume() < 1e-6]).toEqual([face.id, true]);
        });
      }
    });
  }

  it('a feature inside the keep-out is refused when the family is resolved', () => {
    expect(resolve(tabbed(10)).issues.map((i) => i.code)).toContain('feature.keepOut');
  });

  it('fitted sets that overlap or run past their wall are refused when the family is resolved', () => {
    const past = trayFamily(k1PetgFirm, ctx.d, 40, 130, { N: [{ offset: 0, length: 45.04 }] }); // the wall is 42.52 mm
    const overlap = trayFamily(k1PetgFirm, ctx.d, 40, 130, { W: [{ offset: 0, length: 52.52 }, { offset: 50, length: 52.52 }] });
    for (const f of [past, overlap]) expect(resolve(f).issues.map((i) => i.code)).toContain('box.sets.invalid');
  });
});

describe('contract: allowed turns map the part onto itself', () => {
  for (const f of SAMPLES) {
    it(f.id, () => {
      const rf = resolve(f);
      const m = plain(rf);
      const [w, d] = rf.shape.size;
      for (const t of rf.turns.filter((x) => x !== 0)) {
        const turned = keep(m.transform(toMat4(turnAffine(t, w, d))));
        expect(symmetricDifference(m, turned) / m.volume()).toBeLessThan(1e-6);
      }
    });
  }
});

describe('the variant machinery is general', () => {
  it('a box has 10 variants (frozen names), a tray 3', () => {
    expect(variantsOf(P)).toHaveLength(10);
    expect(variantsOf(resolve(presets(k1PetgFirm).find((f) => f.id === 'utility_tray_29_2u')!))).toHaveLength(3);
  });
  it('a square box with 4-fold symmetry has 6', () => {
    expect(variantsOf(resolve(square)).map((v) => v.stem)).toEqual([
      'square_box_N',
      'square_box_NE',
      'square_box_NES',
      'square_box_NESW',
      'square_box_NS',
      'square_box_plain',
    ]);
  });
  it('a feature that breaks the symmetry gives 16, with generated names', () => {
    const rf = resolve(tabbed(50));
    expect(rf.turns).toEqual([0]);
    expect(variantsOf(rf)).toHaveLength(16);
  });
});
