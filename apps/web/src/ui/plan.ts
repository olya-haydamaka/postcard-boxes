import { planOrigin, renderCellShapes, type DerivedProject, type Project } from '@boxes/commands';
import type { Cell, Contact } from '@boxes/core';
import type { App } from '../app/state.ts';

/**
 * The plan: the drawer (or free space) seen from above, north (the front) up, to scale, every box drawn as it will
 * be printed. Ported from design v2 (docs/prototype/src/pb2-app.js planSVG), drawn from the engine's layout.
 */
export interface ViewBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const f2 = (n: number): number => +(+n).toFixed(2);
const INK = '#2b241d';
const ns = 'vector-effect="non-scaling-stroke"';

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** A rounded rectangle as a path (SVG y already flipped by the caller). */
export function rr(x: number, y: number, w: number, h: number, r: number): string {
  r = Math.min(r, w / 2, h / 2);
  return `M${f2(x + r)} ${f2(y)}H${f2(x + w - r)}A${r} ${r} 0 0 1 ${f2(x + w)} ${f2(y + r)}V${f2(y + h - r)}A${r} ${r} 0 0 1 ${f2(x + w - r)} ${f2(y + h)}H${f2(x + r)}A${r} ${r} 0 0 1 ${f2(x)} ${f2(y + h - r)}V${f2(y + r)}A${r} ${r} 0 0 1 ${f2(x + r)} ${f2(y)}Z`;
}

export const sizeOf = (c: Cell): readonly [number, number] => [c.rf.shape.size[0], c.rf.shape.size[1]];

/** The bounds of every footprint (walls plus unused locks), or null for an empty plan. */
export function bounds(d: DerivedProject): ViewBox | null {
  const f = d.footprints;
  if (!f.length) return null;
  return {
    x0: Math.min(...f.map((r) => r.x)),
    y0: Math.min(...f.map((r) => r.y)),
    x1: Math.max(...f.map((r) => r.x + r.w)),
    y1: Math.max(...f.map((r) => r.y + r.d)),
  };
}

/** What the plan shows: the drawer and anything sticking out of it, or the set with room around it. */
export function viewOf(doc: Project, d: DerivedProject): ViewBox {
  const b = bounds(d);
  if (doc.space === 'drawer') {
    const dr = doc.drawer;
    const v = { x0: 0, y0: 0, x1: dr.width, y1: dr.depth };
    if (b) Object.assign(v, { x0: Math.min(0, b.x0), y0: Math.min(0, b.y0), x1: Math.max(v.x1, b.x1), y1: Math.max(v.y1, b.y1) });
    return v;
  }
  const M = 200;
  const v = b ? { x0: b.x0 - M, y0: b.y0 - M, x1: b.x1 + M, y1: b.y1 + M } : { x0: -60, y0: -40, x1: 640, y1: 420 };
  const gw = 700 - (v.x1 - v.x0);
  const gh = 460 - (v.y1 - v.y0);
  if (gw > 0) [v.x0, v.x1] = [v.x0 - gw / 2, v.x1 + gw / 2];
  if (gh > 0) [v.y0, v.y1] = [v.y0 - gh / 2, v.y1 + gh / 2];
  return v;
}

/** The line drawn between two boxes that touch: across the gap, along the stretch they share. */
export function contactLine(c: Contact, cells: readonly Cell[], G: number): { x1: number; y1: number; x2: number; y2: number } | null {
  const a = cells[c.a];
  const b = cells[c.b];
  if (!a || !b) return null;
  const [aw, ad] = sizeOf(a);
  const [bw, bd] = sizeOf(b);
  if (c.faceA === 'E' || c.faceA === 'W') {
    const x = c.faceA === 'E' ? a.x + aw + G / 2 : a.x - G / 2;
    const y0 = Math.max(a.y, b.y) + 6;
    const y1 = Math.min(a.y + ad, b.y + bd) - 6;
    return { x1: x, y1: y0, x2: x, y2: y1 };
  }
  const y = c.faceA === 'N' ? a.y + ad + G / 2 : a.y - G / 2;
  const x0 = Math.max(a.x, b.x) + 6;
  const x1 = Math.min(a.x + aw, b.x + bw) - 6;
  return { x1: x0, y1: y, x2: x1, y2: y };
}

/** The outline of a box and its contacts: solid lines for joints, dashed for loose contacts (the legend). */
export function hoverJoints(d: DerivedProject, index: number, Ys: (y: number) => number): string {
  const c = d.layout.cells[index];
  if (!c) return '';
  const [w, dd] = sizeOf(c);
  let out = `<path d="${rr(c.x, Ys(c.y + dd), w, dd, 3)}" fill="none" stroke="${INK}" stroke-width="1" ${ns}/>`;
  for (const ct of d.layout.contacts) {
    if (ct.a !== index && ct.b !== index) continue;
    const l = contactLine(ct, d.layout.cells, d.ctx.d.G);
    if (!l) continue;
    const joint = ct.kind === 'joint';
    const col = ct.kind === 'misaligned' ? '#8a7862' : INK;
    out += `<line x1="${f2(l.x1)}" y1="${f2(Ys(l.y1))}" x2="${f2(l.x2)}" y2="${f2(Ys(l.y2))}" stroke="${col}" stroke-width="${joint ? 3 : 1.5}"${joint ? '' : ' stroke-dasharray="4 3"'} ${ns}/>`;
  }
  return out;
}

/** One cell as a group the pointer can grab: the engine's drawing plus a hit area. */
export function cellSvg(d: DerivedProject, c: Cell, Ys: (y: number) => number, extra = ''): string {
  const [w, dd] = sizeOf(c);
  const body = renderCellShapes(c, d.ctx, ([x, y]) => [x, Ys(y)]);
  return `<g class="cell${extra}" data-id="${c.id}" data-index="${c.index}" data-family="${esc(c.rf.family.id)}" data-variant="${esc(c.variant.stem)}" data-turn="${c.variant.turn}">${body}<rect class="hit" x="${f2(c.x)}" y="${f2(Ys(c.y + dd))}" width="${f2(w)}" height="${f2(dd)}" fill="transparent"/></g>`;
}

/** Issues numbered as the Check list numbers them; the plan marks each on its first box. */
export function numberedIssues(d: DerivedProject) {
  return d.issues.map((it, i) => ({ it, n: i + 1 }));
}

export interface PlanOpts {
  /** px per mm. */
  readonly s: number;
  readonly v: ViewBox;
}

export function planSvg(app: App, o: PlanOpts): string {
  const { doc, d, t: T, F, view: V } = app;
  const { v, s } = o;
  const px = (n: number) => n / s;
  const [ml, mr, mt, mb] = [px(48), px(40), px(42), px(50)];
  const W = v.x1 - v.x0;
  const H = v.y1 - v.y0;
  const Ys = (y: number) => v.y1 - y;
  const P = d.pitch;
  const G = d.ctx.d.G;
  const dr = doc.space === 'drawer' ? doc.drawer : null;
  const cells = d.layout.cells;
  let o2 = `<svg id="plan" class="plan${V.armed ? ' armed' : ''}" data-y1="${f2(v.y1)}" overflow="visible" xmlns="http://www.w3.org/2000/svg" viewBox="${f2(v.x0 - ml)} ${f2(-mt)} ${f2(W + ml + mr)} ${f2(H + mt + mb)}" width="${Math.round((W + ml + mr) * s)}" height="${Math.round((H + mt + mb) * s)}" font-family="JetBrains Mono, monospace">`;
  o2 += `<defs><pattern id="blk" patternUnits="userSpaceOnUse" width="${f2(px(7))}" height="${f2(px(7))}" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${f2(px(7))}" stroke="${INK}" stroke-width="2" ${ns}/></pattern></defs>`;
  const [gx0, gx1, gy0, gy1] = dr ? [0, dr.width, 0, dr.depth] : [v.x0, v.x1, v.y0, v.y1];
  o2 += `<rect class="ground" x="${f2(gx0)}" y="${f2(Ys(gy1))}" width="${f2(gx1 - gx0)}" height="${f2(gy1 - gy0)}" fill="#f7f3ec"/>`;
  const oy = planOrigin(doc, d)[1];
  for (let r = Math.ceil((gy0 + 0.01 - oy) / P); oy + r * P < gy1 - 0.01; r++) {
    const y = Ys(oy + r * P - G / 2);
    o2 += `<line x1="${f2(gx0)}" x2="${f2(gx1)}" y1="${f2(y)}" y2="${f2(y)}" stroke="#e2d9cb" stroke-width="1" stroke-dasharray="2 3" ${ns}/>`;
  }
  if (!dr) {
    const PX = 113.52 + G;
    for (let k = Math.ceil(v.x0 / PX); k * PX < v.x1; k++) {
      o2 += `<line y1="0" y2="${f2(H)}" x1="${f2(k * PX - G / 2)}" x2="${f2(k * PX - G / 2)}" stroke="#ece5d9" stroke-width="1" stroke-dasharray="2 3" ${ns}/>`;
    }
  }
  if (!cells.length) {
    const lines = dr ? T.emptyPlan : T.emptyPlanFree;
    const cx = dr ? dr.width / 2 : (v.x0 + v.x1) / 2;
    const cy = dr ? Ys(dr.depth / 2) : H / 2;
    o2 += `<text x="${f2(cx)}" y="${f2(cy - (lines.length - 1) * px(9))}" font-size="${f2(px(13))}" fill="#8a7862" text-anchor="middle">${lines.map((l, i) => `<tspan x="${f2(cx)}" dy="${i ? f2(px(18)) : 0}">${esc(l)}</tspan>`).join('')}</text>`;
  }
  const issues = numberedIssues(d);
  const problem = new Set<number>();
  const marks: { cell: number; n: number; slot: number }[] = [];
  const slots = new Map<number, number>();
  for (const { it, n } of issues) {
    if (it.level === 'error') for (const c of it.cells ?? []) problem.add(c);
    const c0 = it.cells?.[0];
    if (c0 !== undefined) {
      const k = slots.get(c0) ?? 0;
      slots.set(c0, k + 1);
      marks.push({ cell: c0, n, slot: k });
    }
  }
  // the chosen problem's boxes stand out; once it is solved, nothing is dimmed
  const chosen = issues.find((x) => x.n === V.selIssue);
  const dim = chosen ? new Set(chosen.it.cells ?? []) : null;
  for (const c of cells) o2 += cellSvg(d, c, Ys, (V.sels.includes(c.id!) ? ' sel' : '') + (dim && !dim.has(c.index) ? ' dim' : ''));
  for (const c of cells) {
    const [w, dd] = sizeOf(c);
    const Yc = Ys(c.y + dd);
    if (problem.has(c.index)) {
      o2 += `<path class="problem" d="${rr(c.x, Yc, w, dd, 3)}" fill="none" stroke="${INK}" stroke-width="1.5" stroke-dasharray="4 3" ${ns} pointer-events="none"/>`;
    }
    const box = doc.boxes.find((b) => b.id === c.id);
    if (V.sels.length === 1 && V.sels[0] === c.id && box?.tray && !V.armed) {
      const hs = px(11), hh = px(5);
      o2 += `<rect class="rzframe" x="${f2(c.x)}" y="${f2(Yc)}" width="${f2(w)}" height="${f2(dd)}" fill="none" stroke="${INK}" stroke-width="1.2" stroke-dasharray="4 3" ${ns} pointer-events="none"/>`;
      const handles: [string, number, number, number, number][] = [
        ['E', c.x + w, Yc + dd / 2, hh, hs],
        ['W', c.x, Yc + dd / 2, hh, hs],
        ['N', c.x + w / 2, Yc, hs, hh],
        ['S', c.x + w / 2, Yc + dd, hs, hh],
      ];
      for (const [sd, cx, cy, hw, ht] of handles) {
        o2 += `<rect class="rh" data-side="${sd}" data-id="${c.id}" x="${f2(cx - hw / 2 - px(4))}" y="${f2(cy - ht / 2 - px(4))}" width="${f2(hw + px(8))}" height="${f2(ht + px(8))}" fill="transparent"/>`;
        o2 += `<rect class="rhv" x="${f2(cx - hw / 2)}" y="${f2(cy - ht / 2)}" width="${f2(hw)}" height="${f2(ht)}" fill="#fff" stroke="${INK}" stroke-width="1.5" ${ns} pointer-events="none"/>`;
      }
    }
    if (V.sels.includes(c.id!)) {
      const k = d.ctx.d.T + 1.2;
      o2 += `<path class="selmark" d="${rr(c.x + k, Yc + k, w - 2 * k, dd - 2 * k, 1.5)}" fill="${INK}" fill-opacity=".14" stroke="${INK}" stroke-width="2" ${ns} pointer-events="none"/>`;
    }
  }
  for (const m of marks) {
    const c = cells[m.cell];
    if (!c) continue;
    const sz = px(15);
    const mx = c.x + px(4) + m.slot * (sz + px(3));
    const my = Ys(c.y + sizeOf(c)[1]) + px(4);
    o2 += `<g class="marker" pointer-events="none"><rect x="${f2(mx)}" y="${f2(my)}" width="${f2(sz)}" height="${f2(sz)}" fill="${INK}"/><text x="${f2(mx + sz / 2)}" y="${f2(my + sz * 0.7)}" font-size="${f2(px(10))}" text-anchor="middle" fill="#fff">${m.n}</text></g>`;
  }
  const fsS = px(10);
  if (dr) {
    o2 += `<rect x="0" y="${f2(Ys(dr.depth))}" width="${dr.width}" height="${dr.depth}" fill="none" stroke="#5b4e3e" stroke-width="1.5" ${ns} pointer-events="none"/>`;
    o2 += `<text x="0" y="${f2(Ys(dr.depth) - px(24))}" font-size="${f2(fsS)}" fill="#8a7862" letter-spacing=".06em">${esc(T.drawerLabel(dr, F))}</text>`;
  } else {
    const b = bounds(d);
    if (b) o2 += `<text x="${f2((b.x0 + b.x1) / 2)}" y="${f2(Ys(b.y0) + px(30))}" font-size="${f2(fsS)}" fill="#5b4e3e" text-anchor="middle">${esc(T.freeDims(b.x1 - b.x0, b.y1 - b.y0, F))}</text>`;
  }
  const fx = dr ? dr.width / 2 : (v.x0 + v.x1) / 2;
  const top = dr ? Ys(dr.depth) : 0;
  o2 += `<text x="${f2(fx)}" y="${f2(top - px(8))}" font-size="${f2(fsS)}" fill="#5b4e3e" text-anchor="middle" letter-spacing=".08em">▲ ${esc(T.front)}</text>`;
  o2 += `<text x="${f2(fx)}" y="${f2((dr ? Ys(0) : H) + px(17))}" font-size="${f2(fsS)}" fill="#8a7862" text-anchor="middle" letter-spacing=".08em">${esc(T.back)}</text>`;
  const sb = W > 300 ? 100 : 50;
  const sx = v.x1 - sb;
  const sy = H + px(34);
  o2 += `<rect x="${f2(sx)}" y="${f2(sy)}" width="${sb / 2}" height="${f2(px(4))}" fill="#5b4e3e"/><rect x="${f2(sx + sb / 2)}" y="${f2(sy)}" width="${sb / 2}" height="${f2(px(4))}" fill="#fff" stroke="#5b4e3e" stroke-width="1" ${ns}/><text x="${f2(sx - px(6))}" y="${f2(sy + px(4))}" font-size="${f2(fsS)}" fill="#8a7862" text-anchor="end">${esc(F.mm(sb))}</text>`;
  return `${o2}<g id="ghost" pointer-events="none"></g><g id="hov" pointer-events="none"></g></svg>`;
}

