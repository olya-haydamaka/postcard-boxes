import { inflateRawSync } from 'node:zlib';
import { crc32, Session, threeMf, type PrintPart } from '@boxes/commands';
import { partSolid } from '@boxes/core';
import { evaluate, loadKernel } from '@boxes/geometry';
import { beforeAll, describe, expect, it } from 'vitest';

/** Every entry of a ZIP, read from its local headers, with its CRC checked. */
function entries(b: Uint8Array): Map<string, string> {
  const v = Buffer.from(b.buffer, b.byteOffset, b.byteLength);
  const out = new Map<string, string>();
  for (let p = 0; v.readUInt32LE(p) === 0x04034b50; ) {
    const size = v.readUInt32LE(p + 18), nameLen = v.readUInt16LE(p + 26);
    const data = inflateRawSync(v.subarray(p + 30 + nameLen, p + 30 + nameLen + size));
    expect(crc32(data)).toBe(v.readUInt32LE(p + 14));
    out.set(v.toString('utf8', p + 30, p + 30 + nameLen), data.toString('utf8'));
    p += 30 + nameLen + size;
  }
  return out;
}
const nums = (s: string) => [...s.matchAll(/="([^"]*)"/g)].map((m) => Number(m[1]));

/** The set of the default 518 × 455 drawer: 32 boxes from 6 files. */
describe('the 3MF of a set', () => {
  const parts: PrintPart[] = [];
  let model = '';
  let files = new Map<string, string>();

  beforeAll(async () => {
    const s = new Session();
    s.dispatch({ name: 'drawer.fit', args: { width: 518, depth: 455 }, actor: { kind: 'agent', name: 'test' } });
    const d = s.derived;
    const k = await loadKernel();
    for (const file of new Set(d.bom.map((r) => r.file))) {
      const rows = d.bom.filter((r) => r.file === file);
      const m = evaluate(k, partSolid(d.families.get(rows[0]!.family)!, new Set(rows[0]!.sides), d.ctx)).manifold;
      const mesh = m.getMesh();
      expect(mesh.numProp).toBe(3);
      parts.push({ name: file.replace(/\.stl$/, ''), qty: rows.reduce((n, r) => n + r.qty, 0), positions: mesh.vertProperties, indices: mesh.triVerts });
      m.delete();
    }
    files = entries(await threeMf(parts, { title: 'A <set> & "more"', bedWidth: 220 }));
    model = files.get('3D/3dmodel.model')!;
  });

  it('is a 3MF package: content types first, a relationship to the model, millimetres', () => {
    expect([...files.keys()]).toEqual(['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model']);
    expect(files.get('_rels/.rels')).toContain('Target="/3D/3dmodel.model"');
    expect(model).toContain('unit="millimeter"');
    expect(model).toContain('A &lt;set&gt; &amp; &quot;more&quot;');
  });

  it('holds each part once, exactly the mesh of its STL, closed and with shared vertices', () => {
    const objects = [...model.matchAll(/<object id="(\d+)" type="model" name="([^"]+)">(.*?)<\/object>/g)];
    expect(objects.map((o) => o[2])).toEqual(parts.map((p) => p.name));
    objects.forEach((o, i) => {
      const v = [...o[3]!.matchAll(/<vertex [^>]*>/g)].flatMap((m) => nums(m[0]));
      const t = [...o[3]!.matchAll(/<triangle [^>]*>/g)].flatMap((m) => nums(m[0]));
      expect(Float32Array.from(v)).toEqual(Float32Array.from(parts[i]!.positions));
      expect(t).toEqual([...parts[i]!.indices]);
      // every edge is walked once each way: closed, and wound the same way all over
      const edges = new Set<string>();
      for (let k = 0; k < t.length; k += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) edges.add(`${t[k + a]}>${t[k + b]}`);
      expect(edges.size).toBe(t.length);
      for (const e of edges) expect(edges.has(e.split('>').reverse().join('>'))).toBe(true);
    });
  });

  it('asks for as many copies as the print list, standing on the bed and clear of each other', () => {
    const items = [...model.matchAll(/<item objectid="(\d+)" transform="([^"]+)"\/>/g)].map((m) => ({ id: Number(m[1]), t: m[2]!.split(' ').map(Number) }));
    expect(items).toHaveLength(32);
    expect(parts.map((_, i) => items.filter((x) => x.id === i + 1).length)).toEqual(parts.map((p) => p.qty));
    const rects = items.map(({ id, t }) => {
      expect([t.slice(0, 9), t[11]]).toEqual([[1, 0, 0, 0, 1, 0, 0, 0, 1], 0]);
      const p = parts[id - 1]!.positions;
      const xs = [...p].filter((_, i) => i % 3 === 0), ys = [...p].filter((_, i) => i % 3 === 1);
      expect(Math.min(...[...p].filter((_, i) => i % 3 === 2))).toBe(0);
      return { x0: Math.min(...xs) + t[9]!, x1: Math.max(...xs) + t[9]!, y0: Math.min(...ys) + t[10]!, y1: Math.max(...ys) + t[10]! };
    });
    rects.forEach((a, i) => {
      expect([a.x0 > -0.01, a.x1 < 220.01]).toEqual([true, true]);
      for (const b of rects.slice(i + 1)) expect(a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0).toBe(true);
    });
  });
});
