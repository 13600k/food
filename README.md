# Yale Menus

Every Yale dining hall on one page, with nutrition on each dish and AI meal picks. Unofficial. Menus come from Nutrislice's public API.

Live on the tailnet: http://hightide:5940 (or http://100.74.163.111:5940 if the name doesn't resolve)

## Run it here

```sh
npm install
npm run build
npm run dev          # http://127.0.0.1:5940, reads DERBY_API_KEY from .env
npm run dev:web      # optional: live-reloading front end on another port
```

## Check it

```sh
npm run check        # types
npm test             # unit tests
npm run test:e2e     # browser tests at four sizes, using installed Chrome
```

To run one size on its own server, build first, then `E2E_PORT=8501 npx playwright test --project=375`.

Tests use saved menus from December 17 and 19, 2026, so they work when the halls are closed.

## Deploy

`./deploy.sh` copies the project to `hightide`, builds the image there and restarts the container. Menus and AI results live in the `yale-menus_data` volume and survive deploys.

| Setting | Default | Meaning |
|---|---|---|
| `DERBY_API_KEY` | none | Key for the model gateway. Without it, menus still work. |
| `AI_BASE_URL` | `http://derby2.tailb804be.ts.net:8420/v1` | OpenAI-compatible endpoint |
| `AI_MODEL` | `qwen-3.8` | Model name, spelled as the gateway lists it |
| `HOST`, `PORT` | `127.0.0.1`, `5940` | Where to listen |
| `DATA_DIR` | `data` | Where the SQLite file goes |

## Change the AI model

1. Edit `AI_MODEL`, `AI_BASE_URL` or `DERBY_API_KEY` in `.env`. `.env.example` explains each one.
2. Run `npm run ai:check`. It lists the models the gateway serves and sends yours a test request.
3. Run `./deploy.sh`, which copies `.env` to `hightide`.

New meal picks come from the new model right away. Nutrition estimates already made are kept.

## Good to know

- Hours come from Yale Hospitality's [hours page](https://hospitality.yale.edu/hours-locations) and [calendar](https://hospitality.yale.edu/calendar/calendar-list), read every hour. Nutrislice's own hours ignore breaks, so they are only a fallback. The rules that read Yale's notices are in `src/server/yale-hours.ts`. A notice they can't read is shown in Yale's words, with no hours claimed.
- If Yale changes its page, the log says "Yale hours" or "Yale notices" and what was missing, and the last good copy stays in use.
- Build-it-yourself steps for bowls come from Yale's recipes, matched to what the hall lists that meal, in `src/shared/bowl.ts`. The AI isn't involved.
- Smart Meals are boxed orders that Yale doesn't let you combine with eating in, so meal picks leave them out.

- Each dish's drawing is chosen from its name by `src/shared/food-art.ts`. Run `npm run art:check` now and then to list recent dishes no rule recognizes; they get a drawing for their station until you add one. `npm run art:check -- --save` also updates the dish list the tests use.
- The college emblems in `src/web/crests` and the logo in `src/web/yale-logo.tsx` belong to Yale. They're fine on a private site, but remove them before making this site or repository public.
- Hall groups are listed in `src/server/groups.ts`. Yale calls them the Gold, Blue and Purple Lines and marks each hall's logo on Nutrislice with a dot in that color, so check there if it reshuffles its rotations, and move halls to match. Hall labels on dishes come from live menus either way.
- AI estimates are rough. On 20 dishes with known values, about half were within 35% on calories.
