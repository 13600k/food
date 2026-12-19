/**
 * Lists dishes from recent menus that no drawing matches by name, so the rules in
 * src/shared/food-art.ts can keep up as Yale's menus rotate. Yale publishes about seven weeks back.
 *
 *   npm run art:check              report only
 *   npm run art:check -- --save    also update the dish list the tests use
 */
import { writeFileSync } from 'node:fs';
import { matchArt } from '../src/shared/food-art.ts';
import { addDays, todayInNewHaven } from '../src/shared/time.ts';
import type { StationKind } from '../src/shared/types.ts';
import { SOURCES } from '../src/server/groups.ts';
import { normalizeWeek } from '../src/server/normalize.ts';
import { NutrisliceApi } from '../src/server/nutrislice.ts';
import { classifyStation } from '../src/server/stations.ts';

const WEEKS_BACK = 7;
const WEEKS_AHEAD = 1;
const PARALLEL = 6;

const api = new NutrisliceApi();
const today = todayInNewHaven(new Date());
const weeks = Array.from({ length: WEEKS_BACK + WEEKS_AHEAD + 1 }, (_, i) => addDays(today, (i - WEEKS_BACK) * 7));
const queue = SOURCES.flatMap((source) => weeks.map((week) => ({ ...source, week })));
const found = new Map<string, { name: string; tags: string[]; kinds: Map<StationKind, number> }>();
let failed = 0;

async function worker() {
  for (let job = queue.shift(); job; job = queue.shift()) {
    try {
      const reply = await api.week(job.schoolId, job.menuType, job.week, null);
      if (!reply.changed) continue;
      const { days, dishes } = normalizeWeek(reply.body);
      const byId = new Map(dishes.map((d) => [d.id, d]));
      for (const entry of Object.values(days).flat()) {
        const { name, tags } = byId.get(entry.dish)!;
        const diet = tags.filter((t) => t === 'Vegan' || t === 'Vegetarian').sort();
        const key = `${name}|${diet}`;
        const dish = found.get(key) ?? { name, tags: diet, kinds: new Map() };
        const { kind } = classifyStation(job.menuType, entry.station);
        dish.kinds.set(kind, (dish.kinds.get(kind) ?? 0) + 1);
        found.set(key, dish);
      }
    } catch (error) {
      if (++failed === 1) console.warn((error as Error).message);
    }
  }
}
await Promise.all(Array.from({ length: PARALLEL }, worker));

const dishes = [...found.values()]
  .map(({ name, tags, kinds }) => ({ name, tags, kind: [...kinds].sort((a, b) => b[1] - a[1])[0]![0] }))
  .sort((a, b) => a.name.localeCompare(b.name));
const missed = dishes.filter((d) => matchArt(d) === null);
console.log(`${dishes.length} dishes, ${missed.length} without a drawing of their own${failed ? `, ${failed} menus failed to load` : ''}`);
for (const { name, kind } of missed) console.log(`  ${name} (${kind})`);

if (process.argv.includes('--save')) {
  if (failed) throw new Error('Not saved, because some menus failed to load.');
  const rows = dishes.map((d) => JSON.stringify([d.name, d.kind, d.tags]));
  writeFileSync(new URL('../tests/fixtures/dishes.json', import.meta.url), `[\n${rows.join(',\n')}\n]\n`);
  console.log('Saved to tests/fixtures/dishes.json');
}
