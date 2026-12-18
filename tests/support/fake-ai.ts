export interface FakeAi {
  fetch: typeof fetch;
  requests: { messages: { role: string; content: string }[] }[];
  /** Largest number of requests open at the same time. */
  peak: number;
}

/** A stand-in for the model gateway. `answer` returns the reply text, or throws to simulate a failure. */
export function fakeAi(answer: (prompt: string) => string | Promise<string>): FakeAi {
  let open = 0;
  const ai: FakeAi = {
    requests: [],
    peak: 0,
    fetch: async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      ai.requests.push(body);
      ai.peak = Math.max(ai.peak, ++open);
      try {
        const aborted = new Promise<never>((_, reject) =>
          init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)),
        );
        const content = await Promise.race([answer(body.messages.at(-1).content), aborted]);
        return Response.json({ choices: [{ message: { content } }] });
      } finally {
        open--;
      }
    },
  };
  return ai;
}
