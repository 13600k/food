import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ART_IDS, artFor, artForMenu, headerArt, matchArt, type ArtId } from '../../src/shared/food-art.ts';
import type { Block, DayMenu, Dish, StationKind } from '../../src/shared/types.ts';

const art = (name: string, tags: string[] = [], kind: StationKind = 'main') => artFor({ name, tags }, kind);

describe('real dish names get the right drawing', () => {
  test.each<[string, ArtId]>([
    // The dish's form beats its ingredients.
    ['Classic Salmon Poke Bowl', 'bowl'],
    ['Creamy Red Bliss Potato Salad with a Chipotle Cilantro Dressing', 'salad'],
    ['Crispy Chicken Caesar Salad Wrap', 'wrap'],
    ['Bacon, Egg, and Cheese Breakfast Sandwich', 'sandwich'],
    ['Shaved Roast Beef, Caramelized Onions, Swiss Cheese, and Horseradish Mayo on a Croissant Roll', 'sandwich'],
    ['Shallot and Dill Egg Salad on a Croissant', 'sandwich'],
    ['Calabrian Sausage and Broccoli Focaccia Pizza', 'pizza'],
    ['Bacon Jam Pub Burger', 'burger'],
    ['Cinnamon Apple French Toast Casserole', 'toast'],
    ['YSC Chicken and Waffles', 'waffle'],
    ["Dino-Style Shephard's Pie", 'casserole'],
    ['Chicken Noodle Soup', 'soup'],
    ['Shrimp Singapore Fried Noodles', 'noodles'],
    ['Shrimp and Sweet Corn Coconut Curry with Jasmine Rice', 'curry'],
    ['ESM Chicken Fried Rice 12.9.26', 'rice'],
    ['Chicken Empanadas with Aguacate', 'dumpling'],
    // What comes after "with" is a garnish.
    ['Steamed Carrots with Peas', 'carrot'],
    ['Rigatoni with Pomodoro Sauce', 'pasta'],
    ['Grilled Chicken with Ginger Scallion Sauce', 'chicken'],
    ['Cheese Blintz with Raspberry Sauce', 'pancakes'],
    ['Garlic and Chili Spiced Shrimp with Green Beans', 'shrimp'],
    ['Chicken Braised in Tomato and Red Chili', 'chicken'],
    ['Biscuits for Stew', 'bread'],
    ['Sweet Potato with Labneh', 'sweet-potato'],
    // Words that mislead.
    ['Garam Masala Roasted Carrots', 'carrot'],
    ['Chana Masala', 'curry'],
    ['Spicy Chili Crisp Oil', 'sauce'],
    ['Berkeley Chili Crisp Chicken', 'chicken'],
    ['Chicken Chili Silliman', 'soup'],
    ['Chili Garlic Green Beans', 'green-beans'],
    ['Katsu Sauce', 'sauce'],
    ['YSC Sub Sauce Ginger Soy Dumpling', 'sauce'],
    ['Baked Eggplant Parmesan', 'casserole'],
    ['Roasted Eggplant with Salsa Verde', 'eggplant'],
    ['Broccoli Rabe with Garlic and Crushed Red Pepper', 'leafy'],
    ['Corn Tortilla', 'bread'],
    ['Cornbread', 'bread'],
    ['Cheesy Garlic Bread', 'bread'],
    ['Grape Tomatoes', 'tomato'],
    ['Green Grapes', 'berries'],
    ['Yale Breaded Chicken Tenders', 'wings'],
    ['Turkey Sausage Patty', 'sausage'],
    ['Walnut Streusel Coffee Cake', 'cake'],
    ['Pumpkin Tea Bread', 'cake'],
    ['Chocolate Chip Cookie Dough Ice Cream', 'ice-cream'],
    ['Hot Chocolate Mini Cupcakes', 'cupcake'],
    ['Cranberry Apple Oatmeal Cookie', 'cookie'],
    ['Steel Cut Oatmeal', 'oatmeal'],
    ['Wheat English Muffin', 'toast'],
    ['Shrimp and Grits', 'shrimp'],
    ['Beef Chopped Cheese', 'sandwich'],
    ['Loaded Chopped Cheese Fries', 'fries'],
    ['Cheddar Jalapeno Grits', 'rice'],
    ['Everything Bagel Seasoning', 'seasoning'],
    ['Smoked Salmon Cream Cheese', 'spread'],
    ['Ground Black Pepper', 'seasoning'],
    ['Red Bell Pepper', 'pepper'],
    ['Orange Juice', 'drink'],
    ['Strawberry Matcha Lemonade', 'drink'],
    ['Black Tea', 'hot-drink'],
    ['Milk Chocolate', 'candy'],
    ['FM Cider-Braised Collards', 'leafy'],
    ['Herb and Honey Roasted Salmon', 'fish'],
    ['Pierson Lemon Herb Salmon 11-18-26', 'fish'],
    ['Silliman, Mushroom & Spinach Frittata', 'eggs'],
    ['Sausage, peppers, and Onions', 'sausage'],
    ['Turkey Cheddar with Cranberry Mayo Sandwich', 'sandwich'],
    ['Creamy Parmesan & Pomodoro with Rigatoni Pasta', 'pasta'],
    ['Fm Cheesy Baked Pasta', 'casserole'],
    ['Hot Chocolate', 'hot-drink'],
    ['Chicken Five Spice', 'chicken'],
    ['ESM Salmon Cranberry glaze 12.1.26', 'fish'],
    ['Pepita Pumpkin Seeds', 'nuts'],
    ['Raspberry Kolaches', 'croissant'],
    ['Elm Classic Bowl Acai', 'bowl'],
  ])('%s: %s', (name, expected) => expect(art(name)).toBe(expected));
});

describe('drawings never contradict a diet label', () => {
  test.each<[string, string[], ArtId]>([
    ["\"Impossible' Chicken Parm", ['Vegetarian'], 'tofu'],
    ['Silliman, Vegan Teriyaki Chicken', [], 'tofu'],
    ['Meatless Lemon Caper Chicken', ['Vegan'], 'tofu'],
    ["'Beyond' Sausage with Fennel and Red Pepper", ['Vegan'], 'tofu'],
    ["'Just Egg' Soy Chorizo Vegetable Frittata", ['Vegan'], 'tofu'],
    ['Curried Tofu Scramble with Spinach and Mushrooms', ['Vegan'], 'tofu'],
    ['ESM Meaty Mushroom Steak', ['Vegan'], 'mushroom'],
    ['Cage-Free Scrambled Eggs', ['Vegetarian'], 'eggs'],
    ['Soy Milk', ['Vegan'], 'plant-milk'],
    ['Coconut Yogurt', ['Vegan'], 'coconut'],
    ['Mango Sorbet', ['Vegan'], 'sorbet'],
  ])('%s', (name, tags, expected) => expect(art(name, tags)).toBe(expected));
});

test.each<[StationKind, ArtId]>([['main', 'plate'], ['soup', 'soup'], ['dessert', 'cake'], ['condiment', 'sauce']])(
  'an unknown dish at a %s station still gets a drawing', (kind, expected) => expect(art("Chef's Selection of the Day", [], kind)).toBe(expected));

describe('every dish Yale served in November and December 2026', () => {
  const served: [name: string, kind: StationKind, tags: string[]][] =
    JSON.parse(readFileSync(new URL('../fixtures/dishes.json', import.meta.url), 'utf8'));

  test('nearly all match by name, not by station', () => {
    expect(served.length).toBeGreaterThan(1000);
    const missed = served.filter(([name, , tags]) => matchArt({ name, tags }) === null);
    expect(missed.length / served.length, missed.map(([name]) => name).join(', ')).toBeLessThan(0.03);
  });

  test('no vegetarian dish is drawn as meat or fish, and no vegan dish as egg or dairy', () => {
    const meat: ArtId[] = ['chicken', 'wings', 'beef', 'meatballs', 'sausage', 'bacon', 'fish', 'shrimp'];
    const wrong = served.filter(([name, kind, tags]) => {
      const id = artFor({ name, tags }, kind);
      const vegan = tags.includes('Vegan');
      return ((vegan || tags.includes('Vegetarian')) && meat.includes(id)) || (vegan && ['eggs', 'cheese', 'milk', 'yogurt', 'ice-cream'].includes(id));
    });
    expect(wrong).toEqual([]);
  });

  test('every drawing is used by something Yale serves', () => {
    const used = new Set(served.map(([name, kind, tags]) => artFor({ name, tags }, kind)));
    expect(ART_IDS.filter((id) => !used.has(id))).toEqual([]);
  });
});

describe('a whole menu', () => {
  const names = ['Roast Chicken', 'Beef Chili', 'Jasmine Rice', 'Mozzarella Pizza', 'Apple Crisp', 'Grilled Salmon', 'Chicken Tikka Masala', 'Katsu Sauce', 'Roast Turkey'];
  const dishes = Object.fromEntries(names.map((name, i) => [String(i), { id: String(i), name, tags: [] as string[] } as Dish]));
  const block = (kind: StationKind, ids: number[]): Block => ({ label: kind, kind, section: 'menu', venues: ['x'], items: ids.map((i) => ({ dish: String(i), venues: ['x'] })) });
  const empty = { a: [], b: [], c: [], more: [] };
  const menu = {
    dishes,
    meals: { breakfast: empty, lunch: empty, dinner: { a: [block('main', [0, 2, 1]), block('dessert', [4])], b: [block('main', [8, 5, 7]), block('pizza', [3])], c: [block('main', [6])], more: [] } },
  } as unknown as DayMenu;

  test('each dish gets a drawing', () => expect(artForMenu(menu)).toMatchObject({ 0: 'chicken', 3: 'pizza', 7: 'sauce' }));
  test('the header takes a dish from each group in turn, skips plain sides, never repeats, and ends with dessert', () => {
    expect(headerArt(menu, 'dinner')).toEqual(['chicken', 'fish', 'curry', 'soup', 'pizza', 'pie']);
  });
  test('a meal nobody serves has an empty header', () => expect(headerArt(menu, 'lunch')).toEqual([]));
});
