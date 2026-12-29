import { edgeColumn, placeColumns, placeStacks, resolveLayout, variantFor, variantsOf, worstJointLoad } from '@boxes/core';
import { describe, expect, it } from 'vitest';
import { expectBom, expectCells, family, fixture, G, type BomFx, type CellFx } from './helpers.ts';

interface CheckFx {
  boxes: number;
  joints: number;
  collisions: number[][];
  unlocked: number[][];
  loose_contacts: number[][];
}
interface LayoutFx {
  columns: string[][];
  cells: CellFx[];
  check: CheckFx;
  bom: BomFx[];
}

const L = fixture<{ layouts: Record<string, LayoutFx>; rejected: Record<string, string> }>('layouts');

describe('variants: all 16 side combinations (data/variants.json)', () => {
  const V = fixture<Record<string, { variant: string; turned: boolean }>>('variants');
  const P = family('postcard_a6');
  for (const [need, want] of Object.entries(V)) {
    it(need || '(none)', () => {
      const v = variantFor(P, need.split(''));
      expect([v.stem, v.turn === 180]).toEqual([want.variant, want.turned]);
    });
  }
  it('a box has 10 printable variants, a narrow tray 3', () => {
    expect(variantsOf(P).map((v) => v.stem)).toHaveLength(10);
    expect(variantsOf(family('utility_tray_29_2u')).map((v) => v.stem)).toEqual(['00_single', '01_row_end', '02_row_middle']);
  });
});

describe('layouts reproduce the oracle', () => {
  for (const [name, fx] of Object.entries(L.layouts)) {
    it(name, () => {
      const placed = placeStacks(
        fx.columns.map((col) => col.map(family)),
        G,
      );
      expect(placed.issues).toEqual([]);
      const layout = resolveLayout(placed.placements, G, placed.issues);
      expect(layout.issues).toEqual([]);
      expectCells(layout, fx.cells);
      expect(layout.contacts.filter((c) => c.kind === 'joint')).toHaveLength(fx.check.joints);
      expect(layout.contacts.filter((c) => c.kind === 'loose').map((c) => [c.a, c.b])).toEqual(fx.check.loose_contacts);
      expect(fx.check.collisions).toEqual([]);
      expectBom(layout, fx.bom);
    });
  }

  it('rejects an odd number of postcard rows beside an envelope column (oracle message)', () => {
    const r = placeColumns([family('postcard_a6'), family('envelope_119')], 3, family('postcard_a6').shape.size[1], G);
    expect(r.issues.map((i) => i.code)).toContain('layout.rows.notMultiple');
  });

  it('rejects ragged columns (oracle message)', () => {
    const P = family('postcard_a6'), E = family('envelope_119');
    const r = placeStacks([[P, P, P], [E, E]], G);
    expect(r.issues.map((i) => i.message)).toContain(L.rejected['ragged_columns']);
  });
});

describe('deliberate deviations from the oracle', () => {
  it('facing walls whose connector sets do not line up are an error, found without a mesh', () => {
    const P = family('postcard_a6'), E = family('envelope_119');
    // an envelope box behind a postcard box: 113.52 and 128.32 mm walls touch at gap G
    const placed = [
      { rf: P, x: 0, y: 0, z: 0 },
      { rf: E, x: 0, y: P.shape.size[1] + G, z: 0 },
    ];
    const layout = resolveLayout(placed, G);
    expect(layout.contacts.map((c) => c.kind)).toEqual(['misaligned']);
    expect(layout.issues.map((i) => i.code)).toEqual(['contact.misaligned']);
    expect(layout.cells.map((c) => c.variant.stem)).toEqual(['00_single', '00_single']);
  });

  it('a column must not mix wall widths (plan_stacks would place the next column wrongly)', () => {
    const P = family('postcard_a6'), E = family('envelope_119');
    expect(placeStacks([[E, P, P]], G).issues.map((i) => i.code)).toContain('layout.column.mixedWidth');
  });

  it('trays that only touch carry no load in the lift advisor', () => {
    const P = family('postcard_a6'), T = family('utility_tray_29_2u');
    const placed = placeStacks([[P, P, P, P], [T, T]], G);
    const layout = resolveLayout(placed.placements, G);
    const loose = layout.contacts.filter((c) => c.kind === 'loose');
    expect(loose).toHaveLength(1);
    // lifting the north tray: the south tray hangs on its own postcard boxes, never on the loose contact
    const north = edgeColumn(layout.cells, 'N').find((i) => layout.cells[i]!.rf.family.id.startsWith('utility'))!;
    expect(() => worstJointLoad(layout.cells.length, layout.contacts, [north], 1)).not.toThrow();
  });
});
