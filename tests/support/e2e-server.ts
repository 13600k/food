import { serve } from '@hono/node-server';
import { AiClient } from '../../src/server/ai/client.ts';
import { Estimator } from '../../src/server/ai/estimate.ts';
import { PickService } from '../../src/server/ai/recommend.ts';
import { createApp } from '../../src/server/app.ts';
import { DayCache } from '../../src/server/day.ts';
import { NutrisliceApi } from '../../src/server/nutrislice.ts';
import { Refresher } from '../../src/server/refresh.ts';
import { Store } from '../../src/server/store.ts';
import { YaleSite } from '../../src/server/yale-site.ts';
import { fakeAi } from './fake-ai.ts';
import { fakeNutrislice } from './fake-nutrislice.ts';
import { fakeYale } from './fake-yale.ts';

/** The real app on saved menus from Thursday, December 17, 2026, with a scripted AI. */
const now = () => new Date('2026-12-17T22:30:00Z');
const store = new Store(':memory:');
const refresher = new Refresher({ store, api: new NutrisliceApi({ fetch: fakeNutrislice().fetch }), yale: new YaleSite({ fetch: fakeYale().fetch }), now });
await refresher.refreshWeek('2026-12-17');
await refresher.refreshYale();

const ai = fakeAi(async (prompt) => {
  const ids = [...prompt.matchAll(/^#(\d+)/gm)].map((m) => Number(m[1]));
  if (ids.length > 0) {
    return JSON.stringify({ dishes: ids.map((id) => ({ id, calories: 400, protein: 20, carbs: 40, fat: 18, satFat: 4, fiber: 6, sugar: 5, sodium: 600 })) });
  }
  if (prompt.includes('make the ai fail')) throw new Error('scripted failure');
  await new Promise((r) => setTimeout(r, 1_500));
  const rows = [...prompt.matchAll(/^(\d+)\|.*\|([^|\n]+)$/gm)].filter((m) => m[2]!.includes('MC')).map((m) => Number(m[1]));
  return JSON.stringify({ plates: [{ dishes: rows.slice(0, 3), why: 'A warm bowl with something green beside it.' }] });
});
const client = new AiClient({ baseUrl: 'http://ai/v1', key: 'test', model: 'test', fetch: ai.fetch });
// Leave some dishes without estimates, so every number state appears.
await new Estimator({ store, ai: client, now }).run('2026-12-17', '2026-12-17');

const days = new DayCache(store, now);
const app = createApp({ days, picks: new PickService({ store, ai: client, day: (d) => days.get(d), now }), webRoot: 'dist' });
serve({ fetch: app.fetch, hostname: '127.0.0.1', port: Number(process.env.E2E_PORT ?? 8499) });
