import { setsLockable, type ConnectorSet } from './connector-set.ts';
import { rectFrames, SIDES, type Frame2, type Side } from './frame.ts';
import type { Derived } from './profile.ts';

/**
 * A face is a wall that can mate with another part's face. Part kinds describe faces; they never build connectors:
 * the rail, slot and click flap of every set are made centrally from the face (connectors.ts), so the mating law
 * holds for every kind there will ever be.
 */
export interface Face {
  readonly id: string;
  /** Wall-local (u along the face, v outward) → part (x, y). */
  readonly frame: Frame2;
  readonly length: number;
  readonly sets: readonly ConnectorSet[];
  /** Every set is at least the minimum connector wall long. Contacts on a non-lockable face only touch. */
  readonly lockable: boolean;
  /** The click flap and bumps are raised by this (a plate's ledge); two faces mate only at equal absolute datum. */
  readonly zDatum: number;
  /** Rails and slots run over this z range. */
  readonly railZ: readonly [number, number];
  /**
   * The sets were fitted to this face's neighbours (a part made to measure, D51): a contact on it is a joint where
   * the sets fully inside the shared stretch mirror each other, and loose otherwise, never misaligned.
   */
  readonly fitted?: boolean;
}

export interface RectFaceOptions {
  /** Connector sets of the N and S walls (each wall is w long). */
  readonly ns: readonly ConnectorSet[];
  /** Connector sets of the E and W walls (each wall is d long). */
  readonly ew: readonly ConnectorSet[];
  readonly railZ: readonly [number, number];
  readonly zDatum?: number;
}

/** The four faces of a rectangle w × d, sides named as in D14. */
export function rectFaces(w: number, d: number, o: RectFaceOptions, der: Derived): Face[] {
  const frames = rectFrames(w, d);
  return SIDES.map((id: Side) => {
    const sets = id === 'N' || id === 'S' ? o.ns : o.ew;
    return {
      id,
      frame: frames[id],
      length: id === 'N' || id === 'S' ? w : d,
      sets,
      lockable: setsLockable(sets, der),
      zDatum: o.zDatum ?? 0,
      railZ: o.railZ,
    };
  });
}
