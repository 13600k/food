import { describe, expect, test } from 'vitest';
import { checkAi } from '../../src/server/ai/check.ts';
import { aiSettings } from '../../src/server/ai/config.ts';

describe('AI settings', () => {
  test('the address, model and key come from the environment', () => {
    expect(aiSettings({ AI_BASE_URL: 'http://box:1234/v1', AI_MODEL: 'Some Model', DERBY_API_KEY: 'k' }))
      .toEqual({ baseUrl: 'http://box:1234/v1', model: 'Some Model', key: 'k' });
  });
  test('settings left blank in .env use the defaults', () => {
    const usual = aiSettings({});
    expect(usual.baseUrl).toMatch(/^http.*\/v1$/);
    expect(aiSettings({ AI_BASE_URL: '', AI_MODEL: '', DERBY_API_KEY: '' })).toEqual(usual);
  });
  test('a slash at the end of the address is fine', () => {
    expect(aiSettings({ AI_BASE_URL: 'http://box/v1/' }).baseUrl).toBe('http://box/v1');
  });
});

describe('checking the AI settings', () => {
  const settings = { baseUrl: 'http://ai/v1', key: 'secret', model: 'Big' };
  /** A gateway that serves some models and answers chat requests for those. */
  const gateway = (models: string[], reply = '{"ok":true}', listStatus = 200): typeof fetch => async (url, init) => {
    if (new Headers(init?.headers).get('authorization') !== 'Bearer secret') return new Response('', { status: 401 });
    if (String(url).endsWith('/models')) return Response.json({ data: models.map((id) => ({ id })) }, { status: listStatus });
    if (!models.includes(JSON.parse(String(init?.body)).model)) return new Response('', { status: 404 });
    return Response.json({ choices: [{ message: { content: reply } }] });
  };
  const check = (f: typeof fetch, over = {}) => checkAi({ ...settings, ...over }, f);

  test('a working model passes, and the others on offer are listed', async () => {
    const { ok, lines } = await check(gateway(['Big', 'Small']));
    expect(ok).toBe(true);
    expect(lines.join('\n')).toMatch(/Big[\s\S]*Small[\s\S]*works/);
  });
  test('a model the gateway does not serve is named, with the ones it does', async () => {
    const { ok, lines } = await check(gateway(['Small']));
    expect(ok).toBe(false);
    expect(lines.join('\n')).toMatch(/"Big" isn't served[\s\S]*AI_MODEL/);
    expect(lines.join('\n')).toContain('Small');
  });
  test('a model that cannot reply in JSON fails', async () => {
    const { ok, lines } = await check(gateway(['Big'], 'Sure, here you go!'));
    expect(ok).toBe(false);
    expect(lines.at(-1)).toMatch(/not JSON/);
  });
  test('a wrong key points at the key', async () => {
    const { ok, lines } = await check(gateway(['Big']), { key: 'old' });
    expect(ok).toBe(false);
    expect(lines.join('\n')).toMatch(/DERBY_API_KEY/);
    expect(lines.join('\n')).not.toContain('old');
  });
  test('an address nobody answers at points at the address', async () => {
    const { ok, lines } = await check(async () => { throw new TypeError('fetch failed'); });
    expect(ok).toBe(false);
    expect(lines.join('\n')).toMatch(/AI_BASE_URL/);
  });
  test('a gateway that cannot list its models is still tried', async () => {
    expect((await check(gateway(['Big'], '{}', 404))).ok).toBe(true);
  });
});
