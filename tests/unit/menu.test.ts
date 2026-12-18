import { describe, expect, test } from 'vitest';
import { classifyStation } from '../../src/server/stations.ts';
import { checkNutrition } from '../../src/server/quality.ts';
import { normalizeFood, normalizeWeek } from '../../src/server/normalize.ts';
import { venueTag } from '../../src/shared/venue-tag.ts';
import { fixture, rawWeek } from '../support/fake-nutrislice.ts';
import type { Nutrition } from '../../src/shared/types.ts';

const n = (over: Partial<Nutrition>): Nutrition => ({
  calories: 0, protein: 0, carbs: 0, fat: 0, satFat: 0, transFat: 0, cholesterol: 0, sodium: 0, fiber: 0,
  sugar: 0, addedSugar: 0, potassium: 0, calcium: 0, iron: 0, vitaminC: 0, vitaminD: 0, ...over,
});

const raw = (name: string) => {
  const food = fixture.foods.find((f) => f.name.trim() === name);
  if (!food) throw new Error(`not in fixture: ${name}`);
  return { ...food, icons: { food_icons: food.icons.map(([name, behavior]: [string, number]) => ({ name, behavior })) } };
};

describe('station sorting', () => {
  test('lunch mains belong to lunch', () => {
    expect(classifyStation(28157, 'LUNCH')).toEqual({ label: 'Mains', kind: 'main', section: 'menu', meals: ['lunch'] });
  });
  test('weekend brunch is served at lunch and keeps its name', () => {
    expect(classifyStation(28157, 'BRUNCH')).toMatchObject({ label: 'Brunch', meals: ['lunch'] });
  });
  test('dinner dessert from the all-day menu only shows at dinner', () => {
    expect(classifyStation(42292, 'DINNER: DESSERT')).toMatchObject({ kind: 'dessert', section: 'menu', meals: ['dinner'] });
  });
  test('drinks are always available and collapsed', () => {
    expect(classifyStation(42292, 'COLD BEVERAGES ')).toMatchObject({ label: 'Cold drinks', kind: 'drink', section: 'always', meals: ['breakfast', 'lunch', 'dinner'] });
  });
  test('salad dressings count as condiments, not salad', () => {
    expect(classifyStation(43765, 'SALAD BAR DRESSINGS')).toMatchObject({ kind: 'condiment', section: 'always' });
  });
  test('soup of the day is part of the daily menu', () => {
    expect(classifyStation(43765, 'DAILY SOUP & SALAD')).toMatchObject({ kind: 'soup', section: 'menu', meals: ['lunch', 'dinner'] });
  });
  test('an unfamiliar station still shows, with a readable name', () => {
    expect(classifyStation(43766, 'PASTA E BASTA')).toMatchObject({ label: 'Pasta e Basta', kind: 'main', section: 'menu' });
  });
});

describe('nutrition checks', () => {
  test('consistent numbers pass', () => {
    expect(checkNutrition(n({ calories: 590, protein: 30, carbs: 47, fat: 27 }))).toBeNull();
  });
  test('calories far above the macros are flagged', () => {
    expect(checkNutrition(n({ calories: 750, protein: 1, carbs: 25, fat: 8 }))).toMatch(/don't add up/);
  });
  test('calories far below the macros are flagged', () => {
    expect(checkNutrition(n({ calories: 25, protein: 1, carbs: 8, fat: 9 }))).toMatch(/don't add up/);
  });
  test('small rounding gaps are ignored', () => {
    expect(checkNutrition(n({ calories: 35, protein: 2, carbs: 9, fat: 0 }))).toBeNull();
  });
  test('missing macros are not judged', () => {
    expect(checkNutrition(n({ calories: 300, protein: null }))).toBeNull();
  });
});

describe('trimming dishes', () => {
  test('keeps nutrition, serving size, allergens and tags', () => {
    const dish = normalizeFood(raw('Bacon Egg and Cheese Flatbread'));
    expect(dish).toMatchObject({
      name: 'Bacon Egg and Cheese Flatbread',
      serving: '6.96 oz',
      source: 'published',
      nutrition: { calories: 590, protein: 30, fiber: 2, sodium: 1210 },
      allergens: ['Milk', 'Eggs', 'Wheat', 'Gluten'],
      tags: ['Pork'],
      allergensKnown: true,
    });
  });
  test('a dish without nutrition has none, not zeros', () => {
    const food = fixture.foods.find((f) => !f.has_nutrition_info)!;
    const dish = normalizeFood({ ...food, icons: { food_icons: [] } });
    expect(dish.nutrition).toBeNull();
    expect(dish.source).toBe('none');
    expect(dish.allergensKnown).toBe(false);
  });
  test('a week keeps station order and drops headers', () => {
    const week = normalizeWeek(rawWeek(57754, 28157, '2026-12-19'));
    const day = week.days['2026-12-19']!;
    expect(day[0]).toMatchObject({ station: 'BRUNCH' });
    expect(day).toHaveLength(18);
    expect(week.dishes.map((d) => d.id)).toContain(day[0]!.dish);
  });
});

describe('hall tags', () => {
  const all = ['Berkeley', 'Hopper', 'Morse', 'Stiles', 'Trumbull'];
  test('a dish served everywhere needs no tag', () => expect(venueTag(all, all)).toBeNull());
  test('one hall', () => expect(venueTag(['Berkeley'], all)).toBe('Only Berkeley'));
  test('two halls', () => expect(venueTag(['Morse', 'Stiles'], all)).toBe('Only Morse, Stiles'));
  test('nearly everywhere names the exception', () =>
    expect(venueTag(['Berkeley', 'Hopper', 'Morse', 'Stiles'], all)).toBe('All but Trumbull'));
  test('a hall serving alone needs no tag', () => expect(venueTag(['Morse'], ['Morse'])).toBeNull());
});
