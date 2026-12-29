import { CONSTRUCTION, defineFeature, evidence, polygon, prism, union3, type Box3, type Issue, type PartShape, type Ring } from '@boxes/core';
import type { Derived } from '@boxes/core';
import Type from 'typebox';

export const separatorParams = Type.Object({
  count: Type.Integer({ minimum: 0, maximum: 2, description: 'Solid sheets parallel to the N/S walls, equally spaced' }),
  thickness: Type.Optional(Type.Number({ minimum: 0.84, maximum: 3, default: 0.84, description: 'Sheet thickness (2 loops)', unit: 'mm' })),
  endGap: Type.Optional(Type.Number({ minimum: 0, maximum: 10, default: 2.0, description: 'Gap to the end walls below the ties', unit: 'mm' })),
  tieZ: Type.Optional(Type.Number({ minimum: 0, maximum: 300, default: 36.0, description: 'The sheet touches the end walls only above this', unit: 'mm' })),
  minCompartment: Type.Optional(Type.Number({ minimum: 0, maximum: 100, default: 10, description: 'Narrowest useful compartment', unit: 'mm' })),
});

interface Sep {
  readonly count: number;
  readonly thickness?: number;
  readonly endGap?: number;
  readonly tieZ?: number;
  readonly minCompartment?: number;
}

const val = (p: Sep) => ({
  n: p.count,
  t: p.thickness ?? 0.84,
  eg: p.endGap ?? 2.0,
  zt: p.tieZ ?? 36.0,
  minC: p.minCompartment ?? 10,
});

/** Mid-planes of the sheets: k = 1…n at T + k·innerD/(n + 1) (n = 1 → exactly mid-depth). */
export function separatorYs(p: Sep, host: PartShape, d: Derived): number[] {
  const { n } = val(p);
  const innerD = host.size[1] - 2 * d.T;
  return Array.from({ length: n }, (_, i) => d.T + ((i + 1) * innerD) / (n + 1));
}

/** Free depth of the narrowest compartment. */
export function compartmentDepth(p: Sep, host: PartShape, d: Derived): number {
  const { n, t } = val(p);
  const innerD = host.size[1] - 2 * d.T;
  return innerD / (n + 1) - [0, t / 2, t][Math.min(n, 2)]!;
}

/**
 * The sheet in the (x, z) plane: x ∈ [T + endGap, w − T − endGap], tied to the end walls only above tieZ with a 45°
 * underside — the union of sheet and ties after simplify(0.01) (oracle: separator_polygon).
 */
export function separatorRing(p: Sep, host: PartShape, d: Derived): Ring {
  const { eg, zt } = val(p);
  const [w, , h] = host.size;
  const T = d.T;
  const e = CONSTRUCTION.sepTieEmbed;
  const xa = T + eg;
  const xb = w - T - eg;
  return [
    [xa, 0],
    [xb, 0],
    [xb, zt - eg],
    [w - T, zt],
    [w - T + e, zt],
    [w - T + e, h],
    [T - e, h],
    [T - e, zt],
    [T, zt],
    [xa, zt - eg],
  ];
}

export const separators = defineFeature({
  id: 'separators',
  version: 1,
  title: 'Separators',
  params: separatorParams,
  evidence: (p) =>
    p.count === 1
      ? evidence('printed', 'one solid 0.84 mm separator printed and accepted (2026-11-27); holds two decks (2026-11-28)', 'P6', 'E1', 'D11b')
      : p.count === 0
        ? evidence('simulated', 'box without a separator: built and checked in software, not printed', 'D19', 'D20')
        : evidence('simulated', 'two separators: built and checked in software, not printed (E7)', 'D19', 'E7'),
  build: (p, host, { d }) => {
    const { t } = val(p);
    const ring = separatorRing(p, host, d);
    const sheets = separatorYs(p, host, d).map((y) => prism('y', polygon(ring), y - t / 2, y + t / 2));
    if (sheets.length === 0) return undefined;
    return sheets.length === 1 ? sheets[0] : union3(...sheets);
  },
  occupancy: (p, host, { d }) => {
    const { t, eg, zt } = val(p);
    const [w, , h] = host.size;
    const T = d.T;
    const e = CONSTRUCTION.sepTieEmbed;
    const f = CONSTRUCTION.sepTieFlat;
    const out: Box3[] = [];
    for (const y of separatorYs(p, host, d)) {
      const y0 = y - t / 2;
      const y1 = y + t / 2;
      out.push({ min: [T + eg, y0, 0], max: [w - T - eg, y1, h] });
      out.push({ min: [T - e, y0, zt - eg], max: [T + eg + f, y1, h] });
      out.push({ min: [w - T - eg - f, y0, zt - eg], max: [w - T + e, y1, h] });
    }
    return out;
  },
  validate: (p, host, { d }) => {
    const { n, zt, minC } = val(p);
    const out: Issue[] = [];
    if (n === 0) return out;
    if (host.size[2] <= zt) {
      out.push({
        level: 'error',
        code: 'separators.tooLow',
        message: 'height must exceed the tie height for the separator ties',
        data: { height: host.size[2], tieZ: zt },
      });
    }
    const c = compartmentDepth(p, host, d);
    if (c < minC) {
      out.push({
        level: 'error',
        code: 'separators.shallow',
        message: `compartments only ${c.toFixed(1)} mm deep (< ${minC} mm)`,
        data: { depth: c, min: minC },
      });
    }
    return out;
  },
  turns: (p) => (p.count === 0 ? [0, 90, 180, 270] : [0, 180]),
});
