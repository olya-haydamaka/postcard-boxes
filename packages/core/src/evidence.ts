/**
 * How far something has been proven. Every profile, part kind, preset, feature and planner carries one; the UI shows
 * it as a badge and every agent result repeats it, so untested territory is never presented as tested.
 */
export type EvidenceLevel = 'printed' | 'simulated' | 'derived';

export interface Evidence {
  readonly level: EvidenceLevel;
  /** One line: what was printed or checked. */
  readonly note: string;
  /** Where the proof is recorded: test ids (P6, E9), decisions (D11b), files. */
  readonly refs: readonly string[];
}

const RANK: Readonly<Record<EvidenceLevel, number>> = { printed: 2, simulated: 1, derived: 0 };

export function evidence(level: EvidenceLevel, note: string, ...refs: string[]): Evidence {
  return { level, note, refs };
}

/** A set is only as proven as its least proven part. */
export function weakest(items: readonly Evidence[]): Evidence {
  if (items.length === 0) return evidence('derived', 'nothing to judge');
  return items.reduce((a, b) => (RANK[b.level] < RANK[a.level] ? b : a));
}
