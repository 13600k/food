import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { addDays, todayInNewHaven } from '../shared/time.ts';
import { AiClient } from './ai/client.ts';
import { aiSettings } from './ai/config.ts';
import { Estimator } from './ai/estimate.ts';
import { PickService } from './ai/recommend.ts';
import { createApp } from './app.ts';
import { DayCache } from './day.ts';
import { NutrisliceApi } from './nutrislice.ts';
import { Refresher } from './refresh.ts';
import { Store } from './store.ts';
import { YaleSite } from './yale-site.ts';

const env = process.env;
const dataDir = env.DATA_DIR ?? 'data';
mkdirSync(dataDir, { recursive: true });

const store = new Store(join(dataDir, 'menus.sqlite'));
const settings = aiSettings(env);
const ai = new AiClient(settings);
if (settings.key) console.log(`AI: ${settings.model} at ${settings.baseUrl}`);
else console.warn('DERBY_API_KEY is not set: AI picks and estimates will be unavailable.');

const days = new DayCache(store);
const picks = new PickService({ store, ai, day: (date) => days.get(date) });
const estimator = new Estimator({ store, ai });

let preparing = false;
async function prepareAi() {
  if (preparing || !settings.key) return;
  preparing = true;
  try {
    const today = todayInNewHaven(new Date());
    const near = await estimator.run(today, addDays(today, 1));
    await picks.precompute();
    const later = await estimator.run(addDays(today, 2), addDays(today, 20));
    console.log(`estimates: ${near.saved + later.saved} added, ${near.rejected + later.rejected} rejected`);
  } catch (error) {
    console.error('preparing AI results failed', error);
  } finally {
    preparing = false;
  }
}

const refresher = new Refresher({ store, api: new NutrisliceApi({ base: env.NUTRISLICE_URL }), yale: new YaleSite(), onRefreshed: () => void prepareAi() });
const app = createApp({ days, picks, webRoot: env.WEB_ROOT ?? 'dist' });

const server = serve({ fetch: app.fetch, hostname: env.HOST ?? '127.0.0.1', port: Number(env.PORT ?? 5940) }, ({ address, port }) => {
  console.log(`listening on http://${address}:${port}`);
  refresher.start();
});
// After a reboot the Tailscale address may not exist yet. Exiting lets Docker try again.
server.on('error', (error) => {
  console.error(`cannot listen: ${error.message}`);
  process.exit(1);
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    refresher.stop();
    server.close();
    store.close();
    process.exit(0);
  });
}
