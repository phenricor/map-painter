// pnpm server → http://localhost:8787 (PORT). ANTHROPIC_API_KEY for live calls; MP_LLM_BACKEND=claude-cli uses the
// local Claude Code login (subscription); MP_FAKE_LLM=1 answers from fixtures.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { dbPath, listSaves } from './saves';

// In the release bundle (tools/release) the web app and the fixtures sit next to this file.
declare const __MP_BUNDLE__: boolean | undefined;
const bundled = typeof __MP_BUNDLE__ !== 'undefined' && __MP_BUNDLE__;
const here = dirname(fileURLToPath(import.meta.url));
if (bundled && !process.env.MP_FIXTURES_DIR) process.env.MP_FIXTURES_DIR = join(here, 'fixtures');
const webDist = process.env.MP_WEB_DIST ?? (bundled ? join(here, 'web') : undefined);

// node:sqlite still prints an "experimental" warning on Node 22; the saves depend on it on purpose
const emitWarning = process.emitWarning.bind(process);
process.emitWarning = ((w: string | Error, ...rest: unknown[]) => {
  if (/SQLite/i.test(typeof w === 'string' ? w : w.message)) return;
  return (emitWarning as (...a: unknown[]) => void)(w, ...rest);
}) as typeof process.emitWarning;

const port = Number(process.env.PORT ?? 8787);
const { app, mode } = createApp({ apiKey: process.env.ANTHROPIC_API_KEY, fake: process.env.MP_FAKE_LLM === '1', claudeCli: process.env.MP_LLM_BACKEND === 'claude-cli', webDist });

serve({ fetch: app.fetch, port }, (info) => {
  const how = mode === 'live' ? 'LLM ao vivo (API)' : mode === 'claude-cli' ? 'LLM pela assinatura (claude -p)' : mode === 'fake' ? 'LLM falso (fixtures)' : 'sem LLM (modo offline)';
  console.log(`map-painter server em http://localhost:${info.port} — ${how}`);
  try {
    console.log(`Saves: ${dbPath()} (${listSaves().length} na base)`);
  } catch (e) {
    console.error(`Saves indisponíveis: ${(e as Error).message}`);
  }
  if (mode === 'off') console.log('Para ligar a IA: ANTHROPIC_API_KEY=… (API) ou MP_LLM_BACKEND=claude-cli (assinatura do Claude Code).');
});
