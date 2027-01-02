import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Session } from '@boxes/commands';
import { openLive } from '@boxes/mcp';
import { expect, test, type Page } from '@playwright/test';
import { watchErrors } from './helpers';

/**
 * The geometry kernel under the site's CSP: the production build, served by wrangler with the site's headers, builds
 * the print files in a Web Worker with manifold. Only 'wasm-unsafe-eval' is added to postcard-fronts' CSP; any CSP
 * violation is a console error and fails the test.
 */
const REF = JSON.parse(readFileSync(resolve(import.meta.dirname, '../tests/fixtures/oracle/reference_metrics.json'), 'utf8')) as Record<
  string,
  { volume_mm3: number; watertight: boolean }
>;
const PRINTED_09 = REF['models/v4_solid_separator/postcard_box_v4_solid_09_interior.stl']!;

/**
 * Fill the 518 × 455 drawer and open the print list: every file is measured in the worker. Each test has a fresh
 * context, so the plan starts empty. Don't reload here: a reload cuts the first load's .wasm download, and WebKit logs
 * the cut download as a console error.
 */
async function measuredVolume(page: Page): Promise<number> {
  await page.click('[data-act="fill"]');
  await page.click('[data-act="tab"][data-v="print"]');
  const row = page.locator('tr[data-file="postcard_a6_09_interior.stl"]');
  await expect(row).toHaveAttribute('data-volume', /\d/, { timeout: 45_000 });
  return Number(await row.getAttribute('data-volume'));
}

test('the printed postcard box builds in a worker under the CSP @smoke', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  const res = await page.goto('/');
  const csp = res!.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval';");
  expect(csp).not.toMatch(/'unsafe-eval'|'unsafe-inline'/);
  const volume = await measuredVolume(page);
  // the oracle's parity bar for printed boxes: within 2 mm³ of the printed STL
  expect(Math.abs(volume - PRINTED_09.volume_mm3)).toBeLessThan(2);
  await expect(page.locator('html')).toHaveAttribute('data-engine', 'ready');
  expect(errors).toEqual([]);
});

test("without 'wasm-unsafe-eval' the kernel is refused: the CSP is enforced, in the worker too @smoke", async ({ page, context, browserName }) => {
  const errors = watchErrors(page, browserName);
  // Every response (the page, the worker script, the .wasm) gets the CSP without the one addition.
  await context.route('**/*', async (route) => {
    // gzip: the live host answers Firefox in zstd, which route.fetch passes on still packed
    const res = await route.fetch({ headers: { ...route.request().headers(), 'accept-encoding': 'gzip' } });
    const headers = { ...res.headers() };
    if (headers['content-security-policy']) headers['content-security-policy'] = headers['content-security-policy'].replace(" 'wasm-unsafe-eval'", '');
    await route.fulfill({ response: res, headers });
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-engine', 'error', { timeout: 45_000 });
  // Chromium: "…WebAssembly module violates the following Content Security policy directive…";
  // WebKit: "Refused to create a WebAssembly object because … the following Content Security Policy directive…";
  // Firefox: "call to WebAssembly.instantiate() blocked by CSP"
  expect(errors.join('\n')).toMatch(/WebAssembly.*(Content Security Policy directive|blocked by CSP)/i);
  // a font may still be on its way through route.fetch; without this it fails after the test, and so does the run
  await context.unrouteAll({ behavior: 'ignoreErrors' });
});

test('the site ships the licence of every package in it', async ({ request }) => {
  const text = await (await request.get('/licenses.txt')).text();
  expect(text.match(/^\S+ [\d.]+ \([\w.-]+\)$/gm)?.map((l) => l.replace(/ [\d.]+ /, ' '))).toEqual([
    '@fontsource/cormorant-garamond (OFL-1.1)',
    '@fontsource/jetbrains-mono (OFL-1.1)',
    'manifold-3d (Apache-2.0)',
    'three (MIT)',
    'typebox (MIT)',
  ]);
  for (const words of ['SIL OPEN FONT LICENSE', 'Apache License', 'three.js authors', 'Haydn Paterson']) expect(text).toContain(words);
});

test('the live session server (kept for a later version, D53) serves the same build, and the kernel runs there too', async ({ page, browserName }) => {
  // The app from apps/web/dist on 127.0.0.1, bound to one Session, with its own CSP. Not offered in v1 (no session_open).
  const live = await openLive(new Session(), { staticDir: resolve(import.meta.dirname, '../apps/web/dist') });
  try {
    const errors = watchErrors(page, browserName);
    const res = await page.goto(`http://127.0.0.1:${live.port}/#t=${live.token}`);
    expect(res!.headers()['content-security-policy']).toContain("script-src 'self' 'wasm-unsafe-eval';");
    const volume = await measuredVolume(page);
    expect(Math.abs(volume - PRINTED_09.volume_mm3)).toBeLessThan(2);
    expect(errors).toEqual([]);
  } finally {
    await live.close();
  }
});
