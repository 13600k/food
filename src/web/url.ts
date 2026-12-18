import { AVOIDABLE, type Avoidable, type Diet } from '../shared/filter.ts';
import { GOALS, type GoalId } from '../shared/goals.ts';
import { MEALS, type GroupId, type MealId } from '../shared/types.ts';

export type Sort = 'menu' | 'protein' | 'fiber' | 'calories';
export const SORTS: Record<Sort, string> = {
  menu: 'Menu order',
  protein: 'Most protein',
  fiber: 'Most fiber',
  calories: 'Fewest calories',
};

export interface ViewState {
  /** Null means today, so a saved link keeps working tomorrow. */
  date: string | null;
  /** Null means whichever meal is on now. */
  meal: MealId | null;
  group: GroupId | null;
  goal: GoalId | null;
  text: string;
  search: string;
  sort: Sort;
  diet: Diet | null;
  avoid: Avoidable[];
  venues: string[];
}

const oneOf = <T extends string>(value: string | null, options: readonly T[]): T | null =>
  options.includes(value as T) ? (value as T) : null;

export function readUrl(search: string): ViewState {
  const p = new URLSearchParams(search);
  const list = (key: string) => (p.get(key) ?? '').split(',').filter(Boolean);
  const date = p.get('d');
  return {
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    meal: oneOf(p.get('m'), MEALS),
    group: oneOf(p.get('g'), ['a', 'b', 'c', 'more'] as const),
    goal: oneOf(p.get('goal'), Object.keys(GOALS) as GoalId[]),
    text: (p.get('q') ?? '').slice(0, 300),
    search: p.get('find') ?? '',
    sort: oneOf(p.get('sort'), Object.keys(SORTS) as Sort[]) ?? 'menu',
    diet: oneOf(p.get('diet'), ['vegetarian', 'vegan'] as const),
    avoid: AVOIDABLE.filter((a) => list('avoid').includes(a)),
    venues: list('halls'),
  };
}

export function writeUrl(state: ViewState): string {
  const entries: [string, string | null][] = [
    ['d', state.date], ['m', state.meal], ['g', state.group], ['goal', state.goal], ['q', state.text], ['find', state.search],
    ['sort', state.sort === 'menu' ? null : state.sort], ['diet', state.diet], ['avoid', state.avoid.join()], ['halls', state.venues.join()],
  ];
  const query = new URLSearchParams(entries.filter((e): e is [string, string] => Boolean(e[1]))).toString();
  return query ? `/?${query}` : '/';
}
