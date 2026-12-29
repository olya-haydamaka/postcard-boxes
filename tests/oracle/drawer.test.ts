import { placeStacks, resolveLayout } from '@boxes/core';
import { drawerOptions, planDrawer, type DrawerRoles } from '@boxes/kinds';
import { describe, expect, it } from 'vitest';
import { ctx, expectBom, expectCells, family, fixture, G, reg } from './helpers.ts';

interface OptionFx {
  envelope_columns: number;
  postcard_columns: number;
  units: number;
  used_w: number;
  used_d: number;
  spare_w: number;
  spare_d: number;
  envelope_boxes: number;
  adapters: number;
  postcard_boxes: number;
  coverage: number;
}
interface PlanFx {
  plan: {
    units: number;
    used: [number, number];
    spare: [number, number];
    columns: { kind: string; boxes: string[]; x: number; w: number }[];
    cells: { box: string; x: number; y: number; w: number; d: number; need: string; variant: string; turned_180: boolean }[];
  };
  bom: { box: string; variant: string; turned_180: boolean; qty: number }[];
  check: { joints: number; loose_contacts: number[][] };
  tray: { inner_w: number; name: string } | null;
}

const D = fixture<Record<string, unknown>>('drawer');
const roles: DrawerRoles = { post: family('postcard_a6'), env: family('envelope_119'), adapter: family('envelope_119_1u') };

describe('fit to drawer reproduces the oracle (D33 – D35)', () => {
  it('options for 518 × 455', () => {
    const want = D['options_518x455'] as OptionFx[];
    const got = drawerOptions(518, 455, roles, ctx);
    expect(got.map((o) => [o.envelopeColumns, o.postcardColumns, o.units, o.envelopeBoxes, o.adapters, o.postcardBoxes])).toEqual(
      want.map((o) => [o.envelope_columns, o.postcard_columns, o.units, o.envelope_boxes, o.adapters, o.postcard_boxes]),
    );
    got.forEach((o, i) => {
      const w = want[i]!;
      for (const [a, b] of [[o.usedW, w.used_w], [o.usedD, w.used_d], [o.spareW, w.spare_w], [o.spareD, w.spare_d], [o.coverage, w.coverage]] as const) {
        expect(a).toBeCloseTo(b, 6);
      }
    });
    expect(got.some((o) => o.envelopeColumns === 4)).toBe(false);
  });

  for (const [name, params] of [
    ['518x455', { width: 518, depth: 455 }],
    ['518x400', { width: 518, depth: 400 }],
    ['518x455_3env', { width: 518, depth: 455, envelopeColumns: 3 }],
  ] as const) {
    it(`plan ${name}`, () => {
      const want = D[name] as PlanFx;
      const { plan, issues } = planDrawer(params, roles, reg, ctx);
      expect(issues).toEqual([]);
      expect(plan!.units).toBe(want.plan.units);
      expect([plan!.usedW, plan!.usedD]).toEqual(want.plan.used);
      expect([plan!.spareW, plan!.spareD]).toEqual(want.plan.spare);
      expect(plan!.columns.map((c) => [c.role, c.stack.map((s) => s.family.id), c.x, c.w])).toEqual(
        want.plan.columns.map((c) => [c.kind, c.boxes, c.x, c.w]),
      );
      if (want.tray) expect(plan!.trays[0]!.params['innerW']).toBe(want.tray.inner_w);
      else expect(plan!.trays).toEqual([]);
      const placed = placeStacks(plan!.columns.map((c) => c.stack), G);
      expect(placed.issues).toEqual([]);
      const layout = resolveLayout(placed.placements, G);
      expect(layout.issues).toEqual([]);
      expectCells(
        layout,
        want.plan.cells.map((c) => ({ family: c.box, x: c.x, y: c.y, w: c.w, d: c.d, need: c.need, variant: c.variant, turned: c.turned_180 })),
      );
      expect(layout.contacts.filter((c) => c.kind === 'joint')).toHaveLength(want.check.joints);
      expect(layout.contacts.filter((c) => c.kind === 'loose').map((c) => [c.a, c.b])).toEqual(want.check.loose_contacts);
      expectBom(layout, want.bom);
    });
  }

  it('four envelope columns do not fit 518 mm (oracle message)', () => {
    const { plan, issues } = planDrawer({ width: 518, depth: 455, envelopeColumns: 4 }, roles, reg, ctx);
    expect(plan).toBeUndefined();
    expect(issues[0]!.message).toBe(D['518x455_4env_error']);
  });
});
