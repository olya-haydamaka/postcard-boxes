import type { TSchema } from 'typebox';
import Value from 'typebox/value';
import { connectorAdds, connectorBumps, connectorCuts } from './connectors.ts';
import { weakest, type Evidence } from './evidence.ts';
import { applyFrame } from './frame.ts';
import { difference3, union3, type Solid } from './ir.ts';
import type { Box3, Feature, Issue, KindContext, PartKind, PartShape, Turn } from './plugin.ts';
import { derive, type SystemProfile } from './profile.ts';

export function context(profile: SystemProfile): KindContext {
  return { profile, d: derive(profile) };
}

/** A feature used by a family, with its parameters. */
export interface FeatureUse {
  readonly id: string;
  readonly params: Readonly<Record<string, unknown>>;
}

/** What a family stores, standing on the floor. Informational: the drawer check uses its height. */
export interface Payload {
  /** Width of the item (A6 postcard: 105). */
  readonly w: number;
  /** Height of the item as it stands (A6: 148). Absent when unknown, as for the envelope (an open question). */
  readonly h?: number;
}

/** A family = one part kind with fixed parameters and features: what a user prints in up to N variants. */
export interface Family {
  readonly id: string;
  readonly title: string;
  readonly kind: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly features: readonly FeatureUse[];
  /** Evidence of this particular family (a printed preset is stronger than its kind in general). */
  readonly evidence: Evidence;
  readonly payload?: Payload;
}

export interface Registry {
  readonly kinds: ReadonlyMap<string, PartKind>;
  readonly features: ReadonlyMap<string, Feature>;
}

export interface ResolvedFeature {
  readonly feature: Feature;
  readonly params: Readonly<Record<string, unknown>>;
}

export interface ResolvedFamily {
  readonly family: Family;
  readonly kind: PartKind;
  readonly shape: PartShape;
  readonly features: readonly ResolvedFeature[];
  readonly issues: readonly Issue[];
  /** Turns allowed by the kind and every feature. */
  readonly turns: readonly Turn[];
  readonly evidence: Evidence;
}

export function hasErrors(issues: readonly Issue[]): boolean {
  return issues.some((i) => i.level === 'error');
}

function schemaIssues(where: string, schema: TSchema, params: unknown): Issue[] {
  if (Value.Check(schema, params)) return [];
  return [...Value.Errors(schema, params)].map((e) => ({
    level: 'error' as const,
    code: 'params.invalid',
    message: `${where}${e.instancePath}: ${e.message}`,
    data: { where, path: e.instancePath },
  }));
}

/**
 * The lock keep-out of a lockable face, in part coordinates: inside the skin, `keepOutInset` deep, from the face's
 * datum up to flapTop + keepOutAboveFlapTop. Nothing a feature adds may enter it (D16 as the code enforces it).
 */
export function keepOutBox(shape: PartShape, faceIndex: number, ctx: KindContext): Box3 {
  const f = shape.faces[faceIndex]!;
  const { T, flapTop } = ctx.d;
  const inset = ctx.profile.limits.keepOutInset;
  const corners = [
    applyFrame(f.frame, 0, -T - inset),
    applyFrame(f.frame, f.length, -T),
  ];
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  return {
    min: [Math.min(...xs), Math.min(...ys), f.zDatum],
    max: [Math.max(...xs), Math.max(...ys), f.zDatum + flapTop + ctx.profile.limits.keepOutAboveFlapTop],
  };
}

const EPS = 1e-9;

/**
 * Connector sets that are long enough to lock (≥ minConnectorWall) but shorter than any printed set (D46): the slot
 * leg then sits closer to the flap root than on any tested wall, so the click may differ. A warning, once per length.
 */
function shortSetIssues(shape: PartShape, ctx: KindContext): Issue[] {
  const below = ctx.profile.limits.untestedBelowSet;
  const byLength = new Map<string, string[]>();
  for (const face of shape.faces) {
    if (!face.lockable) continue;
    for (const s of face.sets) {
      if (s.length >= below - EPS) continue;
      const key = s.length.toFixed(2);
      const faces = byLength.get(key) ?? [];
      if (!faces.includes(face.id)) faces.push(face.id);
      byLength.set(key, faces);
    }
  }
  return [...byLength].map(([length, faces]) => ({
    level: 'warning' as const,
    code: 'face.set.untested',
    message: `connector set of ${length} mm on ${faces.join(', ')}: the lock is untested this short (the shortest printed set is ${below} mm)`,
    data: { length: Number(length), faces: faces.join(","), below },
  }));
}

/** True when two boxes share volume (touching is allowed). */
export function boxesOverlap(a: Box3, b: Box3): boolean {
  return [0, 1, 2].every((i) => Math.max(a.min[i]!, b.min[i]!) < Math.min(a.max[i]!, b.max[i]!) - EPS);
}

/** Parameters with the schema's defaults filled in (on a copy). */
export function withDefaults(schema: TSchema, params: unknown): Readonly<Record<string, unknown>> {
  return Value.Default(schema, Value.Clone(params)) as Record<string, unknown>;
}

export function resolveFamily(reg: Registry, input: Family, ctx: KindContext): ResolvedFamily {
  const kind = reg.kinds.get(input.kind);
  if (!kind) throw new Error(`unknown part kind "${input.kind}" in family ${input.id}`);
  const family: Family = { ...input, params: withDefaults(kind.params, input.params) };
  const issues: Issue[] = schemaIssues(`${family.id}.params`, kind.params, family.params);
  const features: ResolvedFeature[] = family.features.map((u) => {
    const feature = reg.features.get(u.id);
    if (!feature) throw new Error(`unknown feature "${u.id}" in family ${family.id}`);
    const params = withDefaults(feature.params, u.params);
    issues.push(...schemaIssues(`${family.id}.${u.id}`, feature.params, params));
    return { feature, params };
  });
  if (hasErrors(issues)) {
    return { family, kind, shape: { size: [0, 0, 0], faces: [] }, features, issues, turns: [0], evidence: family.evidence };
  }
  const shape = kind.shape(family.params, ctx);
  issues.push(...kind.validate(family.params, shape, ctx));
  issues.push(...shortSetIssues(shape, ctx));
  const { keepOutInset, keepOutAboveFlapTop } = ctx.profile.limits;
  const keepTop = ctx.d.flapTop + keepOutAboveFlapTop;
  for (const { feature, params } of features) {
    issues.push(...feature.validate(params, shape, ctx));
    shape.faces.forEach((face, i) => {
      if (!face.lockable) return;
      const keep = keepOutBox(shape, i, ctx);
      if (feature.occupancy(params, shape, ctx).some((b) => boxesOverlap(b, keep))) {
        issues.push({
          level: 'error',
          code: 'feature.keepOut',
          message: `${feature.id} enters the lock keep-out of face ${face.id}: nothing may come within ${keepOutInset} mm of a lockable wall below ${keepTop.toFixed(1)} mm`,
          data: { feature: feature.id, face: face.id },
        });
      }
    });
  }
  let turns = kind.turns(family.params);
  for (const { feature, params } of features) {
    const allowed = feature.turns(params);
    turns = turns.filter((t) => allowed.includes(t));
  }
  const evidence = weakest([family.evidence, kind.evidence, ...features.map((f) => f.feature.evidence(f.params))]);
  return { family, kind, shape, features, issues, turns, evidence };
}

/**
 * The solid of one variant: the kind's body plus the lock on every connected face, then the features
 * (oracle order, box.build_box: walls ∪ rails/slots → − slits → ∪ bumps → ∪ separators).
 */
export function partSolid(rf: ResolvedFamily, connected: ReadonlySet<string>, ctx: KindContext): Solid {
  if (hasErrors(rf.issues)) {
    throw new Error(`${rf.family.id}: ${rf.issues.filter((i) => i.level === 'error').map((i) => i.message).join('; ')}`);
  }
  const faces = rf.shape.faces.filter((f) => connected.has(f.id));
  const unknown = [...connected].filter((id) => !rf.shape.faces.some((f) => f.id === id));
  if (unknown.length) throw new Error(`${rf.family.id}: no face ${unknown.join(', ')}`);
  const short = faces.filter((f) => !f.lockable);
  if (short.length) {
    throw new Error(
      `${rf.family.id}: side(s) ${short.map((f) => f.id).join('')} too short for a connector set (< ${ctx.d.minConnectorWall.toFixed(2)} mm)`,
    );
  }
  const { profile: p, d } = ctx;
  const body = rf.kind.body(rf.family.params, rf.shape, ctx);
  const adds = faces.flatMap((f) => connectorAdds(f, p, d));
  const cuts = [...faces.flatMap((f) => connectorCuts(f, p, d)), ...(rf.kind.cuts?.(rf.family.params, rf.shape, ctx) ?? [])];
  const bumps = faces.flatMap((f) => connectorBumps(f, p, d));
  const feats = rf.features.flatMap(({ feature, params }) => feature.build(params, rf.shape, ctx) ?? []);
  const walls = adds.length ? union3(body, ...adds) : body;
  const cut = cuts.length ? difference3(walls, ...cuts) : walls;
  const extra = [...bumps, ...feats];
  return extra.length ? union3(cut, ...extra) : cut;
}
