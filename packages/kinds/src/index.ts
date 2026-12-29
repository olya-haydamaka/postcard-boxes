import type { Feature, PartKind, Registry } from '@boxes/core';
import { separators } from './features/separators.ts';
import { box } from './parts/box.ts';
import { plate } from './parts/plate.ts';

export { k1PetgFirm } from './profiles/k1-petg-firm.ts';
export { box, BOX_VARIANTS, boxParams } from './parts/box.ts';
export { plate, plateParams, screwPositions } from './parts/plate.ts';
export * from './accessories.ts';
export { separators, separatorParams, separatorRing, separatorYs, compartmentDepth } from './features/separators.ts';
export * from './presets.ts';
export * from './planners/drawer.ts';

/** Every built-in plugin. A new part kind or feature is one folder plus one line here. */
export const PART_KINDS: readonly PartKind[] = [box, plate];
export const FEATURES: readonly Feature[] = [separators];

export function builtinRegistry(): Registry {
  return {
    kinds: new Map(PART_KINDS.map((k) => [k.id, k])),
    features: new Map(FEATURES.map((f) => [f.id, f])),
  };
}
