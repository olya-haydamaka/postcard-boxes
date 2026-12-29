import { placeStacks, resolveLayout } from '@boxes/core';
import { checkLayout, deleteAll, loadKernel, variantMeshes, type Kernel } from '@boxes/geometry';
import { planDrawer } from '@boxes/kinds';
import { beforeAll, describe, expect, it } from 'vitest';
import { ctx, family, fixture, G, reg } from '../oracle/helpers.ts';

/** The mesh check of every reference layout reproduces the oracle's check_layout. */
interface CheckFx {
  boxes: number;
  joints: number;
  collisions: number[][];
  unlocked: number[][];
  loose_contacts: number[][];
  footprint: [number, number];
  bare_walls: [number, number];
  outer_protrusion: [number, number];
}

const L = fixture<{ layouts: Record<string, { columns: string[][]; check: CheckFx }> }>('layouts');
const D = fixture<Record<string, { check: CheckFx }>>('drawer');
let k: Kernel;

beforeAll(async () => {
  k = await loadKernel();
});

function run(columns: ReturnType<typeof family>[][], want: CheckFx) {
  const placed = placeStacks(columns, G);
  const layout = resolveLayout(placed.placements, G, placed.issues);
  const meshes = variantMeshes(k, layout, ctx);
  try {
    const got = checkLayout(layout, meshes);
    expect(got.parts).toBe(want.boxes);
    expect(got.joints).toBe(want.joints);
    expect(got.collisions).toEqual(want.collisions);
    expect(got.unlocked).toEqual(want.unlocked);
    expect(got.loose.map((p) => [...p])).toEqual(want.loose_contacts);
    expect(got.footprint[0]).toBeCloseTo(want.footprint[0], 2);
    expect(got.footprint[1]).toBeCloseTo(want.footprint[1], 2);
    expect(Math.abs(got.protrusion[0])).toBeLessThan(1e-3);
    expect(Math.abs(got.protrusion[1])).toBeLessThan(1e-3);
  } finally {
    deleteAll(meshes);
  }
}

describe('mesh check of the reference layouts', () => {
  for (const [name, fx] of Object.entries(L.layouts)) {
    it(name, () => run(fx.columns.map((col) => col.map(family)), fx.check));
  }

  for (const [name, params] of [
    ['518x455', { width: 518, depth: 455 }],
    ['518x400', { width: 518, depth: 400 }],
  ] as const) {
    it(`drawer ${name}`, () => {
      const { plan } = planDrawer(params, { post: family('postcard_a6'), env: family('envelope_119'), adapter: family('envelope_119_1u') }, reg, ctx);
      run(plan!.columns.map((c) => [...c.stack]), D[name]!.check);
    });
  }
});
