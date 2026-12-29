import {
  CONSTRUCTION,
  railRings,
  roundedRect,
  setLayout,
  slotRings,
  type KindContext,
  type ResolvedFamily,
  type Ring,
  type Turn,
  type Vec2,
} from '@boxes/core';
import { separatorYs } from '@boxes/kinds';
import type { DerivedProject } from './project.ts';

/** The colour code of every diagram of the system: green = rail, coral = slot, always. */
export const DOMAIN_COLOURS = {
  wall: { fill: '#B4B2A9', stroke: '#5F5E5A' },
  rail: { fill: '#5DCAA5', stroke: '#0F6E56' },
  slot: { fill: '#F0997B', stroke: '#993C1D' },
} as const;

/** Box interiors in layouts. */
export const FAMILY_FILLS: readonly (readonly [RegExp, string])[] = [
  [/^envelope/, '#F3D9A4'],
  [/^utility_tray/, '#C9D6EE'],
  [/^postcard/, '#B9D9C8'],
];

export function familyFill(familyId: string): string {
  return FAMILY_FILLS.find(([re]) => re.test(familyId))?.[1] ?? '#E4E0D8';
}

/** One variant seen from above, above the click flap (the section a variant catalogue shows), part coordinates. */
export interface VariantShapes {
  /** Outer and inner outline of the wall (a box's rounded ring; other kinds: their outline only). */
  readonly outer: Ring;
  readonly inner?: Ring;
  /** T-rail stems and heads of every connector set on the connected sides. */
  readonly rails: readonly Ring[];
  /** T-slot legs and lips. */
  readonly slots: readonly Ring[];
  /** Separator sheets (above their ties they run from wall to wall). */
  readonly separators: readonly Ring[];
  /** Bounds including the connectors that stick out (mm). */
  readonly min: Vec2;
  readonly max: Vec2;
}

/**
 * Pure 2-D, from the faces and the lock layout: no kernel, so the page, a worker and an agent can all draw it, and a
 * new part kind gets its pictogram for free. Sides are part sides (the printed variant), not world sides.
 */
export function variantShapes(rf: ResolvedFamily, sides: readonly string[], ctx: KindContext): VariantShapes {
  const { profile: p, d } = ctx;
  const [w, dd] = rf.shape.size;
  const q = CONSTRUCTION.arcQuadSegs;
  const box = rf.shape.interior !== undefined;
  const r = box ? p.print.cornerR : 0;
  const outer = roundedRect(0, 0, w, dd, r, q);
  const inner = box ? roundedRect(d.T, d.T, w - d.T, dd - d.T, r - d.T, q) : undefined;
  const rails: Ring[] = [];
  const slots: Ring[] = [];
  for (const face of rf.shape.faces) {
    if (!sides.includes(face.id)) continue;
    for (const set of face.sets) {
      const at = setLayout(set);
      rails.push(...railRings(face.frame, at.rail, p, d));
      slots.push(...slotRings(face.frame, at.slot, d));
    }
  }
  const separators: Ring[] = [];
  for (const f of rf.features) {
    if (f.feature.id !== 'separators') continue;
    const params = f.params as { count: number; thickness?: number };
    const t = params.thickness ?? p.print.minFeature;
    for (const y of separatorYs(params, rf.shape, d)) {
      separators.push([[d.T, y - t / 2], [w - d.T, y - t / 2], [w - d.T, y + t / 2], [d.T, y + t / 2]]);
    }
  }
  const all = [outer, ...rails, ...slots].flat();
  return {
    outer,
    ...(inner ? { inner } : {}),
    rails,
    slots,
    separators,
    min: [Math.min(...all.map((v) => v[0])), Math.min(...all.map((v) => v[1]))],
    max: [Math.max(...all.map((v) => v[0])), Math.max(...all.map((v) => v[1]))],
  };
}

const n = (v: number) => +v.toFixed(2); // 0.01 mm: plenty for any screen, keeps the SVGs small
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

type Map2 = (v: Vec2) => Vec2;

function pathOf(rings: readonly Ring[], map: Map2): string {
  return rings.map((ring) => `M${ring.map((v) => map(v).map(n).join(' ')).join('L')}Z`).join('');
}

/** SVG for one variant's shapes; classes (wall, rail, slot, separator, interior) let a stylesheet restyle it. */
function shapesSvg(s: VariantShapes, map: Map2, interior?: string): string {
  const out: string[] = [];
  const hair = 'vector-effect="non-scaling-stroke"';
  if (interior && s.inner) out.push(`<path class="interior" d="${pathOf([s.inner], map)}" fill="${interior}"/>`);
  if (s.rails.length) out.push(`<path class="rail" d="${pathOf(s.rails, map)}" fill="${DOMAIN_COLOURS.rail.fill}" stroke="${DOMAIN_COLOURS.rail.stroke}" stroke-width="0.75" ${hair}/>`);
  if (s.slots.length) out.push(`<path class="slot" d="${pathOf(s.slots, map)}" fill="${DOMAIN_COLOURS.slot.fill}" stroke="${DOMAIN_COLOURS.slot.stroke}" stroke-width="0.75" ${hair}/>`);
  // the wall last: it covers the part of every rail stem and slot leg that is embedded in it
  const wall = s.inner ? [s.outer, s.inner] : [s.outer];
  out.push(`<path class="wall" d="${pathOf(wall, map)}" fill-rule="evenodd" fill="${DOMAIN_COLOURS.wall.fill}" stroke="${DOMAIN_COLOURS.wall.stroke}" stroke-width="1" ${hair}/>`);
  if (s.separators.length) out.push(`<path class="separator" d="${pathOf(s.separators, map)}" fill="${DOMAIN_COLOURS.wall.stroke}"/>`);
  return out.join('');
}

/**
 * The pictogram of a printed variant: its top view to scale (mm, north up), connectors on the given sides. The
 * viewBox is the part with its connectors plus `pad`; size it with CSS (24 px icons to full-size details). With
 * `interior`, the inside takes its family's fill, as the app's tiles and cards show it.
 */
export function renderVariantSvg(rf: ResolvedFamily, sides: readonly string[], ctx: KindContext, opts: { pad?: number; title?: string; interior?: boolean } = {}): string {
  const s = variantShapes(rf, sides, ctx);
  const pad = opts.pad ?? 1.5;
  const [x0, y0] = s.min;
  const [x1, y1] = s.max;
  const map: Map2 = ([x, y]) => [x - x0 + pad, y1 - y + pad];
  const title = opts.title ? `<title>${esc(opts.title)}</title>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(x1 - x0 + 2 * pad)} ${n(y1 - y0 + 2 * pad)}">${title}${shapesSvg(s, map, opts.interior ? familyFill(rf.family.id) : undefined)}</svg>`;
}

/** A part point → the world, for a cell at (x, y) turned about its vertical centre (as geometry's turnAffine). */
function placeMap(x: number, y: number, w: number, d: number, turn: Turn): Map2 {
  const cx = w / 2, cy = d / 2;
  const t: Map2 =
    turn === 180 ? ([u, v]) => [w - u, d - v] : turn === 90 ? ([u, v]) => [v + cx - cy, -u + cy + cx] : turn === 270 ? ([u, v]) => [-v + cx + cy, u + cy - cx] : (p) => p;
  return (p) => {
    const [u, v] = t(p);
    return [u + x, v + y];
  };
}

/**
 * One placed box, drawn as printed (walls, rails, slots, separators, its interior in its family's fill), in the
 * coordinates `toSvg` maps plan millimetres to. The app's plan view draws every cell with this.
 */
export function renderCellShapes(
  c: { readonly rf: ResolvedFamily; readonly x: number; readonly y: number; readonly variant: { readonly sides: readonly string[]; readonly turn: Turn } },
  ctx: KindContext,
  toSvg: (v: Vec2) => Vec2,
): string {
  const [w, dd] = c.rf.shape.size;
  const s = variantShapes(c.rf, c.variant.sides, ctx);
  const m = placeMap(c.x, c.y, w, dd, c.variant.turn);
  return shapesSvg(s, (p) => toSvg(m(p)), familyFill(c.rf.family.id));
}

/**
 * A layout's top view with every box drawn as printed: walls, rails, slots and separators to scale, the interior in
 * its family's fill, the variant number (↻ = turned 180°). Error cells get a dashed ink outline: the accent colour
 * stays out of plan views, it is too close to the slot coral.
 */
export function renderLayoutSvg(d: DerivedProject, opts: { pad?: number; labels?: boolean } = {}): string {
  const cells = d.layout.cells;
  const pad = opts.pad ?? 8;
  if (!cells.length) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"></svg>`;
  const placed = cells.map((c) => {
    const [w, dd] = c.rf.shape.size;
    const s = variantShapes(c.rf, c.variant.sides, d.ctx);
    return { c, s, w, dd, m: placeMap(c.x, c.y, w, dd, c.variant.turn) };
  });
  const pts = placed.flatMap(({ s, m }) => [s.outer, ...s.rails, ...s.slots].flat().map(m));
  const x0 = Math.min(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1]));
  const x1 = Math.max(...pts.map((p) => p[0])), y1 = Math.max(...pts.map((p) => p[1]));
  const toSvg: Map2 = ([x, y]) => [x - x0 + pad, y1 - y + pad];
  const bad = new Set(d.issues.filter((i) => i.level === 'error').flatMap((i) => i.cells ?? []));
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(x1 - x0 + 2 * pad)} ${n(y1 - y0 + 2 * pad)}" font-family="JetBrains Mono, monospace">`];
  for (const { c, s, w, dd, m } of placed) {
    const map: Map2 = (p) => toSvg(m(p));
    out.push(`<g class="cell" data-index="${c.index}" data-family="${esc(c.rf.family.id)}" data-variant="${c.variant.stem}" data-turn="${c.variant.turn}">`);
    out.push(shapesSvg(s, map, familyFill(c.rf.family.id)));
    if (bad.has(c.index)) out.push(`<path class="problem" d="${pathOf([s.outer], map)}" fill="none" stroke="#2b241d" stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`);
    if (opts.labels ?? true) {
      const [lx, ly] = toSvg([c.x + w / 2, c.y + dd / 2]);
      const size = Math.max(4, Math.min(9, Math.min(w, dd) / 4.5));
      const label = `${c.variant.stem.slice(0, 2)}${c.variant.turn === 180 ? '↻' : c.variant.turn ? ` ${c.variant.turn}°` : ''}`;
      // a halo in the interior colour keeps the label readable over a separator line
      out.push(`<text x="${n(lx)}" y="${n(ly + size / 3)}" font-size="${n(size)}" text-anchor="middle" fill="#2b241d" stroke="${familyFill(c.rf.family.id)}" stroke-width="${n(size / 3)}" paint-order="stroke">${esc(label)}</text>`);
    }
    out.push('</g>');
  }
  out.push('</svg>');
  return out.join('');
}
