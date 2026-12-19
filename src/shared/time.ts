import { MEALS, type MealId, type Venue } from './types.ts';

const clock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

/** The date and time on the clock in New Haven. */
export function newHaven(now: Date): { date: string; time: string } {
  const p = Object.fromEntries(clock.formatToParts(now).map((part) => [part.type, part.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

export const todayInNewHaven = (now: Date) => newHaven(now).date;

export const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Sunday of the week, which is how Nutrislice groups its menus. */
export const weekStart = (date: string) => addDays(date, -new Date(`${date}T12:00:00Z`).getUTCDay());

const FALLBACK_END: Record<MealId, string> = { breakfast: '11:00', lunch: '14:00', dinner: '20:00' };

/** The meal being served now, or the next one today. */
export function defaultMeal(venues: Venue[], now: Date): MealId {
  const { time } = newHaven(now);
  const colleges = venues.filter((v) => v.group !== 'more');
  for (const meal of MEALS) {
    const serving = colleges.filter((v) => v.serves.includes(meal));
    if (colleges.length > 0 && serving.length === 0) continue;
    const ends = serving.map((v) => v.hours[meal]?.[1]).filter((t) => t !== undefined);
    const lastEnd = ends.length > 0 ? ends.sort().at(-1)! : FALLBACK_END[meal];
    if (time < lastEnd) return meal;
  }
  return 'dinner';
}

export function formatTime(time: string): string {
  const [h = 0, m = 0] = time.split(':').map(Number);
  const hour = h % 12 || 12;
  return `${hour}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "January 14" */
export const formatDay = (date: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));

export interface VenueStatus {
  state: 'open' | 'later' | 'closed' | 'other-day' | 'unknown';
  text: string;
}

export function venueStatus(venue: Venue, meal: MealId, date: string, now: Date): VenueStatus {
  const hours = venue.hours[meal];
  if (!hours) return { state: 'unknown', text: venue.note?.changesHours ? 'Hours changed this day' : 'Hours not published' };
  const [start, end] = hours;
  const today = newHaven(now);
  if (date !== today.date) return { state: 'other-day', text: `${formatTime(start)}–${formatTime(end)}` };
  if (today.time < start) return { state: 'later', text: `Opens ${formatTime(start)}` };
  if (today.time < end) return { state: 'open', text: `Open until ${formatTime(end)}` };
  return { state: 'closed', text: `Closed at ${formatTime(end)}` };
}

/** When a college turns other students away during a meal, or null once everyone is welcome. */
export function ownStudentsOnly(venue: Venue, meal: MealId, date: string, now: Date): string | null {
  const hours = venue.hours[meal];
  if (!hours || !venue.serves.includes(meal)) return null;
  const limit = venue.ownStudents.find(({ span }) => span[0] < hours[1] && span[1] > hours[0]);
  if (!limit) return null;
  const { span: [start, end], someWeeks } = limit;
  const today = newHaven(now);
  if (date === today.date && today.time >= end) return null;
  const when = start > hours[0] ? ` ${formatTime(start)}–${formatTime(end)}` : end < hours[1] ? ` until ${formatTime(end)}` : '';
  const weeks = someWeeks ? ` some ${new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))}s` : '';
  return `Own students only${when}${weeks}`;
}
