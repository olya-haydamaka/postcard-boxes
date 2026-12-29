import { edgeColumn, G_ACC, placeColumns, resolveLayout, verdict, worstJointLoad } from '@boxes/core';
import { describe, expect, it } from 'vitest';
import { ctx, family, fixture, G } from './helpers.ts';

interface CaseFx {
  cols: number;
  rows: number;
  kg: number;
  corner: number;
  centre: number;
  joints: number[][];
  corner_N: number;
  centre_N: number;
  yoke_E_N: number;
  yokes_EW_N: number;
}

const F = fixture<{ cases: CaseFx[] }>('loads');

describe('lift advisor reproduces the oracle (estimate, D30)', () => {
  const P = family('postcard_a6');
  for (const c of F.cases) {
    it(`${c.cols} × ${c.rows}, ${c.kg} kg per box`, () => {
      const placed = placeColumns(Array.from({ length: c.cols }, () => P), c.rows, P.shape.size[1], G);
      const layout = resolveLayout(placed.placements, G);
      expect(layout.contacts.filter((x) => x.kind === 'joint').map((x) => [x.a, x.b])).toEqual(c.joints);
      const W = c.kg * G_ACC;
      const n = layout.cells.length;
      const east = edgeColumn(layout.cells, 'E');
      const west = edgeColumn(layout.cells, 'W');
      expect(worstJointLoad(n, layout.contacts, [c.corner], W)).toBeCloseTo(c.corner_N, 9);
      expect(worstJointLoad(n, layout.contacts, [c.centre], W)).toBeCloseTo(c.centre_N, 9);
      expect(worstJointLoad(n, layout.contacts, east, W)).toBeCloseTo(c.yoke_E_N, 9);
      expect(worstJointLoad(n, layout.contacts, [...east, ...west], W)).toBeCloseTo(c.yokes_EW_N, 9);
    });
  }

  it('verdict thresholds come from the profile (17.6 / 25.6 N, unverified)', () => {
    const hold = ctx.profile.limits.holdN;
    expect([verdict(10, hold), verdict(20, hold), verdict(30, hold)]).toEqual(['ok', 'marginal', 'too high']);
  });
});
