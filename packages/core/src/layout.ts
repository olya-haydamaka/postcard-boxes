import { contacts, needsOf, type Contact } from './contacts.ts';
import type { ResolvedFamily } from './family.ts';
import type { Issue } from './plugin.ts';
import { variantFor, type Variant } from './symmetry.ts';

/** A part placed in a layout: its family and the outer corner of its bare walls (x, y) on a floor at z. */
export interface Placement {
  readonly rf: ResolvedFamily;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The project's id of this box (stable across edits; indices are not). */
  readonly id?: number;
  /**
   * Lock choice (D52): the world sides that carry connectors. Absent = Auto, only where a neighbour locks. A choice
   * must cover the sides that lock; one that no longer does falls back to Auto with a warning.
   */
  readonly lock?: readonly string[];
  /** Made to measure for this layout (a tray, D51): its contacts lock where sets mirror, else they are loose. */
  readonly madeToMeasure?: boolean;
}

/** A placement with everything derived from the final layout (D36: never print from an earlier draft). */
export interface Cell extends Placement {
  readonly index: number;
  /** World sides that touch a lockable neighbour. */
  readonly needs: readonly string[];
  readonly variant: Variant;
  /** World sides with connectors no neighbour uses (a lock choice): they stick out of the box's footprint. */
  readonly ext: readonly string[];
}

export interface Layout {
  readonly cells: readonly Cell[];
  readonly contacts: readonly Contact[];
  readonly issues: readonly Issue[];
}

const EPS = 1e-6;
const fmt = (v: number) => v.toFixed(2);

/**
 * Columns side by side (gap G), each a stack of parts from south (y = 0) to north, also gap G (oracle:
 * layout.plan_stacks). Every column must end at the same depth, and the parts of one column must be equally wide.
 */
export function placeStacks(columns: readonly (readonly ResolvedFamily[])[], G: number): { placements: Placement[]; issues: Issue[] } {
  const placements: Placement[] = [];
  const issues: Issue[] = [];
  const ends: number[] = [];
  let x = 0;
  columns.forEach((col, ci) => {
    let y = 0;
    const widths = col.map((rf) => rf.shape.size[0]);
    if (widths.some((w) => Math.abs(w - widths[0]!) > EPS)) {
      issues.push({
        level: 'error',
        code: 'layout.column.mixedWidth',
        message: `column ${ci + 1} mixes walls of ${[...new Set(widths.map(fmt))].join(' and ')} mm; a column's parts must be equally wide`,
        data: { column: ci },
      });
    }
    for (const rf of col) {
      placements.push({ rf, x, y, z: 0 });
      y += rf.shape.size[1] + G;
    }
    ends.push(y - G);
    x += (widths.length ? Math.max(...widths) : 0) + G;
  });
  if (ends.length && Math.max(...ends) - Math.min(...ends) > EPS) {
    issues.push({
      level: 'error',
      code: 'layout.columns.ragged',
      message: `columns end at different depths: ${ends.map(fmt).join(', ')}`,
      data: { ends: ends.map(fmt).join(',') },
    });
  }
  return { placements, issues };
}

/**
 * Uniform columns `unitRows` units deep (oracle: plan_columns). A family fills a column only if a whole number of
 * its parts spans exactly that depth.
 */
export function placeColumns(
  columns: readonly ResolvedFamily[],
  unitRows: number,
  unitDepth: number,
  G: number,
): { placements: Placement[]; issues: Issue[] } {
  const target = unitRows * (unitDepth + G);
  const issues: Issue[] = [];
  const stacks = columns.map((rf) => {
    const n = target / (rf.shape.size[1] + G);
    if (Math.abs(n - Math.round(n)) > 1e-9) {
      issues.push({
        level: 'error',
        code: 'layout.rows.notMultiple',
        message: `${rf.family.id}: ${unitRows} unit rows is not a multiple of its depth`,
        data: { family: rf.family.id, unitRows },
      });
      return [];
    }
    return Array.from({ length: Math.round(n) }, () => rf);
  });
  const placed = placeStacks(stacks, G);
  return { placements: placed.placements, issues: [...issues, ...placed.issues] };
}

/** A variant as the print list names it: its stem, and @180 when it stands turned. */
const label = (v: Variant) => `${v.stem}${v.turn ? `@${v.turn}` : ''}`;

/** The part faces of a variant are lockable (a lock choice may name a wall too short for a set). */
function lockable(rf: ResolvedFamily, v: Variant): boolean {
  return v.sides.every((s) => rf.shape.faces.find((f) => f.id === s)?.lockable === true);
}

/** Contacts, needs and variants of a set of placements. */
export function resolveLayout(placements: readonly Placement[], G: number, issues: readonly Issue[] = []): Layout {
  const cs = contacts(
    placements.map((p) => ({ shape: p.rf.shape, x: p.x, y: p.y, z: p.z, ...(p.madeToMeasure ? { madeToMeasure: true } : {}) })),
    G,
  );
  const out: Issue[] = [...issues];
  const cells = placements.map((p, index): Cell => {
    const needs = needsOf(index, cs);
    const auto = variantFor(p.rf, needs);
    if (!p.lock) return { ...p, index, needs, variant: auto, ext: [] };
    const chosen = variantFor(p.rf, p.lock);
    if (needs.every((s) => p.lock!.includes(s)) && lockable(p.rf, chosen)) {
      return { ...p, index, needs, variant: chosen, ext: p.lock.filter((s) => !needs.includes(s)) };
    }
    out.push({
      level: 'warning',
      code: 'box.variant.fallback',
      message: `box ${index + 1}: the chosen locks (${label(chosen)}) miss a side that now has a neighbour; using ${label(auto)}`,
      data: { i: index, want: label(chosen), got: label(auto) },
      cells: [index],
    });
    return { ...p, index, needs, variant: auto, ext: [] };
  });
  for (const c of cs) {
    const a = cells[c.a]!, b = cells[c.b]!;
    const where = `${a.rf.family.id} #${c.a + 1} ${c.faceA} ↔ ${b.rf.family.id} #${c.b + 1} ${c.faceB}`;
    if (c.kind === 'misaligned') {
      out.push({
        level: 'error',
        code: 'contact.misaligned',
        message: `${where}: the connector sets do not line up (walls of ${fmt(faceLength(a, c.faceA))} and ${fmt(faceLength(b, c.faceB))} mm)`,
        data: { a: c.a, b: c.b, faceA: c.faceA, faceB: c.faceB },
        cells: [c.a, c.b],
      });
    } else if (c.kind === 'datumMismatch') {
      out.push({
        level: 'warning',
        code: 'contact.datumMismatch',
        message: `${where}: the click flaps sit at different heights, so this joint is strained or open`,
        data: { a: c.a, b: c.b, faceA: c.faceA, faceB: c.faceB },
        cells: [c.a, c.b],
      });
    }
  }
  return { cells, contacts: cs, issues: out };
}

function faceLength(c: Placement, id: string): number {
  return c.rf.shape.faces.find((f) => f.id === id)?.length ?? 0;
}

/** Bounding box of the bare walls of a layout. */
export function footprint(cells: readonly Placement[]): readonly [number, number] {
  if (!cells.length) return [0, 0];
  const x0 = Math.min(...cells.map((c) => c.x));
  const y0 = Math.min(...cells.map((c) => c.y));
  const x1 = Math.max(...cells.map((c) => c.x + c.rf.shape.size[0]));
  const y1 = Math.max(...cells.map((c) => c.y + c.rf.shape.size[1]));
  return [x1 - x0, y1 - y0];
}
