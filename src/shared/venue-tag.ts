/** Says which halls in a group serve a dish, or null when all of them do. */
export function venueTag(serving: string[], open: string[]): string | null {
  const missing = open.filter((name) => !serving.includes(name));
  if (missing.length === 0) return null;
  if (missing.length === 1 && serving.length > 2) return `All but ${missing[0]}`;
  return `Only ${serving.join(', ')}`;
}
