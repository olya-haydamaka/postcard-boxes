import {
  CONSTRUCTION,
  definePartKind,
  difference2,
  evidence,
  polygon,
  prism,
  rectFaces,
  roundedRect,
  setsLockable,
  single,
  union3,
  units,
  type ConnectorSet,
  type Issue,
  type Side,
  type VariantName,
} from '@boxes/core';
import Type from 'typebox';

/** A length for a message: 0.01 mm, no float noise (1.2 + 40 − 20 = 21.200000000000003). */
const mm = (v: number) => String(+v.toFixed(2));

/** The ten printed variants (D09, D14: names are frozen). Every other side combination is one of these turned 180°. */
export const BOX_VARIANTS: readonly VariantName[] = [
  { stem: '00_single', sides: [] },
  { stem: '01_row_end', sides: ['E'] },
  { stem: '02_row_middle', sides: ['E', 'W'] },
  { stem: '03_stack_end', sides: ['N'] },
  { stem: '04_stack_middle', sides: ['N', 'S'] },
  { stem: '05_corner_NE', sides: ['N', 'E'] },
  { stem: '06_corner_NW', sides: ['N', 'W'] },
  { stem: '07_edge_EWN', sides: ['E', 'W', 'N'] },
  { stem: '08_edge_NSE', sides: ['N', 'S', 'E'] },
  { stem: '09_interior', sides: ['N', 'S', 'E', 'W'] },
];

const setsSchema = Type.Array(Type.Object({ offset: Type.Number({ minimum: 0 }), length: Type.Number({ exclusiveMinimum: 0 }) }), { maxItems: 8 });

export const boxParams = Type.Object({
  innerW: Type.Number({ minimum: 5, maximum: 300, description: 'Inner width, along the N/S walls', unit: 'mm' }),
  height: Type.Number({ minimum: 10, maximum: 300, description: 'Total height including the floor', unit: 'mm' }),
  innerDUnit: Type.Number({ minimum: 5, maximum: 300, default: 50, description: 'Inner depth of one depth unit', unit: 'mm' }),
  depthUnits: Type.Integer({
    minimum: 1,
    maximum: 8,
    default: 1,
    description: 'Depth in units; the E/W walls carry one connector set per unit (a compound wall)',
  }),
  depth: Type.Optional(
    Type.Number({
      minimum: 10,
      maximum: 600,
      description: 'Outer depth of a part made to measure (a tray, D51), instead of depth units. The E/W walls carry one set per unit when it is a whole number of units, else one set',
      unit: 'mm',
    }),
  ),
  sets: Type.Optional(
    Type.Partial(Type.Object({ N: setsSchema, E: setsSchema, S: setsSchema, W: setsSchema }), {
      description: 'Connector sets fitted to the neighbours, per wall (a tray made to measure, D51): a wall listed here carries exactly these sets',
    }),
  ),
});

/** Sets of an E/W wall `length` long: one per depth unit when it is a whole number of units, else one over the wall. */
export function unitSets(length: number, unit: number, G: number): ConnectorSet[] {
  const n = Math.round((length + G) / (unit + G));
  return n >= 1 && Math.abs(n * unit + (n - 1) * G - length) < 1e-6 ? units(unit, n, G) : single(length);
}

/**
 * An open box standing on its floor: rounded outer corners, walls of T, connectors only where a neighbour is
 * (oracle: spec.py BoxSpec + box.build_box). A tray made to measure is the same kind with an outer
 * depth and, where its neighbours ask for it, sets fitted to them (D51).
 */
export const box = definePartKind({
  id: 'box',
  version: 1,
  title: 'Box',
  params: boxParams,
  evidence: evidence('printed', 'v4 postcard and envelope boxes printed and accepted (2026-11-27)', 'P6', 'E1', 'E2', 'D11b', 'D12'),
  shape: (p, { d }) => {
    const wallW = p.innerW + 2 * d.T;
    const unitD = p.innerDUnit + 2 * d.T;
    const wallD = p.depth ?? p.depthUnits * unitD + (p.depthUnits - 1) * d.G;
    const ew = p.depth === undefined ? units(unitD, p.depthUnits, d.G) : unitSets(wallD, unitD, d.G);
    const faces = rectFaces(wallW, wallD, { ns: single(wallW), ew, railZ: [0, p.height] }, d).map((f) => {
      const own = p.sets?.[f.id as Side];
      return own ? { ...f, sets: own, lockable: setsLockable(own, d), fitted: true } : f;
    });
    return {
      size: [wallW, wallD, p.height],
      faces,
      interior: { min: [d.T, d.T, 0], max: [wallW - d.T, wallD - d.T, p.height] },
    };
  },
  validate: (p, shape, { profile, d }) => {
    const out: Issue[] = [];
    if (p.height < d.minHeight) {
      out.push({
        level: 'error',
        code: 'box.height.belowMin',
        message: `height ${mm(p.height)} < ${d.minHeight.toFixed(1)}: no wall left above the click flap`,
        data: { height: p.height, min: d.minHeight },
      });
    } else if (p.height < profile.limits.untestedBelowHeight) {
      out.push({
        level: 'warning',
        code: 'box.height.untested',
        message: `height ${mm(p.height)} mm is untested: every printed box is 104.2 mm tall; print one box before a set`,
        data: { height: p.height, below: profile.limits.untestedBelowHeight },
      });
    }
    const [w, dd, h] = shape.size;
    const [bx, by, bz] = profile.print.bed;
    const pw = w + 2 * d.top;
    const pd = dd + 2 * d.top;
    if (!((pw <= bx && pd <= by) || (pd <= bx && pw <= by)) || h > bz) {
      // an error since design v2's trays of any size (D51): a part that does not fit the bed cannot be printed
      out.push({
        level: 'error',
        code: 'box.bed.tooLarge',
        message: `${pw.toFixed(1)} × ${pd.toFixed(1)} × ${h.toFixed(1)} mm with connectors does not fit the ${bx} × ${by} × ${bz} mm bed`,
        data: { w: pw, d: pd, h },
      });
    }
    for (const f of shape.faces) {
      if (!f.fitted) continue;
      const sets = [...f.sets].sort((a, b) => a.offset - b.offset);
      const bad = sets.some((s, i) => s.offset < -1e-6 || s.offset + s.length > f.length + 1e-6 || (i > 0 && s.offset < sets[i - 1]!.offset + sets[i - 1]!.length - 1e-6));
      if (bad) {
        out.push({
          level: 'error',
          code: 'box.sets.invalid',
          message: `the connector sets of wall ${f.id} overlap or run past its ${mm(f.length)} mm`,
          data: { face: f.id, length: f.length },
        });
      }
    }
    return out;
  },
  body: (_p, shape, { profile, d }) => {
    const [w, dd, h] = shape.size;
    const q = CONSTRUCTION.arcQuadSegs;
    const r = profile.print.cornerR;
    const outer = roundedRect(0, 0, w, dd, r, q);
    const inner = roundedRect(d.T, d.T, w - d.T, dd - d.T, r - d.T, q);
    return union3(prism('z', difference2(polygon(outer), polygon(inner)), 0, h), prism('z', polygon(outer), 0, profile.print.floor));
  },
  // sets fitted to the neighbours make the part one of a kind: turned, it would no longer face them
  turns: (p) => (p.sets ? [0] : [0, 180]),
  variantNames: BOX_VARIANTS,
});
