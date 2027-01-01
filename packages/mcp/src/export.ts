import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { exportPlan, threeMf, type PrintPart, type Session } from '@boxes/commands';
import { partSolid } from '@boxes/core';
import { evaluate, hygiene, loadKernel, toBinarySTL } from '@boxes/geometry';

export interface ExportedFile {
  readonly name: string;
  readonly bytes: number;
  readonly massG?: number;
}

/** The folder an agent names; a leading ~ is the home folder, as in a shell. */
export function exportDir(dir: unknown): string {
  if (typeof dir !== 'string' || !dir.trim()) throw new Error('export_files needs dir, the folder to write into');
  return resolve(dir.replace(/^~(?=$|[\\/])/, () => homedir()));
}

/**
 * Writes the print files of the current layout into `dir`: one STL per variant file, postcard-boxes.3mf (the same
 * parts with every copy, for the slicer), README.txt (print list, settings, assembly, what is untested), plan.svg
 * (which file goes where), bom.csv and project.json; `only` limits the STLs and the 3MF to some of the files. Refused
 * while the layout has errors; every mesh must pass the export gate (watertight, no overhang past 45°, fits the bed)
 * before it is written.
 */
export async function exportFiles(session: Session, dir: unknown, version: string, only?: readonly string[]): Promise<{ dir: string; files: ExportedFile[] }> {
  const out = exportDir(dir);
  const d = session.derived;
  const errors = d.issues.filter((i) => i.level === 'error');
  if (errors.length) throw new Error(`the layout has problems, nothing exported: ${errors.map((i) => i.message).join('; ')}`);
  if (!d.layout.cells.length) throw new Error('the layout is empty');
  const plan = exportPlan(session.project, d, version);
  const unknown = (only ?? []).filter((n) => !plan.files.some((f) => f.name === n));
  if (unknown.length) throw new Error(`not in the print list: ${unknown.join(', ')}`);
  const k = await loadKernel();
  mkdirSync(out, { recursive: true });
  const files: ExportedFile[] = [];
  const parts: PrintPart[] = [];
  for (const f of only ? plan.files.filter((x) => only.includes(x.name)) : plan.files) {
    const rf = d.families.get(f.family)!;
    const m = evaluate(k, partSolid(rf, new Set(f.sides), d.ctx)).manifold;
    try {
      const h = hygiene(m, d.ctx.profile);
      if (!h.watertight || h.steepFaces > 0 || !h.fitsBed) throw new Error(`${f.name} fails the export gate: ${JSON.stringify(h)}`);
      const mesh = m.getMesh();
      const bytes = toBinarySTL(mesh, `${f.name} ${d.ctx.profile.id}`);
      writeFileSync(join(out, f.name), bytes);
      files.push({ name: f.name, bytes: bytes.byteLength, massG: +(h.volume * d.ctx.profile.print.density).toFixed(1) });
      const qty = d.bom.filter((r) => r.file === f.name).reduce((s, r) => s + r.qty, 0);
      parts.push({ name: f.name.replace(/\.stl$/, ''), qty, positions: mesh.vertProperties, indices: mesh.triVerts });
    } finally {
      m.delete();
    }
  }
  const set = await threeMf(parts, { title: plan.title, bedWidth: d.ctx.profile.print.bed[0] });
  writeFileSync(join(out, 'postcard-boxes.3mf'), set);
  files.push({ name: 'postcard-boxes.3mf', bytes: set.byteLength });
  for (const [name, text] of [['README.txt', plan.readme], ['plan.svg', plan.planSvg], ['bom.csv', plan.csv], ['project.json', plan.projectJson]] as const) {
    writeFileSync(join(out, name), text);
    files.push({ name, bytes: Buffer.byteLength(text) });
  }
  return { dir: out, files };
}
