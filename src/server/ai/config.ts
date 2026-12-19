import type { AiSettings } from './client.ts';

const DEFAULTS = {
  // The tailnet address of mw1max. Its bare name resolves to a campus address on hightide.
  baseUrl: 'http://100.108.180.68:8787/v1',
  model: 'Qwen 3.8',
};

/** Where AI requests go and which model answers. Set these in .env; blank ones use the defaults. */
export function aiSettings(env: NodeJS.ProcessEnv): AiSettings {
  return {
    baseUrl: (env.AI_BASE_URL || DEFAULTS.baseUrl).replace(/\/+$/, ''),
    model: env.AI_MODEL || DEFAULTS.model,
    key: env.DERBY_API_KEY || '',
  };
}
