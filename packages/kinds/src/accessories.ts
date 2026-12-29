import { evidence, units, type Family, type KindContext, type ResolvedFamily, type Side } from '@boxes/core';

/**
 * Accessory families (hidden in the v1 UI until experiments E5/E6). A plate's connector sets are the sets of the
 * face it mates with, so it works for every box family without new rules (oracle: accessories.wall_plate,
 * carry_yoke).
 */

/** A wall plate for hanging a box of `rf` by its `side` wall (default S = back). Screws only on long single-set walls. */
export function wallPlateFamily(rf: ResolvedFamily, side: Side = 'S'): Family {
  const face = rf.shape.faces.find((f) => f.id === side);
  if (!face) throw new Error(`${rf.family.id} has no face ${side}`);
  const holes = face.sets.length === 1 && face.sets[0]!.length > 80;
  return {
    id: `wall_plate_${rf.family.id}${side === 'S' ? '' : `_${side}`}`,
    title: `Wall plate · ${rf.family.title}${side === 'S' ? '' : ` (${side})`}`,
    kind: 'plate',
    params: { sets: face.sets.map((s) => ({ ...s })), holes },
    features: [],
    evidence: evidence('simulated', 'wall plate: hangs and clicks like a box joint in software, not printed', 'D23', 'E5'),
  };
}

/** A carry yoke for an edge column of `count` boxes of the one-unit family `unit` (2 or 3; 4 is at the bed limit). */
export function carryYokeFamily(count: number, unit: ResolvedFamily, ctx: KindContext): Family {
  const [, unitD, height] = unit.shape.size;
  return {
    id: `carry_yoke_${count}u`,
    title: `Carry yoke · ${count} units`,
    kind: 'plate',
    params: { sets: units(unitD, count, ctx.d.G), handle: true, boxHeight: height },
    features: [],
    evidence: evidence('simulated', 'carry yoke: lift model and clicks checked in software, not printed', 'D28', 'D30', 'E6'),
  };
}
