import { checkDish } from '../shared/filter.ts';
import { ownStudentsOnly, venueStatus, type VenueStatus } from '../shared/time.ts';
import type { Block, Dish, GroupId, MealId, Plate, Venue } from '../shared/types.ts';
import type { ViewState } from './url.ts';

export interface ArrangedBlock extends Omit<Block, 'items'> {
  items: { dish: Dish; venues: string[]; portionVaries?: boolean }[];
}

export interface Arranged {
  blocks: ArrangedBlock[];
  excluded: number;
  unknown: number;
}

type Choices = Pick<ViewState, 'search' | 'sort' | 'diet' | 'avoid' | 'venues'>;

export const visibleVenues = (venues: Venue[], chosen: string[]) =>
  chosen.length === 0 ? venues : venues.filter((v) => chosen.includes(v.id));

/** Suggested plates in the order of the columns below them, so the first plate belongs to the first column. */
export function inColumnOrder(plates: Plate[], venues: Venue[], columns: GroupId[]): Plate[] {
  const column = (plate: Plate) => {
    const at = columns.indexOf(venues.find((v) => v.id === plate.venues[0])?.group ?? 'more');
    return at === -1 ? columns.length : at;
  };
  return plates.toSorted((a, b) => column(a) - column(b));
}

/** Adds the best plate by the numbers for each line the AI left out, so there is still one for every column. */
export function fillLines(ai: Plate[], quick: Plate[], venues: Venue[]): Plate[] {
  const line = (plate: Plate) => venues.find((v) => v.id === plate.venues[0])?.group;
  const have = new Set(ai.map(line));
  return ai.length === 0 ? [] : [...ai, ...quick.filter((plate) => !have.has(line(plate))).slice(0, Math.max(0, 3 - ai.length))];
}

/** Applies search, filters and sorting to one group's menu, and counts what the filters hid. */
export function arrange(blocks: Block[], dishes: Record<string, Dish>, choices: Choices): Arranged {
  const words = choices.search.toLowerCase().split(/\s+/).filter(Boolean);
  const hidden = { excluded: new Set<number>(), unknown: new Set<number>() };
  const arranged = blocks.map((block) => {
    const items = block.items.flatMap((item) => {
      const dish = dishes[item.dish];
      const venues = choices.venues.length === 0 ? item.venues : item.venues.filter((v) => choices.venues.includes(v));
      if (!dish || venues.length === 0) return [];
      const name = dish.name.toLowerCase();
      if (!words.every((word) => name.includes(word))) return [];
      const verdict = checkDish(dish, choices);
      if (verdict !== 'ok') {
        hidden[verdict].add(dish.recipe);
        return [];
      }
      return [{ dish, venues, portionVaries: item.portionVaries }];
    });
    return { ...block, venues: block.venues.filter((v) => choices.venues.length === 0 || choices.venues.includes(v)), items: sortItems(items, choices.sort) };
  });
  return {
    blocks: arranged.filter((b) => b.items.length > 0),
    excluded: hidden.excluded.size,
    unknown: hidden.unknown.size,
  };
}

function sortItems(items: ArrangedBlock['items'], sort: ViewState['sort']) {
  if (sort === 'menu') return items;
  const direction = sort === 'calories' ? 1 : -1;
  const value = (dish: Dish) => {
    const n = dish.nutrition?.[sort];
    return n === null || n === undefined ? Infinity : n * direction;
  };
  return items.toSorted((a, b) => {
    const [x, y] = [value(a.dish), value(b.dish)];
    return x === y ? 0 : x - y;
  });
}

interface NamedLine {
  text: string;
  /** Null when the line covers every hall in the group. */
  halls: string[] | null;
}

export interface HallLine extends NamedLine {
  state: VenueStatus['state'] | 'none';
}

const STATE_ORDER: HallLine['state'][] = ['open', 'later', 'other-day', 'closed', 'unknown', 'none'];

/** One line per distinct text, with the halls it applies to. */
function byText(venues: Venue[], textFor: (venue: Venue) => string | null): NamedLine[] {
  const lines = Map.groupBy(venues, textFor);
  lines.delete(null);
  return [...lines].map(([text, halls]) => ({ text: text!, halls: halls.length === venues.length ? null : halls.map((v) => v.short) }));
}

/** Why a hall isn't serving a meal. */
export const whyNot = (venue: Venue, meal: MealId) => venue.closed ?? (venue.noMenu.includes(meal) ? 'No menu posted' : 'Not serving');

export function hallSummary(venues: Venue[], meal: MealId, date: string, now: Date): HallLine[] {
  const states = new Map<string, HallLine['state']>();
  return byText(venues, (venue) => {
    const { state, text } = venue.serves.includes(meal)
      ? venueStatus(venue, meal, date, now)
      : { state: 'none' as const, text: whyNot(venue, meal) };
    states.set(text, state);
    return text;
  })
    .map((line) => ({ ...line, state: states.get(line.text)! }))
    .sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state));
}

export const ownStudentLines = (venues: Venue[], meal: MealId, date: string, now: Date) =>
  byText(venues, (venue) => ownStudentsOnly(venue, meal, date, now));

/** What Yale posted about these halls, each note once. */
export function hallNotes(venues: Venue[]) {
  return byText(venues, (venue) => venue.note?.text ?? null).map((line) => ({ ...line, url: venues.find((v) => v.note?.text === line.text)!.note!.url }));
}
