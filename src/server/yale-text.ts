import type { Span } from '../shared/types.ts';
import { VENUES } from './groups.ts';

/** How Yale's own pages refer to each place. "The Well" keeps its capitals so "as well" never matches. */
const ALIASES: [RegExp, string][] = [
  [/\b(Benjamin )?Franklin\b/i, '57750'],
  [/\b(Pauli )?Murray\b/i, '57751'],
  [/\bSilliman\b/i, '57755'],
  [/\b(Timothy Dwight|TD)\b/i, '57758'],
  [/\bBerkeley\b/i, '57744'],
  [/\b(Grace )?Hopper\b/i, '57752'],
  [/\bMorse\b/i, '57749'],
  [/\b(Ezra )?Stiles\b/i, '57748'],
  [/\bTrumbull\b/i, '57757'],
  [/\bBranford\b/i, '57745'],
  [/\bDavenport\b/i, '57747'],
  [/\b(Jonathan Edwards|JE)\b/i, '57753'],
  [/\bPierson\b/i, '57754'],
  [/\bSaybrook\b/i, '57746'],
  [/\bCommons\b/, 'commons'],
  [/\bIvy\b/, 'ivy'],
  [/\bElm\b/, 'elm'],
  [/\bThe Well\b/, 'well'],
  [/\bSteep\b/, 'steep'],
  [/\bCharley[’']?s\b/i, 'som'],
  [/\bRefectory\b/i, 'divinity'],
  [/\bWest Campus\b/i, 'west'],
];

const SPELLINGS = ['franklin', 'murray', 'silliman', 'berkeley', 'hopper', 'trumbull', 'branford', 'davenport', 'pierson', 'saybrook'];

export const COLLEGES = VENUES.filter((v) => v.group !== 'more').map((v) => v.id);
export const PLACES = VENUES.filter((v) => v.group === 'more').map((v) => v.id);
const SCHWARZMAN = ['commons', 'ivy', 'elm', 'well'];

/** True when one added, missing or changed letter separates the words. */
function oneLetterOff(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return Math.max(a.length, b.length) - start - end === 1;
}

/** Yale's notices have typos such as "Berkley". */
const fixSpelling = (text: string) =>
  text.replace(/[A-Z][a-z]{5,}/g, (word) => SPELLINGS.find((name) => oneLetterOff(name, word.toLowerCase())) ?? word);

/** The places named one by one in a piece of text. */
export function namedVenues(text: string): string[] {
  const fixed = fixSpelling(text);
  return ALIASES.filter(([pattern]) => pattern.test(fixed)).map(([, id]) => id);
}

/** The places a phrase such as "all residential dining halls" covers, when none are named. */
export function groupedVenues(text: string): string[] {
  if (/\bretail (dining )?locations\b/i.test(text)) return PLACES;
  if (/\bSchwarzman Center\b.*\beateries\b/i.test(text)) return SCHWARZMAN;
  if (/\bdining halls\b/i.test(text)) return COLLEGES;
  return [];
}

const HOUR = String.raw`(\d{1,2})(?::(\d{2}))?`;
const HALF = String.raw`\s*([ap])\.?m\b\.?`;
const SPAN = new RegExp(`${HOUR}(?:${HALF})?\\s*(?:[-–—]|to|until)\\s*${HOUR}${HALF}`, 'gi');
const ONE_TIME = new RegExp(HOUR + HALF, 'i');

function clock(hour: string, minute = '00', half: string): string {
  const h = (Number(hour) % 12) + (half.toLowerCase() === 'p' ? 12 : 0);
  return `${String(h).padStart(2, '0')}:${minute}`;
}

/** Every "5:00–7:30 PM" in the text. A start without AM or PM takes the end's, unless that would put it later. */
export function readSpans(text: string): Span[] {
  return [...text.matchAll(SPAN)].map(([, h1, m1, half1, h2, m2, half2]): Span => {
    const end = clock(h2!, m2, half2!);
    const start = clock(h1!, m1, half1 ?? half2!);
    return [!half1 && start > end ? clock(h1!, m1, 'a') : start, end];
  });
}

/** The first single time in the text, as in "closes at 3:00pm". */
export function readTime(text: string): string | null {
  const found = text.match(ONE_TIME);
  return found ? clock(found[1]!, found[2], found[3]!) : null;
}

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Weekday numbers, Sunday first, in "Mon–Fri", "Monday & Wednesday" or "Sunday". */
export function readDays(text: string): number[] {
  const named = [...text.matchAll(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*/gi)].map((m) => DAYS.indexOf(m[1]!.toLowerCase()));
  if (named.length === 2 && /[a-z]\s*[-–—]\s*(sun|mon|tue|wed|thu|fri|sat)/i.test(text)) {
    const [from, to] = named as [number, number];
    return Array.from({ length: ((to - from + 7) % 7) + 1 }, (_, i) => (from + i) % 7);
  }
  return named;
}
