import type { ResolvedFamily } from './family.ts';
import { SIDES, type Side } from './frame.ts';
import type { Turn } from './plugin.ts';

/**
 * Connector variants. A part only gets connectors on the sides that touch a neighbour; turning a printed part about
 * its vertical centre axis lets one file serve several side combinations (10 files cover all 16 for a box, D09).
 * A variant is therefore an orbit of side sets under the turns the family allows. Mirroring is never allowed.
 */
export interface Variant {
  /** File stem: the kind's frozen name (05_corner_NE) or a generated one. */
  readonly stem: string;
  /** Faces of the part (in its own frame) that carry connectors. */
  readonly sides: readonly string[];
  /** How the part is placed: degrees, clockwise in the top view. */
  readonly turn: Turn;
}

/** Where face `id` of a rectangular part ends up after a clockwise turn. */
export function turnSide(id: string, turn: Turn): string {
  if (turn === 0) return id;
  const i = SIDES.indexOf(id as Side);
  if (i < 0) throw new Error(`cannot turn face "${id}"`);
  return SIDES[(i + turn / 90) % 4]!;
}

const inverse = (t: Turn): Turn => ((360 - t) % 360) as Turn;

/** Sides in N, E, S, W order. */
export function sideKey(sides: Iterable<string>): string {
  return [...new Set(sides)].sort((a, b) => SIDES.indexOf(a as Side) - SIDES.indexOf(b as Side)).join('');
}

/** Order of side keys by side index (N < E < S < W), so the canonical name of an orbit reads naturally (NE, not ES). */
function keyBefore(a: string, b: string): boolean {
  const ia = [...a].map((c) => SIDES.indexOf(c as Side));
  const ib = [...b].map((c) => SIDES.indexOf(c as Side));
  for (let i = 0; i < Math.min(ia.length, ib.length); i++) if (ia[i] !== ib[i]) return ia[i]! < ib[i]!;
  return ia.length < ib.length;
}

function generic(rf: ResolvedFamily, partSides: string): string {
  return `${rf.kind.id}_${partSides || 'plain'}`;
}

/**
 * The printed variant and its placement for a set of world sides that need connectors (oracle: layout.variant_for).
 * Frozen names are tried with every allowed turn, unturned first; a family whose features break the kind's symmetry
 * gets generated names instead.
 */
export function variantFor(rf: ResolvedFamily, needs: Iterable<string>): Variant {
  const world = [...new Set(needs)];
  const turns = [...rf.turns].sort((a, b) => a - b);
  const names = rf.kind.variantNames;
  if (names && turns.includes(180) && turns.includes(0)) {
    for (const t of turns) {
      const key = sideKey(world.map((w) => turnSide(w, inverse(t))));
      const hit = names.find((n) => sideKey(n.sides) === key);
      if (hit) return { stem: hit.stem, sides: hit.sides, turn: t };
    }
  }
  // canonical member of the orbit: the turn whose part sides sort first (stable for equal keys: smaller turn)
  let best: Variant | undefined;
  for (const t of turns) {
    const sides = world.map((w) => turnSide(w, inverse(t)));
    const key = sideKey(sides);
    if (!best || keyBefore(key, sideKey(best.sides))) best = { stem: generic(rf, key), sides: [...key], turn: t };
  }
  return best!;
}

/** Every variant a family can have: one per orbit of subsets of its lockable faces. */
export function variantsOf(rf: ResolvedFamily): Variant[] {
  const lockable = rf.shape.faces.filter((f) => f.lockable).map((f) => f.id);
  const seen = new Map<string, Variant>();
  for (let mask = 0; mask < 1 << lockable.length; mask++) {
    const sides = lockable.filter((_, i) => mask & (1 << i));
    const v = variantFor(rf, sides);
    if (!seen.has(v.stem)) seen.set(v.stem, { ...v, turn: 0 });
  }
  const order = rf.kind.variantNames?.map((n) => n.stem) ?? [];
  return [...seen.values()].sort((a, b) => {
    const ia = order.indexOf(a.stem), ib = order.indexOf(b.stem);
    return ia >= 0 && ib >= 0 ? ia - ib : a.stem.localeCompare(b.stem);
  });
}
