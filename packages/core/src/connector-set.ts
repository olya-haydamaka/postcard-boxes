import type { Derived, SystemProfile } from './profile.ts';

/**
 * One connector set on a wall segment of length L: T-rail at L/4, T-slot at 3L/4, click flap at L/2 (D04, D07).
 * This is the ONLY place that knows the layout; the connector geometry, plate webs, screw keep-outs and the
 * minimum-wall rule all read it. Two facing sets of equal length mate: (u, v) ↔ (L − u, G − v).
 */
export interface ConnectorSet {
  /** Start of the set along the wall (u). */
  readonly offset: number;
  readonly length: number;
}

export interface SetLayout {
  /** Rail centre (u). */
  readonly rail: number;
  /** Slot centre (u). */
  readonly slot: number;
  /** Flap centre (u). */
  readonly flap: number;
}

export function setLayout(s: ConnectorSet): SetLayout {
  const { offset: off, length: L } = s;
  return { rail: off + L / 4, slot: off + (3 * L) / 4, flap: off + L / 2 };
}

/** u-intervals the features of one set occupy (rail head, slot legs, flap + slit) — keep-outs for anything else on the wall. */
export function setKeepOuts(s: ConnectorSet, p: SystemProfile, d: Derived): readonly (readonly [number, number])[] {
  const { rail, slot, flap } = setLayout(s);
  return [
    [rail - p.lock.headW / 2, rail + p.lock.headW / 2],
    [slot - d.iw / 2 - d.T, slot + d.iw / 2 + d.T],
    [flap - p.lock.flapLen / 2 - p.lock.slitW, flap + p.lock.flapLen / 2],
  ];
}

/** One set over the whole wall. */
export function single(length: number): ConnectorSet[] {
  return [{ offset: 0, length }];
}

/** A compound wall: n sets of length `unit` at pitch unit + G (offsets i·(unit + G), not i·unit). */
export function units(unit: number, n: number, G: number): ConnectorSet[] {
  return Array.from({ length: n }, (_, i) => ({ offset: i * (unit + G), length: unit }));
}

export function patternLength(sets: readonly ConnectorSet[]): number {
  const last = sets[sets.length - 1];
  return last ? last.offset + last.length : 0;
}

export function setsLockable(sets: readonly ConnectorSet[], d: Derived): boolean {
  return sets.length > 0 && sets.every((s) => s.length >= d.minConnectorWall);
}
