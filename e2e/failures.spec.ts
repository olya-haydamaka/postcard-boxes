/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { cells, toast } from './helpers';

/**
 * What a reader sees when a part of the app can't load or run: a message in their language, and the same button works
 * once the cause is gone. Nothing here watches for console errors: the failures are the point, and browsers log them.
 */
const FAILED = 'Не вдалося побудувати файли. Спробуйте ще раз; якщо не допоможе, перезавантажте сторінку: план лишиться.';

/** Refuses matching requests until `allow()`: a connection that drops, or files a new version of the site replaced. */
async function refuse(page: Page, url: RegExp): Promise<{ allow: () => void }> {
  let on = true;
  await page.route(url, (route) => (on ? route.abort() : route.continue()));
  return { allow: () => void (on = false) };
}

const zip = (page: Page) => page.locator('.pfoot [data-act="zip"]');

for (const [what, url] of [
  ['the script that builds the files', /geometry\.worker[^/]*\.js/],
  ['the geometry kernel', /\.wasm$/],
] as const) {
  test(`${what} doesn't load: ZIP, 3MF and STL say so, and work once it does`, async ({ page }) => {
    const net = await refuse(page, url);
    await page.goto('/');
    await page.click('[data-act="fill"]');
    await expect(cells(page)).toHaveCount(32);
    await page.click('[data-act="tab"][data-v="print"]');
    await expect(toast(page)).toBeHidden({ timeout: 10_000 });
    await zip(page).click();
    await expect(toast(page)).toHaveText(FAILED);
    await expect(zip(page)).toHaveText('Завантажити ZIP (6)');
    await expect(zip(page)).toBeEnabled();
    await expect(toast(page)).toBeHidden({ timeout: 15_000 });
    await page.locator('.pfoot [data-act="3mf"]').click();
    await expect(toast(page)).toHaveText(FAILED);
    await expect(page.locator('.pfoot [data-act="3mf"]')).toHaveText('Завантажити 3MF');
    await expect(toast(page)).toBeHidden({ timeout: 15_000 });
    await page.locator('[data-act="stl"]').first().click();
    await expect(toast(page)).toHaveText(FAILED);
    net.allow();
    const [file] = await Promise.all([page.waitForEvent('download'), zip(page).click()]);
    expect(file.suggestedFilename()).toBe('postcard-boxes.zip');
    await expect(page.locator('table.bom tfoot')).toContainText('2,79 кг PETG', { timeout: 45_000 });
  });
}

test('without WebGL the 3D tab and the popup say what is missing; the front view is still there', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return /webgl/.test(kind) ? null : (get as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof get;
  });
  const uncaught: string[] = [];
  page.on('pageerror', (e) => uncaught.push(e.message));
  await page.goto('/');
  await page.click('[data-act="fill"]');
  await page.click('[data-act="tab"][data-v="3d"]');
  const NO_GL = 'Тривимірний вигляд недоступний у цьому браузері';
  await expect(page.locator('#v3d')).toContainText(NO_GL);
  await expect(page.locator('svg.elev')).toBeVisible();
  await page.click('[data-act="about"]');
  await expect(page.locator('.mbox [data-v3fig="one"]')).toContainText(NO_GL);
  expect(uncaught).toEqual([]);
});

test('the 3D view doesn\'t load: it says so, and opens once it can', async ({ page }) => {
  const net = await refuse(page, /scene3d[^/]*\.js/);
  const uncaught: string[] = [];
  page.on('pageerror', (e) => uncaught.push(e.message));
  await page.goto('/');
  await page.click('[data-act="fill"]');
  await page.click('[data-act="tab"][data-v="3d"]');
  await expect(page.locator('#v3d')).toContainText('3D-вигляд не завантажився. Перевірте з’єднання й перезавантажте сторінку: план лишиться.');
  net.allow();
  await page.reload();
  await page.click('[data-act="tab"][data-v="3d"]');
  await expect(page.locator('#v3d canvas')).toBeVisible();
  expect(uncaught).toEqual([]);
});

test('without JavaScript the page says what it needs', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, ...(baseURL ? { baseURL } : {}) });
  const page = await context.newPage();
  await page.goto('/');
  const note = page.locator('noscript .failed'); // by its own locator: text matching on the body skips a <noscript>
  await expect(note).toBeVisible();
  await expect(note).toContainText('Коробки для листівок');
  await expect(note).toContainText('потребує JavaScript');
  await context.close();
});
