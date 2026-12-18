import { beforeAll, describe, expect, test } from 'vitest';
import { createApp } from '../../src/server/app.ts';
import { AiClient } from '../../src/server/ai/client.ts';
import { PickService } from '../../src/server/ai/recommend.ts';
import { DayCache } from '../../src/server/day.ts';
import { NutrisliceApi } from '../../src/server/nutrislice.ts';
import { Refresher } from '../../src/server/refresh.ts';
import { Store } from '../../src/server/store.ts';
import { fakeAi } from '../support/fake-ai.ts';
import { fakeNutrislice } from '../support/fake-nutrislice.ts';

const now = () => new Date('2026-12-17T17:00:00Z');
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  const store = new Store(':memory:');
  await new Refresher({ store, api: new NutrisliceApi({ fetch: fakeNutrislice().fetch }), now }).refreshWeek('2026-12-17');
  const days = new DayCache(store, now);
  const ai = new AiClient({ baseUrl: 'http://ai/v1', key: 'secret-key', model: 'm', fetch: fakeAi(() => { throw new Error('down'); }).fetch });
  app = createApp({ days, picks: new PickService({ store, ai, day: (d) => days.get(d), now }), webRoot: 'dist' });
});

const post = (body: unknown) =>
  app.request('/api/picks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('web API', () => {
  test('serves a day', async () => {
    const response = await app.request('/api/day?date=2026-12-17');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ date: '2026-12-17', stale: false });
  });
  test('an unchanged day is not sent twice', async () => {
    const etag = (await app.request('/api/day?date=2026-12-17')).headers.get('etag')!;
    expect((await app.request('/api/day?date=2026-12-17', { headers: { 'if-none-match': etag } })).status).toBe(304);
  });
  test.each(['', '2026-13-40', 'today', "2026-12-17'--"])('rejects the date "%s"', async (date) => {
    expect((await app.request(`/api/day?date=${encodeURIComponent(date)}`)).status).toBe(400);
  });
  test('returns picks for a goal', async () => {
    const response = await post({ date: '2026-12-17', meal: 'lunch', goal: 'fiber' });
    expect(response.status).toBe(200);
    expect((await response.json()).quick).toHaveLength(3);
  });
  test.each([
    ['unknown goal', { date: '2026-12-17', meal: 'lunch', goal: 'speed' }],
    ['unknown meal', { date: '2026-12-17', meal: 'tea', goal: 'fiber' }],
    ['neither goal nor text', { date: '2026-12-17', meal: 'lunch' }],
    ['very long text', { date: '2026-12-17', meal: 'lunch', text: 'x'.repeat(301) }],
    ['unknown allergen', { date: '2026-12-17', meal: 'lunch', goal: 'fiber', avoid: ['Air'] }],
    ['not an object', [1]],
  ])('rejects %s', async (_name, body) => expect((await post(body)).status).toBe(400));
  test('reports health', async () => expect((await app.request('/healthz')).status).toBe(200));
  test('the AI key never reaches the browser', async () => {
    const texts = await Promise.all([app.request('/api/day?date=2026-12-17'), post({ date: '2026-12-17', meal: 'lunch', goal: 'fiber' }), app.request('/healthz')].map(async (r) => (await r).text()));
    expect(texts.join()).not.toContain('secret-key');
  });
});
