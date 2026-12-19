import { beforeAll, describe, expect, test } from 'vitest';
import { buildDay } from '../../src/server/day.ts';
import { NutrisliceApi } from '../../src/server/nutrislice.ts';
import { Refresher } from '../../src/server/refresh.ts';
import { Store } from '../../src/server/store.ts';
import { bowlSteps, plainName } from '../../src/shared/bowl.ts';
import type { DayMenu } from '../../src/shared/types.ts';
import { fakeNutrislice } from '../support/fake-nutrislice.ts';

const now = new Date('2026-12-17T17:00:00Z');
const [MORSE, STILES, MURRAY, SILLIMAN] = ['57749', '57748', '57751', '57755'];
let menu: DayMenu;
beforeAll(async () => {
  const store = new Store(':memory:');
  await new Refresher({ store, api: new NutrisliceApi({ fetch: fakeNutrislice().fetch }), now: () => now }).refreshWeek('2026-12-17');
  menu = buildDay(store, '2026-12-17', now);
});

/** The version of a dish that a hall serves at dinner. */
const at = (name: string, venue: string, from = menu) =>
  Object.values(from.meals.dinner).flat().flatMap((b) => b.items).find((i) => i.venues.includes(venue) && from.dishes[i.dish]!.name === name)!.dish;
const plan = (name: string, venues: string[], from = menu) => bowlSteps(at(name, venues[0]!, from), from, 'dinner', venues);
const named = (name: string, venues: string[], from = menu) =>
  Object.fromEntries(plan(name, venues, from)!.steps.map((s) => [s.station, s.parts.map((p) => p.name)]));
/** The same day with some dishes taken off every menu, or off one hall's. */
function without(name: string, venue?: string): DayMenu {
  const copy = structuredClone(menu);
  for (const block of Object.values(copy.meals.dinner).flat()) {
    block.items = block.items.flatMap((i) => {
      if (copy.dishes[i.dish]!.name !== name) return [i];
      const left = venue ? i.venues.filter((v) => v !== venue) : [];
      return left.length > 0 ? [{ ...i, venues: left }] : [];
    });
  }
  return copy;
}

describe('building a bowl', () => {
  test('each ingredient is found at the station that has it, dressing last', () => {
    expect(named('Mediterranean Bowl', [MORSE])).toEqual({
      'Salad bar': ['low sodium cannellini beans', 'red grapes', 'marinated beets', 'napa cabbage', 'spinach', 'dried cranberries', 'pepita pumpkin seeds'],
      'Soup and salad of the day': ['cooked farro'],
      Condiments: ['Parmesan cheese'],
      Dressings: ['lemon vinaigrette'],
    });
    expect(Object.keys(named('Mediterranean Bowl', [MORSE])).at(-1)).toBe('Dressings');
  });
  test.each(['Mediterranean Bowl', 'Tex-Mex Bowl', 'Asian Bowl', 'Salad Bowl Wild Card Inspired Rotation D'])('%s: nothing is missing when everything is out', (name) => {
    expect(plan(name, [MORSE])).toMatchObject({ missing: [], ingredients: null });
  });
  test('kitchen staples like water, oil, salt and pepper are left out', () => {
    for (const name of ['Mediterranean Bowl', 'Asian Bowl']) expect(JSON.stringify(plan(name, [MORSE]))).not.toMatch(/water|\boil\b|salt|black pepper/i);
  });
  test('kitchen shorthand becomes plain words, once each', () => {
    expect(named('Salad Thai Dressed Salad Bar 2026', [MURRAY])).toEqual({
      'Salad bar': ['romaine lettuce', 'mandarin oranges', 'red bell pepper', 'scallions', 'green cabbage', 'carrots', 'cilantro', 'red fresno chili pepper', 'mint', 'red cabbage'],
      Dressings: ['sesame ginger vinaigrette'],
    });
  });
  test('something not out today is named as missing', () => {
    const today = without('Red Grapes');
    expect(named('Mediterranean Bowl', [MORSE], today)['Salad bar']).not.toContain('red grapes');
    expect(plan('Mediterranean Bowl', [MORSE], today)!.missing).toEqual(['red grapes']);
  });
  test('something only one of the halls has says which', () => {
    const today = without('Red Grapes', STILES);
    const parts = plan('Mediterranean Bowl', [MORSE, STILES], today)!.steps.flatMap((s) => s.parts);
    expect(parts.find((p) => p.name === 'red grapes')!.venues).toEqual([MORSE]);
    expect(parts.find((p) => p.name === 'spinach')!.venues).toEqual([MORSE, STILES]);
  });
  test('only looks at the halls asked about', () => {
    expect(plan('Mediterranean Bowl', [MORSE], without('Red Grapes', MORSE))!.missing).toEqual(['red grapes']);
  });
  test('a recipe typed in by hand falls back to its ingredient list', () => {
    const salad = plan('Silliman, Mediterranean Salad', [SILLIMAN])!;
    expect(salad.steps).toEqual([]);
    expect(salad.ingredients).toMatch(/^feta/);
    expect(salad.ingredients!.length).toBeLessThanOrEqual(160);
  });
  test('the salad bar wins over a hot dish that happens to have the same thing', () => {
    const today = structuredClone(menu);
    const corn = at('Farro Cooked', MORSE, today);
    const hot = { ...today.dishes[corn]!, id: 'hot-corn', name: 'Steamed Corn', ingredients: 'Corn Kernels Yellow Frz, Water Tap' };
    today.dishes['hot-corn'] = hot;
    today.meals.dinner.b.find((b) => b.kind === 'main')!.items.push({ dish: 'hot-corn', venues: [MORSE, STILES] });
    expect(named('Tex-Mex Bowl', [MORSE], today)['Salad bar']).toContain('corn');
  });
  test('two colors of one grain still count as that grain', () => {
    const today = structuredClone(menu);
    today.dishes[at('Farro Cooked', MORSE, today)]!.ingredients = 'Water Tap, Grain Quinoa (WHITE QUINOA), Grain Quinoa Red (RED QUINOA), Spice Salt Kosher Bulk';
    const bowl = today.dishes[at('Mediterranean Bowl', MORSE, today)]!;
    bowl.ingredients = bowl.ingredients.replace('Wheat Berry Farro (FARRO)', 'Grain Quinoa (WHITE QUINOA)');
    expect(plan('Mediterranean Bowl', [MORSE], today)!.missing).toEqual([]);
  });
  test.each([
    ['Pepper Bell Red Fire Roasted Julienne', 'fire-roasted red bell pepper'],
    ['Lettuce Blend Arcadian Ruby', 'mixed lettuce'],
    ['Broccoli Floret', 'broccoli'],
    ['Grain Quinoa', 'quinoa'],
    ['Olive Medley Pitted', 'olives'],
    ['Garlic Whole Peeled Fresh*', 'garlic'],
    ['Juice Lemon Quart', 'lemon juice'],
    ['Vinegar Rice Wine', 'rice wine vinegar'],
    ['Sauce Hoisin Lee Kum Kee', 'hoisin sauce'],
    ['Chicken Breast Bnls Sknls Random Fresh', 'chicken breast'],
    ['Ginger Root Fresh', 'ginger'],
    ['Arugula Wild Baby', 'baby wild arugula'],
    ['Potato Sweet Peeled Diced 1 In', 'sweet potato'],
    ['Bean Cannellini LS Canned', 'cannellini beans'],
  ])('%s reads as "%s"', (kitchen, plain) => expect(plainName(kitchen)).toBe(plain));
  test('ordinary dishes have nothing to build', () => {
    expect(plan('Farro Cooked', [MORSE])).toBeNull();
  });
});
