# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Delegated: TypeScript on Node 24, Hono, Preact and Vite, one Docker container.

## Users

The owner, a personal site reachable only over their tailnet. They are deciding where and what to eat at Yale, usually on a phone, often minutes before a meal. Desktop matters too.

## Product Purpose

Replace the official Nutrislice menu site for everyday use. That site shows one hall at a time, loads slowly, hides nutrition behind a click per dish, and often breaks the Back button. Success is answering "what's good right now, and where?" without hunting.

## Operating Context

- 14 residential colleges cook from three shared menu rotations; 8 other places run their own menus.
- Menus and nutrition come from Nutrislice's public API. Some nutrition is missing or wrong.
- Hours come from Yale Hospitality's own site, which also posts closures and changed hours by date. Nutrislice's hours don't change for breaks.
- Runs on `hightide`, reachable only over the tailnet. AI runs on the owner's own model gateway.

## Capabilities

- All halls on one page, grouped by shared menu, with each hall's differences marked.
- Nutrition on every row, with full facts on hover, focus or tap.
- AI meal picks from a goal or a typed request: the best plate from each of Yale's three lines, in the same order as the columns. A café fills in only when a line has nothing that fits.
- For bowls that Yale lists as one dish but leaves to the diner, where each part is, station by station.
- Each hall's hours for that day, why it is closed, and when it only admits its own students.
- Filters for diet, allergens and halls.

## Constraints

- Allergen information is only ever what Yale published. Missing data is never presented as safe.
- AI nutrition estimates are always labeled. The AI never supplies plate totals.
- Hours are never guessed. When Yale's wording can't be read, the site shows the wording and a link.
- Plates only use food served in the hall. Smart Meals are ordered ahead and can't be combined with eating in.
- The site says it is unofficial.
- It uses Yale's logo and the colleges' official emblems because it is private. They come out if it ever goes public.

## Accessibility

WCAG 2.2 AA: 4.5:1 text contrast in light and dark, full keyboard use, visible focus, reduced motion.
