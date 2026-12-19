import { beforeAll, describe, expect, test } from 'vitest';
import { VENUES } from '../../src/server/groups.ts';
import { hoursOn, type DayHours } from '../../src/server/yale-hours.ts';
import { YaleSite, type Notice, type StandardHours } from '../../src/server/yale-site.ts';
import { fakeYale } from '../support/fake-yale.ts';

const id = (short: string) => VENUES.find((v) => v.short === short)!.id;
const COLLEGES = VENUES.filter((v) => v.group !== 'more').map((v) => v.short);
const PLACES = VENUES.filter((v) => v.group === 'more').map((v) => v.short);
const site = (edit?: (html: string, path: string) => string) => {
  const fake = fakeYale();
  if (edit) fake.edit = edit;
  return { fake, yale: new YaleSite({ fetch: fake.fetch, retryDelayMs: 0 }) };
};

let standard: StandardHours;
let notices: Notice[];
beforeAll(async () => {
  const { yale } = site();
  standard = await yale.standard();
  notices = await yale.notices('2027-06-30');
});

const on = (date: string, extra: Notice[] = notices) => {
  const all = hoursOn(date, standard, extra);
  return (short: string): DayHours => all.get(id(short))!;
};
const notice = (over: Partial<Notice>): Notice => ({
  url: 'https://hospitality.yale.edu/hours-locations/x', title: '', text: '', first: '2026-12-04', last: '2026-12-04', span: null, ...over,
});

describe("Yale's standard hours", () => {
  // 2026-12-17 is a Thursday, before the first saved notice.
  test('merged table cells, shared rows and all three meals are read', () => {
    const hall = on('2026-12-17');
    expect(hall('Franklin').meals).toEqual({ breakfast: ['07:30', '11:00'], lunch: ['11:30', '13:30'], dinner: ['17:00', '19:30'] });
    expect(hall('Pierson').meals).toEqual({ breakfast: ['08:00', '11:00'], lunch: ['12:00', '14:00'], dinner: ['17:30', '20:00'] });
    expect(hall('Morse').meals.dinner).toEqual(['17:00', '20:00']);
  });
  test('exceptions in brackets apply only to their day and hall', () => {
    const friday = on('2027-01-29');
    expect(friday('Pierson').meals.dinner).toEqual(['17:00', '19:00']);
    expect(friday('Morse').meals.dinner).toEqual(['17:00', '20:00']);
    expect(friday('Hopper').meals.lunch).toEqual(['11:30', '14:30']);
    expect(friday('Morse').meals.lunch).toEqual(['11:30', '13:30']);
    expect(on('2026-12-17')('Hopper').meals.lunch).toEqual(['11:30', '13:30']);
  });
  test('on weekends only three halls have breakfast, and lunch is brunch', () => {
    const saturday = on('2026-12-19');
    expect(COLLEGES.filter((c) => saturday(c).meals.breakfast)).toEqual(['Hopper', 'Morse', 'Stiles']);
    for (const c of COLLEGES) expect(saturday(c).meals).toMatchObject({ lunch: ['11:00', '13:30'], dinner: ['17:00', '19:00'] });
  });
  test('cafés have their own days and hours', () => {
    const open = (date: string) => Object.fromEntries(PLACES.map((p) => [p, on(date)(p).open]));
    expect(open('2026-12-17')).toEqual({
      Commons: ['11:00', '15:00'], Ivy: ['12:00', '21:00'], Elm: ['08:00', '20:00'], 'The Well': ['17:00', '23:00'],
      Steep: ['08:00', '18:00'], "Charley's": ['11:00', '13:30'], Divinity: ['08:00', '17:00'], 'West Campus': ['08:00', '15:00'],
    });
    expect(open('2027-01-29')).toMatchObject({ Commons: null, Steep: ['08:00', '15:00'], Divinity: ['08:00', '15:00'] });
    expect(new Set(Object.values(open('2026-12-19')))).toEqual(new Set([null]));
  });
  test('times kept for a college\'s own students are read, including the vague ones', () => {
    const hall = on('2027-01-27'); // Wednesday
    expect(hall('Morse').ownStudents).toEqual([{ span: ['17:00', '18:15'], someWeeks: false }]);
    expect(hall('Berkeley').ownStudents).toEqual([{ span: ['17:00', '18:15'], someWeeks: false }]);
    expect(hall('Branford').ownStudents).toEqual([{ span: ['17:00', '18:00'], someWeeks: true }]);
    expect(hall('Pierson').ownStudents).toEqual([]);
    for (const c of COLLEGES) expect(on('2027-01-31')(c).ownStudents).toEqual([{ span: ['17:00', '19:00'], someWeeks: false }]);
  });
  test('a page that no longer lists every college is refused', async () => {
    const { yale } = site((html) => html.replaceAll('Silliman', 'The new hall'));
    await expect(yale.standard()).rejects.toThrow(/Silliman/);
  });
  test('an exception it cannot read is refused, not skipped', async () => {
    const { yale } = site((html) => html.replace('(Hopper until 2:30 PM Fri)', '(Hopper 2:30 late seating)'));
    await expect(yale.standard()).rejects.toThrow(/late seating/);
  });
});

describe("Yale's dated notices", () => {
  test('December 18: Elm opens late, Elm and Ivy close early, The Well is closed', () => {
    const at = on('2026-12-18');
    expect(at('Elm').open).toEqual(['09:00', '17:00']);
    expect(at('Ivy').open).toEqual(['12:00', '17:00']);
    expect(at('The Well')).toMatchObject({ open: null, closed: 'Closed' });
    expect(at("Charley's")).toMatchObject({ open: ['11:00', '13:30'], note: null });
  });
  test('December 22: some halls open with break hours, all others closed', () => {
    const hall = on('2026-12-22');
    expect(hall('Silliman').meals).toEqual({ breakfast: ['08:00', '11:00'], lunch: ['11:30', '13:30'], dinner: ['17:00', '19:30'] });
    expect(hall('Morse').meals.dinner).toEqual(['17:00', '20:00']);
    expect(COLLEGES.filter((c) => hall(c).closed)).toEqual(['Franklin', 'Murray', 'TD', 'Trumbull', 'Davenport', 'JE', 'Pierson']);
    expect(hall('Pierson')).toMatchObject({ closed: 'Closed for winter recess', meals: { breakfast: null, lunch: null, dinner: null } });
    expect(hall('Steep')).toMatchObject({ open: ['08:00', '15:00'], note: { text: 'Grab and go only', changesHours: false } });
  });
  test('December 23: one hall serves one meal', () => {
    const hall = on('2026-12-23');
    expect(hall('Hopper')).toMatchObject({ closed: null, meals: { breakfast: ['08:00', '11:00'], lunch: null, dinner: null } });
    expect(COLLEGES.filter((c) => !hall(c).closed)).toEqual(['Hopper']);
    expect(hall('Elm').closed).toBe('Closed for winter recess');
  });
  test.each(['2026-12-24', '2027-01-04', '2027-01-14'])('%s: every college is closed, and it says until when', (date) => {
    for (const c of COLLEGES) expect(on(date)(c)).toMatchObject({ closed: 'Closed for winter recess through January 14', meals: { dinner: null } });
  });
  test('own-students limits from term time are not claimed on a day with its own schedule', () => {
    expect(on('2026-12-21')('Morse').ownStudents).toHaveLength(1); // a normal Monday
    expect(on('2026-12-22')('Morse').ownStudents).toEqual([]); // break hours
    expect(on('2027-01-18')('Morse').ownStudents).toEqual([]); // a Monday on a Sunday schedule
  });
  test("when Yale's sentence names a later reopening than its calendar entry, the sentence wins", () => {
    expect(on('2026-12-24')('Elm').closed).toBe('Closed for winter recess through January 3');
    expect(on('2026-12-29')('Elm').closed).toBe('Closed for winter recess through January 1');
  });
  test('January 16: brunch counts as lunch', () => {
    const hall = on('2027-01-16');
    expect(COLLEGES.filter((c) => !hall(c).closed)).toEqual(['TD', 'Morse', 'Stiles', 'Branford', 'Saybrook']);
    expect(hall('TD').meals).toEqual({ breakfast: null, lunch: ['11:00', '13:30'], dinner: ['17:00', '19:00'] });
  });
  test('January 17: a misspelled college is still recognized', () => {
    const hall = on('2027-01-17');
    expect(hall('Berkeley').meals.lunch).toEqual(['11:00', '13:30']); // "Berkley" in the notice
    expect(hall('Pierson')).toMatchObject({ closed: null, meals: { breakfast: null, lunch: null, dinner: ['17:00', '19:00'] } });
  });
  test('January 18: a Monday on a Sunday schedule', () => {
    const hall = on('2027-01-18');
    expect(hall('Pierson').meals).toEqual({ breakfast: null, lunch: ['11:00', '13:30'], dinner: ['17:00', '19:00'] });
    expect(hall('Morse').meals.breakfast).toEqual(['08:00', '10:30']);
    expect(hall('Elm').closed).toBe('Closed for MLK Day');
  });
  test('one-day changes for own students and closing time', () => {
    expect(on('2027-02-03')('Stiles').ownStudents).toContainEqual({ span: ['17:00', '19:00'], someWeeks: false });
    expect(on('2027-02-19')('Ivy').open).toEqual(['12:00', '20:00']);
    expect(on('2027-03-05')('Ivy').open).toEqual(['12:00', '17:00']);
    expect(on('2027-04-20')('Commons').open).toEqual(['13:30', '15:00']);
    expect(on('2027-02-04')('Commons')).toMatchObject({ open: null, closed: 'Closed' });
  });
  test('a hall closed for one meal keeps the others', () => {
    const hall = on('2026-12-10', [notice({
      title: 'Trumbull Dining Hall | Closed for Dinner', first: '2026-12-10', last: '2026-12-10', span: ['17:30', '20:00'],
      text: 'Trumbull dining hall is closed from 5:30 pm to 8:00 pm for its Annual Fellows Holiday Dinner',
    })]);
    expect(hall('Trumbull')).toMatchObject({ closed: null, meals: { lunch: ['12:00', '14:00'], dinner: null } });
    expect(hall('Morse').meals.dinner).toEqual(['17:00', '20:00']);
  });
  test('one meal can end early everywhere', () => {
    const hall = on('2026-12-04', [notice({
      title: 'Lunch | Modified Hours in Residential Dining Halls', span: ['11:30', '13:30'],
      text: 'Lunch service in all dining halls will end at 1:30pm on Friday, December 4th\nService will begin at its normal times:\n' +
        'Benjamin Franklin, Berkeley, Branford, Ezra Stiles, Grace Hopper, Morse, Pauli Murray, Saybrook, Silliman: Lunch service begins at 11:30 am\n' +
        'Davenport, Jonathan Edwards, Pierson, Timothy Dwight, Trumbull: Lunch service begins at 12:00 pm',
    })]);
    expect(hall('Hopper').meals.lunch).toEqual(['11:30', '13:30']);
    expect(hall('Pierson').meals).toMatchObject({ lunch: ['12:00', '13:30'], dinner: ['17:00', '19:00'] });
  });
  test('a late opening moves only the opening', () => {
    const at = on('2026-12-14', [notice({
      title: 'Commons | Delayed Opening', text: 'Commons opens one hour late, at 12:00 PM', first: '2026-12-14', last: '2026-12-14', span: ['12:00', '15:00'],
    })]);
    expect(at('Commons').open).toEqual(['12:00', '15:00']);
  });
  test('a change it cannot read is passed on in Yale\'s words, and the usual hours are not claimed', () => {
    const text = 'Pierson dining hall will run a little differently tonight.';
    const hall = on('2026-12-04', [notice({ title: 'Pierson Dining Hall | Modified Hours', text })]);
    expect(hall('Pierson')).toMatchObject({
      closed: null, meals: { lunch: null, dinner: null }, note: { text, url: expect.stringContaining('/hours-locations/'), changesHours: true },
    });
    expect(hall('Morse')).toMatchObject({ note: null, meals: { lunch: ['11:30', '13:30'] } });
  });
  test('two meals can be closed at once', () => {
    const hall = on('2026-12-04', [notice({ title: 'Morse Dining Hall | Closed', text: 'Morse dining hall is closed for lunch and dinner' })]);
    expect(hall('Morse')).toMatchObject({ closed: null, meals: { breakfast: ['07:30', '11:00'], lunch: null, dinner: null } });
  });
  test.each([
    ['closed for part of the day', 'Morse dining hall is closed until 5:00 PM'],
    ['closed after a meal', 'Morse dining hall is closed after lunch'],
    ['clear on one line but not the next', 'Morse dining hall open for lunch (11:30 AM - 1:30 PM)\nMorse dining hall opens late, around 12:15 PM'],
  ])('%s: passed on, not guessed', (_name, text) => {
    const hall = on('2026-12-04', [notice({ title: 'Morse Dining Hall | Modified Hours', text })]);
    expect(hall('Morse')).toMatchObject({ closed: null, meals: { breakfast: null, lunch: null, dinner: null }, note: { changesHours: true } });
  });
  test('halls a notice covers but never mentions are not shown as normal', () => {
    const hall = on('2026-12-04', [notice({ title: 'Modified Hours in Residential Dining Halls', text: 'Branford dining hall open for lunch (11:30 AM - 1:30 PM)' })]);
    expect(hall('Branford').note).toBeNull();
    expect(hall('Pierson').note).toMatchObject({ changesHours: true });
  });
  test('a café that is never open that day needs no note', () => {
    const at = on('2027-03-26'); // a Friday, when Commons is always closed
    expect(at('Commons')).toMatchObject({ open: null, closed: null, note: null });
    expect(at('Elm').closed).toBe('Closed');
  });
  test('every notice Yale had posted is either understood or about somewhere else', () => {
    const unread = notices.flatMap((n) => [...hoursOn(n.first, standard, [n]).values()].filter((h) => h.note?.changesHours).map(() => n.title));
    expect(unread).toEqual([]);
  });
  test('reads only as far ahead as asked, and opens a notice only when the list leaves out the details', async () => {
    const { fake, yale } = site();
    const found = await yale.notices('2026-12-22');
    expect(found.some((n) => n.title.includes('Residential') && n.text.includes('All other dining halls are closed'))).toBe(true);
    expect(fake.calls.filter((c) => c.startsWith('/calendar'))).toHaveLength(2);
    expect(fake.calls.filter((c) => c.startsWith('/hours-locations/'))).toEqual(['/hours-locations/2026-12-22-winter-recess-modified-hours-in-residential-dining-halls']);
  });
});
