import type { GroupId, MealId } from '../shared/types.ts';

export interface VenueConfig {
  id: string;
  schoolId: string;
  menuTypes: number[];
  name: string;
  short: string;
  code: string;
  group: GroupId;
  /** The meals its menu is for, however long it stays open. */
  meals: MealId[];
}

const COLLEGE_MENUS = [28156, 28157, 28187, 43765, 42292];

const college = (id: string, name: string, short: string, code: string, group: GroupId): VenueConfig => ({
  id, schoolId: id, menuTypes: COLLEGE_MENUS, name, short, code, group, meals: ['breakfast', 'lunch', 'dinner'],
});

const place = (id: string, schoolId: string, menuTypes: number[], name: string, short: string, code: string, meals: MealId[]): VenueConfig => ({
  id, schoolId, menuTypes, name, short, code, group: 'more', meals,
});

/**
 * Colleges in the same group cook from the same rotation: their mains overlap 47–100%,
 * against about 5% between groups (measured December 2026). Hall tags always come from
 * live menus, so a college that drifts still shows correctly.
 */
export const VENUES: VenueConfig[] = [
  college('57750', 'Benjamin Franklin College', 'Franklin', 'BF', 'a'),
  college('57751', 'Pauli Murray College', 'Murray', 'MY', 'a'),
  college('57755', 'Silliman College', 'Silliman', 'SM', 'a'),
  college('57758', 'Timothy Dwight College', 'TD', 'TD', 'a'),
  college('57744', 'Berkeley College', 'Berkeley', 'BK', 'b'),
  college('57752', 'Grace Hopper College', 'Hopper', 'GH', 'b'),
  college('57749', 'Morse College', 'Morse', 'MC', 'b'),
  college('57748', 'Ezra Stiles College', 'Stiles', 'ES', 'b'),
  college('57757', 'Trumbull College', 'Trumbull', 'TC', 'b'),
  college('57745', 'Branford College', 'Branford', 'BR', 'c'),
  college('57747', 'Davenport College', 'Davenport', 'DC', 'c'),
  college('57753', 'Jonathan Edwards College', 'JE', 'JE', 'c'),
  college('57754', 'Pierson College', 'Pierson', 'PC', 'c'),
  college('57746', 'Saybrook College', 'Saybrook', 'SY', 'c'),
  place('commons', '72743', [43766], 'Commons', 'Commons', 'CO', ['lunch']),
  place('ivy', '72743', [43767], 'Ivy', 'Ivy', 'IV', ['lunch', 'dinner']),
  place('elm', '72743', [43768], 'Elm', 'Elm', 'EL', ['breakfast', 'lunch', 'dinner']),
  place('well', '72743', [43769], 'The Well', 'The Well', 'WE', ['dinner']),
  place('steep', '72744', [44531, 44532], 'Steep Café', 'Steep', 'ST', ['breakfast', 'lunch']),
  place('som', '60470', [28157], "Charley's Place (SOM)", "Charley's", 'SOM', ['lunch']),
  place('divinity', '58592', [28157], 'Refectory at Divinity', 'Divinity', 'DIV', ['lunch']),
  place('west', '58591', [28157], 'West Campus Café', 'West Campus', 'WC', ['lunch']),
];

/** Yale's names for the groups. Each college's logo on Nutrislice carries a dot in its line's color. */
export const LINES: Partial<Record<GroupId, string>> = { a: 'Gold Line', b: 'Blue Line', c: 'Purple Line' };

export const SOURCES = VENUES.flatMap((v) => v.menuTypes.map((menuType) => ({ schoolId: v.schoolId, menuType })));
