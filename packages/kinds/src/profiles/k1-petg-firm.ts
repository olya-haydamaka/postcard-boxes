import { evidence, type SystemProfile } from '@boxes/core';

/**
 * The tested system: Creality K1, 0.4 mm nozzle, PETG, firm click flap (LW 10). Values = the oracle's rules.py
 * (and PlateRules / checks.py for the bed and overhang limit).
 */
export const k1PetgFirm: SystemProfile = {
  id: 'k1-0.4-petg-firm',
  version: 1,
  title: 'Creality K1 · 0.4 mm nozzle · PETG · firm flap (LW 10)',
  evidence: evidence(
    'printed',
    'T-lock (v1), firm click flap (v3) and the v4 postcard and envelope boxes were printed and accepted',
    'P1',
    'P3',
    'P6',
    'D04',
    'D08',
  ),
  print: {
    line: 0.42,
    wallLoops: 3,
    floor: 1.2,
    cornerR: 3.0,
    clr: 0.25,
    bed: [220, 220, 250],
    density: 1.27e-3,
    overhangNz: 0.7072,
    minFeature: 0.84,
  },
  lock: {
    headW: 8.0,
    tipFlat: 0.4,
    playV: 0.3,
    bumpW: 3.0,
    bumpDx: 2.8,
    overlap: 0.8,
    slitW: 0.8,
    margin: 0.8,
    flapZ0: 3.2,
    flapLen: 10.0,
  },
  limits: {
    keepOutInset: 2.0,
    keepOutAboveFlapTop: 1.0,
    minHeightAboveFlap: 6.0,
    // Lower boxes need a test print first (D45).
    untestedBelowHeight: 60.0,
    // The postcard box's short wall (50 + 2T), the shortest wall with a connector set that was printed.
    untestedBelowSet: 52.52,
    holdN: [17.6, 25.6],
  },
};
