import {
  footprint,
  resolveFamily,
  type Family,
  type Issue,
  type KindContext,
  type Placement,
  type Rect,
  type Registry,
  type ResolvedFamily,
  type SystemProfile,
} from '@boxes/core';
import { utilityTray } from '../presets.ts';

/**
 * Fit the system into a rectangular drawer (oracle: drawer.py; D33 – D35, and D57: one row is enough). The unit axis = the depth of
 * the postcard box (52.52, pitch 55.79) runs along the drawer depth: k units = k·d + (k − 1)·G. Across the width:
 * envelope columns (2-unit boxes + a 1-unit adapter if k is odd), as many postcard columns as fit, then one narrow
 * tray column in the leftover strip. All columns are k units deep, so the result is a plain stacks arrangement;
 * variants and the print list always come from that final layout (D36).
 */
export const MIN_TRAY_INNER = 15.0;

export interface DrawerParams {
  /** Inner width (mm). */
  readonly width: number;
  /** Inner depth, front to back (mm). */
  readonly depth: number;
  /**
   * Usable height: from the drawer floor to whatever is above it when it is closed. Optional; the planner ignores
   * it, `drawerIssues` checks the boxes and what stands in them against it (D47).
   */
  readonly height?: number;
  readonly envelopeColumns?: number;
  readonly trays?: boolean;
  readonly slackW?: number;
  readonly slackD?: number;
}

const FIT_EPS = 1e-6;

/**
 * A layout against the drawer it is meant for, on every change (not only when planning): the footprint must fit the
 * inner width × depth and the boxes the usable height (errors: such boxes do not go in), and what stands in them
 * should clear it too (a warning: postcards stand 45 mm above the rim, 149.2 mm in all).
 */
export function drawerIssues(drawer: DrawerParams, cells: readonly Placement[], profile: SystemProfile, footprints?: readonly Rect[]): Issue[] {
  if (!cells.length) return [];
  const issues: Issue[] = [];
  if (footprints) {
    // placed boxes (D50): each footprint, unused connectors included, must lie inside the drawer
    const x0 = Math.min(...footprints.map((f) => f.x));
    const y0 = Math.min(...footprints.map((f) => f.y));
    const w = Math.max(...footprints.map((f) => f.x + f.w)) - Math.min(0, x0);
    const d = Math.max(...footprints.map((f) => f.y + f.d)) - Math.min(0, y0);
    const out = footprints.flatMap((f, i) =>
      f.x < -FIT_EPS || f.y < -FIT_EPS || f.x + f.w > drawer.width + FIT_EPS || f.y + f.d > drawer.depth + FIT_EPS ? [i] : [],
    );
    if (out.length) {
      issues.push({
        level: 'error',
        code: 'drawer.overflow',
        message: `the layout is ${w.toFixed(2)} × ${d.toFixed(2)} mm; the drawer is ${drawer.width} × ${drawer.depth} mm inside`,
        data: { w, d, width: drawer.width, depth: drawer.depth },
        cells: out,
      });
    }
  } else {
    const [w, d] = footprint(cells);
    if (w > drawer.width + FIT_EPS || d > drawer.depth + FIT_EPS) {
      issues.push({
        level: 'error',
        code: 'drawer.overflow',
        message: `the layout is ${w.toFixed(2)} × ${d.toFixed(2)} mm; the drawer is ${drawer.width} × ${drawer.depth} mm inside`,
        data: { w, d, width: drawer.width, depth: drawer.depth },
      });
    }
  }
  const height = drawer.height;
  if (height === undefined) return issues;
  const tallest = Math.max(...cells.map((c) => c.rf.shape.size[2]));
  if (tallest > height + FIT_EPS) {
    issues.push({
      level: 'error',
      code: 'drawer.tooLow',
      message: `the boxes are ${tallest.toFixed(1)} mm tall; the drawer clears ${height} mm`,
      data: { tallest, height },
      cells: cells.flatMap((c, i) => (c.rf.shape.size[2] > height + FIT_EPS ? [i] : [])),
    });
    return issues;
  }
  const seen = new Set<string>();
  for (const c of cells) {
    const f = c.rf.family;
    if (seen.has(f.id) || f.payload?.h === undefined) continue;
    seen.add(f.id);
    const top = profile.print.floor + f.payload.h;
    if (top > height + FIT_EPS) {
      issues.push({
        level: 'warning',
        code: 'drawer.payloadTooTall',
        message: `${f.title}: what it stores stands ${top.toFixed(1)} mm tall (${(top - c.rf.shape.size[2]).toFixed(1)} mm above the rim); the drawer clears ${height} mm`,
        data: { family: f.id, top, height },
        cells: cells.flatMap((x, i) => (x.rf.family.id === f.id ? [i] : [])),
      });
    }
  }
  return issues;
}

/** The three families the planner arranges. */
export interface DrawerRoles {
  readonly post: ResolvedFamily;
  readonly env: ResolvedFamily;
  readonly adapter: ResolvedFamily;
}

export interface DrawerOption {
  readonly envelopeColumns: number;
  readonly postcardColumns: number;
  readonly units: number;
  readonly usedW: number;
  readonly usedD: number;
  readonly spareW: number;
  readonly spareD: number;
  readonly envelopeBoxes: number;
  readonly adapters: number;
  readonly postcardBoxes: number;
  readonly coverage: number;
}

export type ColumnRole = 'envelope' | 'postcard' | 'tray';

export interface DrawerColumn {
  readonly role: ColumnRole;
  readonly stack: readonly ResolvedFamily[];
  readonly x: number;
  readonly w: number;
}

export interface DrawerPlan {
  readonly width: number;
  readonly depth: number;
  readonly units: number;
  readonly columns: readonly DrawerColumn[];
  readonly usedW: number;
  readonly usedD: number;
  readonly spareW: number;
  readonly spareD: number;
  /** The tray families sized for this drawer (2 units, and 1 unit when k is odd). */
  readonly trays: readonly Family[];
  readonly options: readonly DrawerOption[];
}

/** Python's round(x, n) for the values a drawer plan reports (ties are irrelevant at 0.01 mm). */
export const round = (v: number, digits: number): number => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

const span = (widths: readonly number[], G: number): number =>
  widths.length ? widths.reduce((s, w) => s + w, 0) + G * (widths.length - 1) : 0;

const repeat = <T>(v: T, n: number): T[] => Array.from({ length: n }, () => v);

/** Largest k with k·unit + (k − 1)·G + slackD ≤ depth. */
export function unitsThatFit(depth: number, unit: number, G: number, slackD: number): number {
  return Math.max(0, Math.floor((depth - slackD + G) / (unit + G)));
}

/** Every mix of envelope and postcard columns (without trays), as the oracle lists them. */
export function drawerOptions(width: number, depth: number, roles: DrawerRoles, ctx: KindContext, slackW = 4.5, slackD = 3.0): DrawerOption[] {
  const G = ctx.d.G;
  const postW = roles.post.shape.size[0];
  const unit = roles.post.shape.size[1];
  const envW = roles.env.shape.size[0];
  const k = unitsThatFit(depth, unit, G, slackD);
  const rows: DrawerOption[] = [];
  if (k < 1) return rows;
  const usedD = k * unit + (k - 1) * G;
  for (let e = 0; e < 9; e++) {
    const base = span(repeat(envW, e), G);
    if (e && base + slackW > width) break;
    let p = 0;
    while (span([...repeat(envW, e), ...repeat(postW, p + 1)], G) + slackW <= width) p++;
    if (e + p === 0) continue;
    const usedW = span([...repeat(envW, e), ...repeat(postW, p)], G);
    rows.push({
      envelopeColumns: e,
      postcardColumns: p,
      units: k,
      usedW: round(usedW, 2),
      usedD: round(usedD, 2),
      spareW: round(width - usedW, 2),
      spareD: round(depth - usedD, 2),
      envelopeBoxes: e * Math.floor(k / 2),
      adapters: e * (k % 2),
      postcardBoxes: p * k,
      coverage: round((usedW * usedD) / (width * depth), 3),
    });
  }
  return rows;
}

export function planDrawer(
  params: DrawerParams,
  roles: DrawerRoles,
  reg: Registry,
  ctx: KindContext,
): { plan?: DrawerPlan; issues: Issue[] } {
  const { width, depth } = params;
  const envelopeColumns = params.envelopeColumns ?? 1;
  const trays = params.trays ?? true;
  const slackW = params.slackW ?? 4.5;
  const slackD = params.slackD ?? 3.0;
  const { G, T } = ctx.d;
  const postW = roles.post.shape.size[0];
  const unit = roles.post.shape.size[1];
  const envW = roles.env.shape.size[0];
  const k = unitsThatFit(depth, unit, G, slackD);
  // the oracle asks for two rows (drawer.py:91); one row is a plan too, and `drawerOptions` lists it (D57)
  if (k < 1) {
    return { issues: [{ level: 'error', code: 'drawer.tooShallow', message: `depth ${depth} mm holds only ${k} postcard-box unit(s)`, data: { depth, units: k, min: round(unit + slackD, 2) } }] };
  }
  const envSpan = span(repeat(envW, envelopeColumns), G);
  if (envSpan + slackW > width) {
    let max = 0;
    while (span(repeat(envW, max + 1), G) + slackW <= width) max++;
    return {
      issues: [
        {
          level: 'error',
          code: 'drawer.tooManyEnvelopeColumns',
          message: `${envelopeColumns} envelope column(s) need ${envSpan.toFixed(2)} mm of the ${width} mm width`,
          data: { envelopeColumns, need: envSpan, width, max },
        },
      ],
    };
  }
  let p = 0;
  while (span([...repeat(envW, envelopeColumns), ...repeat(postW, p + 1)], G) + slackW <= width) p++;
  const envStack = [...repeat(roles.env, Math.floor(k / 2)), ...repeat(roles.adapter, k % 2)];
  const postStack = repeat(roles.post, k);
  const stacks: (readonly ResolvedFamily[])[] = [...repeat(envStack, envelopeColumns), ...repeat(postStack, p)];
  const kinds: ColumnRole[] = [...repeat<ColumnRole>('envelope', envelopeColumns), ...repeat<ColumnRole>('postcard', p)];
  let usedW = span([...repeat(envW, envelopeColumns), ...repeat(postW, p)], G);
  const trayFamilies: Family[] = [];
  const issues: Issue[] = [];
  if (trays && stacks.length) {
    const inner = Math.floor((width - usedW - G - slackW - 2 * T) * 2) / 2;
    if (inner >= MIN_TRAY_INNER) {
      const tray2 = utilityTray(ctx.profile, inner, 2);
      const tray1 = utilityTray(ctx.profile, inner, 1);
      const r2 = resolveFamily(reg, tray2, ctx);
      const r1 = resolveFamily(reg, tray1, ctx);
      issues.push(...r2.issues, ...(k % 2 ? r1.issues : []));
      trayFamilies.push(tray2, ...(k % 2 ? [tray1] : []));
      stacks.push([...repeat(r2, Math.floor(k / 2)), ...repeat(r1, k % 2)]);
      kinds.push('tray');
      usedW += G + r2.shape.size[0];
    }
  }
  const usedD = k * unit + (k - 1) * G;
  const columns: DrawerColumn[] = [];
  let x = 0;
  stacks.forEach((stack, i) => {
    columns.push({ role: kinds[i]!, stack, x: round(x, 2), w: round(stack[0]!.shape.size[0], 2) });
    x += stack[0]!.shape.size[0] + G;
  });
  const uw = round(usedW, 2);
  const ud = round(usedD, 2);
  return {
    plan: {
      width,
      depth,
      units: k,
      columns,
      usedW: uw,
      usedD: ud,
      spareW: round(width - uw, 2),
      spareD: round(depth - ud, 2),
      trays: trayFamilies,
      options: drawerOptions(width, depth, roles, ctx, slackW, slackD),
    },
    issues,
  };
}
