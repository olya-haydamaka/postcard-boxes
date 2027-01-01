/// <reference lib="dom" />
// page.evaluate callbacks run in the browser: they need the DOM types (the root typecheck is Node-only otherwise)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { devices, expect, test, type Page } from '@playwright/test';
import { at, boxOf, cells, dragTile, readZip, savedBoxes, stored, swipe, toast, watchErrors } from './helpers';

/**
 * Design v2 (docs/spec.md) on the real engine, walked through in the production build under the site's CSP: the
 * design's steps, each checked against what the engine says it did.
 */
const BOM_CSV = readFileSync(resolve(import.meta.dirname, '../tests/fixtures/oracle/drawer_518x455-bom.csv'), 'utf8');

// Each test has a fresh context, so the plan starts empty. No reload: it would cut the first load's .wasm download.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#plan')).toBeVisible();
});

test('placing boxes: drag a tile or arm it and click; undo and redo; choose the locks', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  await expect(page.locator('#plan')).toContainText('Шухляда порожня.');
  await expect(page.locator('[data-act="zip"]').first()).toBeDisabled();
  await dragTile(page, 'postcard_a6', 60, 30);
  await expect(cells(page)).toHaveCount(1);
  await expect(page.locator('.tile[data-fam="postcard_a6"] .cnt')).toHaveText('× 1');
  // arm the envelope box and click beside the postcard box: it snaps to its edge, two joints (E2, both sets click)
  await page.click('.tile[data-fam="envelope_119"]');
  const p = await at(page, 190, 40);
  await page.mouse.click(p.x, p.y);
  await page.keyboard.press('Escape');
  await expect(cells(page)).toHaveCount(2);
  await expect(page.locator('.badge')).toHaveText('2 коробки · 1 з’єднання · 0 дотиків без замка');
  await page.click('[data-act="undo"]');
  await expect(cells(page)).toHaveCount(1);
  await page.click('[data-act="redo"]');
  await expect(cells(page)).toHaveCount(2);
  // the postcard box gets locks on all four sides: the plan moves 3.02 mm off the walls to give them room
  await page.locator('#plan .cell[data-id="1"] .hit').click();
  // Auto, and the six layouts that keep its east lock (02, 05, 06 turned, 07, 08, 09), as the prototype lists them
  await expect(page.locator('.lkc')).toHaveCount(7);
  await page.locator('.lkc[data-v="NESW"]').click();
  await expect(page.locator('#plan .cell[data-id="1"]')).toHaveAttribute('data-variant', '09_interior');
  await expect(page.locator('.lkc.on')).toHaveAttribute('data-v', 'NESW');
  await expect(page.locator('.issues')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a tray fills the gap it is dropped in, and its edge handles resize it', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  await page.fill('[data-k="dr.width"]', '160');
  await page.locator('[data-k="dr.width"]').press('Enter');
  await page.locator('[data-k="dr.width"]').blur();
  await dragTile(page, 'postcard_a6', 50, 20);
  await dragTile(page, 'tray', 138, 40);
  await expect(cells(page)).toHaveCount(2);
  await page.locator('#plan .cell[data-id="2"] .hit').click();
  await expect(page.locator('[data-k="tray.tw"]')).toHaveValue('36');
  await expect(page.locator('#plan .rh')).toHaveCount(4);
  // drag the north edge to the second row: it catches on the row
  const h = await boxOf(page.locator('#plan .rh[data-side="N"]'));
  const to = await at(page, 130, 164);
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('[data-k="tray.td"]')).toHaveValue('164.1');
  expect(errors).toEqual([]);
});

test('the drawer fill, the print list and the files: ZIP, one STL, the project, a link that opens it', async ({ page, context, browserName }) => {
  const errors = watchErrors(page, browserName);
  await page.click('[data-act="fill"]');
  await expect(cells(page)).toHaveCount(32);
  await expect(page.locator('.badge')).toHaveText('32 коробки · 56 з’єднань · 3 дотики без замка');
  await expect(page.locator('#panel')).toContainText('Помилок немає.');
  await page.click('[data-act="tab"][data-v="print"]');
  await expect(page.locator('table.bom tbody tr')).toHaveCount(6);
  await expect(page.locator('table.bom tfoot')).toContainText('32 коробки · 6 файлів · 2,79 кг PETG', { timeout: 45_000 });
  const [zip] = await Promise.all([page.waitForEvent('download'), page.locator('.pfoot [data-act="zip"]').click()]);
  expect(zip.suggestedFilename()).toBe('postcard-boxes.zip');
  const z = readZip(readFileSync(await zip.path()));
  expect(z.names.filter((n) => n.endsWith('.stl'))).toHaveLength(6);
  expect(z.names).toEqual(expect.arrayContaining(['README.txt', 'plan.svg', 'bom.csv', 'project.json']));
  const readme = z.text('README.txt');
  expect(readme).toMatch(/^Коробки для листівок · 32 коробки · 6 файлів\n/);
  expect(readme).toContain('СПИСОК ДРУКУ');
  expect(readme).toMatch(/3 × postcard_a6_07_edge_EWN\.stl {3}\(повернути на 180°\)/);
  expect(readme).not.toMatch(/PRINT|Untitled|turned/);
  // the drawing: every box with its file's number, and which side is the front
  const drawing = z.text('plan.svg');
  expect(drawing.match(/<text [^>]*>\d\d(?: ↻)?<\/text>/g)).toHaveLength(32);
  expect(drawing).toContain('▲ ПЕРЕД (Пн)');
  const want = BOM_CSV.trim().split('\n').map((l) => l.split(',').slice(0, 5).join(','));
  expect(z.text('bom.csv').trim().split('\n')).toEqual(want);
  // the same set as one 3MF: a part per file, and all 32 boxes to print
  const [mf] = await Promise.all([page.waitForEvent('download'), page.locator('.pfoot [data-act="3mf"]').click()]);
  expect(mf.suggestedFilename()).toBe('postcard-boxes.3mf');
  await expect(toast(page)).toHaveText('Готово: postcard-boxes.3mf — 32 коробки. Відкрийте його у слайсері й розставте коробки по столах.');
  const model = readZip(readFileSync(await mf.path())).text('3D/3dmodel.model');
  expect([...model.matchAll(/<object [^>]*name="([^"]+)"/g)].map((m) => `${m[1]}.stl`).sort()).toEqual(z.names.filter((n) => n.endsWith('.stl')).sort());
  expect(model.match(/<item /g)).toHaveLength(32);
  const [stl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="stl"][data-file="utility_tray_29_2u_01_row_end.stl"]')]);
  expect(readFileSync(await stl.path()).length).toBeGreaterThan(84);
  const [proj] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="save-proj"]')]);
  const doc = JSON.parse(readFileSync(await proj.path(), 'utf8'));
  expect([doc.schemaVersion, doc.boxes.length]).toEqual([2, 32]);
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click('[data-act="share"]');
    await expect(toast(page)).toHaveText('Посилання скопійовано: у ньому весь проєкт.');
    const url = await page.evaluate(() => navigator.clipboard.readText());
    expect(url).toMatch(/#p=[A-Za-z0-9_-]+$/);
    const other = await context.newPage();
    await other.goto(url);
    await expect(other.locator('#plan .cell')).toHaveCount(32);
    await other.close();
  }
  expect(errors).toEqual([]);
});

test('the ZIP holds the plan it was asked for, whatever changes while its files are built', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  await page.click('[data-act="fill"]');
  await expect(cells(page)).toHaveCount(32);
  // the plan is cleared while the first file is being built
  const [zip] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(() => {
      for (const act of ['zip', 'clear']) document.querySelector<HTMLElement>(`[data-act="${act}"]`)!.click();
    }),
  ]);
  await expect(cells(page)).toHaveCount(0);
  const z = readZip(readFileSync(await zip.path()));
  const stls = z.names.filter((n) => n.endsWith('.stl')).sort();
  expect(stls).toHaveLength(6);
  const listed = z.text('bom.csv').trim().split('\n').slice(1).map((l) => l.split(',')[4]);
  expect([...new Set(listed)].sort()).toEqual(stls);
  expect(z.text('README.txt')).toMatch(/^Коробки для листівок · 32 коробки · 6 файлів\n/);
  expect(JSON.parse(z.text('project.json')).boxes).toHaveLength(32);
  expect(errors).toEqual([]);
});

test('3D: the drawer closes with 10.8 mm to spare; English; the popup @smoke', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  await page.click('[data-act="fill"]');
  await page.click('[data-act="tab"][data-v="3d"]');
  // three.js loads and WebGL starts here for the first time: on a busy computer that takes a while
  await expect(page.locator('#v3d canvas')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.v3bar .st.ok')).toHaveText('Шухляда закриється: над найвищим лишається 10,8 мм.');
  await page.selectOption('[data-k="lang"]', 'en');
  await expect(page.locator('h1')).toHaveText('Postcard boxes');
  await expect(page.locator('.v3bar .st.ok')).toHaveText('The drawer closes: 10.8 mm clear above the tallest item.');
  await page.click('[data-act="about"]');
  await expect(page.locator('.mbox h2')).toHaveText('About the box system');
  await expect(page.locator('.mbox .ahold')).toHaveText('17.6–25.6 N');
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toBeHidden();
  expect(errors).toEqual([]);
});

/** Types a size and leaves the field with Enter, as a reader does. */
async function setSize(page: Page, k: string, value: string) {
  await page.fill(`[data-k="${k}"]`, value);
  await page.locator(`[data-k="${k}"]`).press('Enter');
}

test('what can\'t be done is said in Ukrainian: a fill that doesn\'t fit, a size out of range', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  const said = toast(page);
  await setSize(page, 'dr.width', '300');
  for (let i = 0; i < 2; i++) await page.click('[data-act="env"][data-v="+"]');
  await page.click('[data-act="fill"]');
  await expect(said).toHaveText('3 колонки конвертів не вміщаються; щонайбільше — 2.');
  await setSize(page, 'dr.width', '120');
  for (let i = 0; i < 2; i++) await page.click('[data-act="env"][data-v="-"]');
  await page.click('[data-act="fill"]');
  await expect(said).toHaveText('1 колонка конвертів не вміщається; щонайбільше — 0.');
  await setSize(page, 'dr.width', '50');
  await expect(said).toHaveText('Ширина всередині: від 60 до 2000 мм.');
  await expect(page.locator('[data-k="dr.width"]')).toHaveValue('120');
  await setSize(page, 'dr.height', '5');
  await expect(said).toHaveText('Корисна висота: від 20 до 1000 мм.');
  await expect(page.locator('[data-k="dr.height"]')).toHaveValue('160');
  // a drawer one row deep takes one row (D57)
  await setSize(page, 'dr.width', '518');
  await setSize(page, 'dr.depth', '100');
  await page.click('[data-act="fill"]');
  await expect(said).toHaveText('Поставлено 5 коробок.');
  await expect(page.locator('#panel')).toContainText('Помилок немає.');
  await page.locator('#plan .cell').last().locator('.hit').click();
  await setSize(page, 'tray.tw', '10');
  await expect(said).toHaveText('Ширина всередині: від 15 до 211,44 мм.');
  await expect(page.locator('[data-k="tray.tw"]')).toHaveValue('29');
  expect(errors).toEqual([]);
});

test('a chosen problem brings its boxes out; once it is solved, no box stays dimmed', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  await page.click('[data-act="fill"]');
  await expect(cells(page)).toHaveCount(32);
  await setSize(page, 'dr.width', '300');
  await page.locator('.issues li').first().click();
  expect(await page.locator('#plan .cell.dim').count()).toBeGreaterThan(0);
  await setSize(page, 'dr.width', '518');
  await expect(page.locator('#panel')).toContainText('Помилок немає.');
  await expect(page.locator('#plan .cell.dim')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('typing goes on while the masses arrive, and the click that ends it counts', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  // hold the kernel back, so the masses arrive while a number is half typed
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route(/\.wasm$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  await page.click('[data-act="fill"]');
  await expect(cells(page)).toHaveCount(32);
  const depth = page.locator('[data-k="dr.depth"]');
  await depth.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('40');
  release();
  await expect(page.locator('#panel .big')).toContainText('кг', { timeout: 45_000 });
  await expect(depth).toBeFocused();
  await expect(depth).toHaveValue('40');
  await page.keyboard.type('0');
  // straight from the field to the button: 400 mm is taken, and the drawer filled anew
  const fill = await boxOf(page.locator('[data-act="fill"]'));
  await page.mouse.click(fill.x + fill.width / 2, fill.y + fill.height / 2);
  await expect(page.locator('#plan')).toContainText('ШУХЛЯДА 518 × 400 мм');
  await expect(cells(page)).toHaveCount(29);
  expect(errors).toEqual([]);
});

test('by keyboard: the focus stays on what was pressed, and the popup holds it until it closes', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  const press = async (selector: string, key = 'Enter') => {
    await page.locator(selector).first().focus();
    await page.keyboard.press(key);
    await expect(page.locator(selector).first()).toBeFocused();
  };
  await press('[data-act="fill"]');
  await expect(cells(page)).toHaveCount(32);
  await press('[data-act="tab"][data-v="print"]');
  await press('[data-act="tab"][data-v="plan"]');
  await press('[data-act="env"][data-v="+"]');
  await press('[data-act="mode"][data-v="free"]');
  await press('[data-act="undo"]');
  await press('.tile[data-fam="envelope_119"]', ' ');
  await expect(page.locator('.tile[data-fam="envelope_119"]')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.locator('[data-act="about"]').focus();
  await page.keyboard.press('Enter');
  const inside = () => page.evaluate(() => !!document.activeElement?.closest('.mbox'));
  await expect(page.locator('.mbox')).toBeVisible();
  expect(await inside()).toBe(true);
  // Tab never reaches the page behind (it may leave for the browser's own controls: then nothing on the page has it)
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('#hdr, #root'))).toBe(false);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toBeHidden();
  await expect(page.locator('[data-act="about"]')).toBeFocused();
  expect(errors).toEqual([]);
});

test('on a phone: a swipe scrolls the list of boxes, a tap chooses one and shows the plan, another places it', async ({ browser, baseURL, browserName }) => {
  // with reduced motion the page jumps to the plan instead of gliding there, so a tap lands where it was measured
  const context = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce', ...(baseURL ? { baseURL } : {}) });
  const page = await context.newPage();
  const errors = watchErrors(page, browserName);
  await page.goto('/');
  await expect(page.locator('#plan')).toContainText('торкніться плану.');
  const tile = page.locator('.tile[data-fam="postcard_a6"]');
  await tile.scrollIntoViewIfNeeded();
  const at0 = await boxOf(tile);
  const before = await page.evaluate(() => window.scrollY);
  // the list is at the end of the page, so the finger pulls it down
  await swipe(page, { x: at0.x + 80, y: at0.y + 20 }, 0, 200);
  expect(await page.evaluate(() => window.scrollY)).toBeLessThan(before - 100);
  await expect(page.locator('.tile.armed')).toHaveCount(0);
  await tile.tap();
  await expect(tile).toHaveClass(/armed/);
  await expect(page.locator('.selbar')).toContainText('торкайтеся плану');
  await expect(page.locator('#plan')).toBeInViewport({ ratio: 0.9 });
  const p = await at(page, 60, 30);
  await page.touchscreen.tap(p.x, p.y);
  await expect(cells(page)).toHaveCount(1);
  expect(await savedBoxes(page)).toBe(1);
  // a tap where there is no room says why (the plan is drawn anew, without hints, when the box's mass arrives)
  await expect(page.locator('#panel .big')).not.toContainText('…', { timeout: 45_000 });
  await page.touchscreen.tap(p.x, p.y);
  await expect(page.locator('#ghost')).toContainText('Зайнято');
  expect(await savedBoxes(page)).toBe(1);
  // no hint speaks of keys or a wheel
  await page.locator('[data-act="disarm"]').tap();
  await expect(page.locator('body')).not.toContainText(/Shift|Ctrl|Esc|Колесо|колесо|Клацніть/);
  expect(errors).toEqual([]);
  await context.close();
});

test('on a phone: a swipe over the plan or the 3D view scrolls the page; only a box chosen first moves', async ({ browser, baseURL, browserName }) => {
  const context = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce', ...(baseURL ? { baseURL } : {}) });
  const page = await context.newPage();
  const errors = watchErrors(page, browserName);
  await page.goto('/');
  const scrolled = () => page.evaluate(() => window.scrollY);
  const top = () => page.evaluate(() => window.scrollTo(0, 0));
  const saved = async () => (JSON.parse((await stored(page))!) as { project: { boxes: { x: number; y: number }[] } }).project.boxes;
  /** Swipes up from a plan point, and says how far the page went. */
  const swipeFrom = async (x: number, y: number) => {
    await top();
    await swipe(page, await at(page, x, y), 0, -200);
    return scrolled();
  };

  // an empty plan, and one with a type chosen: the swipe scrolls and places nothing
  expect(await swipeFrom(250, 200)).toBeGreaterThan(100);
  await page.locator('.tile[data-fam="postcard_a6"]').tap();
  expect(await swipeFrom(250, 200)).toBeGreaterThan(100);
  await expect(cells(page)).toHaveCount(0);
  await expect(page.locator('#ghost')).toBeEmpty();
  await top();
  const p = await at(page, 60, 30);
  await page.touchscreen.tap(p.x, p.y);
  await expect(cells(page)).toHaveCount(1);
  await page.locator('[data-act="disarm"]').tap();
  await expect(page.locator('#panel .big')).not.toContainText('…', { timeout: 45_000 });

  // a box that isn't chosen lets the page scroll, and stays where it is
  const [before] = await saved();
  expect(await swipeFrom(60, 30)).toBeGreaterThan(100);
  expect(await saved()).toEqual([before]);
  await expect(page.locator('#plan .cell.sel')).toHaveCount(0);

  // a tap chooses it: now the finger moves the box, not the page
  await top();
  const q = await at(page, 60, 30);
  await page.touchscreen.tap(q.x, q.y);
  await expect(page.locator('#plan .cell.sel')).toHaveCount(1);
  const from = await at(page, 60, 30);
  const to = await at(page, 300, 300);
  await swipe(page, from, to.x - from.x, to.y - from.y);
  expect(await scrolled()).toBe(0);
  const [after] = await saved();
  expect(after!.x).toBeGreaterThan(before!.x + 150);
  expect(after!.y).toBeGreaterThan(before!.y + 150);
  // the rest of the plan still scrolls, and that keeps the choice
  expect(await swipeFrom(60, 30)).toBeGreaterThan(100);
  await expect(page.locator('#plan .cell.sel')).toHaveCount(1);

  // enlarged, the plan scrolls inside its frame first, and hands the rest to the page
  await top();
  for (let i = 0; i < 4; i++) await page.locator('[data-act="zoom"][data-v="+"]').tap();
  await page.evaluate(() => (document.getElementById('view')!.scrollTop = 0));
  const v = await boxOf(page.locator('#view'));
  await swipe(page, { x: v.x + 40, y: v.y + v.height * 0.6 }, 0, -150);
  expect(await page.evaluate(() => document.getElementById('view')!.scrollTop)).toBeGreaterThan(50);
  await page.evaluate(() => (document.getElementById('view')!.scrollTop = 1e6));
  await swipe(page, { x: v.x + 40, y: v.y + v.height * 0.6 }, 0, -150);
  expect(await scrolled()).toBeGreaterThan(50);

  // the 3D view: up and down scrolls, sideways turns
  await top();
  await page.locator('[data-act="tab"][data-v="3d"]').tap();
  await expect(page.locator('#v3d canvas')).toBeVisible();
  const label = () => page.locator('.v3front').evaluate((el) => (el as HTMLElement).style.left);
  const still = await label();
  const c = await boxOf(page.locator('#v3d canvas'));
  const mid = { x: c.x + c.width / 2, y: c.y + c.height / 2 };
  // it fits its frame, so the first swipe already reaches the page
  await swipe(page, mid, 0, -150);
  expect(await scrolled()).toBeGreaterThan(50);
  expect(await label()).toBe(still);
  await top();
  await swipe(page, mid, 100, 0);
  expect(await label()).not.toBe(still);
  expect(await scrolled()).toBe(0);
  expect(errors).toEqual([]);
  await context.close();
});
