import { describe, expect, test } from 'vitest';
import { readUrl, writeUrl, type ViewState } from '../../src/web/url.ts';
import { arrange, fillLines, hallSummary, ownStudentLines, inColumnOrder, visibleVenues } from '../../src/web/view.ts';
import type { Block, Dish, Nutrition, Plate, Venue } from '../../src/shared/types.ts';

const base: ViewState = { date: null, meal: null, group: null, goal: null, text: '', search: '', sort: 'menu', diet: null, avoid: [], venues: [] };

describe('page address', () => {
  test('a plain address means today, with nothing filtered', () => expect(readUrl('')).toEqual(base));
  test('a plain view keeps the address clean', () => expect(writeUrl(base)).toBe('/'));
  test('every setting survives a round trip', () => {
    const state: ViewState = {
      date: '2026-12-17', meal: 'dinner', group: 'b', goal: null, text: 'warm & cozy, no pork', search: 'soup',
      sort: 'protein', diet: 'vegan', avoid: ['Milk', 'Tree Nuts'], venues: ['57754', 'ivy'],
    };
    expect(readUrl(writeUrl(state).slice(1))).toEqual(state);
  });
  test('nonsense in the address is ignored', () => {
    expect(readUrl('?d=tomorrow&m=tea&g=z&goal=speed&sort=luck&diet=meat&avoid=Air,Milk')).toEqual({ ...base, avoid: ['Milk'] });
  });
});

const nutrition = (calories: number, protein: number, fiber: number) => ({ calories, protein, fiber }) as Nutrition;
const dish = (id: number, name: string, over: Partial<Dish> = {}): Dish => ({
  id: String(id), recipe: id, name, description: '', ingredients: '', serving: null, nutrition: nutrition(100 * id, id, 10 - id), source: 'published',
  warning: null, allergens: [], tags: [], allergensKnown: true, ...over,
});
const dishes = Object.fromEntries([
  dish(1, 'Roast Chicken'), dish(2, 'Tofu Curry', { tags: ['Vegan'] }), dish(3, 'Mystery Stew', { nutrition: null, source: 'none', allergensKnown: false }),
  dish(4, 'Mac and Cheese', { allergens: ['Milk'] }),
].map((d) => [d.id, d]));
const block = (items: [number, string[]][], over: Partial<Block> = {}): Block => ({
  label: 'Mains', kind: 'main', section: 'menu', venues: ['x', 'y'], items: items.map(([dish, venues]) => ({ dish: String(dish), venues })), ...over,
});
const blocks = [block([[1, ['x', 'y']], [2, ['x', 'y']], [3, ['x']], [4, ['y']]])];
const ids = (r: ReturnType<typeof arrange>) => r.blocks.flatMap((b) => b.items.map((i) => Number(i.dish.id)));

describe('what a column shows', () => {
  test('menu order by default', () => expect(ids(arrange(blocks, dishes, base))).toEqual([1, 2, 3, 4]));
  test('searching matches words in the name', () => expect(ids(arrange(blocks, dishes, { ...base, search: 'CURRY tofu' }))).toEqual([2]));
  test('sorting puts dishes without numbers last', () => {
    expect(ids(arrange(blocks, dishes, { ...base, sort: 'protein' }))).toEqual([4, 2, 1, 3]);
    expect(ids(arrange(blocks, dishes, { ...base, sort: 'calories' }))).toEqual([1, 2, 4, 3]);
  });
  test('hidden dishes are counted, with unknowns counted apart', () => {
    const r = arrange(blocks, dishes, { ...base, avoid: ['Milk'] });
    expect(ids(r)).toEqual([1, 2]);
    expect(r).toMatchObject({ excluded: 1, unknown: 1 });
  });
  test('choosing halls hides dishes served only elsewhere', () => {
    expect(ids(arrange(blocks, dishes, { ...base, venues: ['x'] }))).toEqual([1, 2, 3]);
  });
  test('empty stations disappear', () => expect(arrange(blocks, dishes, { ...base, search: 'zzz' }).blocks).toEqual([]));
});

const venue = (short: string, dinner: [string, string] | null, serves = true): Venue => ({
  id: short, name: short, short, code: short, group: 'b', address: '',
  hours: { breakfast: null, lunch: null, dinner }, serves: serves ? ['dinner'] : [], closed: null, noMenu: [], note: null, ownStudents: [],
});

describe('hall hours in a column heading', () => {
  const now = new Date('2026-12-17T23:15:00Z'); // 6:15 PM in New Haven
  test('halls with the same hours share a line', () => {
    expect(hallSummary([venue('Morse', ['17:00', '20:00']), venue('Stiles', ['17:00', '20:00'])], 'dinner', '2026-12-17', now))
      .toEqual([{ text: 'Open until 8 PM', state: 'open', halls: null }]);
  });
  test('different hours are listed by hall, open ones first', () => {
    expect(hallSummary([venue('Hopper', ['17:00', '18:00']), venue('Morse', ['17:00', '20:00'])], 'dinner', '2026-12-17', now)).toEqual([
      { text: 'Open until 8 PM', state: 'open', halls: ['Morse'] },
      { text: 'Closed at 6 PM', state: 'closed', halls: ['Hopper'] },
    ]);
  });
  test('halls not serving are named', () => {
    expect(hallSummary([venue('Hopper', null, false), venue('Morse', ['17:00', '20:00'])], 'dinner', '2026-12-17', now).at(-1))
      .toEqual({ text: 'Not serving', state: 'none', halls: ['Hopper'] });
  });
  test('halls closed all day say why', () => {
    const closed = { ...venue('Hopper', null, false), closed: 'Closed for winter recess' };
    expect(hallSummary([closed, venue('Morse', ['17:00', '20:00'])], 'dinner', '2026-12-17', now).at(-1))
      .toEqual({ text: 'Closed for winter recess', state: 'none', halls: ['Hopper'] });
  });
  test('a hall that is open but has no menu yet says so', () => {
    expect(hallSummary([{ ...venue('Hopper', null, false), noMenu: ['dinner'] }], 'dinner', '2026-12-17', now)[0]!.text).toBe('No menu posted');
  });
  test('own-students times are grouped by hall too', () => {
    const early = new Date('2026-12-17T21:00:00Z');
    const limited = (short: string, end: string) => ({ ...venue(short, ['17:00', '20:00']), ownStudents: [{ span: ['17:00', end] as [string, string], someWeeks: false }] });
    expect(ownStudentLines([limited('Morse', '18:15'), limited('Stiles', '18:15'), venue('Hopper', ['17:00', '19:30'])], 'dinner', '2026-12-17', early))
      .toEqual([{ text: 'Own students only until 6:15 PM', halls: ['Morse', 'Stiles'] }]);
    expect(ownStudentLines([limited('Morse', '18:15'), limited('Stiles', '18:15')], 'dinner', '2026-12-17', early))
      .toEqual([{ text: 'Own students only until 6:15 PM', halls: null }]);
  });
});

test('suggested plates follow the columns, whatever order those are in', () => {
  const venues = [['x', 'a'], ['y', 'b'], ['z', 'c'], ['w', 'more']].map(([id, group]) => ({ ...venue(id!, null), group }) as Venue);
  const plates = ['w', 'z', 'x', 'y'].map((id) => ({ venues: [id] }) as Plate);
  const order = (columns: Venue['group'][]) => inColumnOrder(plates, venues, columns).map((p) => p.venues[0]);
  expect(order(['a', 'b', 'c', 'more'])).toEqual(['x', 'y', 'z', 'w']);
  expect(order(['c', 'a', 'b', 'more'])).toEqual(['z', 'x', 'y', 'w']);
});

describe('when the AI leaves a line without a plate', () => {
  const venues = [['x', 'a'], ['y', 'b'], ['z', 'c'], ['w', 'more']].map(([id, group]) => ({ ...venue(id!, null), group }) as Venue);
  const plate = (id: string, reason: string) => ({ venues: [id], dishes: [reason], reason }) as Plate;
  const quick = ['x', 'y', 'z'].map((id) => plate(id, 'numbers'));
  const fill = (ai: Plate[]) => fillLines(ai, quick, venues).map((p) => `${p.venues[0]} ${p.reason}`);
  test('the best by the numbers takes its place', () => expect(fill([plate('x', 'ai'), plate('z', 'ai')])).toEqual(['x ai', 'z ai', 'y numbers']));
  test('a full answer is left alone', () => {
    expect(fill([plate('x', 'ai'), plate('y', 'ai'), plate('z', 'ai')])).toEqual(['x ai', 'y ai', 'z ai']);
    expect(fill([plate('x', 'ai'), plate('y', 'ai'), plate('w', 'ai')])).toEqual(['x ai', 'y ai', 'w ai']);
  });
  test('with no AI plates there is nothing to fill', () => expect(fill([])).toEqual([]));
});

test('a hall filter narrows the halls shown, and no filter shows all', () => {
  const all = [venue('Hopper', null), venue('Morse', null)];
  expect(visibleVenues(all, [])).toEqual(all);
  expect(visibleVenues(all, ['Morse']).map((v) => v.id)).toEqual(['Morse']);
});
