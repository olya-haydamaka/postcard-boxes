import { evidence, type ConnectorSet, type Derived, type Evidence, type Family, type Payload, type Side, type SystemProfile } from '@boxes/core';

/**
 * Payload rules: a box is derived from what it stores, not typed in.
 *   inner width = payload width + free width, or payload width × (1 + free ratio)
 *   height      = floor + payload height − visible height
 */
export interface StandingPayload {
  /** Width of the item standing in the box (A6 postcard: 105). */
  readonly w: number;
  /** Height of the item (A6: 148). */
  readonly h: number;
  /** How much of it shows above the rim (45). */
  readonly visible: number;
}

export function payloadHeight(p: StandingPayload, profile: SystemProfile): number {
  return profile.print.floor + p.h - p.visible;
}

/** Same free space in percent as a reference payload (oracle: scaled_width_box). */
export function sameRatioWidth(payloadW: number, referenceW: number, referenceFreeW: number): number {
  return payloadW * (1 + referenceFreeW / referenceW);
}

interface BoxFamilyOptions {
  readonly id: string;
  readonly title: string;
  readonly innerW: number;
  readonly height: number;
  readonly depthUnits: number;
  readonly separators: number;
  readonly evidence: Evidence;
  readonly innerDUnit?: number;
  readonly payload?: Payload;
}

function boxFamily(o: BoxFamilyOptions): Family {
  return {
    id: o.id,
    title: o.title,
    kind: 'box',
    params: { innerW: o.innerW, height: o.height, innerDUnit: o.innerDUnit ?? 50.0, depthUnits: o.depthUnits },
    // A family without separators has no separators feature at all: its evidence is the family's own.
    features: o.separators > 0 ? [{ id: 'separators', params: { count: o.separators } }] : [],
    evidence: o.evidence,
    ...(o.payload ? { payload: o.payload } : {}),
  };
}

export const A6_POSTCARD: StandingPayload = { w: 105.0, h: 148.0, visible: 45.0 };
/** Free width for postcards (D10): 6 mm = 5.71 %. */
export const A6_FREE_W = 6.0;

/** The six presets of the reference (spec.py PRESETS), derived from the profile like the oracle derives them. */
export function presets(profile: SystemProfile): Family[] {
  const height = payloadHeight(A6_POSTCARD, profile);
  const postcardW = A6_POSTCARD.w + A6_FREE_W;
  const envelopeW = sameRatioWidth(119.0, A6_POSTCARD.w, A6_FREE_W);
  const postcard: Payload = { w: A6_POSTCARD.w, h: A6_POSTCARD.h };
  // The envelope's height is not known (an open question): the box only assumes it stands like a postcard.
  const envelope: Payload = { w: 119.0 };
  const notPrinted = (note: string, ...refs: string[]) => evidence('simulated', `${note}; built and checked in software, not printed`, ...refs);
  return [
    boxFamily({
      id: 'postcard_a6',
      title: 'Postcard A6 · two decks',
      innerW: postcardW,
      height,
      depthUnits: 1,
      separators: 1,
      payload: postcard,
      evidence: evidence('printed', 'v4 solid separator box printed and accepted (2026-11-27); filled, the separator holds (2026-11-28)', 'P6', 'E1', 'D10', 'D11b'),
    }),
    boxFamily({
      id: 'postcard_a6_open',
      title: 'Postcard A6 · one compartment',
      innerW: postcardW,
      height,
      depthUnits: 1,
      separators: 0,
      payload: postcard,
      evidence: notPrinted('postcard box without separator', 'D20'),
    }),
    boxFamily({
      id: 'postcard_a6_triple',
      title: 'Postcard A6 · three thin decks',
      innerW: postcardW,
      height,
      depthUnits: 1,
      separators: 2,
      payload: postcard,
      evidence: notPrinted('postcard box with two separators', 'D20', 'E7'),
    }),
    boxFamily({
      id: 'envelope_119',
      title: 'Envelope 119 mm',
      innerW: envelopeW,
      height,
      depthUnits: 2,
      separators: 0,
      payload: envelope,
      evidence: evidence('printed', 'envelope box printed and accepted (2026-11-27); joined to boxes on both sides, both connector sets click (2026-11-28)', 'P6', 'E2', 'D12', 'D13'),
    }),
    boxFamily({
      id: 'envelope_119_1u',
      title: 'Envelope adapter · one unit',
      innerW: envelopeW,
      height,
      depthUnits: 1,
      separators: 0,
      payload: envelope,
      evidence: notPrinted('envelope-width adapter, one depth unit', 'D21', 'E8'),
    }),
    boxFamily({
      id: 'utility_tray_29_2u',
      title: 'Narrow tray 29 mm · two units',
      innerW: 29.0,
      height,
      depthUnits: 2,
      separators: 0,
      evidence: notPrinted('narrow tray, connectors on E/W only', 'D32', 'D35', 'E9'),
    }),
  ];
}

/** A narrow tray of any inner width (the drawer planner sizes it to the leftover strip). */
export function utilityTray(profile: SystemProfile, innerW: number, depthUnits: number, id?: string): Family {
  return boxFamily({
    id: id ?? `utility_tray_${innerW}_${depthUnits}u`,
    title: `Narrow tray ${innerW} mm · ${depthUnits} unit${depthUnits === 1 ? '' : 's'}`,
    innerW,
    height: payloadHeight(A6_POSTCARD, profile),
    depthUnits,
    separators: 0,
    evidence: evidence('simulated', 'narrow tray: built and checked in software, not printed', 'D35', 'E9'),
  });
}

/** Inner depth of one depth unit (the postcard box: 50 mm inside, 52.52 mm outside). */
export const UNIT_INNER_D = 50.0;

/** Connector sets fitted to a part's neighbours, per wall. */
export type FittedSets = Partial<Record<Side, readonly ConnectorSet[]>>;

/** A short, stable code for a set of fitted sets (FNV-1a of their positions to 0.01 mm, base 36). */
export function setsCode(sets: FittedSets): string {
  const text = (['N', 'E', 'S', 'W'] as const)
    .filter((s) => sets[s]?.length)
    .map((s) => `${s}:${sets[s]!.map((c) => `${c.offset.toFixed(2)}+${c.length.toFixed(2)}`).join(',')}`)
    .join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36).padStart(7, '0').slice(-5);
}

/**
 * A tray made to measure (D51): inner width × outer depth, as tall as the postcard boxes, no separators. A whole
 * number of depth units without fitted sets is exactly the oracle's tray (`utility_tray_<w>_<n>u`, so the drawer
 * plans keep their file names); another depth is `utility_tray_<w>x<d>`. Sets fitted to the neighbours make a part
 * of its own: its name ends in a code of the set positions, so two trays that lock differently never share a file.
 */
export function trayFamily(profile: SystemProfile, d: Derived, innerW: number, depth: number, sets?: FittedSets): Family {
  const { G } = d;
  const unit = UNIT_INNER_D + 2 * d.T;
  const n = Math.round((depth + G) / (unit + G));
  const whole = n >= 1 && Math.abs(n * unit + (n - 1) * G - depth) < 0.005;
  const fitted = sets && Object.values(sets).some((v) => v && v.length) ? sets : undefined;
  if (whole && !fitted) return utilityTray(profile, innerW, n);
  const dd = +depth.toFixed(2);
  const base = whole ? `utility_tray_${innerW}_${n}u` : `utility_tray_${innerW}x${dd}`;
  const id = fitted ? `${base}_${setsCode(fitted)}` : base;
  const family = boxFamily({
    id,
    title: `Tray ${innerW} × ${dd} mm${fitted ? ', locks fitted to its neighbours' : ''}`,
    innerW,
    height: payloadHeight(A6_POSTCARD, profile),
    depthUnits: 1,
    separators: 0,
    evidence: evidence('simulated', `tray made to measure${fitted ? ', locks fitted to its neighbours' : ''}: built and checked in software, not printed`, 'D51'),
  });
  const params: Record<string, unknown> = { ...family.params, depth: dd };
  if (fitted) params['sets'] = fitted;
  return { ...family, params };
}
