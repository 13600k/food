import { readFileSync } from 'node:fs';

interface Fixture {
  schools: any[];
  /** One entry per dish and portion size, as halls publish the same dish in different sizes. */
  foods: any[];
  /** Station names, and positions in `foods`. */
  menus: Record<string, Record<string, (string | number)[]>>;
}

export const fixture: Fixture = JSON.parse(
  readFileSync(new URL('../fixtures/nutrislice.json', import.meta.url), 'utf8'),
);

export const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Expands the compact fixture back into the shape the real API returns. */
export function rawWeek(schoolId: number | string, menuTypeId: number | string, date: string) {
  const start = addDays(date, -new Date(`${date}T12:00:00Z`).getUTCDay());
  const menu = fixture.menus[`${schoolId}/${menuTypeId}`] ?? {};
  return {
    start_date: start,
    menu_type_id: Number(menuTypeId),
    last_updated: '2026-12-13T15:16:29Z',
    days: Array.from({ length: 7 }, (_, i) => {
      const day = addDays(start, i);
      return {
        date: day,
        menu_items: (menu[day] ?? []).map((entry, position) => {
          if (typeof entry === 'string') {
            return { position, text: entry, is_station_header: true, is_section_title: true, food: null };
          }
          const food = fixture.foods[entry];
          return {
            position,
            text: '',
            is_station_header: false,
            is_section_title: false,
            food: {
              ...food,
              icons: { food_icons: food.icons.map(([name, behavior]: [string, number]) => ({ name, behavior })) },
            },
          };
        }),
      };
    }),
  };
}

export interface FakeApi {
  fetch: typeof fetch;
  calls: { url: string; status: number }[];
  down: boolean;
}

/** A stand-in for Nutrislice that honors ETags and can be switched off. */
export function fakeNutrislice(): FakeApi {
  const api: FakeApi = {
    calls: [],
    down: false,
    fetch: async (input, init) => {
      const url = String(input);
      const reply = (status: number, body?: unknown, headers: Record<string, string> = {}) => {
        api.calls.push({ url, status });
        return new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
      };
      if (api.down) return reply(503, {});
      if (url.endsWith('/menu/api/schools/')) return reply(200, fixture.schools);
      const m = url.match(/school\/(\d+)\/menu-type\/(\d+)\/(\d+)\/(\d+)\/(\d+)\/$/);
      if (!m) return reply(404, {});
      const week = rawWeek(m[1]!, m[2]!, `${m[3]}-${m[4]}-${m[5]}`);
      const etag = `"${m[1]}-${m[2]}-${week.start_date}"`;
      if (new Headers(init?.headers).get('if-none-match') === etag) return reply(304);
      return reply(200, week, { etag });
    },
  };
  return api;
}
