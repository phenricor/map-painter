// pnpm server → http://localhost:8787 (PORT). ANTHROPIC_API_KEY for live calls; MP_LLM_BACKEND=claude-cli uses the
// local Claude Code login (subscription); MP_FAKE_LLM=1 answers from fixtures.
import { serve } from '@hono/node-server';
import { createApp } from './app';

const port = Number(process.env.PORT ?? 8787);
const { app, mode } = createApp({ apiKey: process.env.ANTHROPIC_API_KEY, fake: process.env.MP_FAKE_LLM === '1', claudeCli: process.env.MP_LLM_BACKEND === 'claude-cli' });

serve({ fetch: app.fetch, port }, (info) => {
  const how = mode === 'live' ? 'LLM ao vivo (API)' : mode === 'claude-cli' ? 'LLM pela assinatura (claude -p)' : mode === 'fake' ? 'LLM falso (fixtures)' : 'sem LLM (modo offline)';
  console.log(`map-painter server em http://localhost:${info.port} — ${how}`);
});
