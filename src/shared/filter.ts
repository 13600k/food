import type { Dish } from './types.ts';

export const AVOIDABLE = [
  'Milk', 'Eggs', 'Gluten', 'Wheat', 'Soy', 'Sesame', 'Peanuts', 'Tree Nuts', 'Coconut', 'Fish', 'Shellfish', 'Pork', 'Alcohol',
] as const;
export type Avoidable = (typeof AVOIDABLE)[number];
export type Diet = 'vegetarian' | 'vegan';

export interface Filters {
  diet: Diet | null;
  avoid: Avoidable[];
}

/** Wheat always contains gluten, but dishes don't always carry both labels. */
const IMPLIED_BY: Partial<Record<Avoidable, string[]>> = { Gluten: ['Gluten', 'Wheat'] };

/**
 * 'unknown' means Yale published nothing to judge the dish by. It is kept apart from
 * 'ok' so nobody mistakes missing data for a safe dish.
 */
export function checkDish(dish: Dish, filters: Filters): 'ok' | 'excluded' | 'unknown' {
  const listed = [...dish.allergens, ...dish.tags];
  if (filters.avoid.some((a) => (IMPLIED_BY[a] ?? [a]).some((name) => listed.includes(name)))) return 'excluded';
  if (filters.diet) {
    const allowed = filters.diet === 'vegan' ? ['Vegan'] : ['Vegan', 'Vegetarian'];
    if (!allowed.some((tag) => dish.tags.includes(tag))) return dish.allergensKnown ? 'excluded' : 'unknown';
  }
  if (filters.avoid.length > 0 && !dish.allergensKnown) return 'unknown';
  return 'ok';
}
