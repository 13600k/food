import { addDays, todayInNewHaven, weekStart } from '../shared/time.ts';
import { SOURCES } from './groups.ts';
import { normalizeWeek } from './normalize.ts';
import type { NutrisliceApi } from './nutrislice.ts';
import type { HoursByMenu, Store } from './store.ts';

const PARALLEL = 6;
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MINUTE = 60_000;

interface Options {
  store: Store;
  api: NutrisliceApi;
  now?: () => Date;
  onRefreshed?: () => void;
}

export class Refresher {
  #store: Store;
  #api: NutrisliceApi;
  #now: () => Date;
  #onRefreshed: () => void;
  #timers: NodeJS.Timeout[] = [];

  constructor({ store, api, now = () => new Date(), onRefreshed = () => {} }: Options) {
    this.#store = store;
    this.#api = api;
    this.#now = now;
    this.#onRefreshed = onRefreshed;
  }

  async refreshWeek(date: string): Promise<{ ok: number; failed: number; changed: number }> {
    const start = weekStart(date);
    const result = { ok: 0, failed: 0, changed: 0 };
    const queue = [...SOURCES];
    const worker = async () => {
      for (let source = queue.shift(); source; source = queue.shift()) {
        try {
          if (await this.#refreshOne(source.schoolId, source.menuType, start)) result.changed++;
          result.ok++;
        } catch (error) {
          result.failed++;
          if (result.failed === 1) console.warn(`menu refresh: ${(error as Error).message}`);
        }
      }
    };
    await Promise.all([this.#refreshHours(), ...Array.from({ length: PARALLEL }, worker)]);
    return result;
  }

  /** This week every 30 minutes; last week and the next two every 6 hours. */
  start() {
    const run = async (offsets: number[]) => {
      const today = todayInNewHaven(this.#now());
      for (const offset of offsets) {
        const r = await this.refreshWeek(addDays(today, offset * 7));
        console.log(`menus for week ${weekStart(addDays(today, offset * 7))}: ${r.ok} ok, ${r.changed} changed, ${r.failed} failed`);
      }
      this.#store.prune(addDays(today, -30), new Date(this.#now().getTime() - 7 * 864e5).toISOString());
      this.#onRefreshed();
    };
    const safely = (offsets: number[]) => void run(offsets).catch((error) => console.error('menu refresh failed', error));
    safely([0, 1, 2, -1]);
    this.#timers = [
      setInterval(() => safely([0]), 30 * MINUTE),
      setInterval(() => safely([1, 2, -1]), 6 * 60 * MINUTE),
    ];
  }

  stop() {
    this.#timers.forEach(clearInterval);
  }

  async #refreshOne(school: string, menuType: number, start: string): Promise<boolean> {
    const known = this.#store.week(school, menuType, start);
    const reply = await this.#api.week(school, menuType, start, known?.etag ?? null);
    const fetchedAt = this.#now().toISOString();
    if (!reply.changed) {
      this.#store.touchWeek(school, menuType, start, fetchedAt);
      return false;
    }
    const { days, dishes } = normalizeWeek(reply.body);
    this.#store.saveWeek(school, menuType, start, { days, etag: reply.etag, fetchedAt }, dishes);
    return true;
  }

  async #refreshHours() {
    try {
      const hours: HoursByMenu = {};
      const addresses: Record<string, string> = {};
      for (const school of await this.#api.schools()) {
        addresses[school.id] = String(school.address ?? '').replace(/, USA$/, '');
        hours[school.id] = Object.fromEntries(
          (school.operating_days_by_menu_type ?? []).map((o: any) => [
            o.menu_type_id,
            WEEKDAYS.map((d) => (o[`${d}_enabled`] ? [o[`${d}_start`].slice(0, 5), o[`${d}_end`].slice(0, 5)] : null)),
          ]),
        );
      }
      this.#store.saveHours(hours, addresses);
    } catch (error) {
      console.warn(`hours refresh: ${(error as Error).message}`);
    }
  }
}
