import type { Contact } from './contacts.ts';
import type { Placement } from './layout.ts';

/**
 * Lift advisor (oracle: boxkit/loads.py). MODEL, an estimate and not a measurement: every part has the same weight;
 * weight flows to the lifted part(s) along joints, split equally among the neighbours one step closer to a lifted
 * part. The result is the largest force on any single joint. Only locking joints carry load: parts that merely touch
 * (loose contacts, e.g. trays behind each other) do not (the oracle counted them; deliberate deviation).
 */
export function worstJointLoad(n: number, cs: readonly Contact[], lifted: readonly number[], weightsN: number | readonly number[]): number {
  const w = typeof weightsN === 'number' ? Array.from({ length: n }, () => weightsN) : [...weightsN];
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const c of cs) {
    if (c.kind !== 'joint') continue;
    adj[c.a]!.push(c.b);
    adj[c.b]!.push(c.a);
  }
  const dist = new Map<number, number>();
  const queue: number[] = [];
  for (const i of lifted) {
    dist.set(i, 0);
    queue.push(i);
  }
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q]!;
    for (const m of adj[c]!) {
      if (!dist.has(m)) {
        dist.set(m, dist.get(c)! + 1);
        queue.push(m);
      }
    }
  }
  if (dist.size < n) throw new Error('set is not connected');
  const load = [...w];
  const edge = new Map<string, number>();
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => dist.get(b)! - dist.get(a)!);
  for (const c of order) {
    const dc = dist.get(c)!;
    if (dc === 0) continue;
    const parents = adj[c]!.filter((p) => dist.get(p) === dc - 1);
    for (const p of parents) {
      const key = c < p ? `${c}-${p}` : `${p}-${c}`;
      edge.set(key, (edge.get(key) ?? 0) + load[c]! / parents.length);
      load[p]! += load[c]! / parents.length;
    }
  }
  return edge.size ? Math.max(...edge.values()) : 0;
}

/** Indices of the parts on the outermost column (E/W) or row (N/S) of a layout. */
export function edgeColumn(cells: readonly Placement[], side: 'N' | 'E' | 'S' | 'W'): number[] {
  const right = (c: Placement) => c.x + c.rf.shape.size[0];
  const top = (c: Placement) => c.y + c.rf.shape.size[1];
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const pick =
    side === 'E'
      ? (c: Placement, ref: number) => near(right(c), ref)
      : side === 'W'
        ? (c: Placement, ref: number) => near(c.x, ref)
        : side === 'N'
          ? (c: Placement, ref: number) => near(top(c), ref)
          : (c: Placement, ref: number) => near(c.y, ref);
  const ref =
    side === 'E' ? Math.max(...cells.map(right)) : side === 'W' ? Math.min(...cells.map((c) => c.x)) : side === 'N' ? Math.max(...cells.map(top)) : Math.min(...cells.map((c) => c.y));
  return cells.flatMap((c, i) => (pick(c, ref) ? [i] : []));
}

export type Verdict = 'ok' | 'marginal' | 'too high';

/** ok up to the lower hold estimate, marginal up to the upper one (both unverified). */
export function verdict(loadN: number, holdN: readonly [number, number]): Verdict {
  return loadN <= holdN[0] ? 'ok' : loadN <= holdN[1] ? 'marginal' : 'too high';
}

/** Standard gravity, as in the oracle. */
export const G_ACC = 9.81;
