/// <reference lib="dom" />
// page.evaluate callbacks run in the browser: they need the DOM types (the root typecheck is Node-only otherwise)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { APP_URL, projectLink, Session } from '@boxes/commands';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { uk } from '../apps/web/src/i18n/uk';

/**
 * The pictures of the app, taken by `npm run screenshots` (playwright.screenshots.config.ts) from the production build:
 * the README's (docs/screenshots: the plan of a filled drawer, the 3D view, how two boxes join) and the one that link
 * previews show (apps/web/public/og.png). Not an end-to-end test: `npm run e2e` does not run it (its name is not
 * *.spec.ts).
 */
const ROOT = resolve(import.meta.dirname, '..');
const OUT = resolve(ROOT, 'docs/screenshots');

/** The 3D views draw again as each mesh arrives from the geometry worker: wait until the element looks the same twice. */
async function settled(l: Locator): Promise<void> {
  let prev: Buffer | undefined;
  for (let i = 0; i < 60; i++) {
    const shot = await l.screenshot({ animations: 'disabled' });
    if (prev?.equals(shot)) return;
    prev = shot;
    await l.page().waitForTimeout(500);
  }
  throw new Error(`${String(l)} kept changing`);
}

/** Moves the mouse off every button, so no hover state shows. */
const away = (page: Page) => page.mouse.move(2, 2);

test('the README screenshots', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-engine', 'ready');
  await page.selectOption('[data-k="lang"]', 'en');
  await page.click('[data-act="fill"]');
  await expect(page.locator('#plan .cell')).toHaveCount(32);
  await page.evaluate(() => document.fonts.ready);
  await away(page);
  await expect(page.locator('#toast')).toBeHidden({ timeout: 10_000 });
  await page.screenshot({ path: resolve(OUT, 'plan.png') });

  await page.click('[data-act="tab"][data-v="3d"]');
  await away(page);
  await settled(page.locator('#v3d'));
  await page.screenshot({ path: resolve(OUT, '3d.png') });

  await page.click('[data-act="about"]');
  await away(page);
  const join = page.locator('.mbox .afig2');
  await join.scrollIntoViewIfNeeded();
  await settled(join);
  await join.screenshot({ path: resolve(OUT, 'joining.png') });
});

/** A @fontsource stylesheet with its font files inlined, so the card needs no server. */
function inlineFonts(pkg: string, file: string): string {
  const dir = resolve(ROOT, 'node_modules/@fontsource', pkg);
  return readFileSync(resolve(dir, file), 'utf8').replace(/url\(\.\/(files\/[^)]+\.woff2)\)/g, (_, f: string) => `url(data:font/woff2;base64,${readFileSync(resolve(dir, f)).toString('base64')})`);
}

/** A small set in free space, with locks on its outer walls too: what the boxes are, at a glance. */
function smallSet(): Session {
  const s = new Session();
  const run = (name: string, args: unknown) => {
    const r = s.dispatch({ name, args, actor: { kind: 'agent', name: 'screenshots' } });
    const wrong = r.ok ? r.issues.filter((i) => i.level === 'error').map((i) => i.message) : [r.error];
    if (wrong.length) throw new Error(`${name}: ${wrong.join('; ')}`);
  };
  run('space.set', { mode: 'free' });
  run('box.place', { type: 'envelope_119', x: 0, y: 0 });
  for (const x of [131.59, 248.38]) for (const y of [0, 55.79]) run('box.place', { type: 'postcard_a6', x, y });
  run('box.lock', { ids: s.project.boxes.map((b) => b.id), sides: ['N', 'E', 'S', 'W'] });
  return s;
}

test('the link preview', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1500, height: 1250 });
  await page.goto(`/${new URL(await projectLink(smallSet().project)).hash}`);
  await page.click('[data-act="tab"][data-v="3d"]');
  const view = page.locator('#v3d');
  await expect(view.locator('canvas')).toBeVisible();
  // the boxes alone, on nothing: no labels, no buttons, no paper
  await view.evaluate((host) => {
    for (const el of host.children) if (el.nodeName !== 'CANVAS') (el as HTMLElement).style.visibility = 'hidden';
    for (let el: HTMLElement | null = host as HTMLElement; el; el = el.parentElement) Object.assign(el.style, { background: 'transparent', boxShadow: 'none' });
    document.getElementById('toast')!.style.visibility = 'hidden';
  });
  await away(page);
  await settled(view);
  const boxes = (await view.screenshot({ omitBackground: true, animations: 'disabled' })).toString('base64');

  // the card itself: postcard-fronts' layout, so the two sites' previews look like siblings
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.goto('about:blank');
  await page.setContent(`<!doctype html><html lang="uk"><head><meta charset="utf-8"><style>
${inlineFonts('cormorant-garamond', '500.css')}
${inlineFonts('jetbrains-mono', '400.css')}
${inlineFonts('jetbrains-mono', '500.css')}
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; background: #efeae2; color: #2b241d; position: relative; overflow: hidden; }
.copy { position: absolute; left: 80px; top: 0; bottom: 0; width: 520px; display: flex; flex-direction: column;
  justify-content: center; gap: 28px; }
h1 { font: 500 84px/0.98 'Cormorant Garamond', serif; letter-spacing: -0.01em; }
.spec { font: 400 22px/1.4 'JetBrains Mono', monospace; color: #8a7862; }
.local { font: 400 21px/1.4 'JetBrains Mono', monospace; color: #5b4e3e; }
.url { position: absolute; left: 80px; bottom: 56px; font: 500 22px 'JetBrains Mono', monospace; color: #b5533a; }
img { position: absolute; right: -60px; top: 50%; transform: translateY(-50%); width: 760px; }
</style></head><body>
<img src="data:image/png;base64,${boxes}" alt="">
<div class="copy">
  <h1>${uk.title.replace(' ', '<br>')}</h1>
  <div class="spec">листівки A6 · конверти 119 мм<br>STL для 3D-друку, без підтримок</div>
  <div class="local">Коробки тримаються одна одної.</div>
</div>
<div class="url">${new URL(APP_URL).host}</div>
</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: resolve(ROOT, 'apps/web/public/og.png'), scale: 'css' });
});
