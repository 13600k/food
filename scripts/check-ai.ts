import { checkAi } from '../src/server/ai/check.ts';
import { aiSettings } from '../src/server/ai/config.ts';

const { ok, lines } = await checkAi(aiSettings(process.env));
console.log(lines.join('\n'));
process.exit(ok ? 0 : 1);
