import type { Family } from '@boxes/core';

/**
 * Messages between the page and the geometry worker. Only plain data crosses: the worker resolves the family from
 * its JSON with its own copy of the plugins, so nothing with functions in it is ever posted.
 */
export interface BuildRequest {
  readonly id: number;
  readonly profile: string;
  readonly family: Family;
  /** Sides that carry a connector set (part frame: N, E, S, W). */
  readonly sides: readonly string[];
  /** What to send back besides the measurements: the binary STL (downloads), the mesh (the 3D view). */
  readonly stl?: boolean;
  readonly mesh?: boolean;
}

export interface BuildResult {
  readonly id: number;
  readonly ok: true;
  /** mm³ */
  readonly volume: number;
  readonly triangles: number;
  readonly watertight: boolean;
  readonly steepFaces: number;
  readonly fitsBed: boolean;
  /** Milliseconds for the first build including the kernel load, then per build. */
  readonly ms: number;
  /** Binary STL, transferred (not copied). */
  readonly stl?: ArrayBuffer;
  /** Vertex positions (x, y, z per vertex, mm) and triangle indices, transferred. */
  readonly positions?: Float32Array;
  readonly indices?: Uint32Array;
}

export type BuildResponse = BuildResult | { readonly id: number; readonly ok: false; readonly error: string };
