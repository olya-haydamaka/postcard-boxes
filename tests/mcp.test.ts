import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { connect } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { projectFromLink, Session } from '@boxes/commands';
import { loadKernel, manifoldFromSTL } from '@boxes/geometry';
import { createServer, exportDir, openLive, type LiveSession } from '@boxes/mcp';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/** An MCP client does what a person does in the app (design v2), headless (D53). */
const { server, session } = createServer({ version: 'test' });
const client = new Client({ name: 'test-agent', version: '1.0.0' });
const out = mkdtempSync(join(tmpdir(), 'boxes-mcp-'));
const one = mkdtempSync(join(tmpdir(), 'boxes-mcp-one-'));

beforeAll(async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
});
afterAll(async () => {
  await client.close();
  rmSync(out, { recursive: true, force: true });
  rmSync(one, { recursive: true, force: true });
});

async function call(name: string, args: Record<string, unknown> = {}) {
  const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text: string }[]; isError?: boolean };
  const t = r.content[0]!.text;
  return { isError: !!r.isError, text: t, json: () => JSON.parse(t) };
}

describe('MCP server', () => {
  it('lists every command and query as a tool with its JSON Schema; no live tab in v1 (D53)', async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining(['drawer_fit', 'box_place', 'box_move', 'box_lock', 'tray_resize', 'space_set', 'catalog_list', 'bom_get', 'plan_render', 'export_files', 'project_link', 'history_undo']),
    );
    expect(names).not.toContain('session_open');
    const place = tools.find((t) => t.name === 'box_place')!;
    expect(Object.keys(place.inputSchema.properties ?? {})).toEqual(expect.arrayContaining(['type', 'x', 'y', 'count', 'innerW', 'depth', 'lock', 'dryRun', 'txn']));
  });

  it('fills the 518 × 455 drawer and lists what to print, with honest evidence', async () => {
    const r = await call('drawer_fit', { width: 518, depth: 455 });
    expect(r.isError).toBe(false);
    expect(r.json().summary).toContain('32 boxes');
    const bom = (await call('bom_get')).json();
    expect(bom.rows).toHaveLength(7);
    expect(bom.evidence.level).toBe('simulated'); // the trays were never printed
    expect((await call('plan_render')).text).toMatch(/^<svg/);
  });

  it('places a box like the app does: snapped to its neighbour, refused on used space', async () => {
    const before = session.project.boxes.length;
    const dry = await call('box_place', { type: 'postcard_a6', x: 200, y: 0, dryRun: true });
    expect(dry.json()).toMatchObject({ ok: false, code: 'place.occupied' }); // the drawer is full
    expect(session.project.boxes).toHaveLength(before);
  });

  it('exports watertight STLs, README, bom.csv and project.json; or only the files asked for', async () => {
    const r = await call('export_files', { dir: out });
    expect(r.isError, r.text).toBe(false);
    const files = readdirSync(out).sort();
    expect(files.filter((f) => f.endsWith('.stl'))).toHaveLength(6);
    expect(files).toEqual(expect.arrayContaining(['README.txt', 'plan.svg', 'bom.csv', 'project.json']));
    expect(files).toContain('postcard-boxes.3mf');
    const k = await loadKernel();
    for (const f of files.filter((x) => x.endsWith('.stl'))) {
      const m = manifoldFromSTL(k, readFileSync(join(out, f)));
      expect(m.status()).toBe('NoError');
      m.delete();
    }
    const single = await call('export_files', { dir: one, files: ['utility_tray_29_2u_01_row_end.stl'] });
    expect(single.isError, single.text).toBe(false);
    expect(readdirSync(one).filter((f) => f.endsWith('.stl'))).toEqual(['utility_tray_29_2u_01_row_end.stl']);
    expect((await call('export_files', { dir: one, files: ['nope.stl'] })).isError).toBe(true);
  });

  it('writes where it is told: ~ is the home folder, and without a folder nothing is written', async () => {
    expect(exportDir('~/boxes')).toBe(join(homedir(), 'boxes'));
    expect(exportDir('~')).toBe(homedir());
    expect(exportDir('out/~boxes')).toBe(resolve('out/~boxes')); // only a leading ~ stands for it
    expect(exportDir(one)).toBe(one);
    for (const args of [{}, { dir: '' }, { dir: '  ' }, { dir: 7 }]) {
      const r = await call('export_files', args);
      expect(r.isError, JSON.stringify(args)).toBe(true);
      expect(r.text).toMatch(/needs dir/);
    }
    expect(existsSync(resolve('undefined'))).toBe(false);
  });

  it('hands the project over as a link the app opens', async () => {
    const { url } = (await call('project_link')).json();
    expect(await projectFromLink(url, session.env)).toEqual(session.project);
  });

  it('rejects bad input as a tool error, not a crash', async () => {
    const r = await call('drawer_fit', { width: 'wide' });
    expect(r.isError).toBe(true);
    expect(r.json().code).toBe('args.invalid');
    expect((await call('box_place', { type: 'postcard_a6' })).json().code).toBe('args.invalid');
  });
});

describe('live session server (kept for a later version, D53)', () => {
  const s = new Session();
  let live: LiveSession;
  beforeAll(async () => {
    s.dispatch({ name: 'drawer.fit', args: { width: 518, depth: 455 }, actor: { kind: 'agent', name: 'test-agent' } });
    live = await openLive(s);
  });
  afterAll(async () => {
    await live.close();
  });

  function http(path: string, opts: { method?: string; token?: string; host?: string; body?: unknown } = {}) {
    return new Promise<{ status: number; body: string }>((ok, fail) => {
      const req = request(
        {
          host: '127.0.0.1',
          port: live.port,
          path,
          method: opts.method ?? 'GET',
          headers: { host: opts.host ?? `127.0.0.1:${live.port}`, ...(opts.token ? { 'x-session-token': opts.token } : {}), 'content-type': 'application/json' },
        },
        (res) => {
          let b = '';
          res.on('data', (c) => (b += c));
          res.on('end', () => ok({ status: res.statusCode ?? 0, body: b }));
        },
      );
      req.on('error', fail);
      req.end(opts.body === undefined ? undefined : JSON.stringify(opts.body));
    });
  }

  it('serves the project on 127.0.0.1 and shares one journal and undo history', async () => {
    expect(live.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/#t=[0-9a-f]{32}$/);
    const state = JSON.parse((await http('/api/state', { token: live.token })).body);
    expect(state.rev).toBe(s.rev);
    const trays = s.project.boxes.filter((b) => b.tray).map((b) => b.id);
    const d = await http('/api/dispatch', { method: 'POST', token: live.token, body: { name: 'box.remove', args: { ids: trays } } });
    expect(JSON.parse(d.body).ok).toBe(true);
    const history = s.query('history.list') as { entries: { actor: { kind: string; name: string } }[] };
    expect(history.entries.map((e) => `${e.actor.kind}:${e.actor.name}`)).toEqual(['agent:test-agent', 'human:app']);
    expect(s.dispatch({ name: 'history.undo', actor: { kind: 'agent', name: 'test-agent' } })).toMatchObject({ ok: false, code: 'history.notYours' });
  });

  it('pushes every change to the tab (server-sent events)', async () => {
    const res = await fetch(`http://127.0.0.1:${live.port}/api/events?t=${live.token}`);
    const reader = res.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    expect(first).toContain('event: hello');
    s.dispatch({ name: 'layout.clear', args: {}, actor: { kind: 'agent', name: 'test-agent' } });
    const next = new TextDecoder().decode((await reader.read()).value);
    expect(next).toContain('event: changed');
    await reader.cancel();
  });

  it('closes at once, even while a tab holds a connection that has sent nothing yet (browsers keep spare ones)', async () => {
    const other = await openLive(new Session());
    const spare = connect(other.port, '127.0.0.1');
    await new Promise<void>((ok) => spare.once('connect', () => ok()));
    const t = Date.now();
    await other.close();
    expect(Date.now() - t).toBeLessThan(1000);
    spare.destroy();
  }, 10_000);

  it('refuses requests without the token or for another host (DNS rebinding)', async () => {
    expect((await http('/api/state')).status).toBe(401);
    expect((await http('/api/state', { token: live.token, host: 'evil.example:80' })).status).toBe(403);
    expect((await http('/', {})).status).toBe(200);
  });
});
