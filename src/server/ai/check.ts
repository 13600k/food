import { AiClient, type AiSettings } from './client.ts';

/** Tries the AI settings the way the site will use them, and says in plain words what to fix. */
export async function checkAi(settings: AiSettings, get: typeof fetch = fetch): Promise<{ ok: boolean; lines: string[] }> {
  const { baseUrl, key, model } = settings;
  const lines = [`Address: ${baseUrl}`, `Model: ${model}`];
  const fail = (line: string) => ({ ok: false, lines: [...lines, line] });

  let response: Response;
  try {
    response = await get(`${baseUrl}/models`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
  } catch (error) {
    return fail(`Nothing answered at that address (${(error as Error).message}). Check AI_BASE_URL in .env.`);
  }
  if (response.status === 401 || response.status === 403) return fail('The gateway refused the key. Check DERBY_API_KEY in .env.');
  if (response.ok) {
    const { data = [] } = (await response.json().catch(() => ({}))) as { data?: { id: string }[] };
    const served = data.map((m) => m.id);
    lines.push(`Served there: ${served.join(', ') || 'nothing'}`);
    if (!served.includes(model)) return fail(`"${model}" isn't served there. Set AI_MODEL in .env to one of the names above.`);
  }

  try {
    const started = Date.now();
    await new AiClient({ ...settings, fetch: get }).json('Reply with JSON only: {"ok":true}', 'Are you there?', { priority: 'person', maxTokens: 50 });
    return { ok: true, lines: [...lines, `It works. The test reply took ${((Date.now() - started) / 1000).toFixed(1)} seconds.`] };
  } catch (error) {
    return fail(`The test request failed: ${(error as Error).message}`);
  }
}
