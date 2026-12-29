import type { DerivedProject } from './project.ts';

/** Fills as in every diagram of the system: postcard green-grey, envelope sand, tray blue, other grey. */
const FILL: readonly [RegExp, string][] = [
  [/^envelope/, '#F3D9A4'],
  [/^utility_tray/, '#C9D6EE'],
  [/^postcard/, '#B9D9C8'],
];
const RAIL = '#0F6E56';
const PROBLEM = '#B5533A';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const n = (v: number) => +v.toFixed(2);

/** What a drawing meant to be printed adds: its title, the front and back edges, and the family's name on every box. */
export interface PlanWords {
  readonly title: string;
  readonly front: string;
  readonly back: string;
}

/**
 * Top view of a layout as SVG (mm, north up): each box with its variant number and ↻ when turned, its connected
 * sides marked, problem contacts in red. Pure string output: works in a worker, in Node and for agents.
 */
export function renderPlanSvg(d: DerivedProject, words?: PlanWords): string {
  const cells = d.layout.cells;
  if (!cells.length) return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><text x="50" y="22" font-size="6" text-anchor="middle">empty layout</text></svg>';
  const pad = 12;
  const dr = d.drawer;
  const minX = Math.min(dr ? 0 : Infinity, ...d.footprints.map((f) => f.x));
  const minY = Math.min(dr ? 0 : Infinity, ...d.footprints.map((f) => f.y));
  const maxX = Math.max(dr ? dr.width : -Infinity, ...d.footprints.map((f) => f.x + f.w));
  const maxY = Math.max(dr ? dr.depth : -Infinity, ...d.footprints.map((f) => f.y + f.d));
  const W = maxX - minX + 2 * pad, H = maxY - minY + 2 * pad;
  const X = (x: number) => n(x - minX + pad);
  const Y = (y: number) => n(H - pad - (y - minY)); // SVG y runs down; north is up
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(W)} ${n(H)}" width="${n(W)}mm" height="${n(H)}mm" font-family="sans-serif">`,
    `<title>${esc(words?.title ?? `${cells.length} boxes`)}</title>`,
  ];
  if (words) {
    const edge = (text: string, y: number) => `<text x="${n(W / 2)}" y="${n(y)}" font-size="6" text-anchor="middle" fill="#5b4e3e">${esc(text)}</text>`;
    out.push(edge(`▲ ${words.front}`, pad - 4), edge(words.back, H - 3));
  }
  if (dr) out.push(`<rect x="${X(0)}" y="${Y(dr.depth)}" width="${n(dr.width)}" height="${n(dr.depth)}" fill="none" stroke="#5b4e3e" stroke-width="0.8"/>`);
  const bad = new Set(d.issues.filter((i) => i.level === 'error').flatMap((i) => i.cells ?? []));
  for (const c of cells) {
    const [w, dd] = c.rf.shape.size;
    const fill = FILL.find(([re]) => re.test(c.rf.family.id))?.[1] ?? '#B4B2A9';
    const stroke = bad.has(c.index) ? PROBLEM : '#5F5E5A';
    out.push(`<rect x="${X(c.x)}" y="${Y(c.y + dd)}" width="${n(w)}" height="${n(dd)}" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="${bad.has(c.index) ? 1.2 : 0.5}"/>`);
    for (const side of c.needs) {
      const [x0, y0, x1, y1] =
        side === 'N' ? [c.x + 4, c.y + dd, c.x + w - 4, c.y + dd] : side === 'S' ? [c.x + 4, c.y, c.x + w - 4, c.y] : side === 'E' ? [c.x + w, c.y + 4, c.x + w, c.y + dd - 4] : [c.x, c.y + 4, c.x, c.y + dd - 4];
      out.push(`<line x1="${X(x0)}" y1="${Y(y0)}" x2="${X(x1)}" y2="${Y(y1)}" stroke="${RAIL}" stroke-width="1.2"/>`);
    }
    // the number the file's name carries; a variant without one goes by its whole name (box_W)
    const no = /^\d\d/.exec(c.variant.stem)?.[0] ?? c.variant.stem;
    const label = `${no}${c.variant.turn === 180 ? ' ↻' : c.variant.turn ? ` ${c.variant.turn}°` : ''}`;
    const size = Math.max(4, Math.min(10, Math.min(w, dd) / 4));
    const [cx, cy] = [X(c.x + w / 2), Y(c.y + dd / 2)];
    const text = (s: string, y: number, fs: number, fill: string) => `<text x="${cx}" y="${n(y)}" font-size="${n(fs)}" text-anchor="middle" fill="${fill}">${esc(s)}</text>`;
    if (!words) out.push(text(label, cy + size / 3, size, '#2b241d'));
    else {
      // two families can share a colour, so each box says its own; a box deeper than it is wide is read from the side
      const name = c.rf.family.id;
      const small = Math.min(4.5, (Math.max(w, dd) - 6) / (0.62 * name.length));
      const both = text(label, cy, size, '#2b241d') + text(name, cy + small * 1.5, small, '#5b4e3e');
      out.push(dd > w ? `<g transform="rotate(-90 ${cx} ${cy})">${both}</g>` : both);
    }
  }
  out.push('</svg>');
  return out.join('');
}
