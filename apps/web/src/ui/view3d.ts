import { familyFill } from '@boxes/commands';
import type { Cell } from '@boxes/core';
import type { App } from '../app/state.ts';
import { esc } from './plan.ts';

/**
 * The 3D tab: the drawer seen at an angle, every box the engine's real mesh (design v2 drew a stand-in in SVG; its
 * camera presets, colours and states are kept, docs/spec.md "3D tab"). This module is the tab's markup, verdict and
 * elevation; the three.js scene is in scene3d.ts, loaded the first time the tab opens.
 */
export const PRE = { front: [0, 22], iso: [-28, 32], top: [0, 88] } as const;
export type Preset = keyof typeof PRE;

/** The camera and the 3D tab's toggles: the reader's, not the project's. */
export const cam = { az: PRE.iso[0] as number, el: PRE.iso[1] as number, zoom: 1, elev: 'front' as 'front' | 'side', contents: true };

export const WALL = '#B4B2A9';
export const WALL_S = '#5F5E5A';
export const INK = '#2b241d';
export const PAPER = '#fffaf2';

/** What stands in a box: postcards reach 149.2 mm (floor + 148); an envelope's height is unknown, so it shows nothing. */
export function standOf(c: Cell, floor: number): number | undefined {
  const h = c.rf.family.payload?.h;
  return h === undefined ? undefined : +(floor + h).toFixed(1);
}

/** The verdict under the 3D view (pb2-3d.js verdict). */
export function verdict(app: App): string {
  const { d, doc, t: T, F } = app;
  const cells = d.layout.cells;
  if (!cells.length) return '';
  const H = doc.space === 'drawer' ? doc.drawer.height : undefined;
  const floor = d.ctx.profile.print.floor;
  const hb = Math.max(...cells.map((c) => c.rf.shape.size[2]));
  const stand = Math.max(0, ...cells.map((c) => standOf(c, floor) ?? 0));
  if (!H) return `<span class="st">${esc(T.v3NoH)}</span>`;
  if (hb > H) return `<span class="st bad">${esc(T.v3BoxOver(F.mm(hb - H, 1)))}</span>`;
  if (stand > H) return `<span class="st warn">${esc(T.v3Over(F.mm(stand - H, 1)))}</span>`;
  return `<span class="st ok">${esc(T.v3Ok(F.mm(H - Math.max(hb, stand), 1)))}</span>`;
}

/** The front or side elevation with its height tags (pb2-3d.js elevation). */
export function elevation(app: App, width: number, height: number): string {
  const { d, doc, t: T, F } = app;
  const side = cam.elev === 'side';
  const dr = doc.space === 'drawer' ? doc.drawer : null;
  const H = dr?.height ?? null;
  const floor = d.ctx.profile.print.floor;
  const bs = d.layout.cells.map((c) => ({ x: c.x, y: c.y, w: c.rf.shape.size[0], d: c.rf.shape.size[1], h: c.rf.shape.size[2], stand: standOf(c, floor), color: familyFill(c.rf.family.id) }));
  if (!bs.length) return '';
  const f2 = (n: number) => +n.toFixed(2);
  const span = side ? (dr ? dr.depth : Math.max(...bs.map((b) => b.y + b.d))) : dr ? dr.width : Math.max(...bs.map((b) => b.x + b.w));
  const s0 = side ? (dr ? 0 : Math.min(...bs.map((b) => b.y))) : dr ? 0 : Math.min(...bs.map((b) => b.x));
  const top = Math.max(H ?? 0, ...bs.map((b) => Math.max(b.h, b.stand ?? 0))) + 12;
  const W = span - s0;
  const mr = 150, mt = 14, mb = 26;
  const s = Math.min((width - 56 - mr) / W, (height - mt - mb) / top);
  const ml = Math.max(56, (width - W * s - mr + 56) / 2);
  const X = side ? (v: number) => ml + (v - s0) * s : (v: number) => ml + (s0 + W - v) * s;
  const Z = (z: number) => mt + (top - z) * s;
  const XL = ml, XR = ml + W * s;
  let g = `<line x1="${f2(XL - 8)}" x2="${f2(XR + 8)}" y1="${f2(Z(0))}" y2="${f2(Z(0))}" stroke="#5b4e3e" stroke-width="1.5"/>`;
  if (dr) {
    const wallTop = Z(Math.min(H ?? 60, 60));
    g += `<line x1="${f2(X(0))}" x2="${f2(X(0))}" y1="${f2(Z(0))}" y2="${f2(wallTop)}" stroke="#5b4e3e" stroke-width="1.5"/><line x1="${f2(X(span))}" x2="${f2(X(span))}" y1="${f2(Z(0))}" y2="${f2(wallTop)}" stroke="#5b4e3e" stroke-width="1.5"/>`;
  }
  // farthest first, so the nearest outline sits on top (front view: nearest = largest y; from the east: largest x)
  for (const b of [...bs].sort((a, c) => (side ? a.x - c.x : a.y - c.y))) {
    const a0 = side ? b.y : b.x;
    const len = side ? b.d : b.w;
    const L0 = side ? X(a0) : X(a0 + len);
    g += `<rect x="${f2(L0)}" y="${f2(Z(b.h))}" width="${f2(len * s)}" height="${f2(b.h * s)}" fill="${WALL}" stroke="${WALL_S}" stroke-width="1"/>`;
    g += `<rect x="${f2(L0 + 1.26 * s)}" y="${f2(Z(b.h) - 0.6)}" width="${f2((len - 2.52) * s)}" height="2" fill="${b.color}"/>`;
    if (b.stand && cam.contents) {
      const over = H !== null && b.stand > H;
      const z1 = over ? H : b.stand;
      const inset = side ? len * 0.18 : 3.8;
      const Li = side ? X(a0 + inset) : X(a0 + len - inset);
      g += `<rect x="${f2(Li)}" y="${f2(Z(z1))}" width="${f2((len - 2 * inset) * s)}" height="${f2((z1 - b.h) * s)}" fill="${PAPER}" stroke="#8a7862" stroke-width="1"/>`;
      if (over) g += `<rect x="${f2(Li)}" y="${f2(Z(b.stand))}" width="${f2((len - 2 * inset) * s)}" height="${f2((b.stand - (H ?? 0)) * s)}" fill="url(#over2)" stroke="${INK}" stroke-width="1" stroke-dasharray="3 2"/>`;
    }
  }
  const tags: [number, string, string, string][] = [];
  const hb = Math.max(...bs.map((b) => b.h));
  const hs = Math.max(0, ...bs.map((b) => b.stand ?? 0));
  tags.push([hb, T.v3Box, '#5b4e3e', '']);
  if (hs && cam.contents) tags.push([hs, T.v3Contents, '#5b4e3e', '']);
  if (H) {
    g += `<line x1="${f2(XL - 8)}" x2="${f2(XR + 8)}" y1="${f2(Z(H))}" y2="${f2(Z(H))}" stroke="${INK}" stroke-width="1.5" stroke-dasharray="6 4"/>`;
    tags.push([H, T.v3Clear, INK, '500']);
  }
  tags.sort((a, b) => b[0] - a[0]);
  let lastY = -1e9;
  for (const [z, label, col, wt] of tags) {
    let y = Z(z) + 4;
    if (y - lastY < 14) y = lastY + 14;
    lastY = y;
    g += `<line x1="${f2(XR + 10)}" x2="${f2(XR + 16)}" y1="${f2(Z(z))}" y2="${f2(Z(z))}" stroke="${col}" stroke-width="1"/><text x="${f2(XR + 20)}" y="${f2(y)}" font-size="10.5" fill="${col}"${wt ? ` font-weight="${wt}"` : ''}>${esc(F.mm(z, 1))} · ${esc(label)}</text>`;
  }
  g += `<text x="${f2(XL)}" y="${f2(Z(0) + 18)}" font-size="10" fill="#8a7862" letter-spacing=".06em">${esc(side ? T.v3SideCap : T.v3FrontCap)}</text>`;
  return `<svg class="elev" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" font-family="JetBrains Mono, monospace"><defs><pattern id="over2" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><rect width="6" height="6" fill="#fff"/><line x1="0" y1="0" x2="0" y2="6" stroke="${INK}" stroke-width="1.4"/></pattern></defs>${g}</svg>`;
}

/** The 3D tab's markup; the canvas goes into #v3d. */
export function view3dHtml(app: App, w: number): string {
  const { t: T, d } = app;
  if (!d.layout.cells.length) return `<div class="paper v3p"><p class="muted p">${esc(T.v3Empty)}</p></div>`;
  const on = (k: Preset) => PRE[k][0] === cam.az && PRE[k][1] === cam.el;
  const label: Record<Preset, string> = { front: T.v3ViewFront, iso: T.v3ViewIso, top: T.v3ViewTop };
  const ctl = (['front', 'iso', 'top'] as const).map((k) => `<button class="sm${on(k) ? ' on' : ''}" data-act="v3view" data-v="${k}" aria-pressed="${on(k)}">${esc(label[k])}</button>`).join('');
  const bar = `<div class="v3bar"><div class="seg sm"><button data-act="v3elev" data-v="front" class="${cam.elev === 'front' ? 'on' : ''}">${esc(T.v3Front)}</button><button data-act="v3elev" data-v="side" class="${cam.elev === 'side' ? 'on' : ''}">${esc(T.v3Side)}</button></div><label class="chk v3chk"><input type="checkbox" data-k="v3contents"${cam.contents ? ' checked' : ''}>${esc(T.v3ShowContents)}</label><span class="sp"></span>${verdict(app)}</div>`;
  return `<div class="paper v3p" data-screen-label="3D"><div id="v3d" class="v3wrap" title="${esc(T.v3Hint)}"><span class="v3front">${esc(T.v3FrontLbl)}</span><div class="v3ctl">${ctl}</div><span class="v3hint">${esc(T.v3Hint)}</span></div>${bar}<div class="elevwrap">${elevation(app, Math.max(420, w - 48 - 4), 150)}</div></div>`;
}

