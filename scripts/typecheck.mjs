// Type-checks every package's sources with its own (platform-free) tsconfig, the app with DOM types, then the tests
// and configs with Node types.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const tsc = join('node_modules', 'typescript', 'bin', 'tsc');
const inDir = (dir) => (existsSync(dir) ? readdirSync(dir).map((p) => join(dir, p, 'tsconfig.json')).filter((p) => existsSync(p)) : []);
const projects = [...inDir('packages'), ...inDir('apps'), 'tsconfig.json'];

let failed = false;
for (const p of projects) {
  const r = spawnSync(process.execPath, [tsc, '--noEmit', '-p', p], { stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`typecheck failed: ${p}`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
