import { expect, test as base, type Page } from '@playwright/test';

const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.clock.setFixedTime(new Date('2026-12-17T22:30:00Z')); // Thursday, 5:30 PM in New Haven
    await use(page);
    expect(errors, 'errors in the browser console').toEqual([]);
  },
});

const isPhone = (page: Page) => page.viewportSize()!.width < 960;
const dish = (page: Page, name: string | RegExp) => page.locator('.dish', { hasText: name }).first();
const card = (page: Page) => page.locator(isPhone(page) ? 'dialog.sheet' : '#nutrition');
async function open(page: Page, path = '/') {
  await page.goto(path);
  await expect(page.locator('.dish').first()).toBeVisible();
}
const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

test('opens on the current meal with no clicks', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('button', { name: 'Dinner' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.column')).not.toHaveCount(0);
  if (!isPhone(page)) {
    for (const halls of ['Franklin, Murray, Silliman, TD', 'Berkeley, Hopper, Morse, Stiles, Trumbull', 'Branford, Davenport, JE, Pierson, Saybrook'])
      await expect(page.getByRole('heading', { name: halls })).toBeVisible();
  }
  await noSideScroll(page);
});

test('calories show on the row without opening anything', async ({ page }) => {
  await open(page);
  await expect(page.locator('.dish').first().locator('.num').first()).toHaveText(/^~?\d+$|^–$/);
});

test('full nutrition: hover on desktop, tap on phones', async ({ page }) => {
  await open(page);
  const row = page.locator('.dish').first();
  await (isPhone(page) ? row.tap() : row.hover());
  await expect(card(page)).toContainText('Total fat');
  await expect(card(page)).toContainText('Allergens');
  if (isPhone(page)) return;
  await page.locator('h1').hover();
  await expect(card(page)).toHaveCount(0);
});

test('keyboard: focus shows nutrition, Enter pins it, Escape returns to the dish', async ({ page }) => {
  test.skip(isPhone(page), 'phones use the sheet');
  await open(page);
  await page.getByRole('button', { name: 'Sort by most fiber' }).first().focus();
  await page.keyboard.press('Tab');
  const row = page.locator('.dish').first();
  await expect(row).toBeFocused();
  await expect(card(page)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(card(page).getByRole('button', { name: 'Close' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  await expect(row).toBeFocused();
});

test('Back closes the nutrition sheet and stays on the menu', async ({ page }) => {
  test.skip(!isPhone(page), 'desktop uses the panel');
  await open(page, '/?m=lunch');
  const row = page.locator('.dish').nth(2);
  await row.tap();
  await expect(card(page)).toBeVisible();
  await page.goBack();
  await expect(card(page)).toHaveCount(0);
  await expect(page).toHaveURL(/m=lunch/);
  await expect(row).toBeFocused();
  await row.tap();
  await expect(card(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
});

test('Back undoes a change of meal and day', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Lunch' }).click();
  await expect(page).toHaveURL(/m=lunch/);
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(page).toHaveURL(/d=2026-12-16/);
  await page.goBack();
  await expect(page).not.toHaveURL(/d=/);
  await expect(page.getByRole('button', { name: 'Lunch' })).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Dinner' })).toHaveAttribute('aria-pressed', 'true');
});

test('phones switch hall group with tabs', async ({ page }) => {
  test.skip(!isPhone(page), 'desktop shows every group');
  await open(page);
  await expect(page.locator('.column')).toHaveCount(1);
  await page.getByRole('button', { name: /Branford, Davenport/ }).tap();
  await expect(page.locator('.column h2')).toHaveText('Branford, Davenport, JE, Pierson, Saybrook');
});

test('swiping changes hall group, but scrolling and edge swipes do not', async ({ page }) => {
  test.skip(!isPhone(page), 'desktop shows every group');
  await open(page);
  const touch = await page.context().newCDPSession(page);
  const { width } = page.viewportSize()!;
  const drag = async (from: [number, number], to: [number, number]) => {
    const point = ([x, y]: [number, number]) => [{ x, y }];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(from) });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(to) });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const title = page.locator('.column h2');
  await expect(title).toHaveText(/^Franklin/);
  await drag([width - 60, 600], [width - 100, 420]); // mostly a scroll
  await drag([8, 600], [200, 600]); // the browser's own Back gesture
  await expect(title).toHaveText(/^Franklin/);
  await drag([width - 60, 600], [80, 610]);
  await expect(title).toHaveText(/^Berkeley/);
  await drag([80, 600], [width - 60, 610]);
  await expect(title).toHaveText(/^Franklin/);
});

test('filters hide dishes, say how many, and survive a reload', async ({ page }) => {
  await open(page);
  const before = await page.locator('.dish').count();
  await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByLabel('Vegan', { exact: true }).check();
  await page.getByLabel('Soy', { exact: true }).check();
  await expect(page.locator('.hidden-count').first()).toContainText('hidden by your filters');
  const after = await page.locator('.dish').count();
  expect(after).toBeLessThan(before);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Remove filter: Vegan' })).toBeVisible();
  await expect(page.locator('.dish')).toHaveCount(after);
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page.locator('.dish')).toHaveCount(before);
});

test('search finds a dish, including in always-available food', async ({ page }) => {
  await open(page);
  await page.getByRole('searchbox', { name: 'Search dishes' }).fill('banana');
  await expect(dish(page, 'Banana')).toBeVisible();
  for (const name of await page.locator('.dish-name').allTextContents()) expect(name.toLowerCase()).toContain('banana');
});

test('sorting by protein puts the highest first', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Sort by most protein' }).first().click();
  const values = await page.locator('.column').first().locator('.block').first().locator('.num:nth-of-type(3)').allTextContents();
  const numbers = values.filter((v) => v !== '–').map((v) => Number(v.replace(/[~g]/g, '')));
  expect(numbers.length).toBeGreaterThan(3);
  expect(numbers).toEqual([...numbers].sort((a, b) => b - a));
});

test('estimates are marked and explained', async ({ page }) => {
  const menu = await (await page.request.get('/api/day?date=2026-12-17')).json();
  const groups = Object.entries(menu.meals.lunch) as [string, { section: string; items: { dish: string }[] }[]][];
  const estimated = (blocks: (typeof groups)[0][1]) =>
    blocks.filter((b) => b.section === 'menu').flatMap((b) => b.items).some((i) => menu.dishes[i.dish].source === 'estimate');
  const group = groups.find(([id, blocks]) => id !== 'more' && estimated(blocks))![0];
  await open(page, `/?m=lunch&g=${group}`);
  const row = page.locator('.dish', { has: page.locator('.num', { hasText: '~400' }) }).first();
  await expect(row).toBeVisible();
  await (isPhone(page) ? row.tap() : row.click());
  await expect(card(page)).toContainText('Rough AI estimate');
});

test('a goal button shows plates', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'High fiber' }).click();
  await expect(page).toHaveURL(/goal=fiber/);
  await expect(page.locator('.plate').first()).toBeVisible();
});

test('plates come at once, then the AI answer', async ({ page }, info) => {
  await open(page);
  // Worded differently per size, so one run's saved answer can't skip the wait in another.
  await page.getByLabel('What are you in the mood for?').fill(`high fiber and warm, ${info.project.name} of them`);
  await page.getByRole('button', { name: 'Find plates' }).click();
  await expect(page.locator('.plate')).toHaveCount(3);
  await expect(page.getByRole('status')).toContainText('The AI is choosing');
  // The server sends the AI two requests at a time, so other tests' requests can be ahead of this one.
  await expect(page.getByText('A warm bowl with something green beside it.')).toBeVisible({ timeout: 12_000 });
  await expect(page.getByRole('status')).toContainText('Chosen by AI');
  // The scripted AI only answers for the Blue Line, so the other two are filled in, and say so.
  await expect(page.locator('.picks > .plates .plate')).toHaveCount(3);
  await expect(page.locator('.picks > .plates').getByText('Picked by the numbers, not the AI.')).toHaveCount(2);
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Close picks' }).click();
  await expect(page.locator('.picks')).toHaveCount(0);
});

test('plates come in the same order as the columns, even after starring a hall', async ({ page }) => {
  test.skip(isPhone(page), 'phones show one column at a time');
  const lines = (selector: string) => page.locator(selector).evaluateAll((all) => all.map((el) => el.getAttribute('data-line')));
  await open(page, '/?goal=fiber');
  await expect(page.locator('.plate').first()).toBeVisible();
  expect(await lines('.columns[data-count] .column')).toEqual(['a', 'b', 'c']);
  expect(await lines('.picks > .plates .plate')).toEqual(['a', 'b', 'c']);
  await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByRole('button', { name: 'Favorite Pierson' }).click();
  expect(await lines('.columns[data-count] .column')).toEqual(['c', 'a', 'b']);
  expect(await lines('.picks > .plates .plate')).toEqual(['c', 'a', 'b']);
});

test('each group has its own color, without spelling it out', async ({ page }) => {
  await open(page);
  const colors = await page.locator(isPhone(page) ? '.group-tabs button' : '.column').evaluateAll((all) =>
    all.filter((el) => el.getAttribute('data-line') !== 'more').map((el) => getComputedStyle(el).getPropertyValue('--hue')));
  expect(new Set(colors).size).toBe(3);
  await expect(page.locator('body')).not.toContainText(/(Gold|Blue|Purple) Line/);
});

test('a typed request shows the limits it understood', async ({ page }) => {
  await open(page);
  await page.getByLabel('What are you in the mood for?').fill('high fiber, no pork');
  await page.getByRole('button', { name: 'Find plates' }).click();
  await expect(page.locator('.applied')).toContainText('No pork');
  await expect(page.locator('.plate').first()).toBeVisible();
});

test('when the AI fails, plates by the numbers remain', async ({ page }) => {
  await open(page);
  await page.getByLabel('What are you in the mood for?').fill('make the ai fail');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText("isn't answering");
  await expect(page.locator('.plate')).toHaveCount(3);
});

test('a day without menus points to days that have them', async ({ page }) => {
  await page.goto('/?d=2026-12-18&m=dinner');
  await expect(page.getByText(/No menus are published for Friday, December 18/)).toBeVisible();
  await page.getByRole('button', { name: 'Go to Saturday, December 19' }).click();
  await expect(page.locator('.dish').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Brunch' })).toBeVisible();
});

test('a bowl in a pick says how to build it, station by station', async ({ page }) => {
  await open(page, '/?goal=fiber');
  const bowl = page.locator('.plate li', { hasText: 'Mediterranean Bowl' }).first();
  await expect(bowl.getByText('Build it yourself')).toBeVisible();
  const stations = bowl.locator('dt');
  await expect(stations.first()).toBeVisible();
  expect(await stations.allTextContents()).toContain('Salad bar');
  expect((await stations.allTextContents()).at(-1)).toBe('Dressings');
  await expect(bowl.locator('dd').first()).toContainText(/beans|chickpeas/);
  await noSideScroll(page);
});

test('the nutrition card of a bowl says how to build it too', async ({ page }) => {
  await open(page, '/?goal=fiber');
  await page.locator('.plate-dish', { hasText: 'Mediterranean Bowl' }).first().click();
  const card = page.locator('.facts');
  await expect(card.getByText('Build it yourself')).toBeVisible();
  await expect(card.locator('dt', { hasText: 'Dressings' })).toBeVisible();
});

test('halls say when only their own students can eat there', async ({ page }) => {
  await open(page);
  if (isPhone(page)) await page.getByRole('button', { name: /Morse/ }).first().click();
  await expect(page.locator('.hours').getByText('Own students only until 6:15 PM: Morse, Stiles')).toBeVisible();
  await noSideScroll(page);
});

test('when Yale closes every hall, the page says why and until when', async ({ page }) => {
  await page.goto('/?d=2026-12-24&m=dinner');
  await expect(page.getByText('All 14 dining halls are closed for winter recess through January 14.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go to Saturday, December 19' })).toBeVisible();
});

test('Smart Meals are marked as ordered ahead', async ({ page }) => {
  await open(page);
  await page.getByText('Always available').first().click();
  await expect(page.getByText("Boxed meals you order ahead in Yale's app").first()).toBeVisible();
});

test('every dish has a drawing that exists', async ({ page }) => {
  await open(page, '/?m=lunch');
  const bare = await page.evaluate(() =>
    [...document.querySelectorAll('.dish')]
      .filter((row) => !document.querySelector(row.querySelector('svg.food use')?.getAttribute('href') ?? '#none'))
      .map((row) => row.textContent));
  expect(bare).toEqual([]);
});

test('nothing spills sideways at in-between widths', async ({ page }) => {
  test.skip(page.viewportSize()!.width !== 1440, 'resizes one desktop window');
  await open(page, '/?m=breakfast'); // the longest meal name
  for (const width of [960, 1100, 1181, 1321, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await noSideScroll(page);
    const spills = await page.evaluate(() => [...document.querySelectorAll('.halls')].filter((list) => list.scrollWidth > list.clientWidth).length);
    expect(spills, `emblem rows wider than their column at ${width}px`).toBe(0);
    const [title, day] = [(await page.locator('h1').boundingBox())!, (await page.locator('.day').boundingBox())!];
    expect(day.x, `the date wraps under the meal at ${width}px`).toBeGreaterThan(title.x + 100);
  }
});

test('all fourteen college emblems load', async ({ page }) => {
  await open(page);
  const crests = page.locator(isPhone(page) ? '.group-tabs .crest' : '.halls .crest');
  await expect(crests).toHaveCount(14);
  await expect.poll(() => crests.evaluateAll((all) => all.filter((img) => (img as HTMLImageElement).naturalWidth === 0).length)).toBe(0);
});

test('the header pictures the meal, and only moves once the meal changes', async ({ page }) => {
  await open(page);
  const pictured = () => page.locator('.spread svg').evaluateAll((all) => all.map((svg) => svg.getAttribute('data-food')));
  const dinner = await pictured();
  expect(dinner.length).toBeGreaterThan(4);
  expect(new Set(dinner).size).toBe(dinner.length);
  await expect(page.locator('.spread')).not.toHaveAttribute('data-moved');
  await page.getByRole('button', { name: 'Lunch' }).click();
  await expect(page.locator('h1')).toContainText('Lunch');
  expect(await pictured()).not.toEqual(dinner);
  await expect(page.locator('.spread')).toHaveAttribute('data-moved');
});

test('the header leaves room for the menu on a small phone', async ({ page }) => {
  test.skip(page.viewportSize()!.width !== 375, 'measured on the smallest size');
  await open(page);
  expect((await page.locator('.dish').first().boundingBox())!.y).toBeLessThanOrEqual(560);
});

test('a failed load offers a retry that works', async ({ page: _ }, info) => {
  const context = await _.context().browser()!.newContext(info.project.use);
  const page = await context.newPage();
  await page.route('**/api/day*', (route) => route.abort());
  await page.goto(`${info.project.use.baseURL}/?d=2026-12-17`);
  await expect(page.getByText("Menus couldn't load")).toBeVisible();
  await page.unroute('**/api/day*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.dish').first()).toBeVisible();
  await context.close();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`text has enough contrast, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await open(page, '/?goal=fiber&avoid=Soy');
    await page.getByRole('button', { name: /^Filters/ }).click();
    await expect(page.locator('.plate').first()).toBeVisible();
    const low = await page.evaluate(() => {
      const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const rgba = (css: string) => {
        canvas.clearRect(0, 0, 1, 1);
        canvas.fillStyle = css;
        canvas.fillRect(0, 0, 1, 1);
        return [...canvas.getImageData(0, 0, 1, 1).data] as [number, number, number, number];
      };
      const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => (top[i]! * top[3]!) / 255 + under[i]! * (1 - top[3]! / 255));
      const light = (c: number[]) => {
        const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const background = (el: Element | null): number[] => {
        if (!el) return [255, 255, 255];
        const c = rgba(getComputedStyle(el).backgroundColor);
        return c[3] === 255 ? c.slice(0, 3) : over(c, background(el.parentElement));
      };
      const failures = new Set<string>();
      for (const el of document.querySelectorAll('body *')) {
        const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
        if (!text || !(el as HTMLElement).checkVisibility()) continue;
        if (el.closest(':disabled')) continue;
        const bg = background(el);
        const fg = over(rgba(getComputedStyle(el).color), bg);
        const [a, b] = [light(fg), light(bg)].sort((x, y) => y - x);
        const ratio = (a! + 0.05) / (b! + 0.05);
        if (ratio < 4.5) failures.add(`${el.className || el.tagName} ${ratio.toFixed(2)} "${el.textContent!.slice(0, 20)}"`);
      }
      return [...failures];
    });
    expect(low).toEqual([]);
  });
}

test('controls are big enough to tap', async ({ page }) => {
  await open(page, '/?avoid=Milk&goal=fiber');
  await page.getByRole('button', { name: /^Filters/ }).click();
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('button, select, summary, input:not([type=date]), label.option')]
      .filter((el) => (el as HTMLElement).checkVisibility() && !el.matches('label input'))
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width < 24 || r.height < 24)
      .map(({ el, r }) => `${el.className || el.tagName} ${Math.round(r.width)}x${Math.round(r.height)}`));
  expect(small).toEqual([]);
});
