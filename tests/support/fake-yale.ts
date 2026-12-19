import { existsSync, readFileSync } from 'node:fs';

const page = (name: string) => {
  const file = new URL(`../fixtures/yale/${name}.html`, import.meta.url);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
};

export interface FakeYale {
  fetch: typeof fetch;
  calls: string[];
  down: boolean;
  /** Changes a page on its way out, to try other wordings. */
  edit: (html: string, path: string) => string;
}

/** A stand-in for hospitality.yale.edu, serving its hours and notices as saved on December 18, 2026. */
export function fakeYale(): FakeYale {
  const site: FakeYale = {
    calls: [],
    down: false,
    edit: (html) => html,
    fetch: async (input) => {
      const url = new URL(String(input));
      site.calls.push(url.pathname + url.search);
      if (site.down) return new Response('', { status: 503 });
      const name = url.pathname === '/hours-locations' ? 'hours'
        : url.pathname === '/calendar/calendar-list' ? `list-${url.searchParams.get('page')?.replaceAll(',', '') || 0}`
        : url.pathname.split('/').pop()!;
      const html = page(name);
      return html === null ? new Response('', { status: 404 }) : new Response(site.edit(html, url.pathname), { status: 200 });
    },
  };
  return site;
}
