export const MEALS = ['breakfast', 'lunch', 'dinner'] as const;
export type MealId = (typeof MEALS)[number];

export const mealRecord = <T>(value: (meal: MealId) => T) =>
  Object.fromEntries(MEALS.map((meal) => [meal, value(meal)])) as Record<MealId, T>;

export type GroupId = 'a' | 'b' | 'c' | 'more';

export interface Nutrition {
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  satFat: number | null;
  transFat: number | null;
  cholesterol: number | null;
  sodium: number | null;
  fiber: number | null;
  sugar: number | null;
  addedSugar: number | null;
  potassium: number | null;
  calcium: number | null;
  iron: number | null;
  vitaminC: number | null;
  vitaminD: number | null;
}

/** Where a dish's numbers come from. 'none' means nothing was published and no estimate exists yet. */
export type NutritionSource = 'published' | 'estimate' | 'none';

/** A dish as one hall serves it. Halls set their own portion sizes, so one recipe can have several of these. */
export interface Dish {
  id: string;
  /** Nutrislice's number for the recipe, the same at every hall. */
  recipe: number;
  name: string;
  description: string;
  ingredients: string;
  serving: string | null;
  nutrition: Nutrition | null;
  source: NutritionSource;
  /** Set when the published numbers contradict themselves. */
  warning: string | null;
  allergens: string[];
  tags: string[];
  /** False when Yale published neither allergens nor nutrition, so an empty allergen list means nothing. */
  allergensKnown: boolean;
}

export type StationKind =
  | 'main'
  | 'pizza'
  | 'soup'
  | 'side'
  | 'breakfast'
  | 'salad'
  | 'staple'
  /** Ordered ahead and picked up, never part of a plate. */
  | 'boxed'
  | 'basic'
  | 'fruit'
  | 'cereal'
  | 'dessert'
  | 'drink'
  | 'condiment';

/** A stretch of the day in New Haven, such as ['17:00', '19:30']. */
export type Span = [start: string, end: string];

/** A time when a college only admits its own students. */
export interface OwnStudents {
  span: Span;
  /** Set when Yale says "every other week" without saying which. */
  someWeeks: boolean;
}

/** Something Yale posted about a hall for one day, in its own words. */
export interface HallNote {
  text: string;
  url: string;
  /** Set when the note changes the hours in a way the site couldn't read, so none are shown. */
  changesHours: boolean;
}

export interface Venue {
  id: string;
  name: string;
  short: string;
  code: string;
  group: GroupId;
  address: string;
  hours: Record<MealId, Span | null>;
  serves: MealId[];
  /** Why it is closed all day, ready to show, or null. */
  closed: string | null;
  /** Meals Yale lists hours for, though no menu is posted. */
  noMenu: MealId[];
  note: HallNote | null;
  ownStudents: OwnStudents[];
}

export interface BlockItem {
  dish: string;
  venues: string[];
  /** Set when other halls in this block serve the same recipe in a clearly different size. */
  portionVaries?: boolean;
}

export interface Block {
  label: string;
  kind: StationKind;
  /** 'always' blocks barely change from day to day and start collapsed. */
  section: 'menu' | 'always';
  venues: string[];
  items: BlockItem[];
}

export interface DayMenu {
  date: string;
  /** Oldest fetch time among the menus shown, or null when nothing is stored. */
  updatedAt: string | null;
  stale: boolean;
  venues: Venue[];
  dishes: Record<string, Dish>;
  meals: Record<MealId, Record<GroupId, Block[]>>;
  /** Closest dates that do have menus, for empty days. */
  nearest: { before: string | null; after: string | null };
  range: { first: string; last: string };
}

export interface Plate {
  dishes: string[];
  venues: string[];
  reason: string;
  totals: { calories: number; protein: number; carbs: number; fat: number; fiber: number; sodium: number };
  estimated: boolean;
}

export interface PicksResponse {
  status: 'ready' | 'pending' | 'unavailable';
  goalLabel: string;
  /** What the request was understood to rule out, so people can check it. */
  applied: string[];
  quick: Plate[];
  ai: Plate[];
}
