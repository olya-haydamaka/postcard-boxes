/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { projectLink, Session, type Actor, type Project } from '@boxes/commands';
import { expect, test, type Page } from '@playwright/test';
import { cells, dragTile, savedBoxes, stored, toast, watchErrors } from './helpers';

/**
 * Opening a project someone else made, or one saved earlier (D55): a share link, project.json, and what happens when
 * either can't be opened. Whatever is opened, the reader's own plan is never lost.
 */
const who: Actor = { kind: 'agent', name: 'test' };
const SAVED = 'haydamaka-boxes-v2';

/** One postcard box in the default drawer. */
function oneBox(): Project {
  const s = new Session();
  s.dispatch({ name: 'box.place', args: { type: 'postcard_a6', x: 0, y: 0 }, actor: who });
  return s.project;
}

/** The part of a link after the site's address, so it opens on whatever server the suite runs against. */
const hashOf = async (doc: unknown) => new URL(await projectLink(doc as Project)).hash;

/** The reader's own plan: the default drawer, filled. */
async function ownPlan(page: Page) {
  await page.goto('/');
  await page.click('[data-act="fill"]');
  await expect(cells(page)).toHaveCount(32);
  expect(await savedBoxes(page)).toBe(32);
}

test('a link opens without touching the saved plan, and Undo brings that plan back', async ({ page, context, browserName }) => {
  await ownPlan(page);
  const link = `/${await hashOf(oneBox())}`;
  const tab = await context.newPage();
  const errors = watchErrors(tab, browserName);
  await tab.goto(link);
  await expect(cells(tab)).toHaveCount(1);
  await expect(toast(tab)).toHaveText('Проєкт відкрито. «Скасувати» поверне попередній план.');
  // looking changes nothing saved, and the address still stands for the plan in view
  expect(await savedBoxes(tab)).toBe(32);
  expect(tab.url()).toContain('#p=');
  await tab.reload();
  await expect(cells(tab)).toHaveCount(1);
  expect(await savedBoxes(tab)).toBe(32);
  const undo = tab.locator('[data-act="undo"]');
  await expect(undo).toHaveAttribute('title', 'Скасувати: Відкрито проєкт');
  await undo.click();
  await expect(cells(tab)).toHaveCount(32);
  expect(tab.url()).not.toContain('#p=');
  expect(await savedBoxes(tab)).toBe(32);
  await tab.click('[data-act="redo"]');
  await expect(cells(tab)).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('the first change makes the plan from a link the reader\'s own: saved, and out of the address', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  await page.goto(`/${await hashOf(oneBox())}`);
  await expect(cells(page)).toHaveCount(1);
  await expect(toast(page)).toHaveText('Проєкт відкрито.');
  expect(await savedBoxes(page)).toBeNull();
  await dragTile(page, 'postcard_a6', 200, 30);
  await expect(cells(page)).toHaveCount(2);
  expect(page.url()).not.toContain('#p=');
  expect(await savedBoxes(page)).toBe(2);
  await page.reload();
  await expect(cells(page)).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('a link pasted into the open tab opens there, and Back returns to the plan before it', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  await ownPlan(page);
  const hash = await hashOf(oneBox());
  await page.evaluate((h) => {
    location.hash = h;
  }, hash);
  await expect(cells(page)).toHaveCount(1);
  await page.goBack();
  await expect(cells(page)).toHaveCount(32);
  expect(await savedBoxes(page)).toBe(32);
  expect(errors).toEqual([]);
});

test('a link that can\'t be opened says so, keeps the plan, and leaves the next visit alone', async ({ page, context, browserName }) => {
  await ownPlan(page);
  const doc = oneBox();
  const bad: Record<string, string> = {
    damaged: '#p=AAAA',
    'an unknown printer profile': await hashOf({ ...doc, profile: 'voron-0.6-abs' }),
    'an unknown part kind': await hashOf({ ...doc, families: doc.families.map((f) => ({ ...f, kind: 'cylinder' })) }),
    'two boxes with one id': await hashOf({ ...doc, boxes: [doc.boxes[0], { ...doc.boxes[0], x: 200 }] }),
  };
  for (const [what, hash] of Object.entries(bad)) {
    const tab = await context.newPage();
    const errors = watchErrors(tab, browserName);
    await tab.goto(`/${hash}`);
    await expect(cells(tab), what).toHaveCount(32);
    await expect(toast(tab), what).toHaveText('Посилання не відкрилося: воно пошкоджене або з новішої версії програми.');
    expect(await savedBoxes(tab), what).toBe(32);
    expect(tab.url(), what).not.toContain('#p=');
    await tab.goto('/');
    await expect(cells(tab), what).toHaveCount(32);
    expect(errors, what).toEqual([]);
    await tab.close();
  }
});

test('a saved project opens again, over an empty plan too; another file says what is needed', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  const pick = async (file: { name: string; mimeType: string; buffer: Buffer }) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act="open-proj"]')]);
    await chooser.setFiles(file);
  };
  await ownPlan(page);
  await page.click('[data-act="tab"][data-v="print"]');
  const [saved] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="save-proj"]')]);
  const json = readFileSync(await saved.path());
  await page.click('[data-act="tab"][data-v="plan"]');
  await page.click('[data-act="clear"]');
  await expect(cells(page)).toHaveCount(0);
  await page.click('[data-act="tab"][data-v="print"]');
  await pick({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"notes": true}') });
  await expect(toast(page)).toHaveText('Файл не відкрився. Потрібен project.json, збережений тут або вийнятий із ZIP.');
  await pick({ name: 'project.json', mimeType: 'application/json', buffer: json });
  await expect(toast(page)).toHaveText('Проєкт відкрито.');
  await expect(page.locator('table.bom tbody tr')).toHaveCount(6);
  expect(await savedBoxes(page)).toBe(32); // a file has no address to come back to: it is saved at once
  await pick({ name: 'project.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(oneBox())) });
  await expect(page.locator('table.bom tbody tr')).toHaveCount(1);
  await expect(toast(page)).toHaveText('Проєкт відкрито. «Скасувати» поверне попередній план.');
  await page.click('[data-act="undo"]');
  await expect(page.locator('table.bom tbody tr')).toHaveCount(6);
  expect(errors).toEqual([]);
});

test('a drawer that takes more than 400 boxes keeps them all over a reload (D56)', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  await page.goto('/');
  for (const [k, v] of [['dr.width', '2000'], ['dr.depth', '1500']] as const) {
    await page.fill(`[data-k="${k}"]`, v);
    await page.locator(`[data-k="${k}"]`).press('Enter');
  }
  await page.click('[data-act="fill"]');
  await expect(cells(page)).toHaveCount(416);
  await page.reload();
  await expect(cells(page)).toHaveCount(416);
  expect(errors).toEqual([]);
});

test('a saved plan this version can\'t read is set aside, not lost', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  await page.goto('/');
  const old = '{"project":{"schemaVersion":9,"boxes":[]},"env":1}';
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [SAVED, old] as const);
  await page.reload();
  await expect(toast(page)).toHaveText('Збережений план не відкрився, тож план порожній. Його копія лишилася в цьому браузері.');
  await dragTile(page, 'postcard_a6', 60, 30);
  await expect(cells(page)).toHaveCount(1);
  expect(await stored(page, `${SAVED}-unread`)).toBe(old);
  expect(await savedBoxes(page)).toBe(1);
  expect(errors).toEqual([]);
});

test('if the app can\'t start, it says so and offers an empty plan; the saved one is kept', async ({ page }) => {
  await ownPlan(page);
  const mine = await stored(page);
  // stands in for a fault only this saved plan causes: number formatting breaks while the plan is saved
  await page.addInitScript((k) => {
    if (localStorage.getItem(k)) Object.defineProperty(Intl, 'PluralRules', { value: undefined });
  }, SAVED);
  await page.goto('/');
  await expect(page.locator('.failed')).toContainText('План не відкрився');
  await page.click('.failed button');
  await expect(page.locator('#plan')).toContainText('Шухляда порожня.');
  expect(await stored(page, `${SAVED}-unread`)).toBe(mine);
});

test('a box type the palette doesn\'t offer keeps its own name in the list of types', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  const s = new Session();
  s.dispatch({ name: 'box.place', args: { type: 'postcard_a6_triple', x: 0, y: 0 }, actor: who });
  s.dispatch({ name: 'family.create', args: { id: 'playing_cards', title: 'Гральні карти', payloadW: 63.5, payloadH: 88.9, visible: 30 }, actor: who });
  s.dispatch({ name: 'box.place', args: { type: 'playing_cards', x: 200, y: 0 }, actor: who });
  expect(s.project.boxes).toHaveLength(2);
  await page.goto(`/${await hashOf(s.project)}`);
  const type = page.locator('[data-k="boxType"]');
  await page.locator('#plan .cell[data-id="1"] .hit').click();
  await expect(type).toHaveValue('postcard_a6_triple');
  await expect(type.locator('option:checked')).toHaveText('Листівки A6 · три тонкі колоди');
  await page.locator('#plan .cell[data-id="2"] .hit').click();
  await expect(type).toHaveValue('playing_cards');
  await expect(type.locator('option:checked')).toHaveText('Гральні карти');
  expect(errors).toEqual([]);
});

test('two projects may use one name for boxes of different sizes: the 3D view shows each its own', async ({ page, browserName }) => {
  const errors = watchErrors(page, browserName);
  // notes the inner width of every box whose 3D mesh the page gets from the geometry worker
  await page.addInitScript(() => {
    const seen: number[] = [];
    const asked = new Map<number, number>();
    const post = Worker.prototype.postMessage as (this: Worker, m: unknown) => void;
    Object.assign(window, { seen });
    Worker.prototype.postMessage = function (this: Worker, m: { id: number; family: { params: { innerW: number } } }) {
      if (!asked.size) this.addEventListener('message', (e) => e.data.positions && seen.push(asked.get(e.data.id)!));
      asked.set(m.id, m.family.params.innerW);
      post.call(this, m);
    };
  });
  const cards = (payloadW: number) => {
    const s = new Session();
    s.dispatch({ name: 'family.create', args: { id: 'cards', payloadW, payloadH: 88, visible: 30, freeW: 6 }, actor: who });
    s.dispatch({ name: 'box.place', args: { type: 'cards', x: 0, y: 0 }, actor: who });
    return hashOf(s.project);
  };
  const meshes = () => page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  await page.goto(`/${await cards(64)}`);
  await page.click('[data-act="tab"][data-v="3d"]');
  await expect.poll(meshes).toEqual([70]);
  await page.evaluate((h) => {
    location.hash = h;
  }, await cards(94));
  await expect.poll(meshes).toEqual([70, 100]);
  expect(errors).toEqual([]);
});
