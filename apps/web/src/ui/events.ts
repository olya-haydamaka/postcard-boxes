import { COMMAND_BY_NAME, exportPlan, projectLink, threeMf, trayRules, zip, type DispatchResult, type PlacedBox, type PrintPart, type ZipEntry } from '@boxes/commands';
import type { Side } from '@boxes/core';
import type { Geometry } from '../app/geometry.ts';
import { issueText } from '../app/issues.ts';
import type { App } from '../app/state.ts';
import { exportWords, isLang } from '../i18n/index.ts';
import { download } from '../io/download.ts';
import type { Figures } from './figures.ts';
import { drawGhost, drawResize, ghostAt, resizeGhost, type Ghost, type MoveDrag, type NewDrag } from './ghost.ts';
import { hoverJoints, type ViewBox } from './plan.ts';
import { boxOf, printRows, zipState } from './render.ts';
import type { Scene3D } from './scene3d.ts';
import { cam, PRE, type Preset } from './view3d.ts';

/**
 * Every interaction of design v2 (pb2-app.js events): placing (drag a tile, or arm it and click), moving and copying
 * (Ctrl/⌘/Alt), selecting (click, Shift-click, Shift-drag frame, Ctrl/⌘+A), tray edges, pan and zoom, the 3D orbit,
 * keyboard. Each change is one engine command; the ghost only previews it. On a touch screen a swipe belongs to the
 * page: a tile or a box is chosen with a tap, and only a chosen box, or its handles, moves under the finger (A17).
 */
export interface Ctx {
  readonly app: App;
  readonly geo: Geometry;
  /** The 3D scene and the popup's figures, once loaded (three.js loads on first use). */
  scene(): Scene3D | null;
  figs(): Figures | null;
  render(): void;
  toast(msg: string): void;
  /** The plan's view box and scale as last rendered. */
  plan(): { v: ViewBox; s: number } | null;
  version: string;
}

type Drag =
  | (NewDrag & { sx: number; sy: number; moved: boolean; g?: Ghost | null })
  | (MoveDrag & { sx: number; sy: number; moved: boolean; g?: Ghost | null })
  | { kind: 'tap'; id: number; moved: boolean }
  | { kind: 'pick'; id: number; moved: boolean }
  | { kind: 'resize'; id: number; side: Side; moved: boolean; r?: ReturnType<typeof resizeGhost> };

/** The least and the most a command takes for a size, from the command's own schema. */
function limits(command: string, field: string): readonly [number, number] {
  type Size = { minimum: number; maximum: number; anyOf?: readonly [Size, ...unknown[]] };
  const size = (COMMAND_BY_NAME.get(command)!.args as unknown as { properties: Record<string, Size> }).properties[field]!;
  const { minimum, maximum } = size.anyOf?.[0] ?? size;
  return [minimum, maximum];
}

export function wire(c: Ctx): void {
  const { app, geo } = c;
  /** What the last press was made with (a mouse, a pen or a finger), and where. */
  let pointer = 'mouse';
  let press = { x: 0, y: 0 };
  let drag: Drag | null = null;
  let lastP: { x: number; y: number } | null = null;
  let pan: { sx: number; sy: number; sl: number; st: number; moved: boolean } | null = null;
  let marq: { p0: { x: number; y: number }; sx: number; sy: number; moved: boolean; base: number[] } | null = null;
  let orbit: { x: number; y: number; az: number; el: number } | null = null;
  let forbit: { key: string; x: number; y: number; az: number; el: number } | null = null;

  const toMM = (e: { clientX: number; clientY: number }, free = false): { x: number; y: number } | null => {
    const svg = document.getElementById('plan') as SVGSVGElement | null;
    const p = c.plan();
    if (!svg || !p) return null;
    const r = svg.getBoundingClientRect();
    if (!free && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const q = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: q.x, y: p.v.y1 - q.y };
  };

  const ghostFor = (p: { x: number; y: number } | null, d: Drag | null): Ghost | null => {
    if (!p) return null;
    if (d && (d.kind === 'new' || d.kind === 'move')) return ghostAt(app, p, d);
    return app.view.armed ? ghostAt(app, p, null) : null;
  };

  const showGhost = (g: Ghost | null) => {
    const p = c.plan();
    if (!p) return;
    const hide = new Set(drag?.kind === 'move' && !drag.copy ? drag.ids : []);
    drawGhost(app, g, p.v, p.s, hide);
  };

  /** Runs a command; if the engine refuses it, says why in the reader's language. */
  const run = (name: string, args: unknown): DispatchResult => {
    const r = app.run(name, args);
    if (!r.ok) c.toast(r.issues.length ? r.issues.map((i) => issueText(i, app.d, app.t, app.F)).join(' ') : r.error);
    return r;
  };

  const place = (g: Ghost) => {
    const it = g.items[0]!;
    const args = it.tray ? { type: 'tray', x: it.x, y: it.y, innerW: it.tray.innerW, depth: it.tray.depth } : { type: it.family!, x: it.x, y: it.y };
    run('box.place', args);
  };

  /** Chooses a type to place with clicks (or lets go of it), and shows the plan: on a phone it is above the list. */
  const arm = (f: string) => {
    app.view.armed = app.view.armed === f ? null : f;
    app.setSel([]);
    app.view.tab = 'plan';
    c.render();
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (app.view.armed) document.getElementById('stage')?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  };

  /** Drops what the pointer is doing: Esc, or the browser took the touch for itself. */
  const cancel = (): boolean => {
    const busy = drag ?? pan ?? marq ?? orbit ?? forbit;
    // a swipe that turned out to scroll has changed nothing yet: there is nothing to draw again
    const drawn = marq ?? orbit ?? forbit ?? (drag?.kind === 'pick' ? null : drag);
    if (orbit) [cam.az, cam.el] = [orbit.az, orbit.el];
    drag = pan = marq = orbit = forbit = null;
    document.body.classList.remove('placing', 'copying', 'panning', 'orbiting', 'rz-ew', 'rz-ns');
    if (drawn) c.render();
    return !!busy;
  };

  const zoomAt = (z: number, cx?: number, cy?: number) => {
    z = Math.max(0.4, Math.min(6, z));
    if (Math.abs(z - app.view.zoom) < 1e-3) return;
    const vw = document.getElementById('view');
    const svg = document.getElementById('plan') as SVGSVGElement | null;
    if (!vw || !svg) {
      app.view.zoom = z;
      c.render();
      return;
    }
    const vr = vw.getBoundingClientRect();
    if (cx === undefined || cy === undefined) [cx, cy] = [vr.left + vr.width / 2, vr.top + vr.height / 2];
    const pt = svg.createSVGPoint();
    pt.x = cx;
    pt.y = cy;
    const q = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    app.view.zoom = z;
    c.render();
    const svg2 = document.getElementById('plan') as SVGSVGElement | null;
    const vw2 = document.getElementById('view');
    if (!svg2 || !vw2) return;
    const p2 = svg2.createSVGPoint();
    p2.x = q.x;
    p2.y = q.y;
    const s = p2.matrixTransform(svg2.getScreenCTM()!);
    vw2.scrollLeft += s.x - cx;
    vw2.scrollTop += s.y - cy;
  };

  const centerView = () => {
    const vw = document.getElementById('view');
    if (!vw) return;
    vw.scrollLeft = (vw.scrollWidth - vw.clientWidth) / 2;
    vw.scrollTop = (vw.scrollHeight - vw.clientHeight) / 2;
  };

  const remove = (ids: number[]) => {
    if (!ids.length) return;
    if (run('box.remove', { ids }).ok) {
      app.setSel([]);
      c.toast(app.t.removedN(ids.length, app.F));
      c.render();
    }
  };

  const fileFor = (file: string) => printRows(app, geo).rows.find((r) => r.file === file);

  /** Builds every part of the plan, then saves them as the ZIP or as one 3MF for the slicer. */
  const startExport = async (what: 'zip' | '3mf') => {
    if (zipState(app).off) return;
    const button = document.activeElement;
    const { rows } = printRows(app, geo);
    const progress = (k: number) => {
      app.view.exporting = { what, k, n: rows.length };
      c.render();
    };
    progress(0);
    try {
      // all from the plan as it is now: it can change while the files are being built
      const { profile } = app.doc;
      const plan = exportPlan(app.doc, app.d, c.version, exportWords(app.t, app.F));
      const [bedWidth] = app.d.ctx.profile.print.bed;
      const boxes = app.d.layout.cells.length;
      if (what === '3mf') {
        const parts: PrintPart[] = [];
        for (const r of rows) {
          progress(parts.length + 1);
          const { positions, indices } = await geo.build(profile, r.rf.family, r.sides, { mesh: true });
          if (!positions || !indices) throw new Error(`no mesh for ${r.file}`);
          parts.push({ name: r.file.replace(/\.stl$/, ''), qty: r.qty, positions, indices });
        }
        const file = await threeMf(parts, { title: plan.title, bedWidth });
        download('postcard-boxes.3mf', new Blob([file as BlobPart], { type: 'model/3mf' }));
        c.toast(app.t.mfDone(boxes, app.F));
      } else {
        const entries: ZipEntry[] = [];
        for (const r of rows) {
          progress(entries.length + 1);
          const res = await geo.build(profile, r.rf.family, r.sides, { stl: true });
          if (!res.stl) throw new Error(`no STL for ${r.file}`);
          entries.push({ name: r.file, data: new Uint8Array(res.stl.slice(0)) });
        }
        const texts = { 'README.txt': plan.readme, 'plan.svg': plan.planSvg, 'bom.csv': plan.csv, 'project.json': plan.projectJson };
        for (const [name, data] of Object.entries(texts)) entries.push({ name, data });
        download('postcard-boxes.zip', new Blob([(await zip(entries)) as BlobPart], { type: 'application/zip' }));
        c.toast(app.t.zipDone(rows.length, app.F));
      }
    } catch (e) {
      console.error(e);
      c.toast(app.t.buildFailed);
    } finally {
      app.view.exporting = null;
      c.render();
      // it was off while the files were built, and a button that is off can't keep the focus
      if (document.activeElement === document.body && button instanceof HTMLElement) button.focus();
    }
  };

  const onAct = async (el: HTMLElement) => {
    const a = el.dataset['act'];
    const v = el.dataset['v'] ?? '';
    const T = app.t;
    switch (a) {
      case 'undo':
        app.undo();
        break;
      case 'redo':
        app.redo();
        break;
      case 'zip':
      case '3mf':
        await startExport(a);
        break;
      case 'tab':
        app.view.tab = v as typeof app.view.tab;
        app.view.armed = null;
        c.render();
        break;
      case 'about':
        app.view.about = true;
        c.render();
        break;
      case 'about-close':
        app.view.about = false;
        c.render();
        break;
      case 'zoom':
        if (v === '0') {
          app.view.zoom = 1;
          c.render();
          centerView();
        } else zoomAt(app.view.zoom * (v === '+' ? 1.25 : 0.8));
        break;
      case 'mode':
        if (app.doc.space !== v) run('space.set', { mode: v });
        break;
      case 'env':
        app.setEnv(app.view.env + (v === '+' ? 1 : -1));
        break;
      case 'fill':
        if (run('drawer.fit', { envelopeColumns: app.view.env }).ok) c.toast(T.filled(app.doc.boxes.length, app.F));
        break;
      case 'clear':
        if (run('layout.clear', {}).ok) {
          app.setSel([]);
          c.toast(T.cleared);
          c.render();
        }
        break;
      case 'remove':
        remove(app.sels());
        break;
      case 'lockall':
        run('box.lock', { ids: app.sels(), ...(v ? { sides: [...v] } : {}) });
        break;
      case 'lock':
        if (app.view.sel !== null) run('box.lock', { ids: [app.view.sel], ...(v ? { sides: [...v] } : {}) });
        break;
      case 'desel':
        app.setSel([]);
        c.render();
        break;
      case 'disarm':
        app.view.armed = null;
        showGhost(null);
        c.render();
        break;
      case 'issue': {
        const n = Number(el.dataset['n']);
        app.view.selIssue = app.view.selIssue === n ? null : n;
        c.render();
        break;
      }
      case 'figreset':
        c.figs()?.reset(app, v);
        break;
      case 'v3elev':
        cam.elev = v === 'side' ? 'side' : 'front';
        c.render();
        break;
      case 'v3view': {
        const p = PRE[v as Preset];
        if (p) [cam.az, cam.el, cam.zoom] = [p[0], p[1], 1];
        c.render();
        break;
      }
      case 'stl': {
        const r = fileFor(el.dataset['file'] ?? '');
        if (!r) break;
        try {
          const res = await geo.build(app.doc.profile, r.rf.family, r.sides, { stl: true });
          download(r.file, new Blob([res.stl!.slice(0)], { type: 'model/stl' }));
          c.toast(T.dlStl(r.file));
        } catch (e) {
          console.error(e);
          c.toast(T.buildFailed);
        }
        break;
      }
      case 'share': {
        const url = projectLink(app.doc, location.origin + location.pathname);
        try {
          // it gets the link still being made: Safari opens the clipboard only during the click itself
          await navigator.clipboard.write([new ClipboardItem({ 'text/plain': url.then((u) => new Blob([u], { type: 'text/plain' })) })]);
          c.toast(T.linkCopied);
        } catch {
          c.toast(await url);
        }
        break;
      }
      case 'save-proj':
        download('project.json', new Blob([`${JSON.stringify(app.doc, null, 1)}\n`], { type: 'application/json' }));
        c.toast(T.projSaved);
        break;
      case 'open-proj':
        document.getElementById('file')?.click();
        break;
    }
  };

  document.addEventListener('click', (e) => {
    const t = e.target as Element;
    const el = t.closest<HTMLElement>('[data-act]');
    if (el && !(el as HTMLButtonElement).disabled) void onAct(el);
    // a mouse chose the tile when it let go of it (pointerup); a tap, or a screen reader's press, does it here
    const tile = t.closest<HTMLElement>('.tile[data-fam]');
    if (tile && !t.closest('.info') && (pointer !== 'mouse' || e.detail === 0)) arm(tile.dataset['fam']!);
  });

  // Keeps the page still under a chosen box. The style sheet asks for the same (touch-action), but not every browser
  // reads that inside an SVG.
  document.getElementById('stage')?.addEventListener(
    'touchstart',
    (e) => {
      if (e.cancelable && (e.target as Element).closest('#plan .cell.sel, #plan .rh')) e.preventDefault();
    },
    { passive: false },
  );

  document.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) return; // a second finger: the first one leads
    pointer = e.pointerType;
    press = { x: e.clientX, y: e.clientY };
    const t = e.target as Element;
    const fig = t.closest<HTMLElement>('[data-v3fig]');
    if (fig && !t.closest('button') && e.button === 0) {
      e.preventDefault();
      const key = fig.dataset['v3fig']!;
      const s = c.figs()?.state(app, key);
      if (!s) return;
      forbit = { key, x: e.clientX, y: e.clientY, az: s.az, el: s.el };
      document.body.classList.add('orbiting');
      return;
    }
    if (app.view.tab === '3d' && t.closest('#v3d') && !t.closest('button')) {
      e.preventDefault();
      orbit = { x: e.clientX, y: e.clientY, az: cam.az, el: cam.el };
      document.body.classList.add('orbiting');
      return;
    }
    const rh = t.closest<SVGElement>('#plan .rh');
    if (rh && e.button === 0) {
      e.preventDefault();
      drag = { kind: 'resize', id: Number(rh.dataset['id']), side: rh.dataset['side'] as Side, moved: false };
      document.body.classList.add(`rz-${rh.dataset['side'] === 'E' || rh.dataset['side'] === 'W' ? 'ew' : 'ns'}`);
      return;
    }
    if ((e.button === 1 || (e.button === 0 && !app.view.armed && !t.closest('#plan .cell'))) && t.closest('#view') && app.view.tab === 'plan' && !t.closest('#zoom')) {
      if (e.button === 0 && e.shiftKey) {
        e.preventDefault();
        const p0 = toMM(e, true);
        if (p0) marq = { p0, sx: e.clientX, sy: e.clientY, moved: false, base: app.sels() };
        return;
      }
      const vw = document.getElementById('view')!;
      pan = { sx: e.clientX, sy: e.clientY, sl: vw.scrollLeft, st: vw.scrollTop, moved: false };
      if (e.button === 1) e.preventDefault();
      return;
    }
    if (e.button !== 0) return;
    const tile = t.closest<HTMLElement>('.tile[data-fam]');
    if (tile && !t.closest('.info')) {
      if (e.pointerType !== 'mouse') return;
      e.preventDefault();
      drag = { kind: 'new', f: tile.dataset['fam']!, sx: e.clientX, sy: e.clientY, moved: false };
      return;
    }
    if (!t.closest('#plan') || app.view.armed) return;
    const cell = t.closest<SVGElement>('#plan .cell');
    if (!cell) return;
    const id = Number(cell.dataset['id']);
    const b = boxOf(app, id);
    const p = toMM(e);
    if (!b || !p) return;
    e.preventDefault();
    if (e.shiftKey) {
      drag = { kind: 'tap', id, moved: false };
      return;
    }
    const ss = app.sels();
    if (e.pointerType !== 'mouse' && !ss.includes(id)) {
      drag = { kind: 'pick', id, moved: false };
      return;
    }
    const ids = ss.includes(id) && ss.length > 1 ? ss : [id];
    drag = { kind: 'move', id, ids, off: { x: p.x - b.x, y: p.y - b.y }, copy: e.ctrlKey || e.metaKey || e.altKey, sx: e.clientX, sy: e.clientY, moved: false };
  });

  document.addEventListener('pointermove', (e) => {
    if (!e.isPrimary) return;
    if (forbit) {
      c.figs()?.orbit(app, forbit.key, forbit.az - (e.clientX - forbit.x) * 0.4, forbit.el + (e.clientY - forbit.y) * 0.3);
      return;
    }
    if (orbit) {
      cam.az = orbit.az - (e.clientX - orbit.x) * 0.4;
      cam.el = Math.max(8, Math.min(88, orbit.el + (e.clientY - orbit.y) * 0.3));
      c.scene()?.render();
      return;
    }
    const pl = c.plan();
    if (marq && pl) {
      if (!marq.moved && Math.hypot(e.clientX - marq.sx, e.clientY - marq.sy) > 4) marq.moved = true;
      if (marq.moved) {
        const p = toMM(e, true);
        const hv = document.getElementById('hov');
        if (p && hv) {
          const [x0, x1] = [Math.min(marq.p0.x, p.x), Math.max(marq.p0.x, p.x)];
          const [y0, y1] = [Math.min(marq.p0.y, p.y), Math.max(marq.p0.y, p.y)];
          hv.dataset['i'] = '';
          hv.innerHTML = `<rect x="${x0}" y="${pl.v.y1 - y1}" width="${x1 - x0}" height="${y1 - y0}" fill="#2b241d" fill-opacity=".06" stroke="#2b241d" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`;
        }
      }
      return;
    }
    if (pan) {
      if (!pan.moved && Math.hypot(e.clientX - pan.sx, e.clientY - pan.sy) > 4) {
        pan.moved = true;
        document.body.classList.add('panning');
      }
      // under a finger the browser scrolls by itself, the page too
      if (pan.moved && e.pointerType === 'mouse') {
        const vw = document.getElementById('view')!;
        vw.scrollLeft = pan.sl - (e.clientX - pan.sx);
        vw.scrollTop = pan.st - (e.clientY - pan.sy);
      }
      return;
    }
    const d = drag;
    if (d?.kind === 'tap' || d?.kind === 'pick') return;
    if (!d && e.pointerType !== 'mouse') return; // a finger on its way shows nothing: it may be scrolling
    if (d?.kind === 'resize') {
      const p = toMM(e, true);
      if (!p || !pl) return;
      const r = resizeGhost(app, d.id, d.side, p);
      if (!r) return;
      d.moved = true;
      d.r = r;
      document.querySelector(`#plan .cell[data-id="${d.id}"]`)?.classList.add('lifted');
      drawResize(app, d.id, r, pl.v, pl.s);
      return;
    }
    if (d?.kind === 'move') {
      d.copy = e.ctrlKey || e.metaKey || e.altKey;
      document.body.classList.toggle('copying', d.moved && d.copy);
    }
    if (d && !d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) {
      d.moved = true;
      document.body.classList.add('placing');
      const hv = document.getElementById('hov');
      if (hv) hv.innerHTML = '';
    }
    if (d?.kind === 'move' && d.moved) {
      for (const id of d.ids) document.querySelector(`#plan .cell[data-id="${id}"]`)?.classList.toggle('lifted', !d.copy);
    }
    if ((d && d.moved) || app.view.armed) {
      const p = toMM(e);
      lastP = p;
      const g = ghostFor(p, d);
      showGhost(g);
      if (d && (d.kind === 'new' || d.kind === 'move')) d.g = g;
      return;
    }
    const cell = (e.target as Element).closest?.<SVGElement>('#plan .cell');
    const hv = document.getElementById('hov');
    if (!hv || !pl) return;
    if (cell) {
      const i = cell.dataset['index']!;
      if (hv.dataset['i'] !== i) {
        hv.dataset['i'] = i;
        hv.innerHTML = hoverJoints(app.d, Number(i), (y) => pl.v.y1 - y);
      }
    } else if (hv.dataset['i']) {
      hv.dataset['i'] = '';
      hv.innerHTML = '';
    }
  });

  document.addEventListener('pointercancel', cancel);

  document.addEventListener('pointerup', (e) => {
    if (!e.isPrimary) return;
    /** A finger that went somewhere: not a tap, even where the browser had nothing to scroll. */
    const swiped = e.pointerType !== 'mouse' && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10;
    if (forbit) {
      forbit = null;
      document.body.classList.remove('orbiting');
      return;
    }
    if (orbit) {
      orbit = null;
      document.body.classList.remove('orbiting');
      c.render();
      return;
    }
    if (marq) {
      const m = marq;
      marq = null;
      const hv = document.getElementById('hov');
      if (hv) hv.innerHTML = '';
      if (m.moved) {
        const p = toMM(e, true);
        if (p) {
          const [x0, x1] = [Math.min(m.p0.x, p.x), Math.max(m.p0.x, p.x)];
          const [y0, y1] = [Math.min(m.p0.y, p.y), Math.max(m.p0.y, p.y)];
          const hit = app.d.layout.cells
            .filter((cl) => cl.x < x1 && cl.x + cl.rf.shape.size[0] > x0 && cl.y < y1 && cl.y + cl.rf.shape.size[1] > y0)
            .map((cl) => cl.id!);
          app.setSel([...new Set([...m.base, ...hit])], hit.length ? hit[hit.length - 1]! : app.view.sel);
        }
      }
      c.render();
      return;
    }
    if (pan) {
      const p = pan;
      pan = null;
      document.body.classList.remove('panning');
      if (!p.moved && e.button === 0 && app.view.sel !== null) {
        app.setSel([]);
        c.render();
      }
      return;
    }
    const d = drag;
    drag = null;
    document.body.classList.remove('placing', 'copying');
    if (d?.kind === 'resize') {
      document.body.classList.remove('rz-ew', 'rz-ns');
      const b = boxOf(app, d.id);
      if (d.moved && d.r && b?.tray && (d.r.rect.x !== b.x || d.r.rect.y !== b.y || d.r.innerW !== b.tray.innerW || d.r.depth !== b.tray.depth)) {
        run('tray.resize', { id: d.id, x: d.r.rect.x, y: d.r.rect.y, innerW: d.r.innerW, depth: d.r.depth });
      } else c.render();
      return;
    }
    if (d?.kind === 'tap') {
      const ss = app.sels();
      const i = ss.indexOf(d.id);
      if (i >= 0) {
        ss.splice(i, 1);
        app.setSel(ss);
      } else {
        ss.push(d.id);
        app.setSel(ss, d.id);
      }
      c.render();
      return;
    }
    if (d?.kind === 'pick') {
      if (swiped) return;
      app.setSel([d.id]);
      c.render();
      return;
    }
    if (d?.kind === 'new') {
      if (d.moved) {
        const g = ghostFor(toMM(e), d);
        showGhost(null);
        if (g?.ok) place(g);
        else c.render();
      } else arm(d.f);
      return;
    }
    if (d?.kind === 'move') {
      if (d.moved) {
        const g = ghostFor(toMM(e), d);
        showGhost(null);
        const b0 = boxOf(app, d.id);
        if (g?.ok && g.copy) {
          const r = run('box.copy', { copies: g.items.map((it) => ({ id: it.src!, x: it.x, y: it.y, ...(it.tray ? { innerW: it.tray.innerW, depth: it.tray.depth } : {}) })) });
          if (r.ok) {
            const ids = app.doc.boxes.slice(-g.items.length).map((b) => b.id);
            app.setSel(ids, ids[0]);
            c.toast(app.t.copied(ids.length, app.F));
            c.render();
          }
        } else if (g?.ok && b0) {
          const first = g.items[0]!;
          const moved = first.x !== b0.x || first.y !== b0.y || (first.tray && (first.tray.innerW !== b0.tray?.innerW || first.tray.depth !== b0.tray?.depth));
          if (moved) run('box.move', { moves: g.items.map((it) => ({ id: it.src!, x: it.x, y: it.y, ...(it.tray ? { innerW: it.tray.innerW, depth: it.tray.depth } : {}) })) });
          else c.render();
        } else c.render();
      } else {
        app.setSel([d.id]);
        c.render();
      }
      return;
    }
    if (app.view.armed && !swiped && e.button === 0 && (e.target as Element).closest('#plan')) {
      const g = ghostFor(toMM(e), null);
      if (g?.ok) place(g);
      else showGhost(g); // a finger didn't hover there first: this is where the reader sees why not
    }
  });

  document.addEventListener('contextmenu', (e) => {
    if (app.view.armed && (e.target as Element).closest('#plan')) {
      e.preventDefault();
      app.view.armed = null;
      showGhost(null);
      c.render();
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.target as Element).closest?.('input,select,textarea')) return;
    if (app.view.about) {
      // the popup covers the plan: no key may change what the reader can't see
      if (e.key !== 'Escape') return;
      app.view.about = false;
      c.render();
      return;
    }
    const m = e.metaKey || e.ctrlKey;
    if (m && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) app.redo();
      else app.undo();
    } else if (m && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      app.redo();
    } else if (e.key === 'Escape') {
      if (cancel()) return;
      if (app.view.armed) {
        app.view.armed = null;
        showGhost(null);
        c.render();
      } else if (app.view.sel !== null || app.view.sels.length) {
        app.setSel([]);
        c.render();
      }
    } else if (!m && app.view.tab === 'plan' && (e.key === '+' || e.key === '=')) zoomAt(app.view.zoom * 1.25);
    else if (!m && app.view.tab === 'plan' && e.key === '-') zoomAt(app.view.zoom * 0.8);
    else if (!m && app.view.tab === 'plan' && e.key === '0') {
      app.view.zoom = 1;
      c.render();
      centerView();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && app.sels().length) {
      e.preventDefault();
      remove(app.sels());
    } else if (m && e.key.toLowerCase() === 'a' && app.view.tab === 'plan') {
      e.preventDefault();
      app.setSel(app.doc.boxes.map((b: PlacedBox) => b.id));
      c.render();
    } else if ((e.key === 'Enter' || e.key === ' ') && (e.target as Element).closest?.('.tile[data-fam]')) {
      e.preventDefault();
      arm((e.target as Element).closest<HTMLElement>('.tile')!.dataset['fam']!);
    }
  });

  /** A size the reader typed: runs the command if it is in range, else says the range. The field then shows what holds. */
  const size = (el: HTMLInputElement, label: string, [min, max]: readonly [number, number], use: (v: number) => void) => {
    const v = Math.round(Number(el.value) * 100) / 100;
    if (el.value !== '' && v >= min && v <= max) use(v);
    else c.toast(app.t.range(label, min, max, app.F));
    el.value = el.defaultValue;
  };

  const openFile = async (el: HTMLInputElement) => {
    const file = el.files?.[0];
    if (!file) return;
    const text = await file.text().catch(() => '');
    el.value = ''; // the same file can be picked again
    c.toast(app.openFile(text));
  };

  document.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === 'file') return void openFile(el);
    const k = el.dataset?.['k'];
    const T = app.t;
    if (!k) return;
    if (k === 'lang') {
      if (isLang(el.value)) app.setLang(el.value);
      return;
    }
    if (k === 'v3contents') {
      cam.contents = el.checked;
      c.render();
      return;
    }
    if (k === 'tray.tw' || k === 'tray.td') {
      // the same limits as dragging an edge (trayRules): room for 15 mm inside, and the outer size fits the bed
      const { T: wall, minInner, maxOuter } = trayRules(app.d);
      const r2 = (v: number) => Math.round(v * 100) / 100;
      const id = app.view.sel;
      if (k === 'tray.tw') size(el, T.trayW, [minInner, r2(maxOuter - 2 * wall)], (innerW) => run('tray.resize', { id, innerW }));
      else size(el, T.trayD, [r2(minInner + 2 * wall), maxOuter], (depth) => run('tray.resize', { id, depth }));
      return;
    }
    if (k === 'boxType') {
      // a refused change is drawn again, so the list shows the type the box still has
      if (app.view.sel !== null && !run('box.retype', { id: app.view.sel, type: el.value }).ok) c.render();
      return;
    }
    if (k.startsWith('dr.')) {
      const f = k.slice(3) as 'width' | 'depth' | 'height';
      // the height is optional: an empty field forgets it
      if (f === 'height' && el.value === '' && !el.validity.badInput) run('drawer.set', { height: null });
      else size(el, { width: T.dW, depth: T.dD, height: T.dH }[f], limits('drawer.set', f), (v) => run('drawer.set', { [f]: v }));
    }
  });

  document.addEventListener(
    'toggle',
    (e) => {
      const d = e.target as HTMLDetailsElement;
      const id = d.dataset?.['sec'] as keyof typeof app.view.open | undefined;
      if (d.classList?.contains('sec') && id) app.view.open[id] = d.open;
    },
    true,
  );

  let wheelAcc = 0;
  let wheelRaf = 0;
  let wheelPt: [number, number] = [0, 0];
  document.addEventListener(
    'wheel',
    (e) => {
      const t = e.target as Element;
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const fig = t.closest?.<HTMLElement>('[data-v3fig]');
      if (fig) {
        e.preventDefault();
        c.figs()?.zoomBy(app, fig.dataset['v3fig']!, Math.exp(-dy * 0.0015));
        return;
      }
      if (app.view.tab === '3d' && t.closest?.('#v3d')) {
        e.preventDefault();
        cam.zoom = Math.max(0.5, Math.min(5, cam.zoom * Math.exp(-dy * 0.0015)));
        c.scene()?.render();
        return;
      }
      const vw = t.closest?.('#view');
      if (!vw || app.view.tab !== 'plan') return;
      e.preventDefault();
      if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.shiftKey) {
        vw.scrollLeft += e.deltaX;
        return;
      }
      wheelAcc += dy;
      wheelPt = [e.clientX, e.clientY];
      if (!wheelRaf) {
        wheelRaf = requestAnimationFrame(() => {
          wheelRaf = 0;
          const f = Math.exp(-wheelAcc * (e.ctrlKey ? 0.01 : 0.0018));
          wheelAcc = 0;
          zoomAt(app.view.zoom * f, wheelPt[0], wheelPt[1]);
          if (lastP && (app.view.armed || drag)) showGhost(ghostFor(lastP, drag));
        });
      }
    },
    { passive: false },
  );

  // a finger that lifts leaves the page too, but what it was told should stay
  document.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') showGhost(null);
  });
}
