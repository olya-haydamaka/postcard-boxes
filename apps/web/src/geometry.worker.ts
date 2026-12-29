import { context, hasErrors, partSolid, resolveFamily } from '@boxes/core';
import { evaluate, hygiene, loadKernel, toBinarySTL } from '@boxes/geometry';
import { builtinRegistry, k1PetgFirm } from '@boxes/kinds';
// Only the asset URL: the kernel API itself stays in packages/geometry (eslint.config.js allows exactly this import).
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import type { BuildRequest, BuildResponse, BuildResult } from './geometry-protocol.ts';

/**
 * Geometry runs here so a build never freezes the page. The kernel is fetched from 'self' and compiled under the
 * site's CSP, which allows WebAssembly with 'wasm-unsafe-eval' and nothing else.
 */
const registry = builtinRegistry();
const profiles = new Map([[k1PetgFirm.id, k1PetgFirm]]);

self.onmessage = async (e: MessageEvent<BuildRequest>) => {
  const { id, profile: profileId, family, sides } = e.data;
  try {
    const t0 = performance.now();
    const k = await loadKernel(() => wasmUrl);
    const profile = profiles.get(profileId);
    if (!profile) throw new Error(`unknown profile ${profileId}`);
    const ctx = context(profile);
    const rf = resolveFamily(registry, family, ctx);
    if (hasErrors(rf.issues)) throw new Error(rf.issues.map((i) => i.message).join('; '));
    const m = evaluate(k, partSolid(rf, new Set(sides), ctx)).manifold;
    try {
      const h = hygiene(m, profile);
      const mesh = m.getMesh();
      const transfer: ArrayBuffer[] = [];
      let stl: ArrayBuffer | undefined;
      let positions: Float32Array | undefined;
      let indices: Uint32Array | undefined;
      if (e.data.stl) {
        stl = toBinarySTL(mesh, `${family.id} ${profile.id}`).buffer as ArrayBuffer;
        transfer.push(stl);
      }
      if (e.data.mesh) {
        const np = mesh.numProp;
        const nv = mesh.vertProperties.length / np;
        positions = new Float32Array(nv * 3);
        for (let i = 0; i < nv; i++) positions.set(mesh.vertProperties.subarray(i * np, i * np + 3), i * 3);
        indices = new Uint32Array(mesh.triVerts);
        transfer.push(positions.buffer as ArrayBuffer, indices.buffer as ArrayBuffer);
      }
      const msg: BuildResult = {
        id,
        ok: true,
        volume: h.volume,
        triangles: m.numTri(),
        watertight: h.watertight,
        steepFaces: h.steepFaces,
        fitsBed: h.fitsBed,
        ms: performance.now() - t0,
        ...(stl ? { stl } : {}),
        ...(positions && indices ? { positions, indices } : {}),
      };
      self.postMessage(msg, { transfer });
    } finally {
      m.delete();
    }
  } catch (err) {
    const msg: BuildResponse = { id, ok: false, error: String(err) };
    self.postMessage(msg);
  }
};
