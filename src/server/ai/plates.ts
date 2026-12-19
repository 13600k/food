import { GOALS, type GoalId } from '../../shared/goals.ts';
import type { BlockItem, DayMenu, Dish, GroupId, MealId, Plate, StationKind } from '../../shared/types.ts';
import { LINES } from '../groups.ts';

export interface Candidate {
  dish: Dish;
  kind: StationKind;
  section: 'menu' | 'always';
  group: GroupId;
  venues: string[];
  score: number;
}

/** Yale doesn't allow a boxed Smart Meal and eating in at the same meal. */
const NOT_FOOD_FOR_A_PLATE: StationKind[] = ['drink', 'condiment', 'dessert', 'basic', 'boxed'];
const ANCHORS: StationKind[] = ['main', 'pizza', 'soup', 'breakfast'];
const MOST_OF_A_KIND: Partial<Record<StationKind, number>> = { breakfast: 2, side: 2 };
const MIN_CALORIES = 20;
const MAINS_TRIED = 8;
const OTHERS_TRIED = 6;

const EMPTY: Plate['totals'] = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0 };

export function addUp(dishes: Dish[]): Plate['totals'] {
  const totals = { ...EMPTY };
  for (const dish of dishes) {
    for (const key of Object.keys(totals) as (keyof typeof totals)[]) totals[key] += dish.nutrition?.[key] ?? 0;
  }
  for (const key of Object.keys(totals) as (keyof typeof totals)[]) totals[key] = Math.round(totals[key] * 10) / 10;
  return totals;
}

function score(totals: Plate['totals'], goals: GoalId[]): number {
  return goals.reduce((sum, goal) => {
    for (const [key, weight] of Object.entries(GOALS[goal].weights)) sum += totals[key as keyof typeof totals] * weight;
    return sum;
  }, 0);
}

export function calorieRange(goals: GoalId[]): [number, number] {
  const ranges = goals.map((g) => GOALS[g].calories);
  return [Math.min(...ranges.map((r) => r[0])), Math.min(...ranges.map((r) => r[1]))];
}

/** Everything on the menu that could go on a plate, with the halls that serve it. */
export function findCandidates(menu: DayMenu, meal: MealId, goals: GoalId[], venues: string[], allowed: (dish: Dish) => boolean): Candidate[] {
  const found = new Map<string, Candidate>();
  for (const [group, blocks] of Object.entries(menu.meals[meal]) as [GroupId, DayMenu['meals'][MealId][GroupId]][]) {
    for (const block of blocks) {
      if (NOT_FOOD_FOR_A_PLATE.includes(block.kind) || (block.kind === 'cereal' && meal !== 'breakfast')) continue;
      for (const item of block.items) {
        const dish = menu.dishes[item.dish];
        // Wrong or missing numbers would make the totals wrong too.
        if (!dish?.nutrition || dish.warning || (dish.nutrition.calories ?? 0) < MIN_CALORIES || !allowed(dish)) continue;
        const serving = within(item, venues);
        if (serving.length === 0) continue;
        const key = `${group}|${dish.id}`;
        const known = found.get(key);
        if (known) known.venues = [...new Set([...known.venues, ...serving])];
        else found.set(key, { dish, kind: block.kind, section: block.section, group, venues: serving, score: score(addUp([dish]), goals) });
      }
    }
  }
  return [...found.values()].sort((a, b) => b.score - a.score);
}

const within = (item: BlockItem, venues: string[]) =>
  venues.length === 0 ? item.venues : item.venues.filter((v) => venues.includes(v));

export function makePlate(candidates: Candidate[], reason: string): Plate | null {
  const venues = candidates.map((c) => c.venues).reduce((a, b) => a.filter((v) => b.includes(v)));
  if (venues.length === 0) return null;
  return {
    dishes: candidates.map((c) => c.dish.id),
    venues,
    reason,
    totals: addUp(candidates.map((c) => c.dish)),
    estimated: candidates.some((c) => c.dish.source === 'estimate'),
  };
}

const MOST_PLATES = 3;

/** Up to three plates: the best from each line, then the next best from anywhere if a line has none. Expects the best first. */
export function onePerLine<T>(plates: T[], groupOf: (plate: T) => GroupId, clashes: (plate: T, chosen: T[]) => boolean): T[] {
  const chosen: T[] = [];
  const lines = new Set<GroupId>();
  for (const plate of plates) {
    const group = groupOf(plate);
    if (!(group in LINES) || lines.has(group) || clashes(plate, chosen)) continue;
    lines.add(group);
    chosen.push(plate);
  }
  for (const plate of plates) {
    if (chosen.length >= MOST_PLATES) break;
    if (!chosen.includes(plate) && !clashes(plate, chosen)) chosen.push(plate);
  }
  return chosen;
}

/** The best plates by the numbers alone: instant, and the fallback when the AI is away. */
export function quickPlates(candidates: Candidate[], goals: GoalId[]): Plate[] {
  const [min, max] = calorieRange(goals);
  const mostMains = goals.includes('protein') ? 2 : 1;
  const ranked = new Map<string, { value: number; dishes: Candidate[] }>();

  for (const venue of new Set(candidates.flatMap((c) => c.venues))) {
    const here = candidates.filter((c) => c.venues.includes(venue));
    const anchors = here.filter(isAnchor).slice(0, MAINS_TRIED);
    const pool = [...anchors, ...here.filter((c) => !isAnchor(c)).slice(0, OTHERS_TRIED)];
    const visit = (from: number, chosen: Candidate[]) => {
      if (chosen.length >= 2 && chosen.some(isAnchor)) {
        const totals = addUp(chosen.map((c) => c.dish));
        const outside = Math.max(0, min - totals.calories, totals.calories - max);
        const value = score(totals, goals) - outside * 0.05 - (chosen.length === 4 ? 0.5 : 0);
        // Lines can share dishes, and each needs its own plates to choose from.
        ranked.set(`${chosen[0]!.group}|${chosen.map((c) => c.dish.id).sort().join()}`, { value, dishes: chosen });
      }
      if (chosen.length === 4) return;
      for (let i = from; i < pool.length; i++) {
        const next = pool[i]!;
        const sameKind = chosen.filter((c) => course(c) === course(next)).length;
        if (sameKind < (course(next) === 'main' ? mostMains : (MOST_OF_A_KIND[next.kind] ?? 1))) visit(i + 1, [...chosen, next]);
      }
    };
    visit(0, []);
  }

  const best = [...ranked.values()].sort((a, b) => b.value - a.value).map((r) => r.dishes);
  const sameMain = (dishes: Candidate[], chosen: Candidate[][]) => {
    const anchors = new Set(chosen.flat().filter(isAnchor).map((c) => c.dish.recipe));
    return dishes.some((c) => anchors.has(c.dish.recipe));
  };
  return onePerLine(best, (dishes) => dishes[0]!.group, sameMain).flatMap((dishes) => {
    const plate = makePlate(dishes, '');
    return plate ? [{ ...plate, reason: plainReason(plate.totals, goals) }] : [];
  });
}

/** Pizza fills the same place on a plate as a main. */
const course = (c: Candidate) => (c.kind === 'pizza' ? 'main' : c.kind);
const isAnchor = (c: Candidate) => c.section === 'menu' && ANCHORS.includes(c.kind);

export function plainReason(t: Plate['totals'], goals: GoalId[]): string {
  const g = (n: number) => `${Math.round(n)} g`;
  switch (goals[0]) {
    case 'fiber': return `${g(t.fiber)} of fiber and ${g(t.protein)} of protein.`;
    case 'protein': return `${g(t.protein)} of protein for ${Math.round(t.calories)} calories.`;
    case 'light': return `${Math.round(t.calories)} calories with ${g(t.protein)} of protein.`;
    case 'lowcarb': return `${g(t.carbs)} of carbs and ${g(t.protein)} of protein.`;
    case 'lowsodium': return `${Math.round(t.sodium)} mg of sodium and ${g(t.protein)} of protein.`;
    default: return `${g(t.protein)} of protein, ${g(t.fiber)} of fiber, ${Math.round(t.calories)} calories.`;
  }
}
