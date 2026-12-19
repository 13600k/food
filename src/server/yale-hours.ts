import { addDays, formatDay } from '../shared/time.ts';
import { mealRecord, MEALS, type HallNote, type MealId, type OwnStudents, type Span } from '../shared/types.ts';
import type { Notice, StandardHours } from './yale-site.ts';
import { COLLEGES, groupedVenues, namedVenues, PLACES, readSpans, readTime } from './yale-text.ts';

/** What Yale says about one hall on one date. */
export interface DayHours {
  /** For colleges. */
  meals: Record<MealId, Span | null>;
  /** For cafés, which keep one set of hours all day. */
  open: Span | null;
  /** Why it is closed all day, ready to show, or null. */
  closed: string | null;
  note: HallNote | null;
  ownStudents: OwnStudents[];
}

const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** Yale's standard hours for a date, with that day's notices applied. */
export function hoursOn(date: string, standard: StandardHours, notices: Notice[]): Map<string, DayHours> {
  const day = weekday(date);
  const halls = new Map<string, DayHours>();
  for (const id of COLLEGES) {
    halls.set(id, { meals: { ...standard.colleges[id]![day]! }, open: null, closed: null, note: null, ownStudents: [...standard.ownStudents[id]![day]!] });
  }
  for (const id of PLACES) {
    halls.set(id, { meals: mealRecord(() => null), open: standard.places[id]![day]!, closed: null, note: null, ownStudents: [] });
  }
  for (const notice of notices) {
    if (notice.first <= date && date <= notice.last) applyNotice(notice, date, standard, halls);
  }
  return halls;
}

/** True when a notice is about opening hours, not an event that happens to be in a hall. */
const CHANGES_HOURS = /clos(ed|es|e|ing|ure)\b|modified|delayed|early|opening|schedule|\bhours\b/i;
const GRAB_AND_GO = /grab[- ]and[- ]go only/i;

const SCHEDULE = /\b(sun|mon|tues|wednes|thurs|fri|satur)day schedule/i;
/** Lines that say something about hours, so a hall can't be called understood while one of them isn't. */
const ABOUT_HOURS = /\b(open|clos)|\d\s*[ap]\.?m\b/i;

function applyNotice(notice: Notice, date: string, standard: StandardHours, halls: Map<string, DayHours>) {
  const grabAndGo = GRAB_AND_GO.test(`${notice.title} ${notice.text}`);
  if (!CHANGES_HOURS.test(notice.title) && !grabAndGo) return;
  const inTitle = venuesIn(notice.title);
  const named = new Set<string>();
  /** Whether every line about a hall made sense. Halls only the title covers start out as not. */
  const clear = new Map(inTitle.map((id) => [id, false]));
  const seen = new Set<string>();
  const usual = new Set([...halls].filter(([, hall]) => hall.open || MEALS.some((meal) => hall.meals[meal])).map(([id]) => id));

  for (const line of notice.text.split(/\n|;\s*/).filter((l) => ABOUT_HOURS.test(l) || SCHEDULE.test(l))) {
    const listed = venuesIn(line);
    const others = /\ball other\b/i.test(line);
    if (!others) listed.forEach((id) => named.add(id));
    const change = readLine(line, notice, date, standard);
    for (const id of others ? COLLEGES.filter((c) => !named.has(c)) : listed.length > 0 ? listed : inTitle) {
      const made = change?.(halls.get(id)!, id) ?? false;
      clear.set(id, made && (!seen.has(id) || clear.get(id)!));
      seen.add(id);
    }
  }

  for (const [id, isClear] of clear) {
    const hall = halls.get(id)!;
    if (grabAndGo) {
      if (!isClear && notice.span && hall.open) hall.open = notice.span;
      hall.note = { text: 'Grab and go only', url: notice.url, changesHours: false };
    } else if (!isClear && usual.has(id)) {
      // Never guess: pass on what Yale wrote and stop claiming the usual hours.
      const text = notice.text.replaceAll('\n', ' ');
      hall.meals = mealRecord(() => null);
      hall.open = hall.closed = null;
      hall.note = { text: text && text.length <= 160 ? text : notice.title, url: notice.url, changesHours: true };
    }
  }
}

const venuesIn = (text: string) => {
  const named = namedVenues(text);
  return named.length > 0 ? named : groupedVenues(text);
};

/** Applies one line's change to a hall. Returns false when the line doesn't fit that hall. */
type Change = (hall: DayHours, id: string) => boolean;

const MEAL_WORDS: [RegExp, MealId][] = [[/breakfast/i, 'breakfast'], [/lunch|brunch/i, 'lunch'], [/dinner/i, 'dinner']];
const mealsIn = (text: string) => MEAL_WORDS.filter(([word]) => word.test(text)).map(([, meal]) => meal);
const overlaps = (a: Span, b: Span) => a[0] < b[1] && a[1] > b[0];

function readLine(line: string, notice: Notice, date: string, standard: StandardHours): Change | null {
  const spans = readSpans(line);

  if (/closed to transfers/i.test(line)) {
    const span = spans[0] ?? notice.span;
    return span && ((hall) => {
      hall.ownStudents = [...hall.ownStudents.filter((o) => !overlaps(o.span, span)), { span, someWeeks: false }];
      return true;
    });
  }

  const schedule = line.match(SCHEDULE);
  if (schedule) {
    const like = Array.from({ length: 7 }, (_, i) => addDays(date, i)).find((d) => WEEKDAYS[weekday(d)] === schedule[1]!.toLowerCase())!;
    return (hall, id) => {
      if (!standard.colleges[id]) return false;
      hall.meals = { ...standard.colleges[id]![weekday(like)]! };
      hall.ownStudents = [];
      return true;
    };
  }

  // "open for brunch (11:00 AM–1:30 PM) and dinner (5:00 PM - 7:00 PM)": meals left out aren't served.
  const meals = [...line.matchAll(/(breakfast|brunch|lunch|dinner)[^()]*\(([^)]*)\)/gi)]
    .flatMap(([, meal, when]) => readSpans(when!).slice(0, 1).map((span) => [mealsIn(meal!)[0]!, span] as const));
  if (/\bopen\b/i.test(line) && meals.length > 0) {
    return (hall, id) => {
      if (!standard.colleges[id]) return false;
      hall.meals = mealRecord((meal) => meals.find(([m]) => m === meal)?.[1] ?? null);
      hall.ownStudents = []; // the usual limits belong to the usual schedule
      return true;
    };
  }

  const service = line.match(/\b(breakfast|brunch|lunch|dinner) service\b.*?\b(?:(begin|start|open)|end|close)s?\b(.*)/i);
  const time = service && readTime(service[3]!);
  if (time) {
    const meal = mealsIn(service[1]!)[0]!;
    return (hall) => {
      const usual = hall.meals[meal];
      if (usual) hall.meals[meal] = service[2] ? [time, usual[1]] : [usual[0], time];
      return true;
    };
  }

  if (/\bclosed\b/i.test(line)) {
    const closed = mealsIn(line.match(/closed for (.*)/i)?.[1] ?? '');
    const span = spans[0];
    if (closed.length > 0 || span) {
      return (hall, id) => {
        if (!standard.colleges[id]) return false;
        for (const meal of MEALS) {
          if (closed.includes(meal) || (span && hall.meals[meal] && overlaps(hall.meals[meal], span))) hall.meals[meal] = null;
        }
        return true;
      };
    }
    if (/\b(until|after|before)\b/i.test(line) || readTime(line)) return null; // only part of the day
    return (hall) => {
      hall.meals = mealRecord(() => null);
      hall.open = null;
      hall.closed = reason(notice);
      return true;
    };
  }

  // Cafés keep one set of hours, so a single opening or closing time is enough.
  const start = line.match(/\bopen(s|ing)?\b.*?\bat (.*)/i);
  const end = line.match(/\bclos(e|es|ing)\b.*?\bat (.*)/i);
  const [from, to] = [start && readTime(start[2]!), end && readTime(end[2]!)];
  const all = /\bopen\b/i.test(line) ? spans[0] : undefined;
  if (!all && !from && !to) return null;
  return (hall, id) => {
    if (standard.colleges[id]) return false;
    const usual = all ?? hall.open;
    if (!usual) return false;
    hall.open = [from ?? usual[0], to ?? usual[1]];
    return true;
  };
}

const WEEKDAYS = ['sun', 'mon', 'tues', 'wednes', 'thurs', 'fri', 'satur'];

/** "Closed for winter recess through January 14", from a title like "Winter Recess | All Retail Locations Closed". */
function reason(notice: Notice): string {
  const [first = '', ...rest] = notice.title.replace(/^clone of /i, '').split(/\s*[|:]\s*/);
  const named = rest.length > 0 && venuesIn(first).length === 0 && !CHANGES_HOURS.test(first);
  const why = named ? ` for ${first.replace(/\b(Winter|Spring|Summer|Fall|Recess|Break)\b/g, (w) => w.toLowerCase())}` : '';
  const until = notice.text.match(/closed through ([A-Z][a-z]+ \d{1,2})\b/)?.[1] ?? (notice.last > notice.first ? formatDay(notice.last) : null);
  return `Closed${why}${until ? ` through ${until}` : ''}`;
}
