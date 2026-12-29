import type { Static, TSchema } from 'typebox';
import type { Evidence } from './evidence.ts';
import type { Face } from './faces.ts';
import type { Solid, Vec3 } from './ir.ts';
import type { Derived, SystemProfile } from './profile.ts';

/** What every plugin function receives: the project's profile and its derived values. */
export interface KindContext {
  readonly profile: SystemProfile;
  readonly d: Derived;
}

/** A validation result. `code` is stable (for translations and agents); `message` is English. */
export interface Issue {
  readonly level: 'error' | 'warning';
  readonly code: string;
  readonly message: string;
  readonly data?: Readonly<Record<string, number | string | boolean>>;
  /** The boxes it is about, as indices into the layout's cells (the plan outlines them; the UI numbers them from 1). */
  readonly cells?: readonly number[];
}

export interface Box3 {
  readonly min: Vec3;
  readonly max: Vec3;
}

/** Outer size, faces and cavity of one part with given parameters. */
export interface PartShape {
  /** Bounding box of the bare walls: w (x), d (y), h (z). Connectors stay inside the gap around it. */
  readonly size: Vec3;
  readonly faces: readonly Face[];
  /** The cavity features can occupy, if the part has one. */
  readonly interior?: Box3;
}

/**
 * Turns about the part's vertical centre axis, in degrees, that map the part onto itself if connectors are ignored.
 * Mirrors are never allowed: a mirror swaps rail and slot and the flap's handedness.
 */
export type Turn = 0 | 90 | 180 | 270;

/** Frozen file names of connector variants for a kind (D14: never rename). `sides` = faces with connectors. */
export interface VariantName {
  readonly stem: string;
  readonly sides: readonly string[];
}

export interface PartKind<P = Record<string, unknown>> {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly params: TSchema;
  readonly evidence: Evidence;
  readonly shape: (p: P, ctx: KindContext) => PartShape;
  readonly validate: (p: P, shape: PartShape, ctx: KindContext) => Issue[];
  /** The plain body: walls, floor, ledge… without any connector. */
  readonly body: (p: P, shape: PartShape, ctx: KindContext) => Solid;
  /** Kind-specific cuts (e.g. screw holes), subtracted together with the slits. */
  readonly cuts?: (p: P, shape: PartShape, ctx: KindContext) => Solid[];
  readonly turns: (p: P) => readonly Turn[];
  readonly variantNames?: readonly VariantName[];
}

export interface Feature<P = Record<string, unknown>> {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly params: TSchema;
  readonly evidence: (p: P) => Evidence;
  readonly build: (p: P, host: PartShape, ctx: KindContext) => Solid | undefined;
  /** Boxes the feature occupies; checked against the lock keep-out of every lockable face of the host. */
  readonly occupancy: (p: P, host: PartShape, ctx: KindContext) => readonly Box3[];
  readonly validate: (p: P, host: PartShape, ctx: KindContext) => Issue[];
  /** Turns the feature allows; the part's variants use the intersection with the kind's turns. */
  readonly turns: (p: P) => readonly Turn[];
}

/** Type-checked definition helpers: the plugin's params type follows from its schema. */
export function definePartKind<S extends TSchema>(k: PartKind<Static<S>> & { readonly params: S }): PartKind {
  return k as unknown as PartKind;
}

export function defineFeature<S extends TSchema>(f: Feature<Static<S>> & { readonly params: S }): Feature {
  return f as unknown as Feature;
}
