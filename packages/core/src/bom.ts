import type { Evidence } from './evidence.ts';
import type { Cell } from './layout.ts';
import type { Turn } from './plugin.ts';

/** One line of the print list: how many of one variant file, placed how. */
export interface BomRow {
  readonly family: string;
  readonly title: string;
  readonly stem: string;
  /** File name of the variant: <family>_<stem>.stl */
  readonly file: string;
  readonly sides: readonly string[];
  readonly turn: Turn;
  readonly qty: number;
  readonly evidence: Evidence;
}

/** Parts list of a layout, grouped by (family, variant, turn), sorted like the oracle (drawer.bom). */
export function bom(cells: readonly Cell[]): BomRow[] {
  const rows = new Map<string, BomRow>();
  for (const c of cells) {
    const key = `${c.rf.family.id}\u0000${c.variant.stem}\u0000${c.variant.turn}`;
    const row = rows.get(key);
    if (row) rows.set(key, { ...row, qty: row.qty + 1 });
    else {
      rows.set(key, {
        family: c.rf.family.id,
        title: c.rf.family.title,
        stem: c.variant.stem,
        file: `${c.rf.family.id}_${c.variant.stem}.stl`,
        sides: c.variant.sides,
        turn: c.variant.turn,
        qty: 1,
        evidence: c.rf.evidence,
      });
    }
  }
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [...rows.values()].sort((a, b) => cmp(a.family, b.family) || cmp(a.stem, b.stem) || a.turn - b.turn);
}
