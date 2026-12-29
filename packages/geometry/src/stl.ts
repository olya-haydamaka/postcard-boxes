import type { Kernel, Manifold } from './kernel.ts';

export interface MeshData {
  readonly numProp: number;
  readonly vertProperties: Float32Array;
  readonly triVerts: Uint32Array;
}

/** Binary STL (80-byte header, little endian). */
export function toBinarySTL(mesh: MeshData, header = 'postcard-boxes'): Uint8Array {
  const n = mesh.triVerts.length / 3;
  const buf = new ArrayBuffer(84 + n * 50);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < Math.min(80, header.length); i++) bytes[i] = header.charCodeAt(i) & 0x7f;
  view.setUint32(80, n, true);
  const p = mesh.vertProperties;
  const np = mesh.numProp;
  let o = 84;
  for (let t = 0; t < n; t++) {
    const a = mesh.triVerts[t * 3]! * np;
    const b = mesh.triVerts[t * 3 + 1]! * np;
    const c = mesh.triVerts[t * 3 + 2]! * np;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    for (const v of [nx, ny, nz]) { view.setFloat32(o, v, true); o += 4; }
    for (const i of [a, b, c]) {
      view.setFloat32(o, p[i]!, true);
      view.setFloat32(o + 4, p[i + 1]!, true);
      view.setFloat32(o + 8, p[i + 2]!, true);
      o += 12;
    }
    view.setUint16(o, 0, true);
    o += 2;
  }
  return bytes;
}

/** Triangle soup of a binary STL: 9 floats per triangle. */
export function parseBinarySTL(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = view.getUint32(80, true);
  if (84 + n * 50 !== bytes.byteLength) throw new Error(`not a binary STL (${n} triangles, ${bytes.byteLength} bytes)`);
  const out = new Float32Array(n * 9);
  for (let t = 0; t < n; t++) {
    const base = 84 + t * 50 + 12;
    for (let k = 0; k < 9; k++) out[t * 9 + k] = view.getFloat32(base + k * 4, true);
  }
  return out;
}

/** Indexed mesh from a triangle soup: vertices merged when their float32 coordinates are identical. */
export function indexSoup(soup: Float32Array): MeshData {
  const index = new Map<string, number>();
  const verts: number[] = [];
  const tri = new Uint32Array(soup.length / 3);
  for (let i = 0; i < soup.length; i += 3) {
    const key = `${soup[i]},${soup[i + 1]},${soup[i + 2]}`;
    let id = index.get(key);
    if (id === undefined) {
      id = verts.length / 3;
      index.set(key, id);
      verts.push(soup[i]!, soup[i + 1]!, soup[i + 2]!);
    }
    tri[i / 3] = id;
  }
  return { numProp: 3, vertProperties: Float32Array.from(verts), triVerts: tri };
}

/** A manifold from STL bytes (throws unless the mesh is a closed manifold). */
export function manifoldFromSTL(k: Kernel, bytes: Uint8Array): Manifold {
  const data = indexSoup(parseBinarySTL(bytes));
  const mesh = new k.Mesh({ numProp: 3, vertProperties: data.vertProperties, triVerts: data.triVerts });
  const m = new k.Manifold(mesh);
  const status = m.status();
  if (status !== 'NoError') {
    m.delete();
    throw new Error(`STL is not a closed manifold: ${status}`);
  }
  return m;
}
