import { MEALS, type MealId, type StationKind } from '../shared/types.ts';

export interface Station {
  label: string;
  kind: StationKind;
  section: 'menu' | 'always';
  meals: MealId[];
}

const MENU_TYPE_MEALS: Record<number, MealId[]> = {
  28156: ['breakfast'],
  28157: ['lunch'],
  28187: ['dinner'],
  43765: ['lunch', 'dinner'],
  44532: ['lunch'],
};

/** Station names that mean something specific, checked in order before the general rules. */
const KNOWN: [RegExp, Partial<Station>][] = [
  [/^BREAKFAST TOAST BAR$/, { label: 'Toast bar', kind: 'breakfast' }],
  [/^TOAST BAR ACCOMPANIMENTS$/, { label: 'Spreads and toppings', kind: 'condiment' }],
  [/^BREAKFAST YOGURT BAR$/, { label: 'Yogurt bar', kind: 'breakfast' }],
  [/^OATMEAL BAR$/, { label: 'Oatmeal bar', kind: 'breakfast' }],
  [/^BREAKFAST EXPRESS$/, { label: 'Grab and go', kind: 'breakfast' }],
  [/^BREAKFAST PASTRY$/, { label: 'Pastries', kind: 'breakfast' }],
  [/^BREAKFAST: FEATURES$/, { label: 'Breakfast specials', kind: 'main' }],
  [/^BREAKFAST$/, { label: 'Breakfast', kind: 'main' }],
  [/^BRUNCH$/, { label: 'Brunch', kind: 'main' }],
  [/^DAILY PIZZA$/, { label: 'Pizza', kind: 'pizza' }],
  [/^DAILY SOUP & SALAD$/, { label: 'Soup and salad of the day', kind: 'soup' }],
  [/SOUP/, { label: 'Soup', kind: 'soup' }],
  [/DRESSINGS$/, { label: 'Dressings', kind: 'condiment', section: 'always' }],
  [/^SALAD BAR (ACCOMPANIMENTS|TOPPINGS)$/, { label: 'Salad toppings', kind: 'salad', section: 'always' }],
  [/^SALAD BAR$/, { label: 'Salad bar', kind: 'salad', section: 'always' }],
  [/^BOWLS$/, { label: 'Build-your-own bowls', kind: 'staple', section: 'always' }],
  [/^SMART MEALS$/, { label: 'Smart Meals', kind: 'staple', section: 'always' }],
  [/^GLUTEN FRIENDLY$/, { label: 'Gluten-friendly basics', kind: 'basic', section: 'always' }],
  [/FRUIT$/, { label: 'Fresh fruit', kind: 'fruit', section: 'always' }],
  [/^CEREAL$/, { label: 'Cereal', kind: 'cereal', section: 'always' }],
  [/^ICE CREAM$/, { label: 'Ice cream', kind: 'dessert', section: 'always' }],
  [/^CONDIMENTS$/, { label: 'Condiments', kind: 'condiment', section: 'always' }],
  [/^COLD BEVERAGES$/, { label: 'Cold drinks', kind: 'drink', section: 'always' }],
  [/^HOT BEVERAGE EXPRESS$/, { label: 'Coffee and tea to go', kind: 'drink', section: 'always' }],
  [/^HOT BEVERAGE ACCOMPANIMENTS$/, { label: 'Milk and sweeteners', kind: 'condiment', section: 'always' }],
  [/^HOT BEVERAGES$/, { label: 'Hot drinks', kind: 'drink', section: 'always' }],
  [/^ELM TEAS$/, { label: 'Teas', kind: 'drink' }],
  [/DESSERTS?$|SWEET TREATS|DOUGHNUTS|PASTR(Y|IES)$/, { kind: 'dessert' }],
  [/ACCOMPANIMENTS$|ADDITIONAL OFFERINGS$/, { label: 'Sides and extras', kind: 'side' }],
  [/^(GGG |GREENS & GRAINS )?(LUNCH|DINNER)(: FEATURES)?$|^ENTREES$/, { label: 'Mains', kind: 'main' }],
];

const SMALL_WORDS = new Set(['e', 'and', 'of', 'the', 'to']);

function titleCase(text: string): string {
  return text
    .toLowerCase()
    .replace(/ & /g, ' and ')
    .split(' ')
    .map((word, i) => (i > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}

function mealsFor(menuTypeId: number, text: string): MealId[] {
  if (/^BREAKFAST/.test(text)) return ['breakfast'];
  if (/^(BRUNCH|LUNCH|GGG LUNCH|GREENS & GRAINS LUNCH)/.test(text)) return ['lunch'];
  if (/^DINNER/.test(text)) return ['dinner'];
  // A stray pizza station sometimes appears in the all-day menu; pizza is never out at breakfast.
  if (/^DAILY PIZZA|^ELM LUNCH/.test(text)) return MENU_TYPE_MEALS[menuTypeId] ?? ['lunch', 'dinner'];
  return MENU_TYPE_MEALS[menuTypeId] ?? [...MEALS];
}

export function classifyStation(menuTypeId: number, rawText: string): Station {
  const text = rawText.trim().replace(/\s+/g, ' ').toUpperCase();
  const known = KNOWN.find(([pattern]) => pattern.test(text))?.[1];
  return {
    label: known?.label ?? titleCase(text.replace(/^(ELM|(BREAKFAST|LUNCH|DINNER|BRUNCH):) /, '') || 'Menu'),
    kind: known?.kind ?? 'main',
    section: known?.section ?? 'menu',
    meals: mealsFor(menuTypeId, text),
  };
}
