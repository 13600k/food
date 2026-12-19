# Yale Menus

Every Yale dining hall on one page, with nutrition on each dish and AI meal picks. Unofficial. Menus come from Nutrislice's public API.

Live on the tailnet: http://hightide:8420 (or http://100.74.163.111:8420 if the name doesn't resolve)

## Run it here

```sh
npm install
npm run build
npm run dev          # http://127.0.0.1:8420, reads DERBY_API_KEY from .env
npm run dev:web      # optional: live-reloading front end on another port
```

## Check it

```sh
npm run check        # types
npm test             # unit tests
npm run test:e2e     # browser tests at four sizes, using installed Chrome
```

Tests use saved menus from December 17 and 19, 2026, so they work when the halls are closed.

## Deploy

`./deploy.sh` copies the project to `hightide`, builds the image there and restarts the container. Menus and AI results live in the `yale-menus_data` volume and survive deploys.

| Setting | Default | Meaning |
|---|---|---|
| `DERBY_API_KEY` | none | Key for the model gateway. Without it, menus still work. |
| `AI_BASE_URL` | `http://100.108.180.68:8787/v1` | OpenAI-compatible endpoint |
| `AI_MODEL` | `Qwen 3.8` | Model name |
| `HOST`, `PORT` | `127.0.0.1`, `8420` | Where to listen |
| `DATA_DIR` | `data` | Where the SQLite file goes |

## Good to know

- Each dish's drawing is chosen from its name by `src/shared/food-art.ts`. Run `npm run art:check` now and then to list recent dishes no rule recognizes; they get a drawing for their station until you add one. `npm run art:check -- --save` also updates the dish list the tests use.
- The college emblems in `src/web/crests` and the logo in `src/web/yale-logo.tsx` belong to Yale. They're fine on a private site, but remove them before making this site or repository public.
- Hall groups are listed in `src/server/groups.ts`. Yale calls them the Gold, Blue and Purple Lines and marks each hall's logo on Nutrislice with a dot in that color, so check there if it reshuffles its rotations, and move halls to match. Hall labels on dishes come from live menus either way.
- AI estimates are rough. On 20 dishes with known values, about half were within 35% on calories.
