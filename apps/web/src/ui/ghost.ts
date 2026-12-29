import { deriveProject, planSpace, rectOf, trayRules, type PlacedBox, type TraySize } from '@boxes/commands';
import { blocked, outside, resizeTray, snapBox, snapTray, type EdgeSnap, type Rect, type Refusal, type Side } from '@boxes/core';
import type { App } from '../app/state.ts';
import { cellSvg, esc, f2, hoverJoints, rr, type ViewBox } from './plan.ts';
import { boxOf, preset } from './render.ts';

/**
 * The ghost: the box under the pointer while placing, moving or copying, snapped by the engine's own placement rules
 * (packages/core/src/placement.ts), drawn with the variant it would get and the joints it would make (pb2-app.js
 * ghostAt/drawGhost). What the ghost shows is what the command will do.
 */
export interface GhostItem {
  /** The box it comes from (a move or a copy), or null for a new one. */
  readonly src: number | null;
  readonly family?: string;
  readonly tray?: TraySize;
  readonly x: number;
  readonly y: number;
  readonly lock?: readonly Side[];
}

export interface Ghost {
  readonly items: readonly GhostItem[];
  readonly ok: boolean;
  readonly reason?: Refusal;
  readonly copy: boolean;
  readonly w: number;
  readonly d: number;
}

export interface MoveDrag {
  readonly kind: 'move';
  /** The box under the pointer and every box that moves with it. */
  readonly id: number;
  readonly ids: readonly number[];
  readonly off: { readonly x: number; readonly y: number };
  copy: boolean;
}

export interface NewDrag {
  readonly kind: 'new';
  readonly f: string;
}

/** The ghost for a pointer at plan point p: a new box of type `f`, or the boxes being moved or copied. */
export function ghostAt(app: App, p: { x: number; y: number }, drag: MoveDrag | NewDrag | null): Ghost | null {
  const { doc, d } = app;
  const mv = drag?.kind === 'move' ? drag : null;
  const f = mv ? (boxOf(app, mv.id)?.tray ? 'tray' : boxOf(app, mv.id)?.family) : drag?.kind === 'new' ? drag.f : app.view.armed;
  if (!f) return null;
  const copy = !!mv?.copy;
  const ignore = new Set(mv && !copy ? mv.ids : []);
  const space = planSpace(doc, app.session.env, d, ignore);
  const b0 = mv ? boxOf(app, mv.id) : undefined;
  let item: GhostItem;
  let rect: Rect;
  let reason: Refusal | undefined;
  if (f === 'tray') {
    const s = snapTray(space, [p.x, p.y], trayRules(d));
    rect = s.rect;
    reason = s.refusal;
    item = { src: mv?.id ?? null, tray: { innerW: s.innerW, depth: s.depth }, x: rect.x, y: rect.y };
  } else {
    const rf = doc.families.find((x) => x.id === f) ? d.families.get(f) ?? preset(app, f) : preset(app, f);
    if (!rf) return null;
    const size: [number, number] = [rf.shape.size[0], rf.shape.size[1]];
    const s = snapBox(space, size, [p.x, p.y], mv ? [mv.off.x, mv.off.y] : undefined);
    rect = s.rect;
    reason = s.refusal;
    item = { src: mv?.id ?? null, family: f, x: rect.x, y: rect.y };
  }
  if (b0?.lock) item = { ...item, lock: b0.lock };
  if (reason === 'outside' && (p.x < -40 || p.y < -40 || (space.drawer && (p.x > space.drawer.width + 40 || p.y > space.drawer.depth + 40)))) {
    // far outside: the ghost follows the pointer
    item = { ...item, x: p.x - rect.w / 2, y: p.y - rect.d / 2 };
  }
  const items: GhostItem[] = [item];
  if (mv && mv.ids.length > 1 && b0) {
    const dx = item.x - b0.x;
    const dy = item.y - b0.y;
    for (const id of mv.ids) {
      if (id === mv.id) continue;
      const b = boxOf(app, id);
      if (!b) continue;
      const it: GhostItem = { src: id, ...(b.family ? { family: b.family } : {}), ...(b.tray ? { tray: b.tray } : {}), x: +(b.x + dx).toFixed(2), y: +(b.y + dy).toFixed(2), ...(b.lock ? { lock: b.lock } : {}) };
      items.push(it);
      if (!reason) {
        const r = rectOf(doc, app.session.env, d, { id: -1, ...it } as PlacedBox);
        if (outside(space, r)) reason = 'outside';
        else if (blocked(space, r)) reason = 'occupied';
      }
    }
  }
  return { items, ok: !reason, ...(reason ? { reason } : {}), copy, w: rect.w, d: rect.d };
}

/** The plan as it would be with the ghost in it: moved boxes left out (unless copied), the ghost's boxes added. */
function withGhost(app: App, g: Ghost, hide: ReadonlySet<number>) {
  const boxes: PlacedBox[] = app.doc.boxes.filter((b) => !hide.has(b.id));
  g.items.forEach((it, k) => boxes.push({ id: -1 - k, ...(it.family ? { family: it.family } : {}), ...(it.tray ? { tray: it.tray } : {}), x: it.x, y: it.y, ...(it.lock ? { lock: it.lock as Side[] } : {}) }));
  return deriveProject({ ...app.doc, boxes }, app.session.env);
}

export function drawGhost(app: App, g: Ghost | null, v: ViewBox, s: number, hide: ReadonlySet<number> = new Set()): void {
  const el = document.getElementById('ghost');
  if (!el) return;
  if (!g) {
    el.innerHTML = '';
    return;
  }
  const { t: T, F } = app;
  const px = (n: number) => n / s;
  const Ys = (y: number) => v.y1 - y;
  const d2 = withGhost(app, g, hide);
  let h = '';
  let joints = 0;
  g.items.forEach((_, k) => {
    const c = d2.layout.cells.find((x) => x.id === -1 - k);
    if (!c) return;
    const [w, dd] = c.rf.shape.size;
    const Yc = Ys(c.y + dd);
    h += `<g opacity="${g.ok ? 0.92 : 0.45}">${cellSvg(d2, c, Ys, ' ghostcell')}</g>`;
    if (g.ok) {
      h += `<path d="${rr(c.x - px(2), Yc - px(2), w + px(4), dd + px(4), 3 + px(2))}" fill="none" stroke="#2b241d" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
      h += hoverJoints(d2, c.index, Ys).replace(/^<path[^>]*\/>/, '');
    } else {
      h += `<path d="${rr(c.x, Yc, w, dd, 3)}" fill="url(#blk)" opacity=".5"/><path d="${rr(c.x, Yc, w, dd, 3)}" fill="none" stroke="#2b241d" stroke-width="2" stroke-dasharray="5 3" vector-effect="non-scaling-stroke"/>`;
    }
    joints += d2.layout.contacts.filter((q) => q.kind === 'joint' && (q.a === c.index || q.b === c.index)).length;
  });
  const c0 = d2.layout.cells.find((x) => x.id === -1);
  if (c0) {
    const first = g.items[0]!;
    const n = g.items.length;
    const unit = app.lang === 'uk' ? 'мм' : 'mm';
    let label = g.ok
      ? n > 1
        ? T.gGroup(n, F)
        : `${T.gJoints(joints, F)}${first.tray ? ` · ${F.n(first.tray.innerW, 1)} × ${F.n(first.tray.depth, 1)} ${unit}` : ''}`
      : g.reason === 'outside'
        ? T.rOutside
        : g.reason === 'narrow'
          ? T.rNarrow
          : T.rOccupied;
    if (g.copy) label = `+ ${T.gCopy} · ${label}`;
    const [w0, d0] = c0.rf.shape.size;
    const tw = px(label.length * 6.9 + 14);
    const th = px(19);
    const tx = c0.x + w0 / 2 - tw / 2;
    const ty = Ys(c0.y + d0) - th - px(6);
    h += `<rect x="${f2(tx)}" y="${f2(ty)}" width="${f2(tw)}" height="${f2(th)}" fill="${g.ok ? '#2b241d' : '#fff'}" stroke="#2b241d" stroke-width="1" vector-effect="non-scaling-stroke"/><text x="${f2(c0.x + w0 / 2)}" y="${f2(ty + th * 0.68)}" font-size="${f2(px(11))}" text-anchor="middle" fill="${g.ok ? '#fff' : '#2b241d'}">${esc(label)}</text>`;
  }
  el.innerHTML = h;
}

/** A tray being resized by one of its edges: the engine's edge rule, and the size label above it. */
export function resizeGhost(app: App, id: number, side: Side, p: { x: number; y: number }): { rect: Rect; snapTo?: EdgeSnap; innerW: number; depth: number } | null {
  const b = boxOf(app, id);
  if (!b?.tray) return null;
  const { doc, d } = app;
  const space = planSpace(doc, app.session.env, d, new Set([id]));
  const r = resizeTray(space, rectOf(doc, app.session.env, d, b), side, [p.x, p.y], trayRules(d));
  return { ...r, innerW: +(r.rect.w - 2 * d.ctx.d.T).toFixed(2), depth: r.rect.d };
}

export function drawResize(app: App, id: number, r: { rect: Rect; snapTo?: EdgeSnap; innerW: number; depth: number }, v: ViewBox, s: number): void {
  const g: Ghost = { items: [{ src: id, tray: { innerW: r.innerW, depth: r.depth }, x: r.rect.x, y: r.rect.y }], ok: true, copy: false, w: r.rect.w, d: r.rect.d };
  drawGhost(app, g, v, s, new Set([id]));
  const el = document.getElementById('ghost');
  if (!el) return;
  const { t: T, F } = app;
  const px = (n: number) => n / s;
  const unit = app.lang === 'uk' ? 'мм' : 'mm';
  const snap = r.snapTo === 'row' ? T.snapRow : r.snapTo === 'edge' ? T.snapEdge : r.snapTo === 'align' ? T.snapAlign : '';
  const label = `${F.n(r.innerW, 1)} × ${F.n(r.depth, 1)} ${unit}${snap ? ` · ${snap}` : ''}`;
  // replace the joint label with the size label
  el.innerHTML = el.innerHTML.replace(/<rect[^>]*fill="#2b241d" stroke="#2b241d"[^>]*\/><text[^>]*>[^<]*<\/text>$/, '');
  const tw = px(label.length * 6.9 + 14);
  const th = px(19);
  const cx = r.rect.x + r.rect.w / 2;
  const ty = v.y1 - (r.rect.y + r.rect.d) - th - px(8);
  el.insertAdjacentHTML('beforeend', `<rect x="${f2(cx - tw / 2)}" y="${f2(ty)}" width="${f2(tw)}" height="${f2(th)}" fill="#2b241d"/><text x="${f2(cx)}" y="${f2(ty + th * 0.68)}" font-size="${f2(px(11))}" text-anchor="middle" fill="#fff">${esc(label)}</text>`);
}
