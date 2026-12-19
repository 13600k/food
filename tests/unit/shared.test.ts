import { describe, expect, test } from 'vitest';
import { defaultMeal, formatTime, ownStudentsOnly, todayInNewHaven, venueStatus } from '../../src/shared/time.ts';
import { checkDish, type Filters } from '../../src/shared/filter.ts';
import type { Dish, Venue } from '../../src/shared/types.ts';

const at = (iso: string) => new Date(iso);
const hall = (over: Partial<Venue> = {}): Venue => ({
  id: '1', name: 'Pierson College', short: 'Pierson', code: 'PC', group: 'c', address: '',
  hours: { breakfast: ['08:00', '11:00'], lunch: ['12:00', '14:00'], dinner: ['17:00', '19:00'] },
  serves: ['breakfast', 'lunch', 'dinner'], closed: null, noMenu: [], note: null, ownStudents: [], ...over,
});

describe('New Haven time', () => {
  test('late evening UTC is still the same day on campus', () => {
    expect(todayInNewHaven(at('2026-12-18T03:30:00Z'))).toBe('2026-12-17');
  });
  test('summer time is handled', () => {
    expect(todayInNewHaven(at('2026-07-02T03:30:00Z'))).toBe('2026-07-01');
  });
  test('opens on the meal being served', () => {
    expect(defaultMeal([hall()], at('2026-12-17T17:30:00Z'))).toBe('lunch');
  });
  test('between meals, opens on the next one', () => {
    expect(defaultMeal([hall()], at('2026-12-17T20:00:00Z'))).toBe('dinner');
  });
  test('after closing, stays on dinner', () => {
    expect(defaultMeal([hall()], at('2026-12-18T02:00:00Z'))).toBe('dinner');
  });
  test('skips a meal nobody serves', () => {
    expect(defaultMeal([hall({ serves: ['lunch', 'dinner'] })], at('2026-12-19T13:00:00Z'))).toBe('lunch');
  });
  test('formats times the way people say them', () => {
    expect([formatTime('17:00'), formatTime('11:30'), formatTime('00:00')]).toEqual(['5 PM', '11:30 AM', '12 AM']);
  });
  test.each([
    ['2026-12-17T22:30:00Z', 'open', 'Open until 7 PM'],
    ['2026-12-17T21:00:00Z', 'later', 'Opens 5 PM'],
    ['2026-12-18T01:00:00Z', 'closed', 'Closed at 7 PM'],
  ])('%s', (iso, state, text) => {
    expect(venueStatus(hall(), 'dinner', '2026-12-17', at(iso))).toEqual({ state, text });
  });
  test('other days just list the hours', () => {
    expect(venueStatus(hall(), 'dinner', '2026-12-19', at('2026-12-17T22:30:00Z'))).toEqual({ state: 'other-day', text: '5 PM–7 PM' });
  });
  test('missing hours are admitted, not guessed', () => {
    const v = hall({ hours: { breakfast: null, lunch: null, dinner: null } });
    expect(venueStatus(v, 'lunch', '2026-12-17', at('2026-12-17T17:30:00Z'))).toEqual({ state: 'unknown', text: 'Hours not published' });
  });
  test("a change nobody could read isn't called unpublished", () => {
    const v = hall({ hours: { breakfast: null, lunch: null, dinner: null }, note: { text: 'x', url: 'y', changesHours: true } });
    expect(venueStatus(v, 'lunch', '2026-12-17', at('2026-12-17T17:30:00Z'))).toEqual({ state: 'unknown', text: 'Hours changed this day' });
  });
});

const dish = (over: Partial<Dish>): Dish => ({
  id: '1', recipe: 1, name: 'Dish', description: '', ingredients: '', serving: null, nutrition: null, source: 'none', warning: null,
  allergens: [], tags: [], allergensKnown: true, ...over,
});
const filters = (over: Partial<Filters>): Filters => ({ diet: null, avoid: [], ...over });

describe('filters', () => {
  test('no filters shows everything', () => expect(checkDish(dish({}), filters({}))).toBe('ok'));
  test('avoiding an allergen hides dishes that list it', () => {
    expect(checkDish(dish({ allergens: ['Milk'] }), filters({ avoid: ['Milk'] }))).toBe('excluded');
  });
  test('avoiding pork uses the pork tag', () => {
    expect(checkDish(dish({ tags: ['Pork'] }), filters({ avoid: ['Pork'] }))).toBe('excluded');
  });
  test('unknown allergens are never treated as safe', () => {
    expect(checkDish(dish({ allergensKnown: false }), filters({ avoid: ['Peanuts'] }))).toBe('unknown');
  });
  test('vegan dishes are vegetarian too', () => {
    expect(checkDish(dish({ tags: ['Vegan'] }), filters({ diet: 'vegetarian' }))).toBe('ok');
  });
  test('vegetarian dishes are not assumed vegan', () => {
    expect(checkDish(dish({ tags: ['Vegetarian'] }), filters({ diet: 'vegan' }))).toBe('excluded');
  });
  test('avoiding gluten hides wheat as well', () => {
    expect(checkDish(dish({ allergens: ['Wheat'] }), filters({ avoid: ['Gluten'] }))).toBe('excluded');
  });
});

describe("times kept for a college's own students", () => {
  const thursday = '2026-12-17';
  const early = at('2026-12-17T21:00:00Z'); // 4 PM
  const during = (start: string, end: string, someWeeks = false) => hall({ ownStudents: [{ span: [start, end], someWeeks }] });
  test.each<[string, Venue, string | null]>([
    ['the first part of dinner', during('17:00', '18:15'), 'Own students only until 6:15 PM'],
    ['all of dinner', during('17:00', '19:00'), 'Own students only'],
    ['the middle of dinner', during('17:30', '18:30'), 'Own students only 5:30 PM–6:30 PM'],
    ['only some weeks', during('17:00', '18:00', true), 'Own students only until 6 PM some Thursdays'],
    ['another meal', during('12:00', '13:00'), null],
    ['no such time', hall(), null],
    ['a hall that is not serving', hall({ serves: [], ownStudents: [{ span: ['17:00', '18:15'], someWeeks: false }] }), null],
  ])('%s', (_name, venue, text) => expect(ownStudentsOnly(venue, 'dinner', thursday, early)).toBe(text));
  test('it goes away once everyone is let in', () => {
    expect(ownStudentsOnly(during('17:00', '18:15'), 'dinner', thursday, at('2026-12-17T23:14:00Z'))).toBe('Own students only until 6:15 PM');
    expect(ownStudentsOnly(during('17:00', '18:15'), 'dinner', thursday, at('2026-12-17T23:15:00Z'))).toBeNull();
    expect(ownStudentsOnly(during('17:00', '18:15'), 'dinner', '2026-12-18', at('2026-12-17T23:15:00Z'))).toBe('Own students only until 6:15 PM');
  });
});
