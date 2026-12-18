import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { compress } from 'hono/compress';
import { AVOIDABLE } from '../shared/filter.ts';
import { GOALS, type GoalId } from '../shared/goals.ts';
import { MEALS } from '../shared/types.ts';
import type { PickRequest, PickService } from './ai/recommend.ts';
import type { DayCache } from './day.ts';
import { VENUES } from './groups.ts';

interface Deps {
  days: DayCache;
  picks: PickService;
  webRoot: string;
}

export const MAX_TEXT = 300;

export function createApp({ days, picks, webRoot }: Deps) {
  const app = new Hono();
  app.use(compress());

  app.get('/healthz', (c) => c.json({ ok: true }));

  app.get('/api/day', (c) => {
    const date = c.req.query('date') ?? '';
    if (!isDate(date)) return c.json({ error: 'date must look like 2026-12-17' }, 400);
    const { json, etag } = days.entry(date);
    const headers = { etag, 'cache-control': 'no-cache', 'content-type': 'application/json' };
    // Compression turns the tag weak on the way out, so compare without the prefix.
    if (c.req.header('if-none-match')?.replace(/^W\//, '') === etag) return c.body(null, 304, headers);
    return c.body(json, 200, headers);
  });

  app.post('/api/picks', async (c) => {
    const request = readPickRequest(await c.req.json().catch(() => null));
    if (!request) return c.json({ error: 'That request is not valid.' }, 400);
    return c.json(picks.request(request));
  });

  app.use('/assets/*', async (c, next) => {
    await next();
    if (c.res.ok) c.res.headers.set('cache-control', 'public, max-age=31536000, immutable');
  });
  app.use('/*', serveStatic({ root: webRoot }));
  return app;
}

function isDate(text: unknown): text is string {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const parsed = new Date(`${text}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(text);
}

function readPickRequest(body: any): PickRequest | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { date, meal, goal = null, text = '', diet = null, avoid = [], venues = [] } = body;
  const ok =
    isDate(date) &&
    MEALS.includes(meal) &&
    (goal === null || Object.hasOwn(GOALS, goal)) &&
    typeof text === 'string' && text.length <= MAX_TEXT &&
    (goal !== null || text.trim() !== '') &&
    [null, 'vegetarian', 'vegan'].includes(diet) &&
    Array.isArray(avoid) && avoid.every((a) => AVOIDABLE.includes(a)) &&
    Array.isArray(venues) && venues.every((v) => VENUES.some((known) => known.id === v));
  return ok ? { date, meal, goal: goal as GoalId | null, text, diet, avoid, venues } : null;
}
