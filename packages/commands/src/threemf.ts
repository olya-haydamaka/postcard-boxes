import { zip } from './zip.ts';

/** One part of a 3MF: an indexed mesh (mm, standing on z = 0) and how many of it to print. */
export interface PrintPart {
  /** The part's name in the slicer's list, e.g. `postcard_a6_09_interior`. */
  readonly name: string;
  readonly qty: number;
  /** x, y, z per vertex, each vertex once (as the kernel's meshes are). */
  readonly positions: Float32Array;
  /** Three vertex indices per triangle, counter-clockwise from outside. */
  readonly indices: Uint32Array;
}

const CORE = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02';
/** Between the parts on the bed, mm. */
const SPACE = 5;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Nine significant digits give a float32 back exactly, so the mesh stays the STL's. */
const f32 = (v: number) => String(+v.toPrecision(9));

/** The mesh as 3MF writes it: triangles that share their vertices, as the kernel gives them. */
function meshXml({ positions: p, indices: t }: PrintPart): string {
  const vertices: string[] = [];
  for (let i = 0; i < p.length; i += 3) vertices.push(`<vertex x="${f32(p[i]!)}" y="${f32(p[i + 1]!)}" z="${f32(p[i + 2]!)}"/>`);
  const triangles: string[] = [];
  for (let i = 0; i < t.length; i += 3) triangles.push(`<triangle v1="${t[i]!}" v2="${t[i + 1]!}" v3="${t[i + 2]!}"/>`);
  return `<mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh>`;
}

/** Every copy side by side, in rows as wide as the bed, so nothing overlaps; the slicer arranges them on its plates. */
function placeCopies(parts: readonly PrintPart[], bedWidth: number): { part: number; x: number; y: number }[] {
  const out: { part: number; x: number; y: number }[] = [];
  let x = 0, y = 0, row = 0;
  parts.forEach((p, part) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.positions.length; i += 3) {
      x0 = Math.min(x0, p.positions[i]!);
      x1 = Math.max(x1, p.positions[i]!);
      y0 = Math.min(y0, p.positions[i + 1]!);
      y1 = Math.max(y1, p.positions[i + 1]!);
    }
    for (let k = 0; k < p.qty; k++) {
      if (x > 0 && x + x1 - x0 > bedWidth) {
        x = 0;
        y += row + SPACE;
        row = 0;
      }
      out.push({ part, x: x - x0, y: y - y0 });
      x += x1 - x0 + SPACE;
      row = Math.max(row, y1 - y0);
    }
  });
  return out;
}

/**
 * The whole set as one 3MF (the core specification only, so any slicer reads it): each part once, under its file's
 * name, and as many copies of it as the print list says. It carries no print settings: those are the reader's own.
 */
export async function threeMf(parts: readonly PrintPart[], opts: { readonly title: string; readonly bedWidth: number }): Promise<Uint8Array> {
  const objects = parts.map((p, i) => `<object id="${i + 1}" type="model" name="${esc(p.name)}">${meshXml(p)}</object>`);
  const items = placeCopies(parts, opts.bedWidth).map((c) => `<item objectid="${c.part + 1}" transform="1 0 0 0 1 0 0 0 1 ${+c.x.toFixed(3)} ${+c.y.toFixed(3)} 0"/>`);
  const head = '<?xml version="1.0" encoding="UTF-8"?>\n';
  return zip([
    {
      name: '[Content_Types].xml',
      data: `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`,
    },
    {
      name: '_rels/.rels',
      data: `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`,
    },
    {
      name: '3D/3dmodel.model',
      data: `${head}<model unit="millimeter" xml:lang="en-US" xmlns="${CORE}"><metadata name="Title">${esc(opts.title)}</metadata><resources>${objects.join('')}</resources><build>${items.join('')}</build></model>\n`,
    },
  ]);
}
