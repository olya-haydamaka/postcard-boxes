import { flapRing, IDENTITY_FRAME, mateFrame, railRings, slitRing, slotRings, type Ring } from '@boxes/core';
import type { App } from '../app/state.ts';
import { esc } from './plan.ts';

/**
 * «Про систему» (docs/spec.md): the story, a box in 3D, how two boxes join, the lock up close and the numbers. The
 * figures are the engine's real meshes and outlines, not drawings of them; their three.js side is figures.ts, loaded
 * the first time the popup opens.
 */

/** A figure's markup: a canvas the figure draws into (figures.ts), and its reset button. */
export function figureHtml(key: string, height: number, hint: string): string {
  return `<div class="v3fig" data-v3fig="${key}" title="${esc(hint)}"><canvas class="figc" data-h="${height}"></canvas><button class="sm v3reset" data-act="figreset" data-v="${key}" aria-label="↺">↺</button></div>`;
}
const INK = '#2b241d';
const f2 = (n: number) => +n.toFixed(2);
const path = (r: Ring, map: (u: number, v: number) => [number, number]) => `M${r.map(([u, v]) => map(u, v).map(f2).join(' ')).join('L')}Z`;

/** The T-rail of wall A in the T-slot of wall B, seen from above, to scale (the engine's own rings). */
export function lockSection(app: App): string {
  const { t: T, F, d } = app;
  const p = d.ctx.profile;
  const D = d.ctx.d;
  const W = 40;
  const ax = W / 2;
  const rails = railRings(IDENTITY_FRAME, ax, p, D);
  const slots = slotRings(mateFrame(IDENTITY_FRAME, W, D.G), W - ax, D);
  // wall A's skin on y = 0, outward up the page; wall B's skin at y = G, facing it
  const base = 12;
  const map = (x: number, y: number): [number, number] => [x, base - y];
  const R = (x: number, y: number, w: number, h: number, fill: string, stroke: string) =>
    `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" fill="${fill}" stroke="${stroke}" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  let g = '';
  g += rails.map((r) => `<path d="${path(r, map)}" fill="#5DCAA5" stroke="#0F6E56" stroke-width="1" vector-effect="non-scaling-stroke"/>`).join('');
  g += slots.map((r) => `<path d="${path(r, map)}" fill="#F0997B" stroke="#993C1D" stroke-width="1" vector-effect="non-scaling-stroke"/>`).join('');
  g += R(0, base, W, D.T, '#B4B2A9', '#5F5E5A') + R(0, base - D.G - D.T, W, D.T, '#B4B2A9', '#5F5E5A');
  const BT = base - D.G - D.T;
  g += `<text x="${ax}" y="${f2(BT - 1.1)}" font-size="1.05" fill="${INK}" text-anchor="middle">${esc(T.lockHead(F.n(p.lock.headW, 1), F.n(D.iw, 1)))}</text>`;
  g += `<line x1="${W - 3}" y1="${f2(base - D.G)}" x2="${W - 3}" y2="${base}" stroke="${INK}" stroke-width="1" vector-effect="non-scaling-stroke" marker-start="url(#ar)" marker-end="url(#ar)"/>`;
  g += `<text x="${W - 2.3}" y="${f2(base - D.G / 2 + 0.4)}" font-size="1.05" fill="${INK}">G ${esc(F.n(D.G, 2))}</text>`;
  g += `<text x="1" y="${f2(BT - 1.1)}" font-size="0.95" fill="#5b4e3e">${esc(T.wallB)}</text><text x="1" y="${f2(base + D.T + 1.9)}" font-size="0.95" fill="#5b4e3e">${esc(T.wallA)}</text>`;
  g += `<text x="${ax}" y="${f2(base + D.T + 1.9)}" font-size="0.95" fill="#5b4e3e" text-anchor="middle">T ${esc(F.n(D.T, 2))} · ${esc(T.stem)} ${esc(F.n(D.stem, 2))} · ${esc(T.protr)} ${esc(F.n(D.top, 2))}</text>`;
  return `<svg class="diag" viewBox="0 ${f2(BT - 2.6)} ${W + 5} ${f2(D.T * 2 + D.G + 5.6)}" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace"><defs><marker id="ar" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L6 3L0 6Z" fill="${INK}"/></marker></defs>${g}</svg>`;
}

/** The click tab in a 52.52 mm wall, seen from inside: the engine's flap and slit, flap top and minimum height. */
export function clickTab(app: App): string {
  const { t: T, F, d } = app;
  const p = d.ctx.profile;
  const D = d.ctx.d;
  const W = 52.52;
  const H = 44;
  const c = W / 2;
  const sy = (z: number) => H - z;
  const map = (u: number, z: number): [number, number] => [u, sy(z)];
  let g = `<rect x="0" y="0" width="${W}" height="${H}" fill="#B4B2A9" stroke="#5F5E5A" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  g += `<path d="${path(slitRing(c, p, D), map)}" fill="${INK}"/>`;
  g += `<path d="${path(flapRing(c, p, D), map)}" fill="#9E9C93"/>`;
  const line = (z: number, col: string, dash: string, label: string, fill: string) =>
    `<line x1="0" x2="${W}" y1="${f2(sy(z))}" y2="${f2(sy(z))}" stroke="${col}" stroke-width="1" stroke-dasharray="${dash}" vector-effect="non-scaling-stroke"/><text x="${W + 1}" y="${f2(sy(z) + 0.5)}" font-size="1.9" fill="${fill}">${esc(label)} ${esc(F.n(z, 1))}</text>`;
  g += line(D.flapTop, INK, '3 2', T.tabTop, INK) + line(D.minHeight, '#8a7862', '1 2', T.minH, '#5b4e3e');
  g += `<text x="${W + 1}" y="${f2(sy(16) + 0.5)}" font-size="1.9" fill="#5b4e3e">${esc(T.tabLabel)}</text>`;
  g += `<text x="${W / 2}" y="${H + 3}" font-size="1.9" fill="#8a7862" text-anchor="middle">${esc(T.tabAxis)}</text>`;
  for (const z of [0, 10, 20, 30, 40]) g += `<text x="-1" y="${f2(sy(z) + 0.6)}" font-size="1.6" fill="#8a7862" text-anchor="end">${z}</text>`;
  return `<svg class="diag" viewBox="-5 -2 ${W + 30} ${H + 6.5}" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace">${g}</svg>`;
}

/** The popup's body (pb2-about.js html), in the order the design gives. */
export function aboutHtml(app: App): string {
  const { t: T } = app;
  const A = T.about;
  return (
    `<div class="about"><p class="alead">${esc(A.lead)}</p>` +
    `<h3>${esc(A.whyH)}</h3><ul class="awhy">${A.why.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` +
    `<h3>${esc(A.boxH)}</h3><div class="afig">${figureHtml('one', 250, T.v3Hint)}</div><p class="muted p v3fighint">${esc(T.v3Hint)}</p><p>${esc(A.boxP)}</p>` +
    `<h3>${esc(A.joinH)}</h3><div class="afig2"><figure class="fig">${figureHtml('two', 320, T.v3Hint)}<figcaption class="muted">${esc(A.cap1)}</figcaption></figure><figure class="fig">${figureHtml('done', 200, T.v3Hint)}<figcaption class="muted">${esc(A.cap2)}</figcaption></figure></div><p>${esc(A.joinP)}</p>` +
    `<h3>${esc(A.lockH)}</h3><figure class="fig">${lockSection(app)}<figcaption class="muted">${esc(T.rLockCap)}</figcaption></figure><figure class="fig">${clickTab(app)}<figcaption class="muted">${esc(T.rTabCap)}</figcaption></figure><p>${esc(A.lockP)}</p>` +
    `<h3>${esc(A.numH)}</h3><p class="muted p">${esc(A.numP)}</p><dl class="kv">${T.sym.map((r) => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl>` +
    `<h4>${esc(A.holdH)}</h4><p class="p0"><b class="ahold">${esc(A.holdV)}</b> · <span class="muted">${esc(A.holdNote)}</span></p>` +
    `<h4>${esc(A.limitsH)}</h4><ul>${T.limits.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`
  );
}

export function modalHtml(app: App): string {
  if (!app.view.about) return '';
  const A = app.t.about;
  return `<div class="mback" data-act="about-close"></div><div class="mbox" role="dialog" aria-modal="true" aria-label="${esc(A.title)}"><div class="mhead"><h2>${esc(A.title)}</h2><button class="x" data-act="about-close" aria-label="×">×</button></div><div class="mbody" tabindex="0">${aboutHtml(app)}</div></div>`;
}
