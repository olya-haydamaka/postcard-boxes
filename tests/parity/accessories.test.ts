import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  compose,
  frameAffine,
  frameNormal,
  mateFrame,
  offsetFrame,
  partSolid,
  placeStacks,
  resolveFamily,
  resolveLayout,
  translation,
  variantFor,
  type Affine3,
  type Frame2,
  type ResolvedFamily,
  type Side,
} from '@boxes/core';
import {
  evaluate,
  hygiene,
  loadKernel,
  manifoldFromSTL,
  metrics,
  overlapVolume,
  symmetricDifference,
  toMat4,
  turnAffine,
  type Kernel,
  type Manifold,
} from '@boxes/geometry';
import { carryYokeFamily, screwPositions, wallPlateFamily } from '@boxes/kinds';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ctx, family, G, reg } from '../oracle/helpers.ts';

/**
 * The extensibility gate: the wall plate and carry yoke are a second part kind that only declares a face and
 * gets the lock from the same central code as a box. Parity with the four reference STLs, the reference screw
 * positions, and the oracle's behavioural tests (test_accessories.py): a box lowered onto a plate clicks and holds
 * exactly like a box-to-box joint, on all four sides.
 */
const MODELS = resolve(import.meta.dirname, '../fixtures/stl/v4_additions/accessories');
const PARAMS = JSON.parse(readFileSync(resolve(import.meta.dirname, '../fixtures/oracle/parameters.json'), 'utf8'));
const LEDGE = 2.4;
let k: Kernel;
const made: Manifold[] = [];
const keep = (m: Manifold) => (made.push(m), m);

beforeAll(async () => {
  k = await loadKernel();
});
afterAll(() => {
  for (const m of made) m.delete();
});

const P = family('postcard_a6');
const E = family('envelope_119');
const resolved = (f: Parameters<typeof resolveFamily>[1]) => resolveFamily(reg, f, ctx);
const build = (rf: ResolvedFamily, sides: readonly string[]) => keep(evaluate(k, partSolid(rf, new Set(sides), ctx)).manifold);
const placed = (m: Manifold, a: Affine3) => keep(m.transform(toMat4(a)));

describe('accessory STLs match the reference', () => {
  const cases: [string, () => ResolvedFamily][] = [
    ['wall_plate_postcard_a6', () => resolved(wallPlateFamily(P))],
    ['wall_plate_envelope_119', () => resolved(wallPlateFamily(E))],
    ['carry_yoke_2u', () => resolved(carryYokeFamily(2, P, ctx))],
    ['carry_yoke_3u', () => resolved(carryYokeFamily(3, P, ctx))],
  ];
  for (const [name, make] of cases) {
    it(name, () => {
      const rf = make();
      expect(rf.issues.filter((i) => i.level === 'error')).toEqual([]);
      const ours = build(rf, ['F']);
      const ref = keep(manifoldFromSTL(k, readFileSync(resolve(MODELS, `${name}.stl`))));
      const a = metrics(ours), b = metrics(ref);
      expect(a.status).toBe('NoError');
      expect(symmetricDifference(ours, ref) / b.volume).toBeLessThan(1e-3);
      expect(Math.abs(a.volume - b.volume) / b.volume).toBeLessThan(5e-4);
      for (let i = 0; i < 3; i++) {
        expect(Math.abs(a.min[i]! - b.min[i]!)).toBeLessThan(0.01);
        expect(Math.abs(a.max[i]! - b.max[i]!)).toBeLessThan(0.01);
      }
      const h = hygiene(ours, ctx.profile);
      expect([h.watertight, h.steepFaces, h.fitsBed]).toEqual([true, 0, true]);
    });
  }

  it('screw positions equal the reference (data/parameters.json)', () => {
    for (const [rf, key] of [[P, 'screws_postcard_113_52'], [E, 'screws_envelope_128_32']] as const) {
      const fam = resolved(wallPlateFamily(rf));
      const p = fam.family.params as Parameters<typeof screwPositions>[3];
      const got = screwPositions(fam.shape.faces[0]!.sets, ctx.profile, ctx.d, p, fam.shape.size[2]).pos;
      expect(got.map(([u, z]) => [+u.toFixed(6), +z.toFixed(6)])).toEqual(
        (PARAMS.accessories.derived[key] as [number, number][]).map(([u, z]) => [+u.toFixed(6), +z.toFixed(6)]),
      );
    }
  });

  it('a 52.5 mm wall is too short for screws; the plate is built without', () => {
    const e = wallPlateFamily(P, 'E');
    expect(e.params['holes']).toBe(false);
    const forced = resolved({ ...e, params: { ...e.params, holes: true } });
    expect(forced.issues.map((i) => i.code)).toContain('plate.screws.tooShort');
    expect(hygiene(build(resolved(e), ['F']), ctx.profile).watertight).toBe(true);
  });
});

/** A box of `rf` at the origin whose `side` needs connectors, and the plate that mates with that side. */
function boxAndPlate(rf: ResolvedFamily, side: Side, plateRf: ResolvedFamily, extraNeeds: Side[] = [], at: [number, number] = [0, 0]) {
  const v = variantFor(rf, [side, ...extraNeeds]);
  const [w, d] = rf.shape.size;
  const boxAt = (dz: number, dx = 0, dy = 0) => compose(translation(at[0] + dx, at[1] + dy, LEDGE + dz), turnAffine(v.turn, w, d));
  const face = rf.shape.faces.find((f) => f.id === side)!;
  const frame: Frame2 = mateFrame(offsetFrame(face.frame, at[0], at[1]), face.length, G);
  return { box: build(rf, v.sides), boxAt, plate: placed(build(plateRf, ['F']), frameAffine(frame)), normal: frameNormal(face.frame) };
}

describe('a box hangs on a plate and clicks like a box-to-box joint (test_accessories.py)', () => {
  for (const side of ['S', 'N', 'E', 'W'] as const) {
    it(side, () => {
      const { box, boxAt, plate, normal } = boxAndPlate(P, side, resolved(wallPlateFamily(P, side)));
      const ov = (dz: number) => overlapVolume(plate, placed(box, boxAt(dz)));
      expect(ov(0)).toBeLessThan(1e-6); // seated on the ledge: no collision
      expect(ov(60)).toBeLessThan(1e-6); // free fall along the rails
      expect(ov(20)).toBeLessThan(1e-6);
      expect(ov(1.5)).toBeGreaterThan(1.0); // the two click flaps cross each other
      expect(ov(0.2)).toBeLessThan(1e-6); // rests behind the bumps with the 0.3 mm play
      // nudged 0.3 mm away from the plate, the T-lock still catches = it holds
      expect(overlapVolume(plate, placed(box, boxAt(0, -normal[0] * 0.3, -normal[1] * 0.3)))).toBeGreaterThan(1e-6);
    });
  }

  it('a carry yoke clicks onto a column of three', () => {
    const yokeRf = resolved(carryYokeFamily(3, P, ctx));
    const col = resolveLayout(placeStacks([[P, P, P]], G).placements, G);
    const L = 3 * P.shape.size[1] + 2 * G;
    const column = { ...P.shape.faces.find((f) => f.id === 'E')!, frame: { a: 0, b: 1, c: -1, d: 0, tx: P.shape.size[0], ty: L } };
    const yoke = placed(build(yokeRf, ['F']), frameAffine(mateFrame(column.frame, L, G)));
    for (const c of col.cells) {
      const v = variantFor(P, [...c.needs, 'E']);
      const box = build(P, v.sides);
      const at = (dz: number) => compose(translation(c.x, c.y, LEDGE + dz), turnAffine(v.turn, P.shape.size[0], P.shape.size[1]));
      expect(overlapVolume(yoke, placed(box, at(0)))).toBeLessThan(1e-6);
      expect(overlapVolume(yoke, placed(box, at(1.5)))).toBeGreaterThan(1.0);
    }
    expect(metrics(yoke).max[2]).toBeLessThan(P.shape.size[2]); // the grip stays below the box rims
  });

  it('a wall row of three boxes on three plates has no collisions', () => {
    const row = resolveLayout(placeStacks([[P], [P], [P]], G).placements, G);
    const items: Manifold[] = [];
    for (const c of row.cells) {
      const { box, boxAt, plate } = boxAndPlate(P, 'S', resolved(wallPlateFamily(P)), c.needs as Side[], [c.x, c.y]);
      items.push(placed(box, boxAt(0)), plate);
    }
    const hits: [number, number][] = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (overlapVolume(items[i]!, items[j]!) > 1e-6) hits.push([i, j]);
    expect(hits).toEqual([]);
  });

  it('flags a column lifted onto a ledge next to boxes on the table (deviation: datum check)', () => {
    const placements = placeStacks([[P, P], [P, P]], G).placements.map((p, i) => (i >= 2 ? { ...p, z: LEDGE } : p));
    const layout = resolveLayout(placements, G);
    expect(new Set(layout.contacts.filter((c) => c.a < 2 && c.b >= 2).map((c) => c.kind))).toEqual(new Set(['datumMismatch']));
    expect(layout.issues.map((i) => i.code)).toContain('contact.datumMismatch');
  });
});
