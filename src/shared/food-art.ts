import type { DayMenu, Dish, GroupId, MealId, StationKind } from './types.ts';

export const ART_IDS = [
  'pizza', 'burger', 'sandwich', 'wrap', 'taco', 'dumpling', 'casserole', 'soup', 'noodles', 'pasta', 'curry', 'bowl', 'salad',
  'toast', 'waffle', 'pancakes', 'eggs', 'oatmeal', 'yogurt', 'cereal',
  'chicken', 'wings', 'beef', 'meatballs', 'sausage', 'bacon', 'fish', 'shrimp', 'tofu',
  'rice', 'fries', 'potato', 'sweet-potato', 'broccoli', 'cauliflower', 'carrot', 'green-beans', 'peas', 'squash', 'corn', 'mushroom',
  'eggplant', 'sprouts', 'leafy', 'tomato', 'pepper', 'beans', 'beet', 'onion', 'vegetables', 'pickles',
  'bread', 'bagel', 'croissant', 'donut', 'cupcake', 'cookie', 'brownie', 'cake', 'pie', 'parfait', 'candy', 'ice-cream', 'sorbet',
  'fruit', 'berries', 'citrus', 'banana', 'coconut', 'avocado', 'nuts',
  'cheese', 'milk', 'plant-milk', 'drink', 'hot-drink', 'sauce', 'spread', 'seasoning',
  'plate',
] as const;
export type ArtId = (typeof ART_IDS)[number];

type Rule = [ArtId, RegExp];

/** Breads that turn whatever comes before them into a sandwich. */
const ON_BREAD = /\b(on|in) (an? )?((soft|toasted|grilled|brioche|croissant) )*(baguette|croissant|roll|focaccia|ciabatta|brioche|flatbread|lavash)\b/;

/** Names that end with the form, whatever garnish comes first. */
const ENDS_AS: Rule[] = [['sandwich', ON_BREAD], ['sandwich', /\bsandwich$/], ['pasta', /\bpasta$(?<!baked pasta)/]];

/** What a dish is made into, most specific first. These beat ingredients, so chicken soup is a soup. */
const FORMS: Rule[] = [
  ['sauce', /^sauce\b|\bchili crisp( oil)?$/],
  ['seasoning', /seasoning|salt blend|(black|crushed red) pepper$|powder$|(?<!five )\bspice$|cinnamon$|\bsugar$|splenda|^furikake|garlic flakes|breadcrumb/],
  ['drink', /\b(smoothie|lemonade|lassi|nog|spritzer|juice|soda|pepsi|bubbly|gatorade|iced tea|sobolo|punch|boba)\b|\bcider$/],
  ['sorbet', /sorbet|dole whip/],
  ['ice-cream', /ice cream|soft serve|sugar cone|gelato/],
  ['toast', /\btoast\b|pain perdu|english muffin/],
  ['pizza', /pizza|flatbread|^pepperoni$/],
  ['waffle', /waffle/],
  ['pancakes', /pancake|blintz|latka|crepe/],
  ['burger', /\bburger(?! bun)/],
  ['wrap', /\bwrap\b|\bburrito\b(?!.*\b(bowl|salad)\b)|quesadilla|enchilada|flauta|falafel pita/],
  ['sandwich', /sandwich|panini|grinder|\bhero\b|po'? boy|grilled cheese|\bmelt\b|monte cristo|cubano|sabich|sloppy joe|american combo|chopped cheese(?! fries)/],
  ['taco', /\btacos?\b|tostada|nacho|tortilla (chips|strips)|\barepas?\b/],
  ['dumpling', /dumpling|potsticker|samosa|spring roll|pierogi|pakora|spanakopita|egg (pillow|pocket)|empanada|\bbao\b|wonton|gyoza/],
  ['casserole', /casserole|gratin|shep\w+'?s pie|lasagna|stuffing|strata|al forno|baked (ziti|penne|rigatoni|pasta|eggplant)/],
  ['soup', /\bsoup\b|chowder|bisque|gumbo|\bstew\b|\bchili$|minestrone|pozole|tom kha|bourguig/],
  ['shrimp', /shrimp and grits/],
  ['rice', /fried rice|risotto(?! bar)|\bgrits\b|polenta/],
  ['noodles', /noodle|\bramen\b|\bsoba\b|japchae|pad thai|yakisoba|lo mein|\budon\b/],
  ['pasta', /\bpasta\b|spaghetti|rigatoni|penne|\bziti\b|ravioli|\bmacaroni\b|maccheroni|\bmac and|gemelli|orecchiette|fettuc?cin|cavatelli|casarecce|tortellini|gnocchi|alfredo|aglio e olio/],
  ['tofu', /tofu.*scramble|scramble.*tofu/],
  ['yogurt', /yogurt(?! (parfait|raisin|sauce|dressing))/],
  ['curry', /\bcurr(y|ied)\b|tikka|(?<!garam )\bmasala$|\bsaag\b|\bchann?a\b|\bdal\b|\btagine\b|paneer|manchurian|\bmethi\b/],
  ['bowl', /\bbowls?\b|\bpoke\b|sushi/],
  ['donut', /donut|doughnut|dots on the rocks/],
  ['cupcake', /cupcake|muffin|scone/],
  ['brownie', /brownie|blondie|brookie|bete noir|(cheesecake|chocolate|magic|monkey) bars?$/],
  ['cookie', /cookie|macaro|snickerdoodle/],
  ['pie', /\bpies?\b|\bcrisp$|crumble pie|\btart(let)?\b|cheesecake/],
  ['cake', /\bcake\b|yule log|tiramisu|croquembouche|(tea|banana) bread/],
  ['parfait', /parfait|pudding|mousse|trifle|tembleque|whipped cream(?! cheese)|\bwhip$/],
  ['croissant', /croissant|danish|pastr(y|ies)|bretzel|kolache|cinnamon (roll|bun)s?$/],
  ['bagel', /bagel/],
  ['candy', /chocolate chips|sprinkles|candy|m&m|(?<!hot )chocolate$/],
  ['salad', /\bsalad\b|slaw\b|(?<!collard )\bgreens( blend)?$|lettuce|crudit|curtido/],
  ['cereal', /cereal|cheerios|mini wheats|chex|\bkix\b|\bcrunch$|\bpuffs?$|special k|granola/],
  ['oatmeal', /\boat(s|meal)\b/],
  ['avocado', /avocado$|guacamole/],
  ['spread', /^(accompaniments|toppings)\b|hummus$|(?<!bread and )butter( continental.*)?$|preserves|\bjelly\b|\bjam$|cream cheese$|\bspread$|tahini$|\bdip\b|labneh$/],
  ['sauce', /\bsauces?$|dressing|vinaigrette|mayo(nnaise)?$|mustard$|ketchup|\bsalsa\b|raita|tzatziki|chutney|gravy$|crema$|(sour|horseradish) cream$|\btoum$|syrup$|^honey$|vinegar$|\boil$|pesto$|demi gla[cz]e|relish$|aioli|chimichurri$|pico de gallo|^(?!.*(salmon|chicken|tofu)).*\bglaze$|soffrito/],
  ['plant-milk', /oatmilk|soy milk|almond milk/],
  ['milk', /\bmilk$|half and half|lactaid/],
  ['hot-drink', /\bcoffee\b|\btea\b|hot chocolate|matcha|latte/],
  ['eggs', /\beggs?\b|frittata|omelet|scrambled?\b|migas|huevos|quiche/],
  ['bread', /\bbreads?\b|cornbread|\bnaan\b|\bpita\b|^focaccia|challah|\brolls?$|biscuit|baguette|crostini|crouton|tortilla|\bbuns?\b|pretzel|cracker/],
];

/** What a dish is made of, for everything without a telling form. */
const INGREDIENTS: Rule[] = [
  ['mushroom', /mushroom steak|portobello|shiitake and jackfruit/],
  ['tofu', /tofu|seitan|tempeh|gardein|soy crumble/],
  ['shrimp', /shrimp|scallop|seafood/],
  ['fish', /salmon|\bcod\b|flounder|catfish|\btuna\b|\bfish\b|pescado/],
  ['wings', /\bwings?\b|tenders?\b|nugget|fried chicken|katsu|chicken bites/],
  ['meatballs', /meatball/],
  ['sausage', /sausage|banger|hot dog|salami|chorizo/],
  ['bacon', /bacon|prosciutto|pancetta/],
  ['beef', /beef|steak|brisket|\b(spare)?ribs?\b|strip loin|\blomo\b|\blamb\b|meatloaf|pork|\bham\b|carnitas|pernil|birria/],
  ['chicken', /chicken|turkey|\bpollo\b|\bduck\b/],
  ['rice', /\brice\b|risotto|quinoa|farro|bulg[eu]r|pilaf|barley|basmati|arroz|\borzo\b|couscous|mujadara/],
  ['potato', /home ?fries|\bhash\b/],
  ['fries', /\bfry\b(?<!stir.fry)|\bfries\b|\btots\b|wedges|kettle chips|yucca/],
  ['sweet-potato', /sweet potato|\byams?\b/],
  ['potato', /potato/],
  ['leafy', /broccoli rabe|spinach|\bkale\b|collard|bok choy|\bgai l[ao]n\b|celery|cilantro|chives?\b|scallion/],
  ['broccoli', /broccoli/],
  ['cauliflower', /cauliflower/],
  ['carrot', /carrot|parsnip/],
  ['green-beans', /green beans?|asparagus/],
  ['peas', /\bpeas?\b|edamame/],
  ['nuts', /\bseeds?\b/],
  ['squash', /squash|sqash|zucchini|pumpkin|ratatouille/],
  ['mushroom', /mushroom/],
  ['eggplant', /eggplant/],
  ['sprouts', /brussels? sprout|cabbage|kimchi/],
  ['corn', /corn\b/],
  ['vegetables', /vegetable|veggie|stir.fry/],
  ['tomato', /tomato/],
  ['pickles', /pickle|\bcapers\b|\bolives?\b|cucumber/],
  ['beans', /\bbeans?\b|lentil|chickpea|habichuela|falafel/],
  ['beet', /\bbeets?\b|turnip/],
  ['pepper', /bell pepper|peppers\b|jalape|poblano|pepperoncini/],
  ['onion', /onion|shallot|garlic$/],
  ['cheese', /cheese|cheddar|\bfeta\b|parmesan|queso|\bbrie\b|chevre|mozzarella/],
  ['berries', /berr(y|ies)|\bgrapes?\b|raisin|\bacai\b/],
  ['banana', /banana|plantain|tostones/],
  ['citrus', /\boranges?\b|lemon|\blimes?\b|clementine/],
  ['coconut', /coconut/],
  ['fruit', /apple|fruit|melon|mango|\bpear\b|peach/],
  ['nuts', /almond|walnut|pecan|seeds?\b|\bnuts?\b/],
];

const FALLBACK: Record<StationKind, ArtId> = {
  main: 'plate', side: 'plate', breakfast: 'plate', basic: 'plate', pizza: 'pizza', soup: 'soup', salad: 'salad', staple: 'bowl', boxed: 'bowl',
  fruit: 'fruit', cereal: 'cereal', dessert: 'cake', drink: 'drink', condiment: 'sauce',
};

const MEAT = new Set<ArtId>(['chicken', 'wings', 'beef', 'meatballs', 'sausage', 'bacon', 'fish', 'shrimp']);
const MEATLESS_NAME = /\b(vegan|vegetarian|meatless|impossible|beyond|plant.(based|spired)|gardein|morningstar|just.egg|not egg)\b/;
/** Stand-ins for vegan dishes named after something with egg or dairy. */
const VEGAN: Partial<Record<ArtId, ArtId>> = { eggs: 'tofu', cheese: 'tofu', milk: 'plant-milk', yogurt: 'coconut', 'ice-cream': 'sorbet' };

type Named = Pick<Dish, 'name' | 'tags'>;

/** Drops what isn't food: which hall cooked it, and dates some halls type into the name. */
const clean = (name: string) =>
  name.toLowerCase().replace(/’/g, "'").replace(/\s*\d+[.\-/]\d+([.\-/]\d+)?\.?$/, '')
    .replace(/^((ysc( elm)?( sub)?|inc ysc|fm|esm|bk|som|cat|ret|bransay|fresko|silliman|pierson|berkeley|franklin|murray)\b,?\s*)+/, '')
    .replace(/ silliman$/, '').trim();

const find = (rules: Rule[], text: string) => rules.find(([, pattern]) => pattern.test(text))?.[0];

/** The drawing a dish's own name calls for, or null when nothing in it is recognized. */
export function matchArt({ name, tags }: Named): ArtId | null {
  const full = clean(name);
  // What follows "with" is a garnish, and after a comma, usually so.
  const dish = full.split(/ (?:with|in|on|for) | w\/|\(/)[0]!;
  const lead = dish.split(',')[0]!;
  const art = find(ENDS_AS, full) ?? find(FORMS, dish) ?? find(INGREDIENTS, lead) ?? find(FORMS, full) ?? find(INGREDIENTS, full);
  if (!art) return null;
  const vegan = tags.includes('Vegan');
  if (MEAT.has(art) && (vegan || tags.includes('Vegetarian') || MEATLESS_NAME.test(full))) return 'tofu';
  if (vegan || /\b(vegan|just.egg)\b/.test(full)) return VEGAN[art] ?? art;
  return art;
}

/** Every dish gets a drawing: from its name if possible, otherwise from its station. */
export const artFor = (dish: Named, kind: StationKind): ArtId => matchArt(dish) ?? FALLBACK[kind];

export function artForMenu(menu: DayMenu): Record<string, ArtId> {
  const art: Record<string, ArtId> = {};
  for (const block of Object.values(menu.meals).flatMap((groups) => Object.values(groups).flat())) {
    for (const { dish: id } of block.items) {
      const dish = menu.dishes[id];
      if (dish && !art[id]) art[id] = artFor(dish, block.kind);
    }
  }
  return art;
}

/** Too plain to stand for a meal. */
const PLAIN = new Set<ArtId>(['plate', 'sauce', 'spread', 'seasoning', 'rice', 'bread', 'leafy', 'milk', 'plant-milk', 'cheese', 'onion', 'nuts', 'beans']);
const HEADER_KINDS: StationKind[] = ['main', 'pizza', 'soup', 'breakfast'];
const MOST_DISHES = 7;
const MOST_DESSERTS = 2;

/** The drawings in the page header: what the colleges are serving, a dish from each group in turn, then dessert. */
export function headerArt(menu: DayMenu, meal: MealId): ArtId[] {
  const groups: GroupId[] = ['a', 'b', 'c'];
  const pick = (kinds: StationKind[], most: number, taken: ArtId[]) => {
    const lines = groups.map((g) =>
      menu.meals[meal][g].filter((b) => b.section === 'menu' && kinds.includes(b.kind))
        .flatMap((b) => b.items.flatMap(({ dish }) => (menu.dishes[dish] ? [artFor(menu.dishes[dish], b.kind)] : [])))
        .filter((id) => !PLAIN.has(id)));
    const chosen: ArtId[] = [];
    while (chosen.length < most && lines.some((line) => line.length > 0)) {
      for (const line of lines) {
        let next = line.shift();
        while (next && (chosen.includes(next) || taken.includes(next))) next = line.shift();
        if (next && chosen.length < most) chosen.push(next);
      }
    }
    return chosen;
  };
  const dishes = pick(HEADER_KINDS, MOST_DISHES, []);
  return [...dishes, ...pick(['dessert'], MOST_DESSERTS, dishes)];
}
