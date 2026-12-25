import type { AiSettings } from './client.ts';

const DEFAULTS = {
  // Derby 2, on the tailnet.
  baseUrl: 'http://derby2.tailb804be.ts.net:8420/v1',
  model: 'qwen-3.8',
};

/** Where AI requests go and which model answers. Set these in .env; blank ones use the defaults. */
export function aiSettings(env: NodeJS.ProcessEnv): AiSettings {
  return {
    baseUrl: (env.AI_BASE_URL || DEFAULTS.baseUrl).replace(/\/+$/, ''),
    model: env.AI_MODEL || DEFAULTS.model,
    key: env.DERBY_API_KEY || '',
  };
}
