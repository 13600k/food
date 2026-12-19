import { createHash } from 'node:crypto';
import { addDays, todayInNewHaven, weekStart } from '../shared/time.ts';
import {
  mealRecord, MEALS, type Block, type BlockItem, type DayMenu, type Dish, type GroupId, type MealId, type Span, type StationKind, type Venue,
} from '../shared/types.ts';
import { VENUES, type VenueConfig } from './groups.ts';
import type { WeekEntry } from './normalize.ts';
import { isAllZero, ZERO_WARNING } from './quality.ts';
import { classifyStation } from './stations.ts';
import type { Store, YaleHours } from './store.ts';
import { hoursOn, type DayHours } from './yale-hours.ts';

/** Halls post one or two stray items for meals they don't serve. */
const MIN_ITEMS = 3;
const STALE_AFTER_MS = 2 * 60 * 60_000;
export const DAYS_BACK = 7;
export const DAYS_AHEAD = 20;

const MEAL_MENUS: Record<MealId, number> = { breakfast: 28156, lunch: 28157, dinner: 28187 };
const MEAL_WINDOWS: Record<MealId, Span> = {
  breakfast: ['08:00', '10:30'],
  lunch: ['11:30', '13:30'],
  dinner: ['17:30', '19:00'],
};

const KIND_ORDER: StationKind[] = [
  'main', 'pizza', 'soup', 'breakfast', 'side', 'dessert', 'salad', 'staple', 'boxed', 'basic', 'fruit', 'cereal', 'drink', 'condiment',
];

interface VenueDay {
  venue: Venue;
  menus: { menuType: number; entries: WeekEntry[] }[];
}

/** Keeps built days until menus or estimates change, or a minute passes (for the stale flag). */
export class DayCache {
  #store: Store;
  #now: () => Date;
  #days = new Map<string, { version: number; at: number; menu: DayMenu; json: string; etag: string }>();

  constructor(store: Store, now: () => Date = () => new Date()) {
    this.#store = store;
    this.#now = now;
  }

  entry(date: string) {
    const now = this.#now();
    const known = this.#days.get(date);
    if (known && known.version === this.#store.version && now.getTime() - known.at < 60_000) return known;
    const menu = buildDay(this.#store, date, now);
    const json = JSON.stringify(menu);
    const etag = `"${createHash('sha256').update(json).digest('hex').slice(0, 20)}"`;
    const entry = { version: this.#store.version, at: now.getTime(), menu, json, etag };
    this.#days.delete(date);
    this.#days.set(date, entry);
    if (this.#days.size > 40) this.#days.delete(this.#days.keys().next().value!);
    return entry;
  }

  get(date: string): DayMenu {
    return this.entry(date).menu;
  }
}

export function buildDay(store: Store, date: string, now: Date): DayMenu {
  const today = todayInNewHaven(now);
  const start = weekStart(date);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const hours = store.hours();
  const yale = store.yale();
  const posted = yale && hoursOn(date, yale.standard, yale.notices);
  const addresses = store.addresses();
  const fetched: string[] = [];

  const venueDays = VENUES.map((config): VenueDay => {
    const menus = config.menuTypes.map((menuType) => {
      const week = store.week(config.schoolId, menuType, start);
      if (week) fetched.push(week.fetchedAt);
      return { menuType, entries: week?.days[date] ?? [] };
    });
    const listed = (menuType: number) => hours[config.schoolId]?.[menuType]?.[weekday] ?? null;
    const own = posted?.get(config.id) ?? null;
    return {
      menus,
      venue: {
        id: config.id,
        name: config.name,
        short: config.short,
        code: config.code,
        group: config.group,
        address: addresses[config.schoolId] ?? '',
        ...(config.group === 'more' ? placeMeals(config, menus, own, listed) : collegeMeals(menus, own, listed)),
        closed: own?.closed ?? null,
        note: own?.note ?? null,
        ownStudents: own?.ownStudents ?? [],
      },
    };
  });

  const known = new Map(
    store.dishes(new Set(venueDays.flatMap((v) => v.menus.flatMap((m) => m.entries.map((e) => e.dish))))).map((d) => [d.id, d]),
  );
  const meals = mealRecord((meal) => buildMeal(meal, venueDays, known));

  const updatedAt = fetched.sort()[0] ?? null;
  return {
    date,
    updatedAt,
    stale: updatedAt !== null && date >= today && now.getTime() - Date.parse(updatedAt) > staleLimit(date, today),
    venues: venueDays.map((v) => v.venue),
    dishes: collectDishes(store, meals, known),
    meals,
    nearest: nearestDates(store, yale, date),
    range: { first: addDays(today, -DAYS_BACK), last: addDays(today, DAYS_AHEAD) },
  };
}

/** Later weeks are only checked every 6 hours, so they get a longer allowance. */
const staleLimit = (date: string, today: string) =>
  weekStart(date) === weekStart(today) ? STALE_AFTER_MS : 4 * STALE_AFTER_MS;

type MealInfo = Pick<Venue, 'hours' | 'serves' | 'noMenu'>;
/** Nutrislice's hours for one of a hall's menus. They never change for breaks, so Yale's own come first. */
type Listed = (menuType: number) => Span | null;

function collegeMeals(menus: VenueDay['menus'], own: DayHours | null, listed: Listed): MealInfo {
  const hours = own ? own.meals : mealRecord((meal) => listed(MEAL_MENUS[meal]));
  const known = own !== null && !own.note?.changesHours;
  const hasMenu = (meal: MealId) => (menus.find((m) => m.menuType === MEAL_MENUS[meal])?.entries.length ?? 0) >= MIN_ITEMS;
  const serves = MEALS.filter((meal) => hasMenu(meal) && (hours[meal] !== null || !known));
  const noMenu = known ? MEALS.filter((meal) => !hasMenu(meal) && hours[meal] !== null) : [];
  return { serves, noMenu, hours: mealRecord((meal) => (serves.includes(meal) ? hours[meal] : null)) };
}

function placeMeals(config: VenueConfig, menus: VenueDay['menus'], own: DayHours | null, listed: Listed): MealInfo {
  const open = own ? own.open : listed(config.menuTypes[0]!);
  const known = own !== null && !own.note?.changesHours;
  const isOpen = (meal: MealId) => (open ? open[0] < MEAL_WINDOWS[meal][1] && open[1] > MEAL_WINDOWS[meal][0] : !known);
  const hasMenu = menus.some((m) => m.entries.length >= MIN_ITEMS);
  const meals = config.meals.filter(isOpen);
  const serves = hasMenu ? meals : [];
  return { serves, noMenu: hasMenu || !known ? [] : meals, hours: mealRecord((meal) => (serves.includes(meal) ? open : null)) };
}

function buildMeal(meal: MealId, venueDays: VenueDay[], known: Map<string, Dish>): Record<GroupId, Block[]> {
  const groups: Record<GroupId, Map<string, Block>> = { a: new Map(), b: new Map(), c: new Map(), more: new Map() };
  for (const { venue, menus } of venueDays) {
    if (!venue.serves.includes(meal)) continue;
    for (const { menuType, entries } of menus) {
      for (const entry of entries) {
        const station = classifyStation(menuType, entry.station);
        if (venue.group !== 'more' && !station.meals.includes(meal)) continue;
        if (venue.group === 'more' && station.meals.length < MEALS.length && !station.meals.includes(meal)) continue;
        // Colleges in a group share blocks; other places each keep their own.
        const key = [venue.group === 'more' ? venue.id : '', station.section, station.label].join('|');
        const blocks = groups[venue.group];
        let block = blocks.get(key);
        if (!block) {
          block = { label: station.label, kind: station.kind, section: station.section, venues: [], items: [] };
          blocks.set(key, block);
        }
        if (!block.venues.includes(venue.id)) block.venues.push(venue.id);
        const item = block.items.find((i) => i.dish === entry.dish);
        if (!item) block.items.push({ dish: entry.dish, venues: [venue.id] });
        else if (!item.venues.includes(venue.id)) item.venues.push(venue.id);
      }
    }
  }
  return Object.fromEntries(
    Object.entries(groups).map(([group, blocks]) => [
      group,
      [...blocks.values()]
        .map((b) => ({ ...b, items: settlePortions(b.items, known) }))
        .sort((x, y) => Number(x.section === 'always') - Number(y.section === 'always') || KIND_ORDER.indexOf(x.kind) - KIND_ORDER.indexOf(y.kind)),
    ]),
  ) as Record<GroupId, Block[]>;
}

/** Close enough that halls can share a row: within 10 calories or 5%. */
const samePortion = (a: Dish, b: Dish) => {
  const [x, y] = [a.nutrition?.calories ?? null, b.nutrition?.calories ?? null];
  if (a.allergens.join() !== b.allergens.join() || a.tags.join() !== b.tags.join()) return false;
  return x === null || y === null ? x === y : Math.abs(x - y) <= Math.max(10, Math.min(x, y) * 0.05);
};

/**
 * Halls often list one recipe at slightly different weights. Those share a row under the most
 * common version; clearly different portions stay apart, side by side, so each hall's numbers
 * are its own. Dishes the most halls serve come first.
 */
function settlePortions(items: BlockItem[], known: Map<string, Dish>): BlockItem[] {
  const recipes = new Map<number, BlockItem[]>();
  for (const item of items.toSorted((x, y) => y.venues.length - x.venues.length)) {
    const dish = known.get(item.dish);
    if (!dish) continue;
    const rows = recipes.get(dish.recipe) ?? [];
    recipes.set(dish.recipe, rows);
    const same = rows.find((row) => samePortion(known.get(row.dish)!, dish));
    if (same) same.venues = [...new Set([...same.venues, ...item.venues])];
    else rows.push({ ...item });
  }
  const reach = (rows: BlockItem[]) => new Set(rows.flatMap((r) => r.venues)).size;
  return [...recipes.values()]
    .sort((x, y) => reach(y) - reach(x))
    .flatMap((rows) => (rows.length > 1 ? rows.map((row) => ({ ...row, portionVaries: true })) : rows));
}

function collectDishes(store: Store, meals: DayMenu['meals'], known: Map<string, Dish>): Record<string, Dish> {
  const kinds = new Map<string, Set<StationKind>>();
  for (const block of Object.values(meals).flatMap((groups) => Object.values(groups).flat())) {
    for (const item of block.items) {
      if (!kinds.has(item.dish)) kinds.set(item.dish, new Set());
      kinds.get(item.dish)!.add(block.kind);
    }
  }
  return Object.fromEntries(
    [...kinds.keys()].map((id) => known.get(id)!).map((dish) => {
      const isDish = ['main', 'pizza', 'soup'].some((kind) => kinds.get(dish.id)!.has(kind as StationKind));
      if (dish.nutrition && isDish && isAllZero(dish.nutrition)) return [dish.id, { ...dish, warning: ZERO_WARNING }];
      if (!dish.nutrition) {
        const estimate = store.estimate(dish)?.nutrition;
        if (estimate) return [dish.id, { ...dish, nutrition: estimate, source: 'estimate' as const }];
      }
      return [dish.id, dish];
    }),
  );
}

/** Nutrislice posts menus even for days when Yale has closed everything. */
function anyOpen(yale: YaleHours | null, date: string): boolean {
  if (!yale) return true;
  return [...hoursOn(date, yale.standard, yale.notices).values()]
    .some((h) => h.open || h.note?.changesHours || MEALS.some((meal) => h.meals[meal]));
}

function nearestDates(store: Store, yale: YaleHours | null, date: string): DayMenu['nearest'] {
  const dates = store.datesWithMenus(MIN_ITEMS).filter((d) => anyOpen(yale, d));
  return {
    before: dates.filter((d) => d < date).at(-1) ?? null,
    after: dates.find((d) => d > date) ?? null,
  };
}
