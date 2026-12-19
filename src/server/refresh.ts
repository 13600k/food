import { addDays, newHaven, todayInNewHaven, weekStart } from '../shared/time.ts';
import { DAYS_AHEAD, DAYS_BACK } from './day.ts';
import { SOURCES } from './groups.ts';
import { normalizeWeek } from './normalize.ts';
import type { NutrisliceApi } from './nutrislice.ts';
import type { HoursByMenu, Store } from './store.ts';
import type { Notice, YaleSite } from './yale-site.ts';

const PARALLEL = 6;
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MINUTE = 60_000;

interface Options {
  store: Store;
  api: NutrisliceApi;
  /** Without it, hours come from Nutrislice alone. */
  yale?: YaleSite;
  now?: () => Date;
  onRefreshed?: () => void;
}

export class Refresher {
  #store: Store;
  #api: NutrisliceApi;
  #yale: YaleSite | undefined;
  #now: () => Date;
  #onRefreshed: () => void;
  #timers: NodeJS.Timeout[] = [];

  constructor({ store, api, yale, now = () => new Date(), onRefreshed = () => {} }: Options) {
    this.#store = store;
    this.#api = api;
    this.#yale = yale;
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

  /** Reads Yale's hours and notices. Whatever can't be read keeps its last good copy. */
  async refreshYale() {
    if (!this.#yale) return;
    const known = this.#store.yale();
    const { date: today, time } = newHaven(this.#now());
    const failed = (what: string) => (error: Error) => void console.warn(`${what}: ${error.message}`);
    const [standard, listed] = await Promise.all([
      this.#yale.standard().catch(failed('Yale hours')),
      this.#yale.notices(addDays(today, DAYS_AHEAD)).catch(failed('Yale notices')),
    ]);
    const hours = standard ?? known?.standard;
    if (!hours) return;
    // Yale's list drops a notice once it ends, but it still describes that day.
    const isOver = (n: Notice) => n.last < today || (n.last === today && n.span !== null && n.span[1] <= time);
    const isListed = (n: Notice) => listed?.some((l) => l.url === n.url && l.first === n.first);
    const kept = (known?.notices ?? []).filter((n) => !listed || (isOver(n) && !isListed(n)));
    this.#store.saveYale(hours, [...kept, ...(listed ?? [])].filter((n) => n.last >= addDays(today, -DAYS_BACK)));
  }

  /** Yale's hours every hour. This week's menus every 30 minutes; last week and the next two every 6 hours. */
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
    void this.refreshYale().finally(() => safely([0, 1, 2, -1]));
    this.#timers = [
      setInterval(() => void this.refreshYale(), 60 * MINUTE),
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
