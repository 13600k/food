import type { DayMenu, Dish, MealId, StationKind } from './types.ts';

export interface BowlPart {
  name: string;
  /** The halls, among those asked about, that have it. */
  venues: string[];
}

export interface BowlPlan {
  /** Where to find each ingredient, in the order Yale's recipe uses them, dressing last. */
  steps: { station: string; parts: BowlPart[] }[];
  /** In the recipe, but not on these halls' menus for this meal. */
  missing: string[];
  /** Yale's own list, for the few recipes that don't match the stations. */
  ingredients: string | null;
}

/** Trays at these stations are made to be mixed, so any ingredient in them can be picked out. */
const MIXED: StationKind[] = ['salad'];
/** Already in the cooked parts, or on every table. */
const PANTRY = /^(water|oil|shortening|salt|spice (salt|pepper)|pepper black)\b/i;
const LEAST_MATCHED = 0.5;
const LONGEST_LIST = 160;

/**
 * How to put together a bowl that Yale lists as one dish but leaves to you at the salad bar.
 * Works from Yale's recipe and what the halls list for that meal, so nothing is made up.
 * Null for anything that isn't one of those bowls.
 */
export function bowlSteps(dishId: string, menu: DayMenu, meal: MealId, venues: string[]): BowlPlan | null {
  const bowl = menu.dishes[dishId];
  const blocks = Object.values(menu.meals[meal]).flat();
  if (!bowl || !blocks.some((b) => b.kind === 'staple' && b.items.some((i) => i.dish === dishId))) return null;

  const trays = blocks.filter((b) => b.kind !== 'staple' && b.kind !== 'boxed').flatMap((block) =>
    block.items.flatMap((item) => {
      const here = item.venues.filter((v) => venues.includes(v));
      const dish = menu.dishes[item.dish];
      if (here.length === 0 || !dish) return [];
      const parts = recipeOf(dish);
      const mixed = MIXED.includes(block.kind);
      return mixed || isOneThing(parts) ? [{ station: block.label, mixed, dish, parts, venues: here }] : [];
    }));

  const recipe = recipeOf(bowl);
  const steps = new Map<string, Map<string, BowlPart>>();
  const missing = new Set<string>();
  let matched = 0;
  for (const wanted of recipe) {
    const tray = best(trays.filter((t) => t.parts.includes(wanted))) ?? best(trays.filter((t) => soundsLike(t, wanted)));
    if (!tray) {
      missing.add(plainName(wanted));
      continue;
    }
    matched++;
    // A tray of one thing goes by its name on the menu; in a mix, name the thing to pick out.
    const name = tray.parts.length === 1 ? menuName(tray.dish.name) : plainName(wanted);
    if (!steps.has(tray.station)) steps.set(tray.station, new Map());
    steps.get(tray.station)!.set(name, { name, venues: tray.venues });
  }

  if (matched < recipe.length * LEAST_MATCHED) return { steps: [], missing: [], ingredients: shortList(bowl) };
  return {
    steps: [...steps]
      .map(([station, parts]) => ({ station, parts: [...parts.values()] }))
      .sort((a, b) => Number(a.station === 'Dressings') - Number(b.station === 'Dressings')),
    missing: [...missing],
    ingredients: null,
  };
}

interface Tray {
  station: string;
  mixed: boolean;
  dish: Dish;
  parts: string[];
  venues: string[];
}

/** The tray most of the halls have, on the salad bar if possible, and the plainest one among those. */
const best = (trays: Tray[]): Tray | undefined =>
  trays.toSorted((a, b) => b.venues.length - a.venues.length || Number(b.mixed) - Number(a.mixed) || a.parts.length - b.parts.length)[0];

/** Cooked quinoa can be "Grain Quinoa, Grain Quinoa Red". */
const isOneThing = (parts: string[]) => parts.length > 0 && parts.every((part) => words(parts[0]!).isSubsetOf(words(part)));

/** Recipes and trays sometimes word one ingredient differently: "Cranberry Dried" is on the bar as "Dried Cranberries". */
function soundsLike(tray: Tray, wanted: string): boolean {
  const target = words(wanted);
  const within = (text: string) => {
    const found = words(text);
    return found.size > 1 && found.isSubsetOf(target);
  };
  return within(tray.dish.name) || tray.parts.some(within);
}

const words = (text: string) =>
  new Set((text.toLowerCase().match(/[a-z]+/g) ?? []).map((w) => w.replace(/ies$/, 'y').replace(/(?<=oe|[^s])s$/, '').replace(/oe$/, 'o')));

/** Main ingredients, without the brackets that list what each is made of. */
function recipeOf(dish: Dish): string[] {
  const parts = [''];
  let depth = 0;
  for (const char of dish.ingredients) {
    if ('([{'.includes(char)) depth++;
    else if (')]}'.includes(char)) depth = Math.max(0, depth - 1);
    else if (depth > 0) continue;
    else if (char === ',') parts.push('');
    else parts[parts.length - 1] += char;
  }
  return parts
    .map((part) => part.replace(/\s+/g, ' ').trim())
    // "Dressing, Caesar Creamy" is one thing.
    .flatMap((part, i, all) => (part === 'Dressing' ? [] : all[i - 1] === 'Dressing' ? [`Dressing ${part}`] : [part]))
    .filter((part) => part && !PANTRY.test(part));
}

const PROPER = /\b(parmesan|caesar|italian|greek|thai|sriracha|fuji)\b/g;
const lower = (text: string) => text.toLowerCase().replace(PROPER, (word) => word[0]!.toUpperCase() + word.slice(1));
const menuName = (name: string) => (/\beggs?\b/i.test(name) && /\bhard\b/i.test(name) ? 'hard-boiled eggs' : lower(name).replace(/^(.+) cooked$/, 'cooked $1'));

/** Kitchen order forms put the noun first and add how it was packed. */
const PACKING = /\b(frz|bulk|bunch|btl|quart|ss|ls|fresh|premium|seedless|pitted|whole|clipped|shredded|sliced|chopped|julienne|matchstick|floret|diced|peeled|canned|raw|medley|low sodium|in juice|grain|herb|fruit|\d\S*( (in|oz|lb)\b)?)(?= |$)/gi;
const SPECIAL: [RegExp, string][] = [
  [/^Pea Sugar Snap/i, 'sugar snap peas'],
  [/^Corn Kernels/i, 'corn'],
  [/^Bean Garbanzo/i, 'chickpeas'],
  [/^Pico de Gallo/i, 'pico de gallo'],
  [/^Pepper Bell Red Fire Roasted/i, 'fire-roasted red bell pepper'],
  [/^Lettuce Blend/i, 'mixed lettuce'],
  [/^Chicken Breast/i, 'chicken breast'],
  [/^Ginger Root/i, 'ginger'],
  [/^Vinegar Rice Wine/i, 'rice wine vinegar'],
  [/^Sauce Hoisin/i, 'hoisin sauce'],
];

/** "Cabbage Napa" to "napa cabbage". */
export function plainName(ingredient: string): string {
  const special = SPECIAL.find(([pattern]) => pattern.test(ingredient))?.[1];
  if (special) return special;
  const kept = ingredient.replace(/\*/g, '').replace(PACKING, '').split(/\s+/).filter(Boolean);
  return lower(kept.reverse().join(' '))
    .replace(/\b(beet|scallion|carrot|grape|bean|olive)$/, '$1s')
    .replace(/\btomato$/, 'tomatoes')
    .replace(/\bradish$/, 'radishes')
    .replace(/\bcranberry$/, 'cranberries');
}

function shortList(dish: Dish): string {
  // Kitchen names are in title case. Anything else was typed by hand, already in plain order.
  const text = recipeOf(dish).map((part) => (/^[A-Z][a-z]/.test(part) ? plainName(part) : part.toLowerCase())).join(', ');
  return text.length <= LONGEST_LIST ? text : `${text.slice(0, text.lastIndexOf(',', LONGEST_LIST - 1))}…`;
}
