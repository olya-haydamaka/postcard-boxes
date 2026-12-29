import { setLayout } from './connector-set.ts';
import { CONSTRUCTION } from './construction.ts';
import type { Face } from './faces.ts';
import { frameAffine, type Frame2 } from './frame.ts';
import { polygon, prism, tag, transform, union3, type Ring, type Solid } from './ir.ts';
import type { Derived, SystemProfile } from './profile.ts';
import { rectUV } from './rings.ts';

/**
 * The lock, built from faces. This module is the only place that makes rails, slots, slits and bumps; part kinds only
 * declare faces and connector sets (oracle: box.rail, box.slot, flap_polygon, slit_polygon, bump_local).
 */

/** T-rail at u: stem through the skin, head at `stem` outside it (world xy rings). */
export function railRings(f: Frame2, u: number, p: SystemProfile, d: Derived): Ring[] {
  return [
    rectUV(f, u - d.T / 2, u + d.T / 2, -d.T / 2, d.stem),
    rectUV(f, u - p.lock.headW / 2, u + p.lock.headW / 2, d.stem, d.stem + d.T),
  ];
}

/** T-slot at u: two legs and two lips leaving lipGap open (world xy rings). */
export function slotRings(f: Frame2, u: number, d: Derived): Ring[] {
  const { iw, lipGap: lg, T, top } = d;
  return [
    rectUV(f, u - iw / 2 - T, u - iw / 2, -T / 2, top),
    rectUV(f, u + iw / 2, u + iw / 2 + T, -T / 2, top),
    rectUV(f, u - iw / 2, u - lg / 2, top - T, top),
    rectUV(f, u + lg / 2, u + iw / 2, top - T, top),
  ];
}

/** Click flap outline in the wall's (u, z) plane: root edge on the right at u = c + L/2, 45° top and bottom edges. */
export function flapRing(c: number, p: SystemProfile, d: Derived): Ring {
  const L = p.lock.flapLen;
  const z0 = p.lock.flapZ0;
  const ur = c + L / 2;
  const uf = c - L / 2;
  return [[ur, z0], [ur, z0 + d.flapRootH], [uf, z0 + d.flapRootH - L], [uf, z0 + L]];
}

/**
 * The slit around the flap, (u, z): the flap's mitred offset by slitW minus the flap, cut off at the root
 * (oracle: buffer(slit_w, mitre) − flap, clipped to u ≤ ur). With 45° flap edges every mitre is within shapely's
 * limit of 5, so the ring is exact and needs no polygon offsetting.
 */
export function slitRing(c: number, p: SystemProfile, d: Derived): Ring {
  const L = p.lock.flapLen;
  const s = p.lock.slitW;
  const z0 = p.lock.flapZ0;
  const hr = d.flapRootH;
  const r2 = Math.SQRT2;
  const ur = c + L / 2;
  const uf = c - L / 2;
  return [
    [ur, z0 - s * r2], // offset bottom edge meets the root line
    [ur, z0],
    [uf, z0 + L],
    [uf, z0 + hr - L],
    [ur, z0 + hr],
    [ur, z0 + hr + s * r2], // offset top edge meets the root line (= flapTop)
    [uf - s, z0 + hr - L + s * (r2 - 1)],
    [uf - s, z0 + L - s * (r2 - 1)],
  ];
}

/** Bump profile in the (v, z) plane: 45° flanks, flat tip, embedded in the skin. */
export function bumpRing(zc: number, d: Derived, p: SystemProfile): Ring {
  const e = -CONSTRUCTION.bumpEmbed;
  const tf = p.lock.tipFlat;
  return [[e, zc - d.h0], [0, zc - d.h0], [d.bumpH, zc - tf / 2], [d.bumpH, zc + tf / 2], [0, zc + d.h0], [e, zc + d.h0]];
}

/** Rails and slots of every set on the face, extruded over the face's rail z range. */
export function connectorAdds(face: Face, p: SystemProfile, d: Derived): Solid[] {
  const rails: Ring[] = [];
  const slots: Ring[] = [];
  for (const s of face.sets) {
    const { rail, slot } = setLayout(s);
    rails.push(...railRings(face.frame, rail, p, d));
    slots.push(...slotRings(face.frame, slot, d));
  }
  const [z0, z1] = face.railZ;
  return [tag('rail', prism('z', polygon(...rails), z0, z1)), tag('slot', prism('z', polygon(...slots), z0, z1))];
}

/** One slit per set, through the skin. */
export function connectorCuts(face: Face, p: SystemProfile, d: Derived): Solid[] {
  const m = frameAffine(face.frame, face.zDatum);
  return face.sets.map((s) => {
    const slit = prism('y', polygon(slitRing(setLayout(s).flap, p, d)), -d.T - CONSTRUCTION.slitOvercut, CONSTRUCTION.slitOvercut);
    return transform(m, slit);
  });
}

/** Two bumps per set on the flap's outer face: L at (c − dx, zL), H at (c + dx, zH). */
export function connectorBumps(face: Face, p: SystemProfile, d: Derived): Solid[] {
  const m = frameAffine(face.frame, face.zDatum);
  const w = p.lock.bumpW;
  const out: Solid[] = [];
  for (const s of face.sets) {
    const c = setLayout(s).flap;
    for (const [zc, uc] of [[d.zL, c - p.lock.bumpDx], [d.zH, c + p.lock.bumpDx]] as const) {
      const from = uc - w / 2;
      out.push(transform(m, prism('x', polygon(bumpRing(zc, d, p)), from, from + w)));
    }
  }
  return out.length ? [tag('flap', union3(...out))] : [];
}
