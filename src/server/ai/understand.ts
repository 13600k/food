import type { Avoidable, Filters } from '../../shared/filter.ts';
import type { GoalId } from '../../shared/goals.ts';

export interface Understood extends Filters {
  goals: GoalId[];
  /** Foods ruled out by name, for things Yale doesn't label (beef, mushrooms). */
  without: string[];
}

const FOODS: [RegExp, Avoidable[]][] = [
  [/^(pork|bacon|ham|sausages?|prosciutto)$/, ['Pork']],
  [/^(gluten|wheat)$/, ['Gluten']],
  [/^(dairy|milk|lactose|cheese)$/, ['Milk']],
  [/^eggs?$/, ['Eggs']],
  [/^soy(a|beans?)?$/, ['Soy']],
  [/^sesame$/, ['Sesame']],
  [/^peanuts?$/, ['Peanuts']],
  [/^(cashew|almond|walnut|pecan|pistachio|hazelnut)s?$/, ['Tree Nuts']],
  [/^nuts?$/, ['Peanuts', 'Tree Nuts']],
  [/^coconuts?$/, ['Coconut']],
  [/^fish$/, ['Fish']],
  [/^(shellfish|shrimps?|crabs?|lobsters?)$/, ['Shellfish']],
  [/^seafood$/, ['Fish', 'Shellfish']],
  [/^(alcohol|wine|beer)$/, ['Alcohol']],
];

const GOAL_WORDS: [RegExp, GoalId][] = [
  [/\bfib(er|re)\b/, 'fiber'],
  [/\b(protein|muscle|gains)\b/, 'protein'],
  [/\b(light|lighter|low[- ]cal(orie)?s?|fewer calories)\b/, 'light'],
  [/\b(balanced|healthy)\b/, 'balanced'],
  [/\b(low[- ]carbs?|keto)\b/, 'lowcarb'],
  [/\blow[- ](sodium|salt)\b/, 'lowsodium'],
];

const NEGATION = /\b(?:no|without|avoid(?:ing)?|allerg(?:ic|y) to|hold the|skip the)\s+((?:(?:any|the|tree)\s+)?[a-z]+(?:(?:\s*,\s*(?:or\s+|and\s+)?|\s+or\s+|\s+and\s+)(?:tree\s+)?[a-z]+)*)/g;
const FREE = /\b([a-z]+)[- ]free\b/g;

const singular = (word: string) => (/(ss|us)$/.test(word) ? word : word.replace(/s$/, ''));

/**
 * Reads the limits and goals out of a typed request with plain rules. Dietary limits must
 * hold every time, so they are not left to the AI's reading alone.
 */
export function understand(text: string): Understood {
  const t = text.toLowerCase().replace(/[’']/g, "'");
  const avoid = new Set<Avoidable>();
  const without = new Set<string>();
  let diet: Filters['diet'] = null;

  const ruleOut = (word: string, strict: boolean) => {
    if (word === 'meat') return void (diet ??= 'vegetarian');
    const known = FOODS.find(([pattern]) => pattern.test(word))?.[1];
    if (known) known.forEach((a) => avoid.add(a));
    else if (!strict && word.length > 2) without.add(singular(word));
  };

  for (const [, list] of t.matchAll(NEGATION)) {
    list!.split(/\s*,\s*|\s+/).forEach((word) => {
      if (word && !['or', 'and', 'any', 'the', 'tree'].includes(word)) ruleOut(word, false);
    });
  }
  for (const [, word] of t.matchAll(FREE)) ruleOut(word!, true);

  if (/\b(vegetarian|veggie|meatless)\b/.test(t)) diet = 'vegetarian';
  if (/\bvegan\b|\bplant[- ]based\b/.test(t)) diet = 'vegan';

  return {
    goals: GOAL_WORDS.filter(([pattern]) => pattern.test(t)).map(([, goal]) => goal),
    diet,
    avoid: [...avoid],
    without: [...without],
  };
}
