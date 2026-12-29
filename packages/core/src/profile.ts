import type { Evidence } from './evidence.ts';

/**
 * A system profile = one printer / nozzle / material / lock combination. Everything that decides whether two parts
 * mate lives here, so a project has exactly one profile and parts never carry their own rules (oracle: `Rules`,
 * rules.py). Changing line width, wall loops or clearance changes the gap G: that is a new
 * profile, never mixed into a set.
 */
export interface PrintRules {
  /** Extrusion line width (0.4 mm nozzle). */
  readonly line: number;
  readonly wallLoops: number;
  /** Floor thickness (6 layers of 0.2). */
  readonly floor: number;
  /** Outer corner radius of every box. */
  readonly cornerR: number;
  /** Sliding clearance per face of the T-lock. */
  readonly clr: number;
  /** Usable build volume x, y, z. */
  readonly bed: readonly [number, number, number];
  /** Material density, g per mm³ (PETG). */
  readonly density: number;
  /** A real face overhangs too much when its normal's z is below −overhangNz above the bed (just over cos 45°). */
  readonly overhangNz: number;
  /** Thinnest feature that prints clean (2 loops). */
  readonly minFeature: number;
}

/** The T-rail / T-slot and the snap-click flap. */
export interface LockRules {
  readonly headW: number;
  readonly tipFlat: number;
  readonly playV: number;
  readonly bumpW: number;
  readonly bumpDx: number;
  /** Bump overlap = flex needed to pass. */
  readonly overlap: number;
  readonly slitW: number;
  readonly margin: number;
  /** Lowest flap point: keeps the slit above the floor. */
  readonly flapZ0: number;
  /** Flap length along the wall: 13.5 soft, 11.5 standard, 10.0 firm. */
  readonly flapLen: number;
}

export interface Limits {
  /**
   * Lock keep-out (D16 as amended in docs/decisions.md): nothing inside a part within `keepOutInset` of a lockable
   * wall below `flapTop + keepOutAboveFlapTop` (30.0 mm with the firm flap). The first wording, "below z = 36", was
   * stricter than the printed separator, whose tie chamfer reaches z = 34 at 2.0 mm from the wall; the oracle
   * always enforced this rule (spec.py:65).
   */
  readonly keepOutInset: number;
  readonly keepOutAboveFlapTop: number;
  /** Shortest useful wall: flap top + this (a geometric guess, never printed). */
  readonly minHeightAboveFlap: number;
  /** A box lower than this gets an "untested" warning: every printed box is 104.2 mm tall (docs/decisions.md D45). */
  readonly untestedBelowHeight: number;
  /** A connector set shorter than this gets an "untested" warning: the shortest printed set is 52.52 mm (D46). */
  readonly untestedBelowSet: number;
  /** Hold of one click joint, finite-element estimate, unverified (±50 %). */
  readonly holdN: readonly [number, number];
}

export interface SystemProfile {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly evidence: Evidence;
  readonly print: PrintRules;
  readonly lock: LockRules;
  readonly limits: Limits;
}

/** Values derived from a profile. Same formulas and operation order as rules.py, so floats match bit for bit. */
export interface Derived {
  /** Wall thickness = wallLoops × line (1.26). */
  readonly T: number;
  /** Skin-to-skin gap between joined parts = 3 clr + 2 T (3.27). */
  readonly G: number;
  /** Rail: distance of the head's inner face from the skin. */
  readonly stem: number;
  /** Slot protrusion. */
  readonly top: number;
  /** Slot inner width. */
  readonly iw: number;
  readonly lipGap: number;
  /** Bump height PB with 45° flanks. */
  readonly bumpH: number;
  /** Half height of the bump base. */
  readonly h0: number;
  /** The H bump sits this much above the L bump. */
  readonly delta: number;
  /** Flap root height. */
  readonly flapRootH: number;
  /** Centre heights of the L and H bumps. */
  readonly zL: number;
  readonly zH: number;
  /** Highest point of the slit (29.0 for the firm flap). */
  readonly flapTop: number;
  /** Shortest wall (or wall segment) that can carry one connector set (45.24). */
  readonly minConnectorWall: number;
  /** Shortest wall height with material above the flap (untested). */
  readonly minHeight: number;
}

export function derive(p: SystemProfile): Derived {
  const { line, wallLoops, clr } = p.print;
  const { headW, overlap, tipFlat, playV, flapLen, bumpDx, bumpW, margin, flapZ0, slitW } = p.lock;
  const T = wallLoops * line;
  const G = 3 * clr + 2 * T;
  const stem = G - clr - T;
  const top = 2 * clr + 2 * T;
  const iw = headW + 2 * clr;
  const lipGap = T + 2 * clr;
  const bumpH = (G + overlap) / 2;
  const h0 = bumpH + tipFlat / 2;
  const delta = 2 * h0 - G + playV;
  const dL = flapLen / 2 + bumpDx + bumpW / 2;
  const flapRootH = 2 * dL + 2 * margin + 2 * h0;
  const zL = flapZ0 + dL + margin + h0;
  const zH = zL + delta;
  const flapTop = flapZ0 + flapRootH + slitW * Math.sqrt(2);
  const minConnectorWall = 4 * (iw / 2 + T + flapLen / 2 + slitW);
  const minHeight = flapTop + p.limits.minHeightAboveFlap;
  return { T, G, stem, top, iw, lipGap, bumpH, h0, delta, flapRootH, zL, zH, flapTop, minConnectorWall, minHeight };
}

/** Stable short hash of a profile's values: stamped into exports so a print can be traced to its rules. */
export function profileHash(p: SystemProfile): string {
  const text = JSON.stringify([p.id, p.version, p.print, p.lock, p.limits]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
