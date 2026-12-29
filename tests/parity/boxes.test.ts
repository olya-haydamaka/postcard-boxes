import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { context, partSolid, resolveFamily } from '@boxes/core';
import { evaluate, hygiene, loadKernel, manifoldFromSTL, metrics, symmetricDifference, type Kernel } from '@boxes/geometry';
import { BOX_VARIANTS, builtinRegistry, k1PetgFirm, presets } from '@boxes/kinds';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Parity with the oracle: every box STL it generated (20 printed v4 boxes + 33 software-only ones, tests/fixtures/stl)
 * must be reproduced by the TypeScript port. The printed ones are held to the oracle's own bar (< 2 mm³ symmetric
 * difference), the others to volume ±0.05 %, bounds ±0.01 mm and symmetric difference ≤ 0.1 %.
 */
const MODELS = resolve(import.meta.dirname, '../fixtures/stl');
/** Ratchet: per-STL symmetric difference (mm³) and volume delta. PARITY_BASELINE=write records it; otherwise no case may get worse. */
const BASELINE = resolve(import.meta.dirname, 'baseline.json');
const baseline: Record<string, { symDiff: number; volumeDelta: number }> = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {};
const results: Record<string, { symDiff: number; volumeDelta: number }> = {};
const ALL = BOX_VARIANTS.map((v) => v.stem);

const SETS: readonly { family: string; file: (stem: string) => string; printed?: boolean; stems?: readonly string[] }[] = [
  { family: 'postcard_a6', file: (s) => `v4_solid_separator/postcard_box_v4_solid_${s}.stl`, printed: true },
  { family: 'envelope_119', file: (s) => `v4_envelope/postcard_box_v4_solid_env_${s}.stl`, printed: true },
  { family: 'postcard_a6_open', file: (s) => `v4_additions/postcard_open_no_separator/postcard_a6_open_${s}.stl` },
  { family: 'postcard_a6_triple', file: (s) => `v4_additions/postcard_triple_2_separators/postcard_a6_triple_${s}.stl` },
  { family: 'envelope_119_1u', file: (s) => `v4_additions/envelope_adapter_1u/envelope_119_1u_${s}.stl` },
  {
    family: 'utility_tray_29_2u',
    file: (s) => `v4_additions/utility_tray_29_2u/utility_tray_29_2u_${s}.stl`,
    stems: ['00_single', '01_row_end', '02_row_middle'],
  },
];

const ctx = context(k1PetgFirm);
const reg = builtinRegistry();
const families = new Map(presets(k1PetgFirm).map((f) => [f.id, f]));
let k: Kernel;

beforeAll(async () => {
  k = await loadKernel();
});

afterAll(() => {
  if (process.env.PARITY_BASELINE === 'write') writeFileSync(BASELINE, `${JSON.stringify(results, null, 1)}\n`);
});

describe('box STL parity with the oracle', () => {
  for (const set of SETS) {
    for (const stem of set.stems ?? ALL) {
      it(`${set.family} ${stem}`, () => {
        const rf = resolveFamily(reg, families.get(set.family)!, ctx);
        expect(rf.issues.filter((i) => i.level === 'error')).toEqual([]);
        const sides = BOX_VARIANTS.find((v) => v.stem === stem)!.sides;
        const ours = evaluate(k, partSolid(rf, new Set(sides), ctx)).manifold;
        const ref = manifoldFromSTL(k, readFileSync(resolve(MODELS, set.file(stem))));
        try {
          const a = metrics(ours);
          const b = metrics(ref);
          expect(a.status).toBe('NoError');
          const sd = symmetricDifference(ours, ref);
          const key = set.file(stem);
          results[key] = { symDiff: +sd.toFixed(6), volumeDelta: +(a.volume - b.volume).toFixed(6) };
          const was = baseline[key];
          if (was && process.env.PARITY_BASELINE !== 'write') expect(sd).toBeLessThanOrEqual(was.symDiff * 1.1 + 0.01);
          if (set.printed) expect(sd).toBeLessThan(2.0);
          expect(sd / b.volume).toBeLessThan(1e-3);
          expect(Math.abs(a.volume - b.volume) / b.volume).toBeLessThan(5e-4);
          for (let i = 0; i < 3; i++) {
            expect(Math.abs(a.min[i]! - b.min[i]!)).toBeLessThan(0.01);
            expect(Math.abs(a.max[i]! - b.max[i]!)).toBeLessThan(0.01);
          }
          const h = hygiene(ours, k1PetgFirm);
          expect(h.watertight).toBe(true);
          expect(h.steepFaces).toBe(0);
        } finally {
          ours.delete();
          ref.delete();
        }
      });
    }
  }
});
