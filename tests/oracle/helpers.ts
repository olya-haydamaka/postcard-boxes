import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { bom, context, resolveFamily, type Family, type Layout, type ResolvedFamily } from '@boxes/core';
import { builtinRegistry, k1PetgFirm, presets, utilityTray } from '@boxes/kinds';
import { expect } from 'vitest';

const FIXTURES = resolve(import.meta.dirname, '../fixtures/oracle');

/** An oracle fixture (tests/fixtures/README.md). */
export function fixture<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(resolve(FIXTURES, `${name}.json`), 'utf8')) as T;
}

export const ctx = context(k1PetgFirm);
export const reg = builtinRegistry();
export const G = ctx.d.G;

const families = new Map<string, Family>(presets(k1PetgFirm).map((f) => [f.id, f]));

/** A resolved family by the oracle's name (presets, or a tray of any width: utility_tray_<w>_<n>u). */
export function family(id: string): ResolvedFamily {
  let f = families.get(id);
  const tray = /^utility_tray_([\d.]+)_(\d)u$/.exec(id);
  if (!f && tray) f = utilityTray(k1PetgFirm, Number(tray[1]), Number(tray[2]));
  if (!f) throw new Error(`no family ${id}`);
  return resolveFamily(reg, f, ctx);
}

/** The oracle's need string ("ENS") as a sorted set. */
export const sideSet = (s: Iterable<string>) => [...new Set(s)].sort().join('');

export interface CellFx {
  family: string;
  x: number;
  y: number;
  w: number;
  d: number;
  need: string;
  variant: string;
  turned: boolean;
}

export interface BomFx {
  box: string;
  variant: string;
  turned_180: boolean;
  qty: number;
}

export function expectCells(layout: Layout, cells: readonly CellFx[]) {
  expect(layout.cells.length).toBe(cells.length);
  layout.cells.forEach((c, i) => {
    const want = cells[i]!;
    expect(c.rf.family.id).toBe(want.family);
    expect(c.x).toBeCloseTo(want.x, 9);
    expect(c.y).toBeCloseTo(want.y, 9);
    expect(sideSet(c.needs)).toBe(sideSet(want.need));
    expect(c.variant.stem).toBe(want.variant);
    expect(c.variant.turn === 180).toBe(want.turned);
  });
}

export function expectBom(layout: Layout, rows: readonly BomFx[]) {
  expect(bom(layout.cells).map((r) => [r.family, r.stem, r.turn === 180, r.qty])).toEqual(rows.map((r) => [r.box, r.variant, r.turned_180, r.qty]));
}
