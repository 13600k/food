import { parse, type HTMLElement } from 'node-html-parser';
import { mealRecord, type MealId, type OwnStudents, type Span } from '../shared/types.ts';
import { VENUES } from './groups.ts';
import { COLLEGES, namedVenues, PLACES, readDays, readSpans, readTime } from './yale-text.ts';

const BASE = 'https://hospitality.yale.edu';
const MOST_PAGES = 15;

/** One entry per weekday, Sunday first. */
type Week<T> = T[];

export interface StandardHours {
  colleges: Record<string, Week<Record<MealId, Span | null>>>;
  places: Record<string, Week<Span | null>>;
  /** Times a college keeps for its own students. */
  ownStudents: Record<string, Week<OwnStudents[]>>;
}

/** One entry from Yale's calendar of closures and changed hours, in its own words. */
export interface Notice {
  url: string;
  title: string;
  text: string;
  first: string;
  last: string;
  /** Null when it lasts all day. */
  span: Span | null;
}

interface Options {
  fetch?: typeof fetch;
  base?: string;
  timeoutMs?: number;
  retryDelayMs?: number;
}

/** Reads the hours and notices on Yale Hospitality's public site. */
export class YaleSite {
  #options: Required<Options>;

  constructor(options: Options = {}) {
    this.#options = { fetch, base: BASE, timeoutMs: 20_000, retryDelayMs: 1_000, ...options };
  }

  async standard(): Promise<StandardHours> {
    return readStandard(await this.#page('/hours-locations'));
  }

  /** Every notice that starts by the given date. */
  async notices(until: string): Promise<Notice[]> {
    const found: Notice[] = [];
    let path: string | null = '/calendar/calendar-list';
    for (let n = 0; path && n < MOST_PAGES; n++) {
      const page = await this.#page(path);
      const list = page.querySelector('section[aria-label="Events collection"]');
      if (!list) throw new Error("Yale's calendar has changed shape");
      const notices = list.querySelectorAll('li.reference-card').flatMap((card) => readCard(card, this.#options.base));
      found.push(...notices.filter((notice) => notice.first <= until));
      if (notices.length === 0 || notices.at(-1)!.first > until) break;
      const next = page.querySelector('a[rel="next"]')?.getAttribute('href');
      path = next ? `/calendar/calendar-list${next}` : null;
    }
    for (const notice of found) {
      if (!/click into this event/i.test(notice.text)) continue;
      const details = (await this.#page(new URL(notice.url).pathname)).querySelector('.event-meta__description');
      if (details) notice.text = lines(details);
    }
    return found;
  }

  async #page(path: string): Promise<HTMLElement> {
    const { fetch: get, base, timeoutMs, retryDelayMs } = this.#options;
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await get(base + path, { signal: AbortSignal.timeout(timeoutMs) });
        if (!response.ok) throw new Error(`Yale Hospitality answered ${response.status} for ${path}`);
        return parse(await response.text());
      } catch (error) {
        if (attempt === 2) throw error;
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
  }
}

const tidy = (text: string) => text.replace(/[\s\u00a0]+/g, ' ').trim();

/** An element's text with its paragraphs and line breaks kept as lines. */
function lines(element: HTMLElement): string {
  const marked = parse(element.innerHTML.replace(/<br\s*\/?>|<\/(p|li|div)>/gi, '\n'));
  return marked.text.split('\n').map(tidy).filter(Boolean).join('\n');
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function readCard(card: HTMLElement, base: string): Notice[] {
  const link = card.querySelector('a.reference-card__heading-link');
  const when = tidy(card.querySelector('time')?.text ?? '');
  const dates = [...when.matchAll(/([A-Z][a-z]+) (\d{1,2}), (\d{4})/g)]
    .map(([, month, day, year]) => `${year}-${String(MONTHS.indexOf(month!) + 1).padStart(2, '0')}-${day!.padStart(2, '0')}`);
  if (!link || !dates[0]) return [];
  const snippet = card.querySelector('.reference-card__snippet');
  return [{
    url: new URL(link.getAttribute('href')!, base).href,
    title: tidy(link.text),
    text: snippet ? lines(snippet) : '',
    first: dates[0],
    last: dates[1] ?? dates[0],
    span: readSpans(when)[0] ?? null,
  }];
}

const week = <T>(value: (day: number) => T): Week<T> => Array.from({ length: 7 }, (_, day) => value(day));

function readStandard(page: HTMLElement): StandardHours {
  const result: StandardHours = {
    colleges: Object.fromEntries(COLLEGES.map((id) => [id, week(() => mealRecord(() => null))])),
    places: {},
    ownStudents: Object.fromEntries(COLLEGES.map((id) => [id, week(() => [])])),
  };
  for (const table of page.querySelectorAll('table')) {
    const heads = table.querySelectorAll('th').map((th) => tidy(th.text));
    const rows = table.querySelectorAll('tbody tr').map((tr) => tr.querySelectorAll('td'));
    if (heads[0] === 'Day') readMeal(result, tidy(table.previousElementSibling?.text ?? '').toLowerCase() as MealId, rows);
    else if (heads[0] === 'Location') readPlaces(result, rows);
    else if (heads[0] === 'College') readOwnStudents(result, rows);
  }
  const missing = [
    ...COLLEGES.filter((id) => !result.colleges[id]![1]!.lunch || !result.colleges[id]![1]!.dinner),
    ...PLACES.filter((id) => !result.places[id]),
  ];
  if (missing.length > 0) throw new Error(`Yale's hours page is missing ${missing.map((id) => VENUES.find((v) => v.id === id)!.name).join(', ')}`);
  return result;
}

function readMeal(result: StandardHours, meal: MealId, rows: HTMLElement[][]) {
  let days: number[] = [];
  for (const cells of rows) {
    // The day cell is merged down over the rows it covers.
    if (cells.length === 3) days = readDays(tidy(cells[0]!.text));
    const [who, when] = cells.slice(-2).map((cell) => tidy(cell.text)) as [string, string];
    if (meal === 'breakfast' && /^brunch/i.test(who)) continue; // listed again under lunch
    const halls = /all colleges/i.test(who) ? COLLEGES : namedVenues(who);
    const usual = readSpans(when.replace(/\([^)]*\)/g, ''));
    if (usual.length === 0) throw new Error(`Yale's hours page has times that can't be read: ${when}`);
    const set = (id: string, day: number, span: Span) => (result.colleges[id]![day]![meal] = span);
    for (const id of halls) for (const day of days) set(id, day, [usual[0]![0], usual.at(-1)![1]]);
    for (const [, aside] of when.matchAll(/\(([^)]*\d[^)]*)\)/g)) applyAside(aside!, halls, (id, day, change) => set(id, day, change([usual[0]![0], usual.at(-1)![1]])));
  }
}

/** "(5:00–7:00 PM Fri)" or "(Hopper until 2:30 PM Fri)". */
function applyAside(aside: string, halls: string[], set: (id: string, day: number, change: (usual: Span) => Span) => void) {
  const days = readDays(aside);
  const span = readSpans(aside)[0];
  const end = /until/i.test(aside) ? readTime(aside) : null;
  if (days.length === 0 || (!span && !end)) throw new Error(`Yale's hours page has an exception that can't be read: ${aside}`);
  const named = namedVenues(aside);
  for (const id of named.length > 0 ? named : halls) for (const day of days) set(id, day, (usual) => span ?? [usual[0], end!]);
}

function readPlaces(result: StandardHours, rows: HTMLElement[][]) {
  for (const [where, when] of rows) {
    const id = namedVenues(tidy(where!.text)).find((venue) => PLACES.includes(venue));
    if (!id) continue;
    const open = week<Span | null>(() => null);
    for (const line of lines(when!).split('\n')) {
      const span = readSpans(line)[0];
      const days = readDays(line);
      if (!span || days.length === 0) throw new Error(`Yale's hours page has times that can't be read: ${line}`);
      for (const day of days) open[day] = span;
    }
    result.places[id] = open;
  }
}

function readOwnStudents(result: StandardHours, rows: HTMLElement[][]) {
  for (const [who, when] of rows) {
    for (const line of lines(when!).split('\n')) {
      const span = readSpans(line)[0];
      if (!span) continue;
      for (const id of namedVenues(tidy(who!.text))) {
        for (const day of readDays(line)) result.ownStudents[id]![day]!.push({ span, someWeeks: /every other|alternat/i.test(line) });
      }
    }
  }
}
