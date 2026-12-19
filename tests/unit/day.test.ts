import { beforeEach, describe, expect, test } from 'vitest';
import { Store } from '../../src/server/store.ts';
import { NutrisliceApi } from '../../src/server/nutrislice.ts';
import { Refresher } from '../../src/server/refresh.ts';
import { buildDay } from '../../src/server/day.ts';
import { VENUES } from '../../src/server/groups.ts';
import { YaleSite } from '../../src/server/yale-site.ts';
import { fakeYale, type FakeYale } from '../support/fake-yale.ts';
import { fakeNutrislice, fixture, type FakeApi } from '../support/fake-nutrislice.ts';

let api: FakeApi;
let store: Store;
let refresher: Refresher;
let now: Date;

beforeEach(() => {
  api = fakeNutrislice();
  store = new Store(':memory:');
  now = new Date('2026-12-17T17:00:00Z');
  refresher = new Refresher({ store, api: new NutrisliceApi({ fetch: api.fetch, retryDelayMs: 0 }), now: () => now });
});

const day = (date: string) => buildDay(store, date, now);

describe('refreshing', () => {
  test('fetches every hall for the week', async () => {
    const result = await refresher.refreshWeek('2026-12-17');
    expect(result).toEqual({ ok: 79, failed: 0, changed: 79 });
  });
  test('unchanged menus are not downloaded again', async () => {
    await refresher.refreshWeek('2026-12-17');
    api.calls.length = 0;
    const result = await refresher.refreshWeek('2026-12-17');
    expect(result).toEqual({ ok: 79, failed: 0, changed: 0 });
    expect(api.calls.filter((c) => c.status === 304)).toHaveLength(79);
  });
  test('keeps the last good menus when Nutrislice is down, and says how old they are', async () => {
    await refresher.refreshWeek('2026-12-17');
    api.down = true;
    now = new Date('2026-12-17T21:00:00Z');
    const result = await refresher.refreshWeek('2026-12-17');
    expect(result).toMatchObject({ ok: 0, failed: 79 });
    const menu = day('2026-12-17');
    expect(menu.stale).toBe(true);
    expect(menu.updatedAt).toBe('2026-12-17T17:00:00.000Z');
    expect(menu.meals.lunch.a.length).toBeGreaterThan(0);
  });
  test('fresh menus are not marked stale', async () => {
    await refresher.refreshWeek('2026-12-17');
    expect(day('2026-12-17').stale).toBe(false);
  });
});

describe('a day of menus', () => {
  beforeEach(async () => void (await refresher.refreshWeek('2026-12-17')));

  test('lists a dish shared by a group once, with every hall serving it', () => {
    const menu = day('2026-12-17');
    const mains = menu.meals.lunch.c.find((b) => b.label === 'Mains')!;
    const ids = mains.items.map((i) => i.dish);
    expect(new Set(ids).size).toBe(ids.length);
    const shared = mains.items.filter((i) => i.venues.length === 5);
    expect(shared.length).toBeGreaterThan(0);
  });
  test.each(['2026-12-17', '2026-12-19'])('every hall shows the dishes, portions and allergens it published on %s', (date) => {
    const menu = day(date);
    let compared = 0;
    for (const venue of menu.venues.filter((v) => v.group !== 'more')) {
      for (const [meal, menuType] of [['breakfast', 28156], ['lunch', 28157], ['dinner', 28187]] as const) {
        if (!venue.serves.includes(meal)) continue;
        const shown = Object.values(menu.meals[meal]).flat().flatMap((b) => b.items).filter((i) => i.venues.includes(venue.id)).map((i) => menu.dishes[i.dish]!);
        for (const entry of fixture.menus[`${venue.id}/${menuType}`]![date]!) {
          if (typeof entry === 'string') continue;
          const food = fixture.foods[entry];
          const calories = food.has_nutrition_info ? food.rounded_nutrition_info.calories : null;
          const allergens = food.icons.filter((i: [string, number]) => i[1] === 1).map((i: [string, number]) => i[0]);
          const match = shown.filter((d) => d.recipe === food.id).some((d) =>
            (calories === null ? d.source !== 'published' : Math.abs(d.nutrition!.calories! - calories) <= Math.max(10, calories * 0.05)) &&
            d.allergens.join() === allergens.join());
          expect(match, `${food.name} at ${venue.short}, ${meal}: ${calories} cal`).toBe(true);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(400);
  });
  test('a hall is listed once per dish in a station, even when portions differ between halls', () => {
    for (const date of ['2026-12-17', '2026-12-19']) {
      const menu = day(date);
      for (const block of Object.values(menu.meals).flatMap((m) => Object.values(m).flat())) {
        const pairs = block.items.flatMap((i) => i.venues.map((v) => `${menu.dishes[i.dish]!.recipe}@${v}`));
        const repeated = pairs.filter((p, n) => pairs.indexOf(p) !== n);
        expect(repeated.length, `${date} ${block.label}`).toBeLessThanOrEqual(1);
      }
    }
  });
  test('portions that differ between halls are marked, so two rows with one name make sense', () => {
    const menu = day('2026-12-19');
    for (const block of Object.values(menu.meals).flatMap((m) => Object.values(m).flat())) {
      for (const item of block.items) {
        const twins = block.items.filter((i) => menu.dishes[i.dish]!.recipe === menu.dishes[item.dish]!.recipe);
        expect(Boolean(item.portionVaries)).toBe(twins.length > 1);
      }
    }
  });
  test('shared dishes come before one-hall dishes', () => {
    const menu = day('2026-12-17');
    const mains = menu.meals.lunch.b.find((b) => b.label === 'Mains')!;
    const recipe = (dish: string) => menu.dishes[dish]!.recipe;
    const counts = mains.items.map((i) => new Set(mains.items.filter((o) => recipe(o.dish) === recipe(i.dish)).flatMap((o) => o.venues)).size);
    expect(counts).toEqual([...counts].sort((x, y) => y - x));
  });
  test('placeholder weekend breakfasts do not count as serving', () => {
    const menu = day('2026-12-19');
    const serves = (id: string) => menu.venues.find((v) => v.id === id)!.serves;
    expect(serves('57754')).not.toContain('breakfast');
    expect(serves('57748')).toContain('breakfast');
  });
  test('halls not serving a meal are absent from its blocks', () => {
    const menu = day('2026-12-19');
    const breakfast = Object.values(menu.meals.breakfast).flat();
    expect(breakfast.some((b) => b.venues.includes('57754'))).toBe(false);
  });
  test('hours come from the hall for that weekday', () => {
    const dinner = (date: string) => day(date).venues.find((v) => v.id === '57754')!.hours.dinner;
    expect(dinner('2026-12-17')).toEqual(['17:30', '20:00']); // Thursday
    expect(dinner('2026-12-19')).toEqual(['17:00', '19:00']); // Saturday
  });
  test('Schwarzman counters are separate places, shown only when open', () => {
    const menu = day('2026-12-17');
    const find = (name: string) => menu.venues.find((v) => v.name === name)!;
    expect(find('Commons').serves).toEqual(['lunch']);
    expect(find('The Well').serves).toEqual(['dinner']);
    expect(find('Ivy').serves).toEqual(['lunch', 'dinner']);
  });
  test('a date with no menus points to the nearest ones', () => {
    const menu = day('2026-12-18');
    expect(Object.values(menu.meals.lunch).flat()).toEqual([]);
    expect(menu.nearest).toEqual({ before: '2026-12-17', after: '2026-12-19' });
  });
  test('only sends dishes that are on that day', () => {
    const menu = day('2026-12-17');
    const used = new Set(Object.values(menu.meals).flatMap((m) => Object.values(m).flat().flatMap((b) => b.items.map((i) => String(i.dish)))));
    expect(new Set(Object.keys(menu.dishes))).toEqual(used);
  });
  test('a main listed with all zeros is flagged, but a drink is not', () => {
    const menu = day('2026-12-19');
    const zero = (id: string) => menu.dishes[id]?.nutrition?.calories === 0;
    const blocks = Object.values(menu.meals).flatMap((m) => Object.values(m).flat());
    const drinks = blocks.filter((b) => b.kind === 'drink').flatMap((b) => b.items).filter((i) => zero(i.dish));
    expect(drinks.length).toBeGreaterThan(0);
    for (const i of drinks) expect(menu.dishes[i.dish]!.warning).toBeNull();
    for (const b of blocks.filter((b) => ['main', 'soup', 'pizza'].includes(b.kind)))
      for (const i of b.items) if (zero(i.dish)) expect(menu.dishes[i.dish]!.warning).toMatch(/zero/);
  });
});

describe("hours from Yale's own site", () => {
  let site: FakeYale;
  let yale: Refresher;
  beforeEach(async () => {
    site = fakeYale();
    yale = new Refresher({
      store, now: () => now,
      api: new NutrisliceApi({ fetch: api.fetch, retryDelayMs: 0 }),
      yale: new YaleSite({ fetch: site.fetch, retryDelayMs: 0 }),
    });
    await yale.refreshWeek('2026-12-17');
    await yale.refreshYale();
  });
  const hall = (date: string, short: string) => day(date).venues.find((v) => v.short === short)!;
  /** Copies one saved day's menus onto another date, as Nutrislice does when it posts menus for days the halls are closed. */
  const postMenus = (from: string, to: string) => {
    for (const key of Object.keys(fixture.menus)) {
      const [school, menuType] = key.split('/') as [string, string];
      const entries = store.week(school, Number(menuType), '2026-12-13')?.days[from];
      const start = '2026-12-20';
      if (entries) store.saveWeek(school, Number(menuType), start, { days: { ...store.week(school, Number(menuType), start)?.days, [to]: entries }, etag: null, fetchedAt: now.toISOString() }, []);
    }
  };

  test("cafés whose hours Nutrislice leaves out get Yale's", () => {
    expect(hall('2026-12-17', "Charley's").hours.lunch).toEqual(['11:00', '13:30']);
    expect(hall('2026-12-17', 'Steep').hours).toMatchObject({ breakfast: ['08:00', '18:00'], lunch: ['08:00', '18:00'] });
  });
  test('a café open all day still only serves the meals on its menu', () => {
    expect(hall('2026-12-17', 'Divinity').serves).toEqual(['lunch']);
    expect(hall('2026-12-17', 'Steep').serves).toEqual(['breakfast', 'lunch']);
  });
  test('a hall with stray breakfast items is not serving when Yale lists no breakfast', () => {
    const saturday = day('2026-12-19');
    expect(saturday.venues.filter((v) => v.group !== 'more' && v.serves.includes('breakfast')).map((v) => v.short)).toEqual(['Hopper', 'Morse', 'Stiles']);
  });
  test('halls closed for the recess drop out of the menus, and say why', () => {
    postMenus('2026-12-17', '2026-12-22');
    const menu = day('2026-12-22');
    const find = (short: string) => menu.venues.find((v) => v.short === short)!;
    expect(find('Pierson')).toMatchObject({ serves: [], closed: 'Closed for winter recess' });
    expect(find('Silliman')).toMatchObject({ serves: ['breakfast', 'lunch', 'dinner'], closed: null, hours: { dinner: ['17:00', '19:30'] } });
    expect(Object.values(menu.meals.dinner).flat().some((b) => b.venues.includes('57754'))).toBe(false);
    expect(menu.meals.dinner.a.length).toBeGreaterThan(0);
  });
  test('days when everything is closed are skipped when pointing to the nearest menus', () => {
    postMenus('2026-12-17', '2026-12-22');
    postMenus('2026-12-17', '2026-12-25');
    expect(day('2026-12-26').nearest).toEqual({ before: '2026-12-22', after: null });
    expect(day('2026-12-25').venues.every((v) => v.serves.length === 0)).toBe(true);
  });
  test('open without a posted menu is not the same as not serving', () => {
    postMenus('2026-12-17', '2026-12-22');
    const cafe = VENUES.find((v) => v.short === 'West Campus')!;
    store.saveWeek(cafe.schoolId, cafe.menuTypes[0]!, '2026-12-20', { days: {}, etag: null, fetchedAt: now.toISOString() }, []);
    expect(hall('2026-12-22', 'West Campus')).toMatchObject({ serves: [], closed: null, noMenu: ['lunch'] });
    expect(hall('2026-12-22', 'Pierson').noMenu).toEqual([]);
    expect(hall('2026-12-22', 'Silliman').noMenu).toEqual([]);
    expect(hall('2026-12-19', 'Pierson').noMenu).toEqual([]);
  });
  test("a change that can't be read keeps the menu but claims no hours", () => {
    const { standard } = store.yale()!;
    const text = 'Morse dining hall is closed until 5:00 PM';
    store.saveYale(standard, [{ url: 'https://hospitality.yale.edu/hours-locations/x', title: 'Morse | Modified Hours', text, first: '2026-12-17', last: '2026-12-17', span: null }]);
    expect(hall('2026-12-17', 'Morse')).toMatchObject({ serves: ['breakfast', 'lunch', 'dinner'], hours: { dinner: null }, note: { text, changesHours: true } });
  });
  test("when Yale's site is down or unreadable, the last good hours stay", async () => {
    const before = day('2026-12-19').venues;
    site.down = true;
    await yale.refreshYale();
    expect(day('2026-12-19').venues).toEqual(before);
    site.down = false;
    site.edit = () => '<p>We have a new site!</p>';
    await yale.refreshYale();
    expect(day('2026-12-19').venues).toEqual(before);
  });
  test('a notice that leaves the list once it is over still counts for that day', async () => {
    now = new Date('2026-12-19T01:00:00Z'); // Friday, 8 PM: Elm's 9 to 5 day is over
    site.edit = (html) => html.replace(/<li[^>]*class="reference-card">(?:(?!<\/li>)[\s\S])*elm-ivy-modified-hours[\s\S]*?<\/li>/, '');
    await yale.refreshYale();
    expect(store.yale()!.notices.filter((n) => n.title === 'Elm & Ivy | Modified Hours')).toHaveLength(1);
  });
  test('a notice Yale withdraws before the day is dropped', async () => {
    site.edit = (html) => html.replace(/<li[^>]*class="reference-card">(?:(?!<\/li>)[\s\S])*elm-ivy-modified-hours[\s\S]*?<\/li>/, '');
    await yale.refreshYale();
    expect(store.yale()!.notices.some((n) => n.title === 'Elm & Ivy | Modified Hours')).toBe(false);
  });
  test('old notices are not kept forever', async () => {
    now = new Date('2027-01-20T17:00:00Z');
    await yale.refreshYale();
    const { notices } = store.yale()!;
    expect(notices.length).toBeGreaterThan(0);
    expect(notices.every((n) => n.last >= '2027-01-13')).toBe(true);
  });
});
