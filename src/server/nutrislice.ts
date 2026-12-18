const BASE = 'https://yalehospitality.api.nutrislice.com';

interface Options {
  fetch?: typeof fetch;
  base?: string;
  timeoutMs?: number;
  retryDelayMs?: number;
}

export type WeekReply = { changed: false } | { changed: true; etag: string | null; body: any };

/** Reads Nutrislice's public menu API, the same one its own site uses. */
export class NutrisliceApi {
  #fetch: typeof fetch;
  #base: string;
  #timeoutMs: number;
  #retryDelayMs: number;

  constructor({ fetch: f = fetch, base = BASE, timeoutMs = 20_000, retryDelayMs = 1_000 }: Options = {}) {
    this.#fetch = f;
    this.#base = base;
    this.#timeoutMs = timeoutMs;
    this.#retryDelayMs = retryDelayMs;
  }

  async schools(): Promise<any[]> {
    return (await this.#get('/menu/api/schools/')).json() as Promise<any[]>;
  }

  async week(school: string, menuType: number, date: string, etag: string | null): Promise<WeekReply> {
    const path = `/menu/api/weeks/school/${school}/menu-type/${menuType}/${date.replaceAll('-', '/')}/`;
    const response = await this.#get(path, etag ? { 'if-none-match': etag } : {});
    if (response.status === 304) return { changed: false };
    return { changed: true, etag: response.headers.get('etag'), body: await response.json() };
  }

  async #get(path: string, headers: Record<string, string> = {}): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await this.#fetch(this.#base + path, { headers, signal: AbortSignal.timeout(this.#timeoutMs) });
        if (response.ok || response.status === 304) return response;
        throw new Error(`Nutrislice answered ${response.status} for ${path}`);
      } catch (error) {
        if (attempt === 2) throw error;
        await new Promise((resolve) => setTimeout(resolve, this.#retryDelayMs));
      }
    }
  }
}
