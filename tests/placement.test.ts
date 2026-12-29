import { Session, type Actor, type DispatchResult, type PlacedBox } from '@boxes/commands';
import { partSolid, resizeTray, type PlanSpace } from '@boxes/core';
import { checkLayout, deleteAll, evaluate, hygiene, loadKernel, variantMeshes, type Kernel } from '@boxes/geometry';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Design v2's plan (docs/spec.md "Placement rules"; D50 – D52) on the real engine, with the amendments A1 – A5 of
 * docs/decisions.md: what the prototype's stand-in got wrong is tested here as the rule of record.
 */
const me: Actor = { kind: 'human', name: 'owner' };

function ok(r: DispatchResult): Extract<DispatchResult, { ok: true }> {
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
  return r as Extract<DispatchResult, { ok: true }>;
}

function run(s: Session, name: string, args: unknown) {
  return ok(s.dispatch({ name, args, actor: me }));
}

const at = (s: Session) => s.project.boxes.map((b) => [b.id, b.x, b.y]);
const box = (s: Session, id: number): PlacedBox => s.project.boxes.find((b) => b.id === id)!;
const codes = (s: Session) => s.derived.issues.map((i) => i.code);
const cell = (s: Session, id: number) => s.derived.layout.cells.find((c) => c.id === id)!;

describe('placing boxes', () => {
  it('a box lands on a unit row and on its neighbour\'s edge; used space and far outside are refused', () => {
    const s = new Session();
    run(s, 'box.place', { type: 'postcard_a6', x: 5, y: 20 });
    run(s, 'box.place', { type: 'postcard_a6', x: 120, y: 60 });
    expect(at(s)).toEqual([
      [1, 0, 0],
      [2, 116.79, 55.79], // the next row (pitch 55.79), gap G from box 1's east wall
    ]);
    expect(s.dispatch({ name: 'box.place', args: { type: 'postcard_a6', x: 10, y: 10 }, actor: me })).toMatchObject({ ok: false, code: 'place.occupied' });
    expect(s.dispatch({ name: 'box.place', args: { type: 'postcard_a6', x: 700, y: 0 }, actor: me })).toMatchObject({ ok: false, code: 'place.outside' });
  });

  it('A1: after unused locks move the plan off the wall, a new box still lines up with the others', () => {
    const s = new Session();
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 0 });
    const locked = run(s, 'box.lock', { ids: [1], sides: ['N', 'E', 'S', 'W'] });
    expect(at(s)).toEqual([[1, 3.02, 3.02]]); // its west and south locks need 3.02 mm of room (D52)
    expect(locked.moves).toEqual([{ id: 1, from: [0, 0], to: [3.02, 3.02] }]); // nothing moves unreported
    run(s, 'box.place', { type: 'postcard_a6', x: 120, y: 0 });
    expect(at(s)).toEqual([
      [1, 3.02, 3.02],
      [2, 119.81, 3.02], // the prototype put it at y = 0: 3.02 mm off its neighbour, a misaligned joint
    ]);
    expect(codes(s)).toEqual([]);
    expect(s.derived.layout.contacts.filter((c) => c.kind === 'joint')).toHaveLength(1);
    run(s, 'box.lock', { ids: [1] }); // back to Auto: the plan moves back to the walls
    expect(at(s)).toEqual([
      [1, 0, 0],
      [2, 116.79, 0],
    ]);
  });

  it('the plan moves only when it stands at the wall, and never in free space', () => {
    const s = new Session();
    run(s, 'box.place', { type: 'postcard_a6', x: 60, y: 0 });
    run(s, 'box.lock', { ids: [1], sides: ['W'] });
    expect(at(s)).toEqual([[1, 60, 0]]);
    run(s, 'space.set', { mode: 'free' });
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 200 });
    run(s, 'box.lock', { ids: [2], sides: ['S', 'W'] });
    expect(box(s, 2)).toMatchObject({ x: 0, y: 223.16 });
  });

  it('unused locks stick out 3.02 mm and count against the drawer', () => {
    const s = new Session();
    run(s, 'drawer.set', { width: 118 });
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 0 });
    expect(codes(s)).toEqual([]);
    run(s, 'box.lock', { ids: [1], sides: ['N', 'E', 'S', 'W'] });
    expect(s.derived.footprints[0]).toEqual({ x: 0, y: 0, w: 119.56, d: 58.56 });
    expect(codes(s)).toEqual(['drawer.overflow']);
  });

  it('a lock choice that no longer covers the neighbours falls back to Auto, with a warning', () => {
    const s = new Session();
    run(s, 'space.set', { mode: 'free' });
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 0, lock: ['N'] });
    expect(cell(s, 1).variant.stem).toBe('03_stack_end');
    run(s, 'box.place', { type: 'postcard_a6', x: 116.79, y: 0 });
    const w = s.derived.issues.find((i) => i.code === 'box.variant.fallback')!;
    expect([w.level, w.data, w.cells]).toEqual(['warning', { i: 0, want: '03_stack_end', got: '01_row_end' }, [0]]);
    // the person's choices are checked when made: a wall too short, or a side that locks to a neighbour, is refused
    expect(s.dispatch({ name: 'box.lock', args: { ids: [1], sides: ['N'] }, actor: me })).toMatchObject({ ok: false, code: 'lock.missesNeighbour' });
    run(s, 'box.place', { type: 'tray', x: 400, y: 0, innerW: 29, depth: 108.31 });
    expect(s.dispatch({ name: 'box.lock', args: { ids: [3], sides: ['N'] }, actor: me })).toMatchObject({ ok: false, code: 'lock.notLockable' });
  });

  it('copies keep their type and locks; moves and copies never land on used space or outside', () => {
    const s = new Session();
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 0, lock: ['N', 'E'] });
    run(s, 'box.copy', { copies: [{ id: 1, x: 0, y: 55.79 }] });
    expect(box(s, 2)).toMatchObject({ family: 'postcard_a6', lock: ['N', 'E'], x: 0, y: 55.79 });
    expect(s.dispatch({ name: 'box.move', args: { moves: [{ id: 2, x: 50, y: 0 }] }, actor: me })).toMatchObject({ ok: false, code: 'move.occupied' });
    expect(s.dispatch({ name: 'box.move', args: { moves: [{ id: 2, x: 600, y: 0 }] }, actor: me })).toMatchObject({ ok: false, code: 'move.outside' });
    run(s, 'box.move', { moves: [{ id: 1, x: 116.79, y: 0 }, { id: 2, x: 116.79, y: 55.79 }] }); // as a group
    expect(at(s)).toEqual([
      [1, 116.79, 0],
      [2, 116.79, 55.79],
    ]);
    run(s, 'box.remove', { ids: [1] });
    run(s, 'layout.clear', {});
    expect(s.project.boxes).toEqual([]);
  });

  it('changing a type shifts the boxes east and north of it; trays against the east wall re-fit', () => {
    const s = new Session();
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 0 });
    run(s, 'box.place', { type: 'postcard_a6', x: 116.79, y: 0 });
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 55.79 });
    run(s, 'box.retype', { id: 1, type: 'envelope_119' });
    expect(at(s)).toEqual([
      [1, 0, 0],
      [2, 131.59, 0], // 14.8 mm wider
      [3, 0, 111.58], // one row deeper
    ]);
    expect(codes(s)).toEqual(['contact.misaligned']); // a postcard box on an envelope box: walls of 113.52 and 128.32

    const t = new Session();
    run(t, 'drawer.set', { width: 160 });
    run(t, 'box.place', { type: 'postcard_a6', x: 0, y: 0 });
    run(t, 'box.place', { type: 'tray', x: 130, y: 20 }); // fills the strip to the east wall
    // 36.19 mm fills the strip; standing against the east wall, it is fitted to it in 0.5 mm steps, as in the prototype
    expect(box(t, 2)).toMatchObject({ x: 116.79, y: 0, tray: { innerW: 36, depth: 108.31 } });
    run(t, 'box.retype', { id: 1, type: 'envelope_119' });
    expect(box(t, 2)).toMatchObject({ x: 131.59, tray: { innerW: 21 } }); // re-fitted to the wall, in 0.5 mm steps
  });
});

describe('boxes that come too close are pushed apart (A10, the design\'s rule)', () => {
  it('unused locks that face each other both get room: «набір посунеться, щоб їм вистачило місця»', () => {
    const s = new Session();
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 0 });
    run(s, 'box.place', { type: 'tray', x: 116.79, y: 0, innerW: 30, depth: 60 });
    run(s, 'tray.resize', { id: 2, y: 30 }); // its wall now only partly meets the box: a loose contact
    expect(s.derived.layout.contacts.map((c) => c.kind)).toEqual(['loose']);
    run(s, 'box.lock', { ids: [1], sides: ['E'] }); // one unused lock fits in the 3.27 mm gap
    expect(box(s, 2)).toMatchObject({ x: 116.79, y: 30 });
    const r = run(s, 'box.lock', { ids: [2], sides: ['W'] }); // two facing each other need 2 × 3.02 mm
    expect(r.moves).toEqual([{ id: 2, from: [116.79, 30], to: [119.56, 30] }]);
    expect(codes(s)).toEqual([]);
  });

  it('a tray that grows a little pushes its neighbour along; one that grows into it is reported, not pushed', () => {
    const s = new Session();
    run(s, 'box.place', { type: 'tray', x: 0, y: 0, innerW: 29, depth: 108.31 });
    run(s, 'box.place', { type: 'postcard_a6', x: 34.79, y: 0 });
    const grown = run(s, 'tray.resize', { id: 1, innerW: 31 });
    expect(grown.moves).toEqual([{ id: 2, from: [34.79, 0], to: [36.79, 0] }]);
    expect(s.derived.layout.contacts.map((c) => c.kind)).toEqual(['joint']);
    const into = run(s, 'tray.resize', { id: 1, innerW: 45 });
    expect(into.moves).toEqual([]);
    expect(codes(s)).toContain('layout.overlap'); // (and face.set.untested: its 47.52 mm N/S walls are shorter than any printed set, D46)
  });
});

describe('trays made to measure (D51)', () => {
  it('a tray dropped in the strip beside the columns fills it, two units deep: the reference tray', () => {
    const s = new Session();
    run(s, 'drawer.fit', { width: 518, depth: 455 });
    run(s, 'box.remove', { ids: s.project.boxes.filter((b) => b.tray).map((b) => b.id) });
    run(s, 'box.place', { type: 'tray', x: 500, y: 50 });
    const t = s.project.boxes.at(-1)!;
    expect(t).toMatchObject({ x: 481.96, y: 0, tray: { innerW: 29, depth: 108.31 } });
    expect(cell(s, t.id).rf.family.id).toBe('utility_tray_29_2u'); // the reference tray, as the drawer plan makes it
    expect(cell(s, t.id).variant).toMatchObject({ stem: '01_row_end', turn: 180 });
    expect(codes(s)).toEqual([]);
  });

  it('a tray in front of a column is as wide as the column and locks to it; never larger than the bed', () => {
    const s = new Session();
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 0, count: 4 });
    run(s, 'box.place', { type: 'tray', x: 50, y: 300 });
    const t = box(s, 5);
    expect(t).toMatchObject({ x: 0, y: 223.16, tray: { innerW: 111, depth: 213.96 } }); // 213.96 + 2 × 3.02 = the 220 mm bed
    expect(cell(s, 5).rf.family.id).toBe('utility_tray_111x213.96'); // its south wall's set is the standard one
    expect(cell(s, 5).needs).toEqual(['S']);
    expect(codes(s)).toEqual([]);
  });

  it('a tray against a box off its own pattern gets the box\'s set; partial contact is loose, not an error', () => {
    const s = new Session();
    run(s, 'space.set', { mode: 'free' });
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 0 });
    run(s, 'box.place', { type: 'tray', x: 116.79, y: 0, innerW: 30, depth: 80 });
    const fitted = cell(s, 2).rf;
    expect(fitted.family.id).toMatch(/^utility_tray_30x80_[0-9a-z]{5}$/);
    expect(fitted.family.params['sets']).toEqual({ W: [{ offset: 0, length: 52.52 }] });
    expect(cell(s, 2).variant.stem).toBe('box_W');
    expect(s.derived.layout.contacts.map((c) => c.kind)).toEqual(['joint']);
    // a tray 60 mm wide in front of the 113.52 mm box: no whole set on the shared stretch, so it only touches
    run(s, 'box.place', { type: 'tray', x: 0, y: 55.79, innerW: 57.48, depth: 52.52 });
    expect(s.derived.layout.contacts.map((c) => c.kind).sort()).toEqual(['joint', 'loose']);
    expect(codes(s)).toEqual([]);
  });

  it('A5: trays of one size that lock differently are different files', () => {
    const s = new Session();
    run(s, 'space.set', { mode: 'free' });
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 0 });
    run(s, 'box.place', { type: 'tray', x: 116.79, y: 0, innerW: 30, depth: 80 });
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 223.16 });
    run(s, 'box.place', { type: 'tray', x: 300, y: 300, innerW: 30, depth: 80 });
    run(s, 'box.move', { moves: [{ id: 4, x: 116.79, y: 195.68 }] }); // its wall reaches 27.48 mm further south
    const files = s.derived.bom.filter((r) => r.family.startsWith('utility_tray_30x80')).map((r) => r.file);
    expect(new Set(files).size).toBe(2);
    expect(cell(s, 4).rf.family.params['sets']).toEqual({ W: [{ offset: 27.48, length: 52.52 }] });
  });

  it('A2, A3, A4: the bed limits a tray, 15 mm is the narrowest, odd rows end in a one-unit tray', () => {
    const s = new Session();
    run(s, 'drawer.fit', { width: 518, depth: 455 });
    const tray = s.project.boxes.find((b) => b.tray)!;
    run(s, 'tray.resize', { id: tray.id, depth: 400 });
    expect(s.derived.issues.filter((i) => i.code === 'box.bed.tooLarge').map((i) => i.level)).toEqual(['error']);
    // two envelope columns leave a 16.74 mm strip: 14.2 mm inside, too narrow for a tray (the prototype made one)
    run(s, 'drawer.fit', { envelopeColumns: 2 });
    expect(s.project.boxes.filter((b) => b.tray)).toEqual([]);
    expect(s.dispatch({ name: 'box.place', args: { type: 'tray', x: 505, y: 50 }, actor: me })).toMatchObject({ ok: false, code: 'place.narrow' });
    // 518 × 400 is 7 units deep: three two-unit trays and a one-unit tray (the prototype placed none)
    run(s, 'drawer.fit', { width: 518, depth: 400, envelopeColumns: 1 });
    expect(s.project.boxes).toHaveLength(29);
    expect(s.derived.bom.filter((r) => r.family.startsWith('utility_tray')).map((r) => `${r.qty} × ${r.file}`)).toEqual([
      '1 × utility_tray_29_1u_01_row_end.stl',
      '3 × utility_tray_29_2u_01_row_end.stl',
    ]);
  });
});

describe('resizing a tray by its edges', () => {
  const T = 1.26;
  const rules = { T, minInner: 15, maxOuter: 213.96, freeInner: 29, freeDepth: 108.31 };
  const column = [0, 1, 2, 3].map((k) => ({ x: 0, y: k * 55.79, w: 113.52, d: 52.52 }));
  const space = (width = 518): PlanSpace => ({ G: 3.27, pitch: 55.79, drawer: { width, depth: 455, slackW: 4.5, slackD: 3 }, origin: [0, 0], others: column });
  const tray = { x: 116.79, y: 0, w: 31.52, d: 108.31 };

  it('catches on the edges of the boxes beside it, on rows, and on walls; otherwise moves in 0.5 mm steps', () => {
    expect(resizeTray(space(), tray, 'N', [0, 165], rules)).toEqual({ rect: { ...tray, d: 164.1 }, snapTo: 'align' });
    expect(resizeTray(space(), tray, 'E', [200, 0], rules)).toEqual({ rect: { ...tray, w: 83.02 } });
    expect(resizeTray(space(160), tray, 'E', [153, 0], rules)).toEqual({ rect: { ...tray, w: 38.71 }, snapTo: 'edge' });
  });

  it('never past the bed or below 15 mm inside', () => {
    expect(resizeTray(space(), tray, 'E', [512, 0], rules).rect.w).toBeLessThanOrEqual(213.96);
    expect(resizeTray(space(), tray, 'E', [100, 0], rules).rect.w).toBeCloseTo(15 + 2 * T, 6);
  });
});

describe('trays made to measure build and lock (mesh check)', () => {
  let k: Kernel;
  beforeAll(async () => {
    k = await loadKernel();
  });

  function check(s: Session) {
    const d = s.derived;
    const meshes = variantMeshes(k, d.layout, d.ctx);
    try {
      return checkLayout(d.layout, meshes);
    } finally {
      deleteAll(meshes);
    }
  }

  it('a tray whose set was fitted to its neighbour is printable and clicks onto it', () => {
    const s = new Session();
    run(s, 'space.set', { mode: 'free' });
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 0 });
    run(s, 'box.place', { type: 'tray', x: 116.79, y: 0, innerW: 30, depth: 80 });
    const c = cell(s, 2);
    const m = evaluate(k, partSolid(c.rf, new Set(c.variant.sides), s.derived.ctx)).manifold;
    try {
      const h = hygiene(m, s.derived.ctx.profile);
      expect([h.watertight, h.steepFaces, h.fitsBed]).toEqual([true, 0, true]);
    } finally {
      m.delete();
    }
    const got = check(s);
    expect([got.joints, got.collisions, got.unlocked]).toEqual([1, [], []]);
  });

  it('the tray in front of a column clicks onto it, and nothing collides', () => {
    const s = new Session();
    run(s, 'box.place', { type: 'postcard_a6', x: 0, y: 0, count: 4 });
    run(s, 'box.place', { type: 'tray', x: 50, y: 300 });
    const got = check(s);
    expect([got.joints, got.collisions, got.unlocked]).toEqual([4, [], []]);
  });
});
