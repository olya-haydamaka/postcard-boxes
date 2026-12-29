import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { COMMAND_BY_NAME, defaultEnvironment, exportPlan, loadProject, MAX_BOXES, projectFromLink, projectLink, Session, type Actor, type DispatchResult, type PlacedBox, type Project } from '@boxes/commands';
import { describe, expect, it } from 'vitest';

const human: Actor = { kind: 'human', name: 'owner' };
const agent: Actor = { kind: 'agent', name: 'claude-code' };
const BOM_CSV = readFileSync(resolve(import.meta.dirname, 'fixtures/oracle/drawer_518x455-bom.csv'), 'utf8');

function ok(r: DispatchResult): Extract<DispatchResult, { ok: true }> {
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
  return r as Extract<DispatchResult, { ok: true }>;
}

const codes = (r: { issues: readonly { code: string }[] }) => r.issues.map((i) => i.code);

describe('the session: one writer for the UI and agents', () => {
  it('drawer.fit 518 × 455 gives the reference print list (examples/drawer_518x455/bom.csv)', () => {
    const s = new Session();
    const r = ok(s.dispatch({ name: 'drawer.fit', args: { width: 518, depth: 455 }, actor: agent }));
    expect(r.summary).toContain('32 boxes');
    expect(r.issues).toEqual([]);
    const plan = exportPlan(s.project, s.derived, 'test');
    const want = BOM_CSV.trim().split('\n').map((l) => l.split(',').slice(0, 5).join(','));
    expect(plan.csv.trim().split('\n')).toEqual(want);
    expect(plan.files).toHaveLength(6); // the 07 boxes, turned or not, are one file
    expect(plan.readme).toContain('utility_tray_29_2u');
    expect(plan.readme).toContain('NOT PRINTED YET');
    const layout = s.query('layout.get') as { joints: number; loose: number };
    expect([layout.joints, layout.loose]).toEqual([56, 3]);
  });

  it('every step of design v2 is a command an agent can run too', () => {
    // the prototype's undoable steps (docs/prototype/src/pb2-i18n.js, cmd2) and the command each one is
    const src = readFileSync(resolve(import.meta.dirname, '../docs/prototype/src/pb2-i18n.js'), 'utf8');
    const kinds = [...new Set([...src.matchAll(/cmd2:\{([^}]*)\}/g)].flatMap((m) => [...m[1]!.matchAll(/(\w+):'/g)].map((k) => k[1]!)))];
    const command: Record<string, string> = {
      place: 'box.place',
      move: 'box.move',
      copy: 'box.copy',
      remove: 'box.remove',
      lock: 'box.lock',
      type: 'box.retype',
      resize: 'tray.resize',
      clear: 'layout.clear',
      fill: 'drawer.fit',
      mode: 'space.set',
      drawer: 'drawer.set',
    };
    expect(kinds.sort()).toEqual(Object.keys(command).sort());
    for (const k of kinds) expect(COMMAND_BY_NAME.has(command[k]!), k).toBe(true);
  });

  it('reports which variants change when a neighbour appears (D36)', () => {
    const s = new Session();
    ok(s.dispatch({ name: 'box.place', args: { type: 'postcard_a6', x: 0, y: 0, count: 2 }, actor: human }));
    const r = ok(s.dispatch({ name: 'box.place', args: { type: 'postcard_a6', x: 116.79, y: 0, count: 2 }, actor: human }));
    expect(r.variantChanges.map((c) => [c.id, c.from, c.to])).toEqual([
      [1, '03_stack_end', '05_corner_NE'],
      [2, '03_stack_end@180', '06_corner_NW@180'],
    ]);
  });

  it('undo, redo, transactions, and an agent may only undo its own steps', () => {
    const s = new Session();
    ok(s.dispatch({ name: 'box.place', args: { type: 'postcard_a6', x: 0, y: 0, count: 3 }, actor: human }));
    const refused = s.dispatch({ name: 'history.undo', actor: agent });
    expect(refused).toMatchObject({ ok: false, code: 'history.notYours' });
    ok(s.dispatch({ name: 'box.place', args: { type: 'envelope_119', x: 116.79, y: 0 }, actor: agent, txn: 't1' }));
    ok(s.dispatch({ name: 'box.place', args: { type: 'envelope_119', x: 248.38, y: 0 }, actor: agent, txn: 't1' }));
    expect(s.project.boxes).toHaveLength(5);
    ok(s.dispatch({ name: 'history.undo', actor: agent })); // both steps of the transaction
    expect(s.project.boxes).toHaveLength(3);
    ok(s.dispatch({ name: 'history.redo', actor: human }));
    expect(s.project.boxes).toHaveLength(5);
    const h = s.query('history.list') as { entries: { actor: Actor; name: string }[] };
    expect(h.entries.map((e) => `${e.actor.kind}:${e.name}`)).toEqual(['human:box.place', 'agent:box.place', 'agent:box.place', 'agent:history.undo', 'human:history.redo']);
  });

  it('rejects bad arguments and impossible families without touching the project', () => {
    const s = new Session();
    expect(s.dispatch({ name: 'drawer.fit', args: { width: 'wide' }, actor: agent })).toMatchObject({ ok: false, code: 'args.invalid' });
    const low = s.dispatch({ name: 'family.create', args: { id: 'too_low', payloadW: 60, payloadH: 40, visible: 20 }, actor: agent });
    expect(low).toMatchObject({ ok: false, code: 'family.invalid' });
    expect(s.dispatch({ name: 'box.place', args: { type: 'shoebox', x: 0, y: 0 }, actor: agent })).toMatchObject({ ok: false, code: 'family.unknown' });
    expect(s.rev).toBe(0);
  });

  it('a custom family from its payload: playing cards standing, 30 mm showing', () => {
    const s = new Session();
    ok(s.dispatch({ name: 'family.create', args: { id: 'playing_cards', payloadW: 63.5, payloadH: 88.9, visible: 30, separators: 1 }, actor: agent }));
    ok(s.dispatch({ name: 'box.place', args: { type: 'playing_cards', x: 0, y: 0, count: 2 }, actor: agent }));
    const layout = s.query('layout.get') as { cells: { size: number[]; variant: string }[]; evidence: { level: string } };
    expect(layout.cells[0]!.size).toEqual([72.02, 52.52, 60.1]);
    expect(layout.evidence.level).toBe('derived'); // never presented as tested
    expect(s.dispatch({ name: 'family.remove', args: { id: 'playing_cards' }, actor: agent })).toMatchObject({ ok: false, code: 'family.inUse' });
  });

  it('a wider box in a column is a layout problem, not a rejected command (the cell turns red)', () => {
    const s = new Session();
    ok(s.dispatch({ name: 'box.place', args: { type: 'envelope_119', x: 0, y: 0 }, actor: human }));
    const r = ok(s.dispatch({ name: 'box.place', args: { type: 'postcard_a6', x: 0, y: 111.58 }, actor: human }));
    expect(codes(r)).toEqual(['contact.misaligned']); // D42; a mixed-width column is this contact now (D50)
    expect(r.issues[0]!.cells).toEqual([0, 1]);
    expect((s.query('plan.render') as { svg: string }).svg).toContain('#B5533A');
  });

  it('replaying the journal reproduces the same project and print list', () => {
    const a = new Session();
    ok(a.dispatch({ name: 'drawer.fit', args: { width: 518, depth: 400 }, actor: agent }));
    const trays = a.project.boxes.filter((b) => b.tray).map((b) => b.id);
    ok(a.dispatch({ name: 'box.remove', args: { ids: trays }, actor: human }));
    ok(a.dispatch({ name: 'box.lock', args: { ids: [1], sides: ['N', 'E', 'S', 'W'] }, actor: human }));
    const b = new Session();
    for (const e of a.journal) ok(b.dispatch({ name: e.name, args: e.args, actor: e.actor }));
    expect(b.derived.bom).toEqual(a.derived.bom);
    expect(b.project).toEqual(a.project);
  });

  it('a link holds the whole project, and older documents still open', async () => {
    const s = new Session();
    ok(s.dispatch({ name: 'drawer.fit', args: { width: 518, depth: 455, height: 150 }, actor: agent }));
    const url = await projectLink(s.project);
    expect(url).toMatch(/^https:\/\/postcard-boxes\.haydamaka\.com\/#p=[A-Za-z0-9_-]+$/);
    expect(url.length).toBeLessThan(2000); // 32 boxes fit comfortably in a link
    expect(await projectFromLink(url, s.env)).toEqual(s.project);
    // a document of the first format (columns): the boxes stand where its columns put them, the tray made to measure
    const v1 = {
      schemaVersion: 1,
      name: 'old',
      profile: s.project.profile,
      families: s.project.families.filter((f) => f.id === 'postcard_a6'),
      columns: [['postcard_a6', 'postcard_a6']],
      drawer: { width: 300, depth: 200, envelopeColumns: 0 },
    };
    const loaded = ok(s.dispatch({ name: 'project.load', args: { project: v1 }, actor: human }));
    expect(loaded.issues).toEqual([]);
    expect(s.project).toMatchObject({ schemaVersion: 2, space: 'drawer', drawer: { width: 300, depth: 200 }, nextId: 3 });
    expect(s.project.boxes.map((b) => [b.family, b.x, b.y])).toEqual([
      ['postcard_a6', 0, 0],
      ['postcard_a6', 0, 55.79],
    ]);
    expect(s.dispatch({ name: 'project.load', args: { project: { schemaVersion: 3 } }, actor: human })).toMatchObject({ ok: false, code: 'project.invalid' });
  });
});

describe('the drawer stays a constraint (D47)', () => {
  it('checks the usable height: boxes must go in, and what stands in them should clear it', () => {
    const s = new Session();
    const low = ok(s.dispatch({ name: 'drawer.fit', args: { width: 518, depth: 455, height: 100 }, actor: agent }));
    expect(codes(low)).toContain('drawer.tooLow'); // 104.2 mm boxes: a layout error, export is blocked
    const mid = ok(s.dispatch({ name: 'drawer.fit', args: { width: 518, depth: 455, height: 120 }, actor: agent }));
    expect(codes(mid)).not.toContain('drawer.tooLow');
    const tall = mid.issues.filter((i) => i.code === 'drawer.payloadTooTall');
    // postcards stand 149.2 mm, 45 mm above the 104.2 mm rim; the envelope's height is unknown, trays store nothing
    expect(tall.map((i) => i.data?.['family'])).toEqual(['postcard_a6']);
    expect(tall[0]!.level).toBe('warning');
    expect(tall[0]!.cells).toHaveLength(24);
    const fits = ok(s.dispatch({ name: 'drawer.fit', args: { width: 518, depth: 455, height: 150 }, actor: agent }));
    expect(codes(fits).filter((c) => c.startsWith('drawer.'))).toEqual([]);
    expect(s.project.drawer).toEqual({ width: 518, depth: 455, height: 150 });
  });

  it('flags boxes that end up outside a smaller drawer; free space has no walls', () => {
    const s = new Session();
    ok(s.dispatch({ name: 'drawer.fit', args: { width: 518, depth: 455 }, actor: agent }));
    const small = ok(s.dispatch({ name: 'drawer.set', args: { width: 400, height: null }, actor: human }));
    const over = small.issues.find((i) => i.code === 'drawer.overflow')!;
    expect(over.message).toBe('the layout is 513.48 × 443.05 mm; the drawer is 400 × 455 mm inside');
    expect(over.cells).toHaveLength(12); // the third postcard column and the trays
    expect(s.project.drawer).toEqual({ width: 400, depth: 455 });
    const free = ok(s.dispatch({ name: 'space.set', args: { mode: 'free' }, actor: human }));
    expect(codes(free)).toEqual([]);
    expect(s.dispatch({ name: 'space.set', args: { mode: 'free' }, actor: human })).toMatchObject({ ok: false, code: 'space.same' });
    ok(s.dispatch({ name: 'space.set', args: { mode: 'drawer' }, actor: human }));
    expect(s.project.drawer.width).toBe(400); // the drawer was kept
  });

  it('a custom family remembers what it stores, so the height check applies to it too', () => {
    const s = new Session();
    ok(s.dispatch({ name: 'family.create', args: { id: 'a7_cards', payloadW: 74, payloadH: 105, visible: 30 }, actor: agent }));
    expect(s.project.families[0]!.payload).toEqual({ w: 74, h: 105 });
    ok(s.dispatch({ name: 'box.place', args: { type: 'a7_cards', x: 0, y: 0, count: 2 }, actor: agent }));
    const loaded = ok(s.dispatch({ name: 'project.load', args: { project: { ...s.project, drawer: { width: 200, depth: 200, height: 100 } } }, actor: human }));
    expect(loaded.issues.find((i) => i.code === 'drawer.payloadTooTall')?.message).toBe(
      'a7_cards: what it stores stands 106.2 mm tall (30.0 mm above the rim); the drawer clears 100 mm',
    );
  });

  it('a tray family left over from an earlier fit raises nothing: only families in use are checked', () => {
    const s = new Session();
    ok(s.dispatch({ name: 'drawer.fit', args: { width: 518, depth: 455, envelopeColumns: 0 }, actor: agent }));
    const again = ok(s.dispatch({ name: 'drawer.fit', args: { envelopeColumns: 1 }, actor: agent }));
    expect(again.issues).toEqual([]);
  });
});

describe('whatever opens can also be shown, saved and opened again (D55, D56)', () => {
  const env = defaultEnvironment();
  const doc = (): Project => {
    const s = new Session();
    ok(s.dispatch({ name: 'box.place', args: { type: 'postcard_a6', x: 0, y: 0, count: 2 }, actor: human }));
    return s.project;
  };
  const with0 = (p: Project, change: Partial<PlacedBox>): Project => ({ ...p, boxes: p.boxes.map((b, i) => (i ? b : { ...b, ...change })) });

  it('refuses a document whose parts this version does not know, or that contradicts itself', () => {
    const p = doc();
    const fam = p.families[0]!;
    const cases: [string, unknown, RegExp][] = [
      ['a printer profile', { ...p, profile: 'voron-0.6-abs' }, /unknown profile "voron-0\.6-abs"/],
      ['a part kind', { ...p, families: [{ ...fam, kind: 'cylinder' }] }, /unknown part kind "cylinder"/],
      ['a feature', { ...p, families: [{ ...fam, features: [{ id: 'lid', params: {} }] }] }, /unknown feature "lid"/],
      ['a part kind no box uses', { ...p, families: [fam, { ...fam, id: 'spare', kind: 'cylinder' }] }, /unknown part kind "cylinder"/],
      ['parameters out of range', { ...p, families: [{ ...fam, params: { ...fam.params, innerW: -5 } }] }, /innerW/],
      ['a family the project lacks', with0(p, { family: 'shoebox' }), /box 1: no family "shoebox"/],
      ['a box that is nothing', { ...p, boxes: [{ id: 1, x: 0, y: 0 }] }, /box 1: no family/],
      ['two boxes with one id', with0(p, { id: 2 }), /two boxes/],
      ['two families with one id', { ...p, families: [fam, { ...fam, title: 'x' }] }, /two families/],
    ];
    for (const [what, input, why] of cases) {
      expect(() => loadProject(input, env), what).toThrow(why);
      const s = new Session();
      expect(s.dispatch({ name: 'project.load', args: { project: input }, actor: agent }), what).toMatchObject({ ok: false, code: 'project.invalid' });
      expect(s.rev, what).toBe(0);
    }
    expect(loadProject(p, env)).toEqual(p);
  });

  it('moves on a nextId that is already taken, so no two boxes ever share an id', () => {
    const s = new Session();
    ok(s.dispatch({ name: 'project.load', args: { project: { ...doc(), nextId: 1 } }, actor: human }));
    expect(s.project.nextId).toBe(3);
    ok(s.dispatch({ name: 'box.place', args: { type: 'postcard_a6', x: 200, y: 0 }, actor: human }));
    expect(s.project.boxes.map((b) => b.id)).toEqual([1, 2, 3]);
  });

  it('every drawer the fill can fill opens again: the largest, with the most boxes', () => {
    const s = new Session();
    ok(s.dispatch({ name: 'drawer.fit', args: { width: 2000, depth: 2000, envelopeColumns: 0, slackW: 0, slackD: 0 }, actor: human }));
    expect(s.project.boxes.length).toBeGreaterThan(400);
    expect(s.project.boxes.length).toBeLessThan(MAX_BOXES);
    expect(loadProject(JSON.parse(JSON.stringify(s.project)), env)).toEqual(s.project);
    // and all of them can be taken in one step
    ok(s.dispatch({ name: 'box.lock', args: { ids: s.project.boxes.map((b) => b.id) }, actor: human }));
  }, 20_000);

  it(`refuses the step that would go past ${MAX_BOXES} boxes, and says why`, () => {
    const p = doc();
    const n = MAX_BOXES;
    const boxes = Array.from({ length: n }, (_, i): PlacedBox => ({ id: i + 1, family: 'postcard_a6', x: (i % 40) * 116.79, y: Math.floor(i / 40) * 55.79 }));
    const s = new Session(env, { ...p, space: 'free', boxes, nextId: n + 1 });
    const r = s.dispatch({ name: 'box.place', args: { type: 'postcard_a6', x: 0, y: -400 }, actor: human });
    expect(r).toMatchObject({ ok: false, code: 'project.tooManyBoxes', issues: [{ level: 'error', code: 'project.tooManyBoxes', data: { count: n + 1, max: n } }] });
    expect(s.project.boxes).toHaveLength(n);
  }, 60_000);
});

describe('filling a small drawer', () => {
  it('one row deep takes one row, as the design does (D57)', () => {
    const s = new Session();
    const r = ok(s.dispatch({ name: 'drawer.fit', args: { width: 518, depth: 100 }, actor: human }));
    expect(r.issues).toEqual([]);
    expect(s.project.boxes.map((b) => b.family ?? `tray ${b.tray!.innerW} × ${b.tray!.depth}`)).toEqual(['envelope_119_1u', 'postcard_a6', 'postcard_a6', 'postcard_a6', 'tray 29 × 52.52']);
    // what does not fit even one row is refused, with the depth it would take: 52.52 mm and the slack
    expect(s.dispatch({ name: 'drawer.fit', args: { depth: 60, slackD: 10 }, actor: human })).toMatchObject({
      ok: false,
      code: 'drawer.tooShallow',
      issues: [{ data: { depth: 60, units: 0, min: 62.52 } }],
    });
  });

  it('too many envelope columns: the refusal says how many fit', () => {
    const s = new Session();
    const refused = (width: number, envelopeColumns: number) => s.dispatch({ name: 'drawer.fit', args: { width, depth: 455, envelopeColumns }, actor: human });
    expect(refused(300, 3)).toMatchObject({ ok: false, code: 'drawer.tooManyEnvelopeColumns', issues: [{ data: { envelopeColumns: 3, max: 2 } }] });
    expect(refused(120, 1)).toMatchObject({ ok: false, issues: [{ data: { max: 0 } }] });
    ok(refused(300, 2)); // and that many do
  });
});

describe('the print files', () => {
  it('the drawing numbers every box as its file does, and shows the front', () => {
    const s = new Session();
    ok(s.dispatch({ name: 'drawer.fit', args: { width: 518, depth: 455 }, actor: agent }));
    const { planSvg, readme } = exportPlan(s.project, s.derived, 'test');
    const labels = [...planSvg.matchAll(/<text [^>]*>(\d\d)( ↻)?<\/text>/g)].map((m) => m[1]!);
    expect(labels).toHaveLength(32);
    const stems = s.derived.bom.flatMap((r) => Array.from({ length: r.qty }, () => r.stem.slice(0, 2)));
    expect(labels.sort()).toEqual(stems.sort());
    expect(planSvg).toContain('▲ FRONT (N)');
    expect(readme).toContain('plan.svg');
    expect(readme).toMatch(/^Postcard boxes · 32 boxes · 6 files\n/); // an unnamed project goes by the app's name
    ok(s.dispatch({ name: 'project.rename', args: { name: 'Studio drawer' }, actor: agent }));
    expect(exportPlan(s.project, s.derived, 'test').readme).toMatch(/^Studio drawer · 32 boxes/);
  });
});
