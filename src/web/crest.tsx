const files = import.meta.glob<string>('./crests/*.webp', { eager: true, query: '?url', import: 'default' });

/** The fourteen residential colleges have arms; the cafés don't. */
export const hasCrest = (venue: string) => `./crests/${venue}.webp` in files;

/** Always shown beside the hall's name, so it needs no description of its own. */
export function Crest({ venue }: { venue: string }) {
  return hasCrest(venue) ? <img class="crest" src={files[`./crests/${venue}.webp`]} alt="" width={160} height={200} decoding="async" /> : null;
}
