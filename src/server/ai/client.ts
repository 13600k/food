export type Priority = 'person' | 'background';

export interface AiSettings {
  baseUrl: string;
  key: string;
  model: string;
}

interface Options extends AiSettings {
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** The model answered, but not with something usable. */
export class AiReplyError extends Error {}

const SLOTS = 2;
const BACKGROUND_SLOTS = 1;
const MAX_WAITING = 12;

/**
 * Talks to the model gateway. The slower backend handles two requests at a time, so one
 * slot is always kept free of background work for whoever is using the site.
 */
export class AiClient {
  #options: Required<Options>;
  #running: Record<Priority, number> = { person: 0, background: 0 };
  #waiting: Record<Priority, (() => void)[]> = { person: [], background: [] };

  constructor(options: Options) {
    this.#options = { fetch, timeoutMs: 120_000, ...options };
  }

  get model() {
    return this.#options.model;
  }

  async json(system: string, user: string, { priority, maxTokens = 1_000 }: { priority: Priority; maxTokens?: number }): Promise<unknown> {
    await this.#acquire(priority);
    try {
      return await this.#send(system, user, maxTokens);
    } finally {
      this.#running[priority]--;
      this.#next();
    }
  }

  async #send(system: string, user: string, maxTokens: number): Promise<unknown> {
    const { baseUrl, key, model, timeoutMs, fetch: send } = this.#options;
    const response = await send(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature: 0.3,
        reasoning_effort: 'minimal',
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    });
    if (!response.ok) throw new Error(`AI gateway answered ${response.status}`);
    const body = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const text = (body.choices?.[0]?.message?.content ?? '').trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
    try {
      return JSON.parse(text);
    } catch {
      throw new AiReplyError(`AI reply was not JSON: ${text.slice(0, 80)}`);
    }
  }

  #canStart(priority: Priority) {
    const total = this.#running.person + this.#running.background;
    return total < SLOTS && (priority === 'person' || this.#running.background < BACKGROUND_SLOTS);
  }

  async #acquire(priority: Priority) {
    if (!this.#canStart(priority)) {
      if (priority === 'person' && this.#waiting.person.length >= MAX_WAITING) throw new Error('AI queue is full');
      await new Promise<void>((resolve) => this.#waiting[priority].push(resolve));
      return; // #next already counted this one
    }
    this.#running[priority]++;
  }

  #next() {
    for (const priority of ['person', 'background'] as const) {
      while (this.#waiting[priority].length > 0 && this.#canStart(priority)) {
        this.#running[priority]++;
        this.#waiting[priority].shift()!();
      }
    }
  }
}
