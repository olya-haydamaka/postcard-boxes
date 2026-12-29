/// <reference lib="dom" />
// page.evaluate callbacks run in the browser: they need the DOM types (the root typecheck is Node-only otherwise)
import { inflateRawSync } from 'node:zlib';
import type { Locator, Page } from '@playwright/test';

/**
 * WebKit's own <select> builds its shadow tree with an inline stylesheet, which a strict style-src refuses; it is the
 * engine's message, not the app's (found in postcard-fronts).
 */
const WEBKIT_SELECT_CSP = /^Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline'/;

/** Fails the test on any console error or uncaught exception (a CSP violation is a console error). */
export function watchErrors(page: Page, browserName: string): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (browserName === 'webkit' && WEBKIT_SELECT_CSP.test(m.text())) return;
    errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

export const cells = (page: Page) => page.locator('#plan .cell');

/** The message in view. A hidden toast keeps its last text, so a check of `#toast` alone could pass on an old message. */
export const toast = (page: Page) => page.locator('#toast.show');

/** Screen point of a plan point (mm; y grows to the front). */
export async function at(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([x, y]) => {
      const svg = document.getElementById('plan') as unknown as SVGSVGElement;
      const pt = svg.createSVGPoint();
      pt.x = x;
      pt.y = Number(svg.dataset.y1) - y;
      const s = pt.matrixTransform(svg.getScreenCTM()!);
      return { x: s.x, y: s.y };
    },
    [x, y] as const,
  );
}

/**
 * An element's box on screen. The plan is drawn anew when the state changes, for example when the worker's masses
 * arrive, and an element caught mid-redraw has no box: measure again until it has one.
 */
export async function boxOf(l: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  for (let i = 0; i < 40; i++) {
    const box = await l.boundingBox();
    if (box) return box;
    await l.page().waitForTimeout(50);
  }
  throw new Error(`${String(l)} has no box`);
}

export async function dragTile(page: Page, fam: string, x: number, y: number) {
  const tile = await boxOf(page.locator(`.tile[data-fam="${fam}"]`));
  const to = await at(page, x, y);
  await page.mouse.move(tile.x + 20, tile.y + 20);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(tile.x + 20 + ((to.x - tile.x - 20) * k) / 8, tile.y + 20 + ((to.y - tile.y - 20) * k) / 8);
  await page.mouse.up();
}

/**
 * A finger drawn over the page from a screen point (Chromium only). It stops before it lifts: the emulation takes a
 * flick for one that still glides, and the next tap only ends the glide (on any page).
 */
export async function swipe(page: Page, from: { x: number; y: number }, dx: number, dy: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', [from]);
  for (let k = 1; k <= 10; k++) {
    await touch('touchMove', [{ x: from.x + (dx * k) / 10, y: from.y + (dy * k) / 10 }]);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(200);
  await touch('touchEnd', []);
  await cdp.detach();
}

/** What the browser keeps under a storage key (the saved plan is `haydamaka-boxes-v2`). */
export const stored = (page: Page, key = 'haydamaka-boxes-v2') => page.evaluate((k) => localStorage.getItem(k), key);

/** How many boxes the saved plan has; null when nothing is saved. */
export async function savedBoxes(page: Page): Promise<number | null> {
  const raw = await stored(page);
  return raw === null ? null : (JSON.parse(raw) as { project: { boxes: unknown[] } }).project.boxes.length;
}

/** File names in a ZIP, and one entry's text (the central directory, then the local entry). */
export function readZip(buf: Buffer): { names: string[]; text: (name: string) => string } {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const entries: { name: string; offset: number; size: number; method: number }[] = [];
  for (let i = 0; i < count; i++) {
    const nameLen = buf.readUInt16LE(p + 28);
    entries.push({ name: buf.toString('utf8', p + 46, p + 46 + nameLen), offset: buf.readUInt32LE(p + 42), size: buf.readUInt32LE(p + 20), method: buf.readUInt16LE(p + 10) });
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return {
    names: entries.map((e) => e.name),
    text: (name) => {
      const e = entries.find((x) => x.name === name)!;
      const start = e.offset + 30 + buf.readUInt16LE(e.offset + 26) + buf.readUInt16LE(e.offset + 28);
      const data = buf.subarray(start, start + e.size);
      return (e.method === 8 ? inflateRawSync(data) : data).toString('utf8');
    },
  };
}
