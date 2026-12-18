import { createHash } from 'node:crypto';
import type { Dish, Nutrition } from '../shared/types.ts';
import { checkNutrition } from './quality.ts';

export interface WeekEntry {
  station: string;
  dish: string;
}

export interface Week {
  days: Record<string, WeekEntry[]>;
}

const NUTRITION_FIELDS: Record<keyof Nutrition, string> = {
  calories: 'calories',
  protein: 'g_protein',
  carbs: 'g_carbs',
  fat: 'g_fat',
  satFat: 'g_saturated_fat',
  transFat: 'g_trans_fat',
  cholesterol: 'mg_cholesterol',
  sodium: 'mg_sodium',
  fiber: 'g_fiber',
  sugar: 'g_sugar',
  addedSugar: 'g_added_sugar',
  potassium: 'mg_potassium',
  calcium: 'mg_calcium',
  iron: 'mg_iron',
  vitaminC: 'mg_vitamin_c',
  vitaminD: 'mcg_vitamin_d',
};

/** Nutrislice marks allergens with behavior 1 and everything else (diets, pork, alcohol) with 2. */
const ALLERGEN = 1;

export function normalizeFood(raw: any): Dish {
  const info = raw.rounded_nutrition_info;
  const published = Boolean(raw.has_nutrition_info && info && info.calories !== null);
  const nutrition = published
    ? (Object.fromEntries(
        Object.entries(NUTRITION_FIELDS).map(([key, field]) => [key, info[field] ?? null]),
      ) as unknown as Nutrition)
    : null;
  const icons: { name: string; behavior: number }[] = raw.icons?.food_icons ?? [];
  const { serving_size_amount: amount, serving_size_unit: unit } = raw.serving_size_info ?? {};
  const dish = {
    recipe: raw.id as number,
    name: String(raw.name ?? '').trim().replace(/\s+/g, ' '),
    description: String(raw.description ?? '').trim(),
    ingredients: String(raw.ingredients ?? '').trim().replace(/''/g, "'"),
    serving: amount ? [amount, unit].filter(Boolean).join(' ') : null,
    nutrition,
    source: nutrition ? ('published' as const) : ('none' as const),
    warning: nutrition ? checkNutrition(nutrition) : null,
    allergens: icons.filter((i) => i.behavior === ALLERGEN).map((i) => i.name),
    tags: icons.filter((i) => i.behavior !== ALLERGEN).map((i) => i.name),
    allergensKnown: icons.length > 0 || nutrition !== null,
  };
  // Named by its contents, so each menu keeps pointing at exactly what was published for it.
  const version = createHash('sha256').update(JSON.stringify(dish)).digest('hex').slice(0, 8);
  return { id: `${dish.recipe}-${version}`, ...dish };
}

export function normalizeWeek(raw: any): Week & { dishes: Dish[] } {
  const days: Record<string, WeekEntry[]> = {};
  const dishes = new Map<string, Dish>();
  for (const day of raw.days ?? []) {
    let station = '';
    const entries: WeekEntry[] = [];
    for (const item of day.menu_items ?? []) {
      if (item.food) {
        const dish = normalizeFood(item.food);
        entries.push({ station, dish: dish.id });
        dishes.set(dish.id, dish);
      } else if (item.is_station_header || item.is_section_title) {
        station = String(item.text ?? '').trim();
      }
    }
    days[day.date] = entries;
  }
  return { days, dishes: [...dishes.values()] };
}
