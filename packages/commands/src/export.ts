import type { BomRow } from '@boxes/core';
import { renderPlanSvg } from './plan-svg.ts';
import { UNTITLED, type DerivedProject, type Project } from './project.ts';

/** One printable file: a family in one connector variant. */
export interface ExportFile {
  readonly name: string;
  readonly family: string;
  readonly stem: string;
  readonly sides: readonly string[];
}

export interface ExportPlan {
  /** The project's name and what it holds, as the README's heading says it. */
  readonly title: string;
  readonly files: readonly ExportFile[];
  readonly readme: string;
  /** Where each file's box stands: the top view, with the number and the family of every box. */
  readonly planSvg: string;
  readonly csv: string;
  readonly projectJson: string;
}

/** The words of the README and the drawing. `EXPORT_WORDS` is what an agent gets; the app passes the reader's. */
export interface ExportWords {
  /** The heading of a project nobody has named. */
  readonly title: string;
  readonly counts: (boxes: number, files: number) => string;
  readonly rules: (profile: string, app: string) => string;
  /** The sections, and what each says under its heading. */
  readonly printList: string;
  readonly printNote: string;
  readonly turned: (degrees: number) => string;
  readonly plan: string;
  readonly planNote: string;
  readonly settings: string;
  readonly settingsLines: readonly string[];
  readonly assembly: string;
  readonly assemblyLines: readonly string[];
  readonly untested: string;
  readonly untestedNote: string;
  readonly untestedLine: (family: string, note: string) => string;
  /** The drawing's edges. */
  readonly front: string;
  readonly back: string;
}

export const EXPORT_WORDS: ExportWords = {
  title: 'Postcard boxes',
  counts: (boxes, files) => `${boxes} ${boxes === 1 ? 'box' : 'boxes'} · ${files} ${files === 1 ? 'file' : 'files'}`,
  rules: (profile, app) => `Rules: profile ${profile}; made by postcard-boxes ${app}.`,
  printList: 'Print list',
  printNote: 'how many times to print each file; "turned 180°" = place it rotated',
  turned: (degrees) => `turned ${degrees}°`,
  plan: 'Plan',
  planNote: 'plan.svg shows where each box goes: the number and the name on a box are from its file\'s name; ↻ = turned 180°.',
  settings: 'Print settings',
  settingsLines: [
    'Upright on the floor, as exported; no supports.',
    '3 walls (0.42 mm lines), 0 % infill, 6 bottom layers of 0.2 mm.',
    'Made for a 0.4 mm nozzle and PETG: with another nozzle or plastic the locks may not click.',
  ],
  assembly: 'Assembly',
  assemblyLines: [
    'Join boxes by lowering one straight down along the rails of its neighbour; the click comes in the last 2–3 mm.',
    'Build from a corner, so each new box meets at most two neighbours.',
    'The click is a carry aid, not a hook: lift loaded sets larger than about 2 × 2 from below.',
  ],
  untested: 'Not printed yet',
  untestedNote: 'built and checked in software only',
  untestedLine: (family, note) => `${family}: ${note}`,
  front: 'FRONT (N)',
  back: 'BACK (S)',
};

/**
 * What an export contains, without building a mesh: the files to print, a README with the print list, the settings and
 * assembly notes, a drawing of the plan, the parts list as CSV (like the reference's bom.csv) and the project itself.
 */
export function exportPlan(project: Project, d: DerivedProject, version: string, words: ExportWords = EXPORT_WORDS): ExportPlan {
  const files = new Map<string, ExportFile>();
  for (const r of d.bom) if (!files.has(r.file)) files.set(r.file, { name: r.file, family: r.family, stem: r.stem, sides: r.sides });
  const p = d.ctx.profile;
  const heading = `${project.name === UNTITLED ? words.title : project.name} · ${words.counts(d.layout.cells.length, files.size)}`;
  const section = (title: string, lines: readonly string[], note = '') => [`${title.toUpperCase()}${note ? ` (${note})` : ''}`, ...lines.map((l) => `  ${l}`), ''];
  const turned = (r: BomRow) => (r.turn ? `   (${words.turned(r.turn)})` : '');
  const untested = d.bom.filter((r) => r.evidence.level !== 'printed').map((r) => words.untestedLine(r.family, r.evidence.note));
  const lines = [
    heading,
    '',
    words.rules(`${p.id} v${p.version}`, version),
    '',
    ...section(words.printList, d.bom.map((r) => `${String(r.qty).padStart(3)} × ${r.file}${turned(r)}`), words.printNote),
    ...section(words.plan, [words.planNote]),
    ...section(words.settings, words.settingsLines),
    ...section(words.assembly, words.assemblyLines),
    ...(untested.length ? section(words.untested, [...new Set(untested)], words.untestedNote) : []),
  ];
  const csv = ['box,variant,turned_180,qty,file', ...d.bom.map((r) => `${r.family},${r.stem},${r.turn === 180 ? 'True' : 'False'},${r.qty},${r.file}`)].join('\n');
  return {
    title: heading,
    files: [...files.values()],
    readme: `${lines.join('\n')}\n`,
    planSvg: `${renderPlanSvg(d, { title: heading, front: words.front, back: words.back })}\n`,
    csv: `${csv}\n`,
    projectJson: `${JSON.stringify(project, null, 1)}\n`,
  };
}
