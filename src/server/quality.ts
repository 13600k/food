import type { Nutrition } from '../shared/types.ts';

/** Energy from the standard 4/4/9 factors, or null when a macro is missing. */
export function energyFromMacros(n: Pick<Nutrition, 'protein' | 'carbs' | 'fat'>): number | null {
  if (n.protein === null || n.carbs === null || n.fat === null) return null;
  return 4 * n.protein + 4 * n.carbs + 9 * n.fat;
}

/** Explains why published numbers look wrong, or returns null when they hold together. */
export function checkNutrition(n: Nutrition): string | null {
  const expected = energyFromMacros(n);
  if (n.calories === null || expected === null) return null;
  const gap = Math.abs(expected - n.calories);
  if (gap <= Math.max(60, 0.35 * Math.max(expected, n.calories))) return null;
  return `These numbers don't add up: the protein, carbs and fat listed come to about ${Math.round(expected / 10) * 10} calories.`;
}

export const isAllZero = (n: Nutrition) =>
  n.calories === 0 && !n.protein && !n.carbs && !n.fat;

export const ZERO_WARNING = 'Listed as zero, which is probably missing data.';
