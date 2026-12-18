import type { Diet } from './filter.ts';
import type { Plate } from './types.ts';

export type GoalId = 'fiber' | 'protein' | 'light' | 'balanced' | 'plant' | 'lowcarb' | 'lowsodium';
type Totals = Plate['totals'];

export interface Goal {
  label: string;
  /** Points per gram (or per calorie, or per mg of sodium). */
  weights: Partial<Totals>;
  calories: [min: number, max: number];
  diet?: Diet;
}

export const GOALS: Record<GoalId, Goal> = {
  fiber: { label: 'High fiber', weights: { fiber: 1, protein: 0.05 }, calories: [400, 900] },
  protein: { label: 'High protein', weights: { protein: 1, fiber: 0.1 }, calories: [400, 1000] },
  light: { label: 'Lighter', weights: { protein: 0.15, fiber: 0.5, calories: -0.01 }, calories: [250, 500] },
  balanced: { label: 'Balanced', weights: { protein: 0.25, fiber: 0.8, fat: -0.15, sodium: -0.001 }, calories: [500, 800] },
  plant: { label: 'Plant-based', weights: { fiber: 0.8, protein: 0.6 }, calories: [400, 900], diet: 'vegan' },
  lowcarb: { label: 'Low carb', weights: { protein: 0.5, carbs: -0.3 }, calories: [300, 900] },
  lowsodium: { label: 'Low sodium', weights: { sodium: -0.01, protein: 0.3, fiber: 0.3 }, calories: [350, 850] },
};

/** The ones offered as buttons. */
export const PRESETS = ['fiber', 'protein', 'light', 'balanced', 'plant'] as const satisfies GoalId[];
