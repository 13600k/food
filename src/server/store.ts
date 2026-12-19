import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import type { Dish, Nutrition } from '../shared/types.ts';
import type { Week } from './normalize.ts';
import type { Notice, StandardHours } from './yale-site.ts';

export interface StoredWeek extends Week {
  etag: string | null;
  fetchedAt: string;
}

/** Hours as Yale Hospitality posts them on its own site. */
export interface YaleHours {
  standard: StandardHours;
  notices: Notice[];
}

export type HoursByMenu = Record<string, Record<string, ([start: string, end: string] | null)[]>>;

/** Changes whenever the recipe does, so estimates are redone only then. */
export const recipeHash = (dish: Dish) =>
  createHash('sha256').update(`${dish.name}\n${dish.ingredients}`).digest('hex').slice(0, 16);

export class Store {
  #db: DatabaseSync;
  /** Goes up on every change to menus or estimates, so derived data knows when to rebuild. */
  version = 0;

  constructor(path: string) {
    this.#db = new DatabaseSync(path);
    this.#db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS weeks (
        school TEXT, menu_type INTEGER, start TEXT, etag TEXT, json TEXT, fetched_at TEXT,
        PRIMARY KEY (school, menu_type, start));
      CREATE TABLE IF NOT EXISTS dishes (id TEXT PRIMARY KEY, json TEXT);
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, json TEXT);
      CREATE TABLE IF NOT EXISTS estimates (
        recipe INTEGER PRIMARY KEY, hash TEXT, json TEXT, attempts INTEGER, updated_at TEXT);
      CREATE TABLE IF NOT EXISTS picks (key TEXT PRIMARY KEY, json TEXT, created_at TEXT);
    `);
  }

  week(school: string, menuType: number, start: string): StoredWeek | null {
    const row = this.#db
      .prepare('SELECT etag, json, fetched_at FROM weeks WHERE school = ? AND menu_type = ? AND start = ?')
      .get(school, menuType, start);
    if (!row) return null;
    return { days: JSON.parse(String(row.json)), etag: row.etag as string | null, fetchedAt: String(row.fetched_at) };
  }

  saveWeek(school: string, menuType: number, start: string, week: StoredWeek, dishes: Dish[]) {
    this.#transaction(() => {
      this.#db
        .prepare('INSERT OR REPLACE INTO weeks VALUES (?, ?, ?, ?, ?, ?)')
        .run(school, menuType, start, week.etag, JSON.stringify(week.days), week.fetchedAt);
      const insert = this.#db.prepare('INSERT OR REPLACE INTO dishes VALUES (?, ?)');
      for (const dish of dishes) insert.run(dish.id, JSON.stringify(dish));
    });
    this.version++;
  }

  touchWeek(school: string, menuType: number, start: string, fetchedAt: string) {
    this.#db
      .prepare('UPDATE weeks SET fetched_at = ? WHERE school = ? AND menu_type = ? AND start = ?')
      .run(fetchedAt, school, menuType, start);
    this.version++;
  }

  dishes(ids: Iterable<string>): Dish[] {
    const find = this.#db.prepare('SELECT json FROM dishes WHERE id = ?');
    return [...ids].flatMap((id) => {
      const row = find.get(id);
      return row ? [JSON.parse(String(row.json)) as Dish] : [];
    });
  }

  /** One version of every dish with trustworthy numbers, preferring a real portion over the 100 g default (3.53 oz). */
  publishedDishes(): Dish[] {
    const recipes = new Map<number, Dish>();
    for (const row of this.#db.prepare('SELECT json FROM dishes').all()) {
      const dish = JSON.parse(String(row.json)) as Dish;
      if (dish.source !== 'published' || dish.warning) continue;
      const known = recipes.get(dish.recipe);
      if (!known || known.serving === '3.53 oz') recipes.set(dish.recipe, dish);
    }
    return [...recipes.values()];
  }

  /** Every stored dish that appears on a menu dated within the range. */
  dishIdsBetween(first: string, last: string): Set<string> {
    const ids = new Set<string>();
    const rows = this.#db.prepare('SELECT json FROM weeks WHERE start >= date(?, ?) AND start <= ?').all(first, '-6 days', last);
    for (const row of rows) {
      for (const [date, entries] of Object.entries(JSON.parse(String(row.json)) as Week['days'])) {
        if (date >= first && date <= last) for (const e of entries) ids.add(e.dish);
      }
    }
    return ids;
  }

  /** Dates with at least one hall's real menu, in order. */
  datesWithMenus(minItems: number): string[] {
    const dates = new Set<string>();
    for (const row of this.#db.prepare('SELECT json FROM weeks').all()) {
      for (const [date, entries] of Object.entries(JSON.parse(String(row.json)) as Week['days'])) {
        if (entries.length >= minItems) dates.add(date);
      }
    }
    return [...dates].sort();
  }

  hours(): HoursByMenu {
    const row = this.#db.prepare("SELECT json FROM meta WHERE key = 'hours'").get();
    return row ? JSON.parse(String(row.json)) : {};
  }

  saveHours(hours: HoursByMenu, addresses: Record<string, string>) {
    const insert = this.#db.prepare('INSERT OR REPLACE INTO meta VALUES (?, ?)');
    insert.run('hours', JSON.stringify(hours));
    insert.run('addresses', JSON.stringify(addresses));
    this.version++;
  }

  addresses(): Record<string, string> {
    const row = this.#db.prepare("SELECT json FROM meta WHERE key = 'addresses'").get();
    return row ? JSON.parse(String(row.json)) : {};
  }

  yale(): YaleHours | null {
    const row = this.#db.prepare("SELECT json FROM meta WHERE key = 'yale'").get();
    return row ? JSON.parse(String(row.json)) : null;
  }

  saveYale(standard: StandardHours, notices: Notice[]) {
    this.#db.prepare('INSERT OR REPLACE INTO meta VALUES (?, ?)').run('yale', JSON.stringify({ standard, notices } satisfies YaleHours));
    this.version++;
  }

  estimate(dish: Dish): { nutrition: Nutrition | null; attempts: number } | null {
    const row = this.#db.prepare('SELECT json, attempts FROM estimates WHERE recipe = ? AND hash = ?').get(dish.recipe, recipeHash(dish));
    if (!row) return null;
    return { nutrition: row.json ? JSON.parse(String(row.json)) : null, attempts: Number(row.attempts) };
  }

  saveEstimate(dish: Dish, nutrition: Nutrition | null, attempts: number, at: string) {
    this.#db
      .prepare('INSERT OR REPLACE INTO estimates VALUES (?, ?, ?, ?, ?)')
      .run(dish.recipe, recipeHash(dish), nutrition && JSON.stringify(nutrition), attempts, at);
    this.version++;
  }

  picks<T>(key: string): T | null {
    const row = this.#db.prepare('SELECT json FROM picks WHERE key = ?').get(key);
    return row ? JSON.parse(String(row.json)) : null;
  }

  savePicks(key: string, value: unknown, at: string) {
    this.#db.prepare('INSERT OR REPLACE INTO picks VALUES (?, ?, ?)').run(key, JSON.stringify(value), at);
  }

  prune(weeksBefore: string, picksBefore: string) {
    this.#db.prepare('DELETE FROM weeks WHERE start < ?').run(weeksBefore);
    this.#db.prepare('DELETE FROM picks WHERE created_at < ?').run(picksBefore);
  }

  close() {
    this.#db.close();
  }

  #transaction(work: () => void) {
    this.#db.exec('BEGIN');
    try {
      work();
      this.#db.exec('COMMIT');
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }
}
