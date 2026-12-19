import { beforeEach, describe, expect, test } from 'vitest';
import { AiClient } from '../../src/server/ai/client.ts';
import { Estimator, findReferences, plausible } from '../../src/server/ai/estimate.ts';
import { understand } from '../../src/server/ai/understand.ts';
import { PickService, type PickRequest } from '../../src/server/ai/recommend.ts';
import { buildDay } from '../../src/server/day.ts';
import { NutrisliceApi } from '../../src/server/nutrislice.ts';
import { Refresher } from '../../src/server/refresh.ts';
import { Store } from '../../src/server/store.ts';
import { checkDish } from '../../src/shared/filter.ts';
import type { DayMenu, PicksResponse, Plate } from '../../src/shared/types.ts';
import { fakeAi } from '../support/fake-ai.ts';
import { fakeNutrislice } from '../support/fake-nutrislice.ts';

const now = new Date('2026-12-17T17:00:00Z');
const client = (f: typeof fetch, over = {}) => new AiClient({ baseUrl: 'http://ai/v1', key: 'secret', model: 'm', fetch: f, ...over });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('AI client', () => {
  test('returns the parsed reply', async () => {
    const ai = fakeAi(() => '{"a":1}');
    expect(await client(ai.fetch).json('sys', 'hi', { priority: 'person' })).toEqual({ a: 1 });
  });
  test('a reply that is not JSON is an error', async () => {
    const ai = fakeAi(() => 'Sure! Here you go');
    await expect(client(ai.fetch).json('s', 'u', { priority: 'person' })).rejects.toThrow(/not JSON/);
  });
  test('gives up after the time limit', async () => {
    const ai = fakeAi(() => sleep(5_000).then(() => '{}'));
    await expect(client(ai.fetch, { timeoutMs: 20 }).json('s', 'u', { priority: 'person' })).rejects.toThrow();
  });
  test('background work never takes the slot kept for people', async () => {
    const ai = fakeAi((p) => sleep(p === 'bg' ? 30 : 1).then(() => '{}'));
    const c = client(ai.fetch);
    const background = [1, 2, 3].map(() => c.json('s', 'bg', { priority: 'background' }));
    await c.json('s', 'person', { priority: 'person' });
    expect(ai.requests.map((r) => r.messages.at(-1)!.content)).toEqual(['bg', 'person']);
    await Promise.all(background);
    expect(ai.peak).toBe(2);
  });
  test('a failed request frees its slot', async () => {
    let first = true;
    const ai = fakeAi(() => {
      if (first) { first = false; throw new Error('boom'); }
      return '{"ok":true}';
    });
    const c = client(ai.fetch);
    await expect(c.json('s', 'u', { priority: 'background' })).rejects.toThrow('boom');
    expect(await c.json('s', 'u', { priority: 'background' })).toEqual({ ok: true });
  });
});

describe('understanding typed requests', () => {
  test.each([
    ['high fiber meal', { goals: ['fiber'], diet: null, avoid: [] }],
    ['lots of protein, no pork', { goals: ['protein'], diet: null, avoid: ['Pork'] }],
    ['vegetarian and light', { goals: ['light'], diet: 'vegetarian', avoid: [] }],
    ['plant-based dinner', { goals: [], diet: 'vegan', avoid: [] }],
    ['without eggs, milk or soy please', { goals: [], diet: null, avoid: ['Eggs', 'Milk', 'Soy'] }],
    ["I'm allergic to cashews", { goals: [], diet: null, avoid: ['Tree Nuts'] }],
    ['gluten-free pasta', { goals: [], diet: null, avoid: ['Gluten'] }],
    ['dairy free, nut free', { goals: [], diet: null, avoid: ['Milk', 'Peanuts', 'Tree Nuts'] }],
    ['something with fish', { goals: [], diet: null, avoid: [] }],
    ['no meat', { goals: [], diet: 'vegetarian', avoid: [] }],
  ])('%s', (text, expected) => {
    const { without, ...got } = understand(text);
    expect(without).toEqual([]);
    expect({ ...got, avoid: [...got.avoid].sort() }).toEqual({ ...expected, avoid: [...expected.avoid].sort() });
  });
});

test('foods without an allergen label are still ruled out by name', () => {
  expect(understand('high protein, no beef or mushrooms')).toEqual({ goals: ['protein'], diet: null, avoid: [], without: ['beef', 'mushroom'] });
});

describe('estimates', () => {
  test.each([
    ['sensible', { calories: 400, protein: 20, carbs: 40, fat: 18, satFat: 4, fiber: 6, sugar: 5, sodium: 600 }, true],
    ['macros that contradict calories', { calories: 900, protein: 5, carbs: 10, fat: 3, satFat: 1, fiber: 1, sugar: 1, sodium: 100 }, false],
    ['more fiber than carbs', { calories: 100, protein: 2, carbs: 10, fat: 6, satFat: 1, fiber: 25, sugar: 1, sodium: 100 }, false],
    ['negative numbers', { calories: 100, protein: -2, carbs: 20, fat: 3, satFat: 1, fiber: 2, sugar: 1, sodium: 100 }, false],
    ['missing fields', { calories: 100 }, false],
  ])('%s', (_name, value, ok) => expect(plausible(value) !== null).toBe(ok));

  test('fills in missing dishes, labels them, and never touches published ones', async () => {
    const store = await loadedStore();
    const before = buildDay(store, '2026-12-17', now);
    const missing = Object.values(before.dishes).filter((d) => d.source === 'none' && d.ingredients);
    expect(missing.length).toBeGreaterThan(5);
    const ai = fakeAi((prompt) => {
      const ids = [...prompt.matchAll(/^#(\d+)/gm)].map((m) => Number(m[1]));
      return JSON.stringify({ dishes: ids.map((id) => ({ id, calories: 400, protein: 20, carbs: 40, fat: 18, satFat: 4, fiber: 6, sugar: 5, sodium: 600 })) });
    });
    await new Estimator({ store, ai: client(ai.fetch), now: () => now }).run('2026-12-17', '2026-12-17');
    const after = buildDay(store, '2026-12-17', now);
    for (const d of missing) expect(after.dishes[d.id]).toMatchObject({ source: 'estimate', nutrition: { calories: 400, vitaminC: null } });
    for (const d of Object.values(before.dishes).filter((d) => d.source === 'published')) expect(after.dishes[d.id]).toEqual(d);
  });
  test('similar Yale dishes are offered as reference points, never the dish itself', async () => {
    const store = await loadedStore();
    const published = store.publishedDishes();
    const dish = published.find((d) => d.name === 'Bacon Egg and Cheese Flatbread')!;
    const names = findReferences(dish, published).map((d) => d.name);
    expect(names).toHaveLength(3);
    expect(names).not.toContain(dish.name);
    expect(names.some((n) => /flatbread/i.test(n))).toBe(true);
  });
  test('rejected estimates are retried at most three times', async () => {
    const store = await loadedStore();
    const ai = fakeAi(() => '{"dishes":[]}');
    const estimator = new Estimator({ store, ai: client(ai.fetch), now: () => now });
    for (let i = 0; i < 5; i++) await estimator.run('2026-12-17', '2026-12-17');
    const perRun = ai.requests.length / 3;
    expect(Number.isInteger(perRun)).toBe(true);
    expect(buildDay(store, '2026-12-17', now).dishes).not.toEqual({});
  });
  test('an unreachable AI does not use up attempts', async () => {
    const store = await loadedStore();
    const broken = fakeAi(() => { throw new Error('down'); });
    for (let i = 0; i < 4; i++) await new Estimator({ store, ai: client(broken.fetch), now: () => now }).run('2026-12-17', '2026-12-17');
    const ai = fakeAi(() => '{"dishes":[]}');
    await new Estimator({ store, ai: client(ai.fetch), now: () => now }).run('2026-12-17', '2026-12-17');
    expect(ai.requests.length).toBeGreaterThan(0);
  });
});

async function loadedStore() {
  const store = new Store(':memory:');
  await new Refresher({ store, api: new NutrisliceApi({ fetch: fakeNutrislice().fetch, retryDelayMs: 0 }), now: () => now }).refreshWeek('2026-12-17');
  return store;
}

describe('meal picks', () => {
  let store: Store;
  let menu: DayMenu;
  beforeEach(async () => {
    store = await loadedStore();
    menu = buildDay(store, '2026-12-17', now);
  });

  const request = (over: Partial<PickRequest> = {}): PickRequest => ({
    date: '2026-12-17', meal: 'lunch', goal: 'fiber', text: '', diet: null, avoid: [], venues: [], ...over,
  });
  const service = (f: typeof fetch, over = {}) =>
    new PickService({ store, ai: client(f, over), day: () => menu, now: () => now });
  /** Numbers the prompt gives each dish, by name. */
  const rows = (prompt: string) =>
    [...prompt.matchAll(/^(\d+)\|([^|]+)\|.*\|([^|\n]+)$/gm)].map((m) => ({ n: Number(m[1]), name: m[2]!, halls: m[3]!.split(' ') }));
  /** The lightest dishes one hall serves: a plate any goal's calorie limit allows. */
  const lightest = (prompt: string, hall: string, count: number) =>
    [...prompt.matchAll(/^(\d+)\|[^|]+\|([\d.]+)\|.*\|([^|\n]+)$/gm)]
      .map((m) => ({ n: Number(m[1]), calories: Number(m[2]), halls: m[3]!.split(' ') }))
      .filter((r) => r.halls.includes(hall))
      .sort((a, b) => a.calories - b.calories)
      .slice(0, count)
      .map((r) => r.n);
  async function settle(s: PickService, r: PickRequest): Promise<PicksResponse> {
    for (let i = 0; i < 100; i++) {
      const reply = s.request(r);
      if (reply.status !== 'pending') return reply;
      await sleep(5);
    }
    throw new Error('never finished');
  }
  const served = (plate: Plate, meal: 'lunch' | 'dinner' | 'breakfast') => {
    const blocks = Object.values(menu.meals[meal]).flat();
    return plate.venues.length > 0 && plate.venues.every((v) =>
      plate.dishes.every((d) => blocks.some((b) => b.items.some((i) => i.dish === d && i.venues.includes(v)))));
  };

  test('quick picks come back at once, from dishes really served together', () => {
    const reply = service(fakeAi(() => sleep(1000).then(() => '{}')).fetch).request(request());
    expect(reply.status).toBe('pending');
    expect(reply.quick).toHaveLength(3);
    for (const plate of reply.quick) expect(served(plate, 'lunch')).toBe(true);
  });
  test('breakfast cereal is not suggested for dinner', () => {
    const s = service(fakeAi(() => '{}').fetch);
    const cereal = new Set(Object.values(menu.meals.dinner).flat().filter((b) => b.kind === 'cereal').flatMap((b) => b.items.map((i) => i.dish)));
    expect(cereal.size).toBeGreaterThan(0);
    for (const goal of ['fiber', 'protein', 'balanced'] as const)
      for (const p of s.request(request({ goal, meal: 'dinner' })).quick) for (const d of p.dishes) expect(cereal.has(d)).toBe(false);
  });
  test('plain buns and other gluten-free basics are not part of a suggested plate', () => {
    const s = service(fakeAi(() => '{}').fetch);
    const blocks = Object.values(menu.meals.dinner).flat();
    const basics = new Set(blocks.filter((b) => b.label === 'Gluten-friendly basics').flatMap((b) => b.items.map((i) => i.dish)));
    for (const b of blocks) if (b.section === 'menu') for (const i of b.items) basics.delete(i.dish);
    expect(basics.size).toBeGreaterThan(0);
    for (const goal of ['fiber', 'balanced', 'plant'] as const)
      for (const p of s.request(request({ goal, meal: 'dinner' })).quick) for (const d of p.dishes) expect(basics.has(d)).toBe(false);
  });
  test('Smart Meals are ordered ahead and boxed, so no plate includes one and the AI never sees them', async () => {
    const blocks = Object.values(menu.meals.dinner).flat();
    const boxed = new Set(blocks.filter((b) => b.kind === 'boxed').flatMap((b) => b.items.map((i) => i.dish)));
    const names = [...boxed].map((d) => menu.dishes[d]!.name);
    expect(names).toContain('Falafel Pita');
    const ai = fakeAi((p) => JSON.stringify({ plates: [{ dishes: lightest(p, 'PC', 2), why: 'ok' }] }));
    const s = service(ai.fetch);
    for (const goal of ['fiber', 'protein', 'light', 'balanced', 'plant'] as const) {
      const reply = await settle(s, request({ goal, meal: 'dinner' }));
      for (const d of [...reply.quick, ...reply.ai].flatMap((p) => p.dishes)) expect(boxed.has(d)).toBe(false);
    }
    expect(ai.requests.map((r) => r.messages.at(-1)!.content).join()).not.toMatch(/Falafel Pita|Smart Meal/);
  });
  test('a different model gives its own picks instead of the last one\'s', async () => {
    const answer = (why: string) => fakeAi((p) => JSON.stringify({ plates: [{ dishes: lightest(p, 'PC', 2), why }] }));
    const [one, two] = [answer('From the first.'), answer('From the second.')];
    expect((await settle(service(one.fetch), request())).ai[0]!.reason).toBe('From the first.');
    expect((await settle(service(two.fetch), request())).ai[0]!.reason).toBe('From the first.');
    expect((await settle(service(two.fetch, { model: 'other' }), request())).ai[0]!.reason).toBe('From the second.');
  });
  test('a quick plate is built around one main unless protein is the point', () => {
    const s = service(fakeAi(() => '{}').fetch);
    const mains = new Set(Object.values(menu.meals.lunch).flat().filter((b) => ['main', 'pizza'].includes(b.kind)).flatMap((b) => b.items.map((i) => i.dish)));
    for (const p of s.request(request({ goal: 'balanced' })).quick) expect(p.dishes.filter((d) => mains.has(d)).length).toBe(1);
  });
  test('plate totals are the sum of the dishes', () => {
    const [plate] = service(fakeAi(() => '{}').fetch).request(request()).quick;
    const sum = plate!.dishes.reduce((t, d) => t + (menu.dishes[d]!.nutrition!.fiber ?? 0), 0);
    expect(plate!.totals.fiber).toBe(sum);
  });
  test('the protein goal gives more protein than the light goal', () => {
    const s = service(fakeAi(() => '{}').fetch);
    const best = (goal: PickRequest['goal']) => s.request(request({ goal })).quick[0]!.totals;
    expect(best('protein').protein).toBeGreaterThan(best('light').protein);
    expect(best('light').calories).toBeLessThan(best('protein').calories);
  });
  test('good AI plates are kept, with totals worked out here and not by the AI', async () => {
    const ai = fakeAi((p) => {
      return JSON.stringify({ plates: [{ dishes: lightest(p, 'PC', 3), why: 'Beans and greens carry this one.', calories: 5 }] });
    });
    const reply = await settle(service(ai.fetch), request());
    expect(reply.status).toBe('ready');
    expect(reply.ai).toHaveLength(1);
    expect(reply.ai[0]!.reason).toBe('Beans and greens carry this one.');
    expect(served(reply.ai[0]!, 'lunch')).toBe(true);
    expect(reply.ai[0]!.totals.calories).toBeGreaterThan(5);
  });
  test('invented dishes and dishes from different halls are dropped', async () => {
    const ai = fakeAi((p) => {
      const all = rows(p);
      const a = all.find((r) => r.halls.includes('PC') && !r.halls.includes('BF'))!;
      const b = all.find((r) => r.halls.includes('BF') && !r.halls.some((h) => a.halls.includes(h)))!;
      return JSON.stringify({ plates: [{ dishes: [9999, a.n], why: 'x' }, { dishes: [a.n, b.n], why: 'y' }] });
    });
    const reply = await settle(service(ai.fetch), request());
    expect(reply.ai).toEqual([]);
    expect(reply.status).toBe('unavailable');
    expect(reply.quick.length).toBeGreaterThan(0);
  });
  const groupOf = (plate: Plate) => menu.venues.find((v) => v.id === plate.venues[0])!.group;
  test.each(['lunch', 'dinner'] as const)('quick picks offer one plate from each line at %s', (meal) => {
    const s = service(fakeAi(() => '{}').fetch);
    for (const goal of ['fiber', 'protein', 'light', 'balanced', 'plant'] as const) {
      expect(s.request(request({ goal, meal })).quick.map(groupOf).sort(), goal).toEqual(['a', 'b', 'c']);
    }
  });
  test('one chosen hall still gets three plates', () => {
    const reply = service(fakeAi(() => '{}').fetch).request(request({ meal: 'dinner', venues: ['57754'] }));
    expect(reply.quick.map(groupOf)).toEqual(['c', 'c', 'c']);
  });
  test('the AI sees the menu split by line, in column order, and is asked for a plate from each', async () => {
    const ai = fakeAi((p) => JSON.stringify({ plates: [{ dishes: lightest(p, 'PC', 2), why: 'ok' }] }));
    await settle(service(ai.fetch), request({ meal: 'dinner' }));
    const [system, prompt] = ai.requests[0]!.messages.map((m) => m.content) as [string, string];
    expect(system).toMatch(/one plate from each line/i);
    expect(prompt.match(/^(Gold Line|Blue Line|Purple Line|Cafés):$/gm)!.slice(0, 3)).toEqual(['Gold Line:', 'Blue Line:', 'Purple Line:']);
    const gold = prompt.slice(prompt.indexOf('Gold Line:'), prompt.indexOf('Blue Line:'));
    for (const row of rows(gold)) expect(['BF', 'MY', 'SM', 'TD']).toEqual(expect.arrayContaining(row.halls));
  });
  test('when the AI offers two plates from one line, the other lines come first', async () => {
    const ai = fakeAi((p) => {
      const at = (hall: string) => rows(p).filter((r) => r.halls.includes(hall)).map((r) => r.n);
      const [pc, mc, bf] = [at('PC'), at('MC'), at('BF')];
      const plates = [[pc[0], pc[1]], [pc[2], pc[3]], [mc[0], mc[1]], [bf[0], bf[1]]];
      return JSON.stringify({ plates: plates.map((dishes, i) => ({ dishes, why: `plate ${'abcd'[i]}` })) });
    });
    const reply = await settle(service(ai.fetch), request({ goal: null, text: 'anything good', meal: 'dinner' }));
    expect(reply.ai.map(groupOf).sort()).toEqual(['a', 'b', 'c']);
  });
  test('filters hold for both quick and AI picks', async () => {
    const filters = { diet: 'vegetarian' as const, avoid: ['Milk' as const] };
    const ai = fakeAi((p) => JSON.stringify({ plates: [{ dishes: lightest(p, 'MC', 2), why: 'ok' }] }));
    const reply = await settle(service(ai.fetch), request(filters));
    expect(reply.quick.length).toBeGreaterThan(0);
    expect(reply.ai).toHaveLength(1);
    for (const d of [...reply.quick, ...reply.ai].flatMap((p) => p.dishes)) expect(checkDish(menu.dishes[d]!, filters)).toBe('ok');
  });
  test('limits in the typed text are enforced even if the AI ignores them', async () => {
    const ai = fakeAi((p) => JSON.stringify({ plates: [{ dishes: lightest(p, 'MC', 2), why: 'ok' }] }));
    const reply = await settle(service(ai.fetch), request({ goal: null, text: 'filling but vegan' }));
    expect(reply.applied).toContain('Vegan');
    expect(reply.ai).toHaveLength(1);
    for (const d of [...reply.quick, ...reply.ai].flatMap((p) => p.dishes)) expect(menu.dishes[d]!.tags).toContain('Vegan');
  });
  test('limits only the AI noticed are enforced too', async () => {
    const ai = fakeAi((p) => {
      const pc = rows(p).filter((r) => r.halls.includes('MC'));
      const milk = pc.filter((r) => Object.values(menu.dishes).some((d) => d.name === r.name && d.allergens.includes('Milk')));
      return JSON.stringify({ avoid: ['Milk'], plates: [{ dishes: [milk[0]!.n, pc.find((r) => r !== milk[0])!.n], why: 'ok' }] });
    });
    const reply = await settle(service(ai.fetch), request({ goal: null, text: 'queso makes me sick' }));
    expect(reply.ai).toEqual([]);
    expect(reply.applied).toContain('No milk');
    expect(reply.quick.length).toBeGreaterThan(0);
    for (const d of reply.quick.flatMap((p) => p.dishes)) expect(menu.dishes[d]!.allergens).not.toContain('Milk');
  });
  test('"no beef" keeps beef out, by name or ingredient', async () => {
    const reply = service(fakeAi(() => '{}').fetch).request(request({ goal: null, text: 'lots of protein, no beef' }));
    expect(reply.quick.length).toBeGreaterThan(0);
    for (const d of reply.quick.flatMap((p) => p.dishes)) expect(`${menu.dishes[d]!.name} ${menu.dishes[d]!.ingredients}`).not.toMatch(/beef/i);
  });
  test('picks stay within the chosen halls', async () => {
    const ai = fakeAi((p) => JSON.stringify({ plates: [{ dishes: lightest(p, 'PC', 2), why: 'ok' }] }));
    const reply = await settle(service(ai.fetch), request({ venues: ['57754'] }));
    expect(reply.ai).toHaveLength(1);
    for (const plate of [...reply.quick, ...reply.ai]) expect(plate.venues).toEqual(['57754']);
  });
  test('AI plates far over the goal\'s calories are dropped', async () => {
    const ai = fakeAi((p) => {
      const pc = [...p.matchAll(/^(\d+)\|[^|]+\|([\d.]+)\|.*\|([^|\n]+)$/gm)].map((m) => ({ n: Number(m[1]), cal: Number(m[2]), halls: m[3]!.split(' ') })).filter((r) => r.halls.includes('PC'));
      const heavy = pc.toSorted((a, b) => b.cal - a.cal).slice(0, 3);
      expect(heavy.reduce((t, r) => t + r.cal, 0)).toBeGreaterThan(625);
      const small = pc.toSorted((a, b) => a.cal - b.cal).slice(0, 2);
      return JSON.stringify({ plates: [{ dishes: heavy.map((r) => r.n), why: 'big' }, { dishes: small.map((r) => r.n), why: 'small' }] });
    });
    const reply = await settle(service(ai.fetch), request({ goal: 'light' }));
    expect(reply.ai.map((p) => p.reason)).toEqual(['small']);
  });
  test('AI plates that mostly repeat an earlier one are dropped', async () => {
    const ai = fakeAi((p) => {
      const n = rows(p).filter((r) => r.halls.includes('PC')).map((r) => r.n);
      return JSON.stringify({ plates: [{ dishes: [n[0], n[1], n[2]], why: 'first' }, { dishes: [n[0], n[1], n[3]], why: 'repeat' }] });
    });
    const reply = await settle(service(ai.fetch), request({ goal: null, text: 'anything good' }));
    expect(reply.ai.map((p) => p.reason)).toEqual(['first']);
  });
  test('a reason with numbers in it is replaced, since the AI may have made them up', async () => {
    const ai = fakeAi((p) => JSON.stringify({ plates: [{ dishes: lightest(p, 'PC', 2), why: 'Packs 80g of fiber!' }] }));
    const reply = await settle(service(ai.fetch), request());
    expect(reply.ai[0]!.reason).not.toMatch(/80/);
  });
  test('when the AI is down, quick picks remain and it is not called again right away', async () => {
    const ai = fakeAi(() => { throw new Error('down'); });
    const s = service(ai.fetch);
    const reply = await settle(s, request());
    expect(reply).toMatchObject({ status: 'unavailable', ai: [] });
    expect(reply.quick).toHaveLength(3);
    s.request(request());
    expect(ai.requests).toHaveLength(1);
  });
  test('the same question is only asked once', async () => {
    const ai = fakeAi((p) => JSON.stringify({ plates: [{ dishes: lightest(p, 'PC', 2), why: 'ok' }] }));
    const s = service(ai.fetch);
    s.request(request({ goal: 'balanced' }));
    s.request(request({ goal: 'balanced' }));
    await settle(s, request({ goal: 'balanced' }));
    await settle(service(ai.fetch), request({ goal: 'balanced' }));
    expect(ai.requests).toHaveLength(1);
  });
  test('a meal with no menus has no picks and does not bother the AI', () => {
    const ai = fakeAi(() => '{}');
    const empty = buildDay(store, '2026-12-18', now);
    const s = new PickService({ store, ai: client(ai.fetch), day: () => empty, now: () => now });
    expect(s.request(request({ date: '2026-12-18' }))).toMatchObject({ status: 'ready', quick: [], ai: [] });
    expect(ai.requests).toHaveLength(0);
  });
});
