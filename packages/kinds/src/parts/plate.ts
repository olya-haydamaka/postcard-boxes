import {
  CONSTRUCTION,
  ccw,
  cone,
  definePartKind,
  evidence,
  IDENTITY_FRAME,
  patternLength,
  polygon,
  prism,
  rect,
  setKeepOuts,
  setLayout,
  setsLockable,
  transform,
  union3,
  block,
  type ConnectorSet,
  type Derived,
  type Issue,
  type Ring,
  type SystemProfile,
} from '@boxes/core';
import Type, { type Static } from 'typebox';

const mm = (description: string, d: number, min = 0, max = 300) =>
  Type.Optional(Type.Number({ minimum: min, maximum: max, default: d, description, unit: 'mm' }));

/**
 * A plate is "a box wall without the box" (D23): its front skin carries exactly the connector sets of the wall it
 * mates with, so any box with connectors on that side hangs on it (wall plate) or is carried by it (carry yoke, the
 * same plate with a grip). Oracle: accessories.py build_plate. Plate-local frame: x = u along the
 * plate, y = v outward from the front skin (towards the boxes), body at y < 0, z up from the bed.
 */
export const plateParams = Type.Object({
  sets: Type.Array(Type.Object({ offset: Type.Number({ minimum: 0 }), length: Type.Number({ exclusiveMinimum: 0 }) }), {
    minItems: 1,
    maxItems: 8,
    description: 'Connector sets of the wall the plate mates with (offset, length along it)',
  }),
  holes: Type.Optional(Type.Boolean({ default: false, description: 'Six countersunk screw holes (single-set plates)' })),
  handle: Type.Optional(Type.Boolean({ default: false, description: 'Carry yoke: a solid cap and a grip lip instead of screws' })),
  height: Type.Optional(Type.Number({ minimum: 10, maximum: 300, description: 'Wall plate height (default ledge + rail height)', unit: 'mm' })),
  boxHeight: Type.Optional(Type.Number({ minimum: 10, maximum: 300, description: 'Yoke: height of the boxes it carries', unit: 'mm' })),
  ledgeT: mm('Ledge thickness; the box floor stands on it', 2.4, 0.84, 20),
  ledgeBear: mm('How far the ledge reaches under the box', 10, 0, 50),
  cavity: mm('Room behind the front skin the plate flap flexes into', 2.0, 0.5, 10),
  railH: mm('Height of the engaged rails above the ledge', 70, 20, 250),
  holeD: mm('Screw hole diameter', 4.4, 2, 10),
  cskD: mm('Countersink diameter at the front face (90°)', 8.4, 3, 20),
  bossR: mm('Half diagonal of a diamond screw boss', 6, 2, 20),
  screwTopInset: mm('Upper screw row below the top', 14, 2, 100),
  screwLowZ: mm('Lower screw row above the ledge', 12, 2, 100),
  featureClear: mm('Gap between a boss and rail, slot or flap', 1, 0, 10),
  capH: mm('Yoke: solid zone above the rails', 6, 1, 50),
  lipDepth: mm('Yoke: grip lip depth', 16, 2, 50),
  lipTip: mm('Yoke: vertical face of the lip tip', 6, 1, 50),
  lipWidth: mm('Yoke: grip length', 100, 10, 220),
});

type PlateParams = Static<typeof plateParams>;
type Full = Required<Omit<PlateParams, 'height' | 'boxHeight'>> & Pick<PlateParams, 'height' | 'boxHeight'>;
const full = (p: PlateParams) => p as Full;

interface Levels {
  /** Rail top. */
  readonly zF: number;
  /** Top of the hollow body. */
  readonly zBody: number;
  /** Top of the part. */
  readonly zT: number;
  /** Yoke: where the cavity ends (45° roof). */
  readonly zC: number;
}

function levels(p: Full): Levels {
  if (p.handle) {
    const zF = p.ledgeT + Math.min(p.railH, p.boxHeight ?? p.railH);
    const zC = zF + p.capH;
    return { zF, zBody: zC, zT: zC + p.lipDepth + p.lipTip, zC };
  }
  const z = p.height ?? p.ledgeT + p.railH;
  return { zF: z, zBody: z, zT: z, zC: z };
}

/** (u, z) of the countersunk screws: 4 along the top, 2 low, wherever a boss keeps clear of the lock (D27). */
export function screwPositions(sets: readonly ConnectorSet[], profile: SystemProfile, d: Derived, p: Full, height: number): { pos: [number, number][]; issue?: Issue } {
  if (sets.length !== 1) {
    return { pos: [], issue: { level: 'error', code: 'plate.screws.multiSet', message: 'screw holes are defined for single-set plates only' } };
  }
  const s = sets[0]!;
  const off = s.offset, L = s.length;
  const forbid = setKeepOuts(s, profile, d).map(([a, b], i): readonly [number, number] => (i === 2 ? [a - CONSTRUCTION.screwSlitMargin, b] : [a, b]));
  const fits = (u: number) => {
    const lo = u - p.bossR - p.featureClear, hi = u + p.bossR + p.featureClear;
    return lo > off + d.T && hi < off + L - d.T && forbid.every(([a, b]) => hi < a || lo > b);
  };
  const top = [1 / 8, 3 / 8, 5 / 8, 7 / 8].map((f) => off + f * L).filter(fits).map((u) => [u, height - p.screwTopInset] as [number, number]);
  const low = [3 / 8, 5 / 8].map((f) => off + f * L).filter(fits).map((u) => [u, p.ledgeT + p.screwLowZ] as [number, number]);
  const pos = [...top, ...low];
  if (pos.length < 4) {
    return {
      pos,
      issue: { level: 'error', code: 'plate.screws.tooShort', message: `a ${L.toFixed(1)} mm wall is too short for screw bosses; build the plate with holes=false` },
    };
  }
  return { pos };
}

/** A compound wall pattern is mirror-symmetric; a plate set list must be too (it is the wall it mates with). */
function mirrorSymmetric(sets: readonly ConnectorSet[]): boolean {
  const L = patternLength(sets);
  return sets.every((s) => sets.some((t) => Math.abs(t.offset - (L - s.offset - s.length)) < 1e-6 && Math.abs(t.length - s.length) < 1e-6));
}

export const plate = definePartKind({
  id: 'plate',
  version: 1,
  title: 'Wall plate / carry yoke',
  params: plateParams,
  evidence: evidence('simulated', 'built and checked in software (hangs and clicks like a box joint), not printed', 'D23', 'D28', 'E5', 'E6'),
  shape: (raw, { d }) => {
    const p = full(raw);
    const L = patternLength(p.sets);
    const tp = 2 * d.T + p.cavity;
    const { zF, zT } = levels(p);
    return {
      size: [L, tp, zT],
      faces: [{ id: 'F', frame: IDENTITY_FRAME, length: L, sets: p.sets, lockable: setsLockable(p.sets, d), zDatum: p.ledgeT, railZ: [0, zF] }],
    };
  },
  validate: (raw, shape, { profile, d }) => {
    const p = full(raw);
    const out: Issue[] = [];
    const { zF, zT } = levels(p);
    if (zF < p.ledgeT + d.flapTop + 6) out.push({ level: 'error', code: 'plate.tooLow', message: 'plate too low for the click flap' });
    if (p.handle && p.boxHeight === undefined) out.push({ level: 'error', code: 'plate.yoke.boxHeight', message: 'a carry yoke needs box_height' });
    if (!mirrorSymmetric(p.sets)) out.push({ level: 'error', code: 'plate.sets.asymmetric', message: 'the set list must be the mirror-symmetric pattern of a wall' });
    if (p.holes) {
      const r = screwPositions(p.sets, profile, d, p, zT);
      if (r.issue) out.push(r.issue);
    }
    const [bx] = profile.print.bed;
    if (shape.size[0] > bx) out.push({ level: 'error', code: 'plate.bed', message: `${shape.size[0].toFixed(1)} mm is longer than the ${bx} mm bed` });
    else if (shape.size[0] > bx - 1) {
      out.push({ level: 'warning', code: 'plate.bed.tight', message: `${shape.size[0].toFixed(1)} mm leaves no margin on the ${bx} mm bed` });
    }
    return out;
  },
  body: (raw, _shape, { profile, d }) => {
    const p = full(raw);
    const { T, G } = d;
    const tp = 2 * T + p.cavity;
    const L = patternLength(p.sets);
    const { zBody, zT, zC } = levels(p);
    // hollow section: front skin | cavity | back skin, end walls, webs behind the rail stem and both slot legs
    const skins: Ring[] = [rect(0, -T, L, 0), rect(0, -tp, L, -tp + T), rect(0, -tp, T, 0), rect(L - T, -tp, L, 0)];
    for (const s of p.sets) {
      const { rail, slot } = setLayout(s);
      skins.push(rect(rail - T / 2, -tp, rail + T / 2, 0));
      for (const sgn of [-1, 1]) {
        const cu = slot + sgn * (d.iw / 2 + T / 2);
        skins.push(rect(cu - T / 2, -tp, cu + T / 2, 0));
      }
    }
    const parts = [prism('z', polygon(...skins), 0, zBody), block([0, -tp, 0], [L, G + p.ledgeBear, p.ledgeT])];
    if (p.handle) {
      const slab: Ring = [[-tp, zC], [-tp + T, zC], [-tp / 2, zC + p.cavity / 2], [-T, zC], [0, zC], [0, zT], [-tp, zT]];
      parts.push(prism('x', polygon(ccw(slab)), 0, L));
      const w = Math.min(p.lipWidth, L - 2 * T);
      const dd = p.lipDepth, tip = p.lipTip;
      const lip: Ring = [[-tp + 0.2, zT - dd - tip - 0.2], [-tp - dd, zT - tip], [-tp - dd, zT], [-tp + 0.2, zT]];
      parts.push(prism('x', polygon(ccw(lip)), (L - w) / 2, (L + w) / 2));
    }
    if (p.holes) {
      for (const [u, z] of screwPositions(p.sets, profile, d, p, zT).pos) {
        const r = p.bossR;
        parts.push(prism('y', polygon(ccw([[u - r, z], [u, z + r], [u + r, z], [u, z - r]])), -tp, 0));
      }
    }
    return union3(...parts);
  },
  cuts: (raw, _shape, { profile, d }) => {
    const p = full(raw);
    if (!p.holes) return [];
    const tp = 2 * d.T + p.cavity;
    const { zT } = levels(p);
    const rh = p.holeD / 2;
    const n = CONSTRUCTION.teardropPoints;
    const e = CONSTRUCTION.countersinkExtra;
    return screwPositions(p.sets, profile, d, p, zT).pos.flatMap(([u, z]) => {
      // circle with a 45° roof as one ring (a circle ∪ triangle boolean leaves slivers), arc from 45° down to −225°
      const arc: [number, number][] = Array.from({ length: n }, (_, i) => {
        const a = ((45 + (i * (-225 - 45)) / (n - 1)) * Math.PI) / 180;
        return [u + rh * Math.cos(a), z + rh * Math.sin(a)];
      });
      const tear = prism('y', polygon(ccw([[u, z + rh * Math.SQRT2], ...arc])), -tp - 1, 1.0);
      const r0 = p.cskD / 2 + e;
      // cone axis z → −v (into the plate), base on the front face plane + 0.3
      const sink = transform([1, 0, 0, u, 0, 0, -1, e, 0, 1, 0, z], cone(r0, r0, CONSTRUCTION.countersinkSections));
      return [tear, sink];
    });
  },
  turns: () => [0],
});
