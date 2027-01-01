import { renderVariantSvg, type DerivedProject, type PlacedBox } from '@boxes/commands';
import { resolveFamily, turnSide, type Cell, type ResolvedFamily, type Side } from '@boxes/core';
import { BOX_VARIANTS, MIN_TRAY_INNER } from '@boxes/kinds';
import { Geometry } from '../app/geometry.ts';
import { issueText } from '../app/issues.ts';
import { PALETTE, type App } from '../app/state.ts';
import { esc, numberedIssues, planSvg, viewOf, type ViewBox } from './plan.ts';

/**
 * The page, region by region, as design v2 builds it (docs/prototype/src/pb2-app.js): header, stage (Plan, 3D,
 * Print list), the panel on the right and the «Про систему» popup. Strings in; the page is then made to match them
 * (morph.ts). No inline style attributes (the CSP's style-src is 'self'): sizes are set through the CSSOM.
 */
const GH =
  '<svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>';
const TRAYICON =
  '<svg viewBox="0 0 52 36" aria-hidden="true"><rect x="10" y="4" width="32" height="28" fill="#C9D6EE" fill-opacity=".45" stroke="#5F5E5A" stroke-width="1.4" stroke-dasharray="3 2.5"/><path d="M4 18h4M44 18h4M26 0v2M26 34v2" stroke="#2b241d" stroke-width="1.4"/><path d="M5 15l-2 3 2 3M47 15l2 3-2 3" fill="none" stroke="#2b241d" stroke-width="1.2"/></svg>';
export const REPO = 'https://github.com/olya-haydamaka/postcard-boxes';

const presets = new Map<string, ResolvedFamily>();
/** A palette type resolved once (its size and pictogram never change). */
export function preset(app: App, id: string): ResolvedFamily | undefined {
  if (!presets.has(id)) {
    const f = app.session.env.presets(app.d.ctx.profile).find((x) => x.id === id);
    if (!f) return undefined;
    presets.set(id, resolveFamily(app.session.env.registry, f, app.d.ctx));
  }
  return presets.get(id);
}

export const boxOf = (app: App, id: number | null): PlacedBox | undefined => app.doc.boxes.find((b) => b.id === id);
export const cellOf = (d: DerivedProject, id: number | null): Cell | undefined => d.layout.cells.find((c) => c.id === id);

function trayDims(app: App, w: number, d: number): string {
  return `${app.F.n(w, 1)} × ${app.F.n(d, 1)} ${app.lang === 'uk' ? 'мм' : 'mm'}`;
}

/** A box's type as the reader knows it: its type's name, or «Лоток 29 × 108,3 мм». */
export function boxTitle(app: App, b: PlacedBox | undefined): string {
  if (!b) return '';
  if (b.tray) return `${app.t.fam['tray']} ${trayDims(app, b.tray.innerW, b.tray.depth)}`;
  return app.F.fam(b.family ?? '');
}

/** The types a box can change to: the palette, and any other the project's boxes have. */
function types(app: App): string[] {
  return [...new Set<string>([...PALETTE, ...app.doc.boxes.flatMap((b) => (b.family ? [b.family] : []))])];
}

/* ---------- export state ---------- */

export function zipState(app: App): { off: boolean; tip: string } {
  const { d, t: T, F } = app;
  if (!d.layout.cells.length) return { off: true, tip: T.zipOffEmpty };
  const errors = d.issues.filter((i) => i.level === 'error').length;
  if (errors) return { off: true, tip: T.zipOffErr(errors, F) };
  return { off: !!app.view.exporting, tip: '' };
}

export interface PrintRow {
  readonly file: string;
  readonly rf: ResolvedFamily;
  /** Part sides with connectors (the file's variant). */
  readonly sides: readonly string[];
  qty: number;
  /** Grams each (whole grams, as listed), once the worker has measured it; and the exact volume (mm³). */
  massG?: number;
  volume?: number;
}

/** The print list by file (turned or not, one file), with masses as the worker measures them. */
export function printRows(app: App, geo: Geometry): { rows: PrintRow[]; files: number; massG: number | undefined } {
  const d = app.d;
  const rows = new Map<string, PrintRow>();
  for (const r of d.bom) {
    const row = rows.get(r.file);
    if (row) row.qty += r.qty;
    else {
      const rf = d.families.get(r.family);
      if (rf) rows.set(r.file, { file: r.file, rf, sides: r.sides, qty: r.qty });
    }
  }
  const density = d.ctx.profile.print.density;
  let massG: number | undefined = 0;
  for (const row of rows.values()) {
    const got = geo.peek(app.doc.profile, row.rf.family, row.sides);
    if (got) {
      row.volume = got.volume;
      row.massG = Math.round(got.volume * density);
    }
    else {
      geo.measure(app.doc.profile, row.rf.family, row.sides, () => app.changed());
      massG = undefined;
    }
    if (massG !== undefined && row.massG !== undefined) massG += row.qty * row.massG;
  }
  const list = [...rows.values()].sort((a, b) => (a.file < b.file ? -1 : 1));
  return { rows: list, files: list.length, massG };
}

/** «32 коробки · 6 файлів · 2,79 кг PETG», with … for the mass until the worker has measured every file. */
export function totalsText(app: App, files: number, massG: number | undefined): string {
  const { t: T, F } = app;
  const text = T.totals({ boxes: app.d.layout.cells.length, files, massG: massG ?? 0 }, F);
  return massG === undefined ? text.replace(F.kg(0), `…\u00a0${app.lang === 'uk' ? 'кг' : 'kg'}`) : text;
}

export function zipBtn(app: App, geo: Geometry, block = false): string {
  const { t: T, F } = app;
  const z = zipState(app);
  const ex = app.view.exporting;
  const label = ex?.what === 'zip' ? T.zipBusy(ex.k, ex.n, F) : T.zip(printRows(app, geo).files);
  return `<span class="tipw${block ? ' blockw' : ''}"${z.tip ? ` data-tip="${esc(z.tip)}"` : ''}><button class="pri${block ? ' full' : ''}" data-act="zip"${z.off ? ' disabled' : ''}>${esc(label)}</button></span>`;
}

/** The set as one file for the slicer (A18), beside the ZIP. */
function mfBtn(app: App): string {
  const { t: T, F } = app;
  const z = zipState(app);
  const ex = app.view.exporting;
  return `<button data-act="3mf"${z.off ? ' disabled' : ''} title="${esc(z.tip || T.mfTip)}">${esc(ex?.what === '3mf' ? T.zipBusy(ex.k, ex.n, F) : T.mf)}</button>`;
}

/* ---------- header ---------- */

export function header(app: App, geo: Geometry): string {
  const { t: T } = app;
  const u = app.stepName(app.session.nextUndo);
  const r = app.stepName(app.session.nextRedo);
  return (
    `<div class="titles"><h1>${esc(T.title)}</h1><span class="subtitle">${esc(T.subtitle)}</span></div>` +
    `<button class="sm about-btn" data-act="about">${esc(T.about.btn)}</button><span class="spec"></span>` +
    `<div class="hgroup"><button data-act="undo"${app.session.nextUndo.length ? '' : ' disabled'} title="${esc(T.undoTip(u))}">↶ ${esc(T.undo)}</button>` +
    `<button data-act="redo"${app.session.nextRedo.length ? '' : ' disabled'} title="${esc(T.redoTip(r))}">${esc(T.redo)} ↷</button></div>` +
    zipBtn(app, geo) +
    `<select data-k="lang" aria-label="Language"><option value="uk"${app.lang === 'uk' ? ' selected' : ''}>Українська</option><option value="en"${app.lang === 'en' ? ' selected' : ''}>English</option></select>` +
    `<a id="source" href="${REPO}" target="_blank" rel="noopener" title="${esc(T.source)}" aria-label="${esc(T.source)}">${GH}</a>`
  );
}

/* ---------- stage ---------- */

export interface StageSize {
  /** The #view box the plan fits into (px), and the stage itself. */
  readonly viewW: number;
  readonly viewH: number;
}

export function tabsBar(app: App): string {
  const { t: T, view: V, d } = app;
  const tab = (k: string, label: string) => `<button data-act="tab" data-v="${k}" class="${V.tab === k ? 'on' : ''}">${esc(label)}</button>`;
  let bar = `<div class="stbar"><div class="seg">${tab('plan', T.tabPlan)}${tab('3d', T.tab3d)}${tab('print', T.tabPrint)}</div><span class="sp"></span>`;
  if (V.tab === 'plan') {
    const L = T.legend;
    bar += `<div class="legend"><span><i class="rail"></i>${esc(L.rail)}</span><span><i class="slot"></i>${esc(L.slot)}</span><span><i class="jt"></i>${esc(L.joint)}</span><span><i class="lo"></i>${esc(L.loose)}</span><span><i class="pr"></i>${esc(L.problem)}</span></div>`;
    bar += `<button class="sm" data-act="clear"${d.layout.cells.length ? '' : ' disabled'}>${esc(T.clear)}</button>`;
  }
  return `${bar}</div>`;
}

/** The scale (px per mm) at which the plan fits #view; zoom 100 % always means "fit". */
export function planScale(app: App, v: ViewBox, size: StageSize): number {
  const W = v.x1 - v.x0;
  const H = v.y1 - v.y0;
  // #view's padding (40), the paper's padding (32 / 28) and the plan's own label margins (88 / 92 px), a few px spare
  const s = Math.min((size.viewW - 40 - 32 - 88 - 6) / W, (size.viewH - 40 - 28 - 92 - 6) / H, 3);
  return Math.max(0.05, s) * app.view.zoom;
}

export function planStage(app: App, size: StageSize): { html: string; v: ViewBox; s: number } {
  const v = viewOf(app.doc, app.d);
  const s = planScale(app, v, size);
  const T = app.t;
  const zoom = `<div id="zoom"><button data-act="zoom" data-v="-" aria-label="−" title="−">−</button><output>${Math.round(app.view.zoom * 100)} %</output><button data-act="zoom" data-v="+" aria-label="+" title="+">+</button><button data-act="zoom" data-v="0" title="${esc(T.fitTip)}">${esc(T.fit)}</button></div>`;
  const html = `<div id="viewport"><div id="view"><div class="paper planp" data-screen-label="Plan">${planSvg(app, { v, s })}</div></div>${zoom}</div><div class="selbar">${selInfo(app)}</div>`;
  return { html, v, s };
}

export function selInfo(app: App): string {
  const { t: T, F, view: V, d, doc } = app;
  if (V.armed) {
    const title = V.armed === 'tray' ? T.trayTitle : F.fam(V.armed);
    return `<span class="armedtag">${esc(T.armed(title))}</span><span>${esc(T.armedHint)}</span><span class="sp"></span><button class="sm" data-act="disarm">${esc(T.stop)}</button>`;
  }
  const ss = app.sels();
  if (ss.length > 1) {
    return `<b>${esc(T.selN(ss.length, F))}</b><span>${esc(T.multiShort)}</span><span class="sp"></span><button class="sm" data-act="remove">${esc(T.removeAll)}</button><button class="sm" data-act="desel" aria-label="×">×</button>`;
  }
  const c = cellOf(d, V.sel);
  if (!c) return `<span>${esc(d.layout.cells.length ? T.hintIdle : doc.space === 'drawer' ? T.hintEmptyDrawer : T.hintEmptyFree)}</span>`;
  return `<b>${esc(T.selBox(c.index + 1))}</b><span>${esc(boxTitle(app, boxOf(app, c.id ?? null)))}</span><span>${esc(T.selMore)}</span><span class="sp"></span><button class="sm" data-act="remove">${esc(T.remove)}</button><button class="sm" data-act="desel" aria-label="×">×</button>`;
}

/* ---------- print list ---------- */

export function printList(app: App, geo: Geometry): string {
  const { t: T, F, d } = app;
  const open = `<button data-act="open-proj">${esc(T.openProj)}</button>`;
  if (!d.layout.cells.length) return `<div class="plist"><div class="paper"><p class="muted pempty">${esc(T.empty)}</p><div class="pfoot"><span class="sp"></span>${open}</div></div></div>`;
  const { rows, files, massG } = printRows(app, geo);
  const errors = d.issues.some((i) => i.level === 'error');
  const body = rows
    .map(
      (r) =>
        `<tr data-file="${esc(r.file)}"${r.volume === undefined ? '' : ` data-volume="${r.volume.toFixed(2)}"`}><td><div class="pv">${renderVariantSvg(r.rf, r.sides, d.ctx, { interior: true })}</div></td><td class="fname mono">${esc(r.file)}</td><td class="num">${r.qty}</td>` +
        `<td class="num">${r.massG === undefined ? '…' : F.n(r.massG, 0)}</td><td class="num">${r.massG === undefined ? '…' : F.n(r.qty * r.massG, 0)}</td>` +
        `<td><button class="sm" data-act="stl" data-file="${esc(r.file)}"${errors ? ' disabled' : ''}>${esc(T.stl)}</button></td></tr>`,
    )
    .join('');
  return (
    `<div class="plist" data-screen-label="Print list"><div class="paper"><table class="bom"><thead><tr><th></th><th>${esc(T.thFile)}</th><th class="num">${esc(T.thQty)}</th><th class="num">${esc(T.thEach)}</th><th class="num">${esc(T.thTotal)}</th><th></th></tr></thead>` +
    `<tbody>${body}</tbody><tfoot><tr><td></td><td>${esc(totalsText(app, files, massG))}</td><td class="num">${d.layout.cells.length}</td><td></td><td class="num">${massG === undefined ? '…' : F.n(massG, 0)}</td><td></td></tr></tfoot></table>` +
    `<div class="pfoot"><span class="sp"></span>${zipBtn(app, geo)}${mfBtn(app)}<button data-act="share">${esc(T.share)}</button><button data-act="save-proj">${esc(T.saveProj)}</button>${open}</div></div>` +
    `<div class="cols2"><div class="blk"><h4>${esc(T.printSettings)}</h4><ul>${T.settingsLines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>` +
    `<div class="blk"><h4>${esc(T.assembly)}</h4><ul>${T.assemblyLines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div></div></div>`
  );
}

/* ---------- panel ---------- */

const info = (tip: string) => `<span class="info" tabindex="0" data-tip="${esc(tip)}">i</span>`;

function sec(app: App, id: 'space' | 'boxes' | 'check' | 'print' | 'sel', title: string, body: string, extra = ''): string {
  return `<details class="sec" data-sec="${id}"${app.view.open[id] !== false ? ' open' : ''}><summary><h3>${esc(title)}${extra}</h3></summary><div class="body">${body}</div></details>`;
}

function numRow(app: App, label: string, k: string, val: number | undefined, opt?: string): string {
  return `<div class="row"><label for="i-${k}">${esc(label)}${opt ? ` <span class="opt">(${esc(opt)})</span>` : ''}</label><input id="i-${k}" type="number" data-k="${k}" value="${val ?? ''}" step="0.5" min="0"><span class="unit">${app.lang === 'uk' ? 'мм' : 'mm'}</span></div>`;
}

/** One lock layout a box can take, as world sides (D52), with the variant that gives it. */
export interface LockOption {
  readonly sides: readonly Side[];
  readonly stem: string;
  readonly off: boolean;
}

const sideKey = (s: readonly string[]) => ['N', 'E', 'S', 'W'].filter((x) => s.includes(x)).join('');

/** Every lock layout that covers the box's neighbours, turned where that fits; walls too short are marked off. */
export function lockOptions(c: Cell): LockOption[] {
  const lockable = new Set(c.rf.shape.faces.filter((f) => f.lockable).map((f) => f.id));
  const seen = new Set<string>();
  const out: LockOption[] = [];
  for (const v of BOX_VARIANTS) {
    for (const turn of [0, 180] as const) {
      const world = v.sides.map((s) => turnSide(s, turn)) as Side[];
      if (!c.needs.every((n) => world.includes(n as Side))) continue;
      const key = sideKey(world);
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ sides: world, stem: v.stem, off: world.some((s) => !lockable.has(s)) });
      }
      break;
    }
  }
  return out;
}

function sidesTxt(app: App, sides: readonly string[]): string {
  const { t: T, F } = app;
  // A6: the world sides, as the box will stand (the prototype named the unturned layout's)
  return sides.length === 4 ? T.lockAll : sides.length ? F.sides(['N', 'E', 'S', 'W'].filter((s) => sides.includes(s))) : T.lockNone;
}

function inspector(app: App): string {
  const { t: T, F, d } = app;
  const ss = app.sels();
  if (ss.length > 1) {
    const by = new Map<string, number>();
    for (const id of ss) {
      const k = boxTitle(app, boxOf(app, id));
      by.set(k, (by.get(k) ?? 0) + 1);
    }
    const kv = [...by].map(([k, n]) => `<dt>${esc(k)}</dt><dd>× ${n}</dd>`).join('');
    return sec(
      app,
      'sel',
      T.selN(ss.length, F),
      `<dl class="kv">${kv}</dl><div class="field"><span class="lklabel">${esc(T.lockLabel)}</span><div class="btns"><button data-act="lockall" data-v="">${esc(T.lockAuto)}</button><button data-act="lockall" data-v="NESW">${esc(T.lockAll)}</button></div></div><p class="muted p">${esc(T.multiHint)}</p><div class="btns"><button data-act="remove">${esc(T.removeAll)}</button><button data-act="desel">${esc(T.done)}</button></div>`,
    );
  }
  const c = cellOf(d, app.view.sel);
  const b = boxOf(app, app.view.sel);
  if (!c || !b) return '';
  const unit = app.lang === 'uk' ? 'мм' : 'mm';
  const T2 = d.ctx.d.T;
  const typeField = b.tray
    ? `<div class="row"><label for="i-tw">${esc(T.trayW)}</label><input id="i-tw" type="number" data-k="tray.tw" value="${b.tray.innerW}" step="0.01" min="${MIN_TRAY_INNER}"><span class="unit">${unit}</span></div>` +
      `<div class="row"><label for="i-td">${esc(T.trayD)}</label><input id="i-td" type="number" data-k="tray.td" value="${b.tray.depth}" step="0.5" min="${+(MIN_TRAY_INNER + 2 * T2).toFixed(2)}"><span class="unit">${unit}</span></div><p class="muted p">${esc(T.resizeHint)}</p>`
    : `<select class="full" data-k="boxType" aria-label="${esc(T.typeLabel)}">${types(app).map((id) => `<option value="${esc(id)}"${id === b.family ? ' selected' : ''}>${esc(F.fam(id))}</option>`).join('')}</select>`;
  const current = b.lock ? sideKey(b.lock) : null;
  const card = (value: string, sides: readonly string[], cap: string, on: boolean, off: boolean) =>
    `<button class="lkc${on ? ' on' : ''}${off ? ' off' : ''}" data-act="lock" data-v="${value}" aria-pressed="${on}"${off ? ` disabled title="${esc(T.lockTooShort)}"` : ''}><span class="pv">${renderVariantSvg(c.rf, sides, d.ctx, { interior: true })}</span><span class="cap">${cap}</span></button>`;
  const autoKey = sideKey(c.needs);
  const opts = lockOptions(c)
    .filter((o) => sideKey(o.sides) !== autoKey)
    .sort((p, q) => Number(p.off) - Number(q.off));
  const grid =
    card('', c.needs, `<b>${esc(T.lockAuto)}</b> ${esc(sidesTxt(app, c.needs))}`, current === null, false) +
    opts.map((o) => card(sideKey(o.sides), o.sides, esc(sidesTxt(app, o.sides) + (o.off ? ` · ${T.lockTooShortShort}` : '')), current === sideKey(o.sides), o.off)).join('');
  return sec(
    app,
    'sel',
    T.selBox(c.index + 1),
    `<div class="field"><span class="lklabel">${esc(b.tray ? T.sizeLabel : T.typeLabel)}</span>${typeField}</div><div class="field"><span class="lklabel">${esc(T.lockLabel)}</span><div class="lkgrid">${grid}</div><p class="muted p">${esc(T.lockNote)}</p></div><div class="btns"><button data-act="remove">${esc(T.remove)}</button><button data-act="desel">${esc(T.done)}</button></div>`,
  );
}

function tile(app: App, id: string, title: string, size: string, count: number, tip?: string): string {
  const armed = app.view.armed === id;
  const rf = id === 'tray' ? undefined : preset(app, id);
  const pv = rf ? renderVariantSvg(rf, [], app.d.ctx, { interior: true }) : TRAYICON;
  return `<div class="tile${armed ? ' armed' : ''}${id === 'tray' ? ' anysize' : ''}" data-fam="${id}" role="button" tabindex="0" aria-pressed="${armed}"><div class="pv">${pv}</div><div class="t"><b>${esc(title)}</b><span class="sz">${esc(size)}</span></div>${tip ? info(tip) : ''}<span class="cnt">${count ? `× ${count}` : ''}</span></div>`;
}

export function panel(app: App, geo: Geometry): string {
  const { t: T, F, d, doc, view: V } = app;
  let h = inspector(app);
  let sp = `<div class="seg"><button data-act="mode" data-v="drawer" class="${doc.space === 'drawer' ? 'on' : ''}">${esc(T.modeDrawer)}</button><button data-act="mode" data-v="free" class="${doc.space === 'free' ? 'on' : ''}">${esc(T.modeFree)}</button></div>`;
  if (doc.space === 'drawer') {
    sp += numRow(app, T.dW, 'dr.width', doc.drawer.width) + numRow(app, T.dD, 'dr.depth', doc.drawer.depth) + numRow(app, T.dH, 'dr.height', doc.drawer.height, T.optional);
    sp += `<div class="row"><span class="lb">${esc(T.fillEnv)}</span><div class="stepper"><button data-act="env" data-v="-"${V.env <= 0 ? ' disabled' : ''} aria-label="−">−</button><output>${V.env}</output><button data-act="env" data-v="+"${V.env >= 3 ? ' disabled' : ''} aria-label="+">+</button></div></div><button class="full" data-act="fill">${esc(T.fill)}</button><p class="muted p">${esc(T.fillNote)}</p>`;
  } else sp += `<p class="muted p">${esc(T.freeNote)}</p>`;
  h += sec(app, 'space', T.secSpace, sp);
  const count = (id: string) => doc.boxes.filter((b) => (id === 'tray' ? !!b.tray : b.family === id)).length;
  const dims = (rf: ResolvedFamily) => rf.shape.size.map((v) => F.n(v)).join(' × ');
  let bx = '<div class="tiles">';
  for (const id of PALETTE) {
    const rf = preset(app, id);
    if (rf) bx += tile(app, id, F.fam(id), dims(rf), count(id));
  }
  bx += `${tile(app, 'tray', T.trayTitle, T.traySize, count('tray'), T.trayTip)}</div><p class="muted p">${esc(T.boxesHint)}</p>`;
  h += sec(app, 'boxes', T.secBoxes, bx);
  const errors = d.issues.filter((i) => i.level === 'error').length;
  let c = '';
  if (d.layout.cells.length) {
    const joints = d.layout.contacts.filter((x) => x.kind === 'joint').length;
    const loose = d.layout.contacts.filter((x) => x.kind === 'loose').length;
    c += `<div class="badge">${esc(T.badge2({ boxes: d.layout.cells.length, joints, loose }, F))}</div>`;
    if (!d.issues.length) c += `<span class="st ok">${esc(T.noProblems)}</span>`;
    else {
      c += `<ul class="issues">${numberedIssues(d)
        .map(({ it, n }) => `<li class="${V.selIssue === n ? 'on' : ''}" data-act="issue" data-n="${n}"><span class="mk">${n}</span><span class="lvl"><span class="st ${it.level === 'error' ? 'bad' : 'warn'}">${esc(issueText(it, d, T, F))}</span></span></li>`)
        .join('')}</ul>`;
      if (errors) c += `<p class="muted p">${esc(T.errNote)}</p>`;
    }
  } else c += `<p class="muted p">${esc(T.empty)}</p>`;
  h += sec(app, 'check', T.secCheck, c, errors ? ` <span class="cnt">· ${errors}</span>` : '');
  const pr = printRows(app, geo);
  let p = '';
  if (d.layout.cells.length) {
    p += `<div class="big">${pr.massG === undefined ? '…' : esc(F.kg(pr.massG))}</div><span class="muted">${esc(totalsText(app, pr.files, pr.massG))}</span>`;
  }
  p += `${zipBtn(app, geo, true)}<div class="btns">${mfBtn(app)}<button data-act="tab" data-v="print"${d.layout.cells.length ? '' : ' disabled'}>${esc(T.openList)}</button></div>`;
  h += sec(app, 'print', T.secPrint, p);
  return h;
}

export { Geometry };
