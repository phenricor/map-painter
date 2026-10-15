// HTTP API (docs/01 § 1 "Servidor"): LLM proxy (keeps the API key), usage counter, saves, static web app.
// INVARIANT (docs/04 § 1, docs/05 § 2): the server only returns proposals/inclinations. It never applies
// effects and never decides diplomatic acceptance — the engine (in the browser Worker) does.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono, type Context } from 'hono';
import {
  AnthropicBackend,
  FakeBackend,
  LlmCallError,
  MODELS,
  PRICES,
  PROMPT_VERSIONS,
  audienceReply,
  politicsAudience,
  audienceFrame,
  chronicleChapter,
  pressEdition,
  livesChapter,
  sceneText,
  directorBlocs,
  cabinetMinutes,
  warCommission,
  directorAdvisor,
  directorIntervene,
  directorCompile,
  directorPropose,
  directorRetcon,
  draftToAmbition,
  type CompileContext,
  type LlmBackend,
} from '@mp/llm';
import { appendFeatureRequest, appendUsage, ClaudeCliBackend, featureRequestsPath, loadFixtures, readFeatureRequests, readUsage } from '@mp/llm/node';
import { deleteSave, listSaves, readSave, writeSave } from './saves';
import { runLlmTool } from '@mp/engine';
import type { GameState } from '@mp/shared';
import { appendTrace, createJob, failInterruptedJobs, listJobs, readJob, readTrace, traceIdOf, updateJob } from './llm-store';

export const VERSION = process.env.MP_VERSION ?? '0.1.0';

export interface AppOptions {
  apiKey?: string;
  fake?: boolean;
  /** directory of the built web app (default apps/web/dist) */
  webDist?: string;
  /** run LLM calls through the local Claude Code CLI (`claude -p`) with the user's subscription */
  claudeCli?: boolean;
  /** inject a backend (tests) */
  backend?: LlmBackend | null;
}

export function backendFromEnv(opts: AppOptions): LlmBackend | null {
  if (opts.backend !== undefined) return opts.backend;
  if (opts.fake) return new FakeBackend(loadFixtures(), appendUsage);
  if (opts.claudeCli) return new ClaudeCliBackend({ onUsage: appendUsage });
  if (opts.apiKey) return new AnthropicBackend({ apiKey: opts.apiKey, onUsage: appendUsage, structured: process.env.MP_LLM_STRUCTURED === 'tool' ? 'tool' : 'output_config' });
  return null;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

/** spec 0.10.1 ia-1: how long a finished LLM reply is kept for a repeat with the same id, and how many */
const REPLY_TTL_MS = 10 * 60_000;
const REPLY_MAX = 300;

type Body = Record<string, unknown>;
async function body(c: Context): Promise<Body> {
  try {
    const j = await c.req.json();
    return j && typeof j === 'object' ? (j as Body) : {};
  } catch {
    return {};
  }
}
const meta = (c: Context, b: Body) => ({ game: (typeof b.game === 'string' ? b.game : undefined) ?? c.req.header('x-mp-game') ?? undefined });

/** spec 0.19.0 aud-1: a failed call leaves its error in the process too */
function traceFailure(c: Context, e: unknown) {
  const req = c.req.header('x-mp-req');
  if (!req) return;
  try {
    appendTrace(traceIdOf(req), c.req.header('x-mp-game') ?? '', { at: Date.now(), fn: c.req.path.replace('/api/llm/', ''), steps: [{ kind: 'note', t: 0, name: 'erro', text: String((e as Error).message ?? e).slice(0, 2000) }] });
  } catch {
    /* the audit never breaks a call */
  }
}

function fail(c: Context, e: unknown) {
  traceFailure(c, e);
  if (e instanceof LlmCallError) {
    console.warn(`[llm] ${c.req.path}: ${e.code} — ${e.message}`);
    return c.json({ error: e.code, message: e.message }, e.status as 400 | 502 | 503);
  }
  console.error(`[llm] ${c.req.path}:`, e);
  return c.json({ error: 'internal', message: (e as Error).message }, 502);
}

export function createApp(opts: AppOptions = {}) {
  const backend = backendFromEnv(opts);
  const mode = !backend ? 'off' : backend.kind === 'fake' ? 'fake' : backend.kind === 'claude-cli' ? 'claude-cli' : 'live';
  const app = new Hono();

  /** Telemetry for the client's AI log (kept in the save): model, cost, tokens, attempts and server time of a call. */
  const usageHeaders = (c: Context, r: { model: string; attempts: number; usage: { usd: number; estimatedUsd?: number; input_tokens: number; output_tokens: number }[]; trace?: unknown[] }, t0: number) => {
    // spec 0.19.0 aud-1: the call's process, under its id without the round (the magnifier reads it)
    const req = c.req.header('x-mp-req');
    if (req && r.trace) {
      try {
        appendTrace(traceIdOf(req), c.req.header('x-mp-game') ?? '', { at: t0, fn: c.req.path.replace('/api/llm/', ''), steps: r.trace });
        c.header('x-mp-trace', traceIdOf(req));
      } catch {
        /* the audit never breaks a call */
      }
    }
    const sum = (k: 'usd' | 'input_tokens' | 'output_tokens') => r.usage.reduce((a, u) => a + (Number(u[k]) || 0), 0);
    const est = r.usage.reduce((a, u) => a + (Number(u.estimatedUsd) || 0), 0);
    c.header('x-mp-model', r.model);
    c.header('x-mp-attempts', String(r.attempts));
    c.header('x-mp-usd', sum('usd').toFixed(6));
    if (est) c.header('x-mp-usd-est', est.toFixed(6));
    c.header('x-mp-tokens', `${sum('input_tokens')}/${sum('output_tokens')}`);
    c.header('x-mp-ms', String(Date.now() - t0));
    c.header('access-control-expose-headers', 'x-mp-model, x-mp-attempts, x-mp-usd, x-mp-usd-est, x-mp-tokens, x-mp-ms, x-mp-trace');
  };
  const needLlm = (c: Context) => (backend ? null : c.json({ error: 'no_llm', message: 'Servidor sem ANTHROPIC_API_KEY (ou MP_FAKE_LLM=1).' }, 503));
  /** spec 0.10.0 llm-3: engine tools the client runs; the claude -p backend has no way back to the client */
  const clientTools = (b: Record<string, unknown>) => {
    const ct = b.clientTools as { defs?: unknown; transcript?: unknown; results?: unknown } | undefined;
    if (!ct || !Array.isArray(ct.defs) || backend?.kind === 'claude-cli') return undefined;
    return {
      defs: (ct.defs as never[]).slice(0, 40),
      transcript: Array.isArray(ct.transcript) ? (ct.transcript as unknown[]).slice(0, 16) : [],
      results: Array.isArray(ct.results) ? (ct.results as { id: string; content: string }[]).slice(0, 12).map((r) => ({ id: String(r.id), content: String(r.content ?? '').slice(0, 8000) })) : [],
    };
  };
  /** 0.17.5: the map snapshot for the Director's lookups in the claude -p mode (consulted by tools, never put in the prompt) */
  const worldOf = (b: Record<string, unknown>) => {
    const w = b.world as { provinces?: unknown; states?: unknown } | undefined;
    return w && Array.isArray(w.provinces) && Array.isArray(w.states) ? (w as never) : undefined;
  };
  /** a paused call (the model asked for tools): the client runs them and calls again */
  const pendingReply = (c: Context, r: { pending?: unknown }) => (r.pending ? c.json({ pending: r.pending }) : null);

  // ------------------------------------------------------------------ status
  app.get('/api/health', (c) => c.json({ ok: true, llm: !!backend, mode, models: MODELS, prices: PRICES, version: VERSION, prompts: PROMPT_VERSIONS }));
  app.get('/api/usage', (c) => c.json(readUsage(c.req.query('game') || undefined)));

  // ------------------------------------------------------------------ LLM
  // spec 0.10.1 ia-1: a call with an id (x-mp-req) runs once. A phone that switched apps loses the connection, not the
  // answer: the repeat with the same id gets the stored reply, or waits for the one still being written. Only answers
  // that worked are kept (a failure runs again on the repeat); they live 10 minutes.
  const replies = new Map<string, { at: number; done: Promise<{ status: number; body: string; headers: [string, string][] } | null> }>();
  app.use('/api/llm/*', async (c, next) => {
    const id = c.req.header('x-mp-req');
    if (c.req.method !== 'POST' || !id || id.length > 120) return next();
    const now = Date.now();
    for (const [k, v] of replies) if (now - v.at > REPLY_TTL_MS) replies.delete(k);
    const hit = replies.get(id);
    if (hit) {
      const s = await hit.done;
      if (s) return new Response(s.body, { status: s.status, headers: s.headers });
    }
    let settle!: (s: { status: number; body: string; headers: [string, string][] } | null) => void;
    replies.set(id, { at: now, done: new Promise((r) => (settle = r)) });
    while (replies.size > REPLY_MAX) replies.delete(replies.keys().next().value!);
    try {
      await next();
      const ok = c.res.status < 400;
      settle(ok ? { status: c.res.status, body: await c.res.clone().text(), headers: [...c.res.headers] } : null);
      if (!ok) replies.delete(id);
    } catch (e) {
      settle(null);
      replies.delete(id);
      throw e;
    }
  });
  app.post('/api/llm/director/propose', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    try {
      const t0 = Date.now();
      const r = await directorPropose(backend!, b.request as never, meta(c, b));
      usageHeaders(c, r, t0);
      return c.json({ proposal: r.value, model: r.model, attempts: r.attempts });
    } catch (e) {
      return fail(c, e);
    }
  });

  app.post('/api/llm/director/compile', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    let context = b.context as CompileContext | undefined;
    if (!context) {
      // legacy body: { request: { payload: { text, state, date } } } — no briefing available
      const p = (b.request as { payload?: { text?: string; state?: string; date?: { year: number; month: number } } } | undefined)?.payload;
      if (p?.text && p.state) {
        const d = p.date ?? { year: 1840, month: 1 };
        context = { text: p.text, state: p.state, stateName: p.state, date: `${d.month}/${d.year}`, dateShort: d, worldSummary: '(resumo indisponível)', anchors: '(ids indisponíveis: use apenas ids que você conhece com certeza)' };
      }
    }
    if (!context) return c.json({ error: 'bad_request', message: 'esperado { context } (GameHost.compileContext)' }, 400);
    try {
      const feedback = Array.isArray(b.feedback) ? (b.feedback as unknown[]).map(String) : undefined;
      const t0 = Date.now();
      const r = await directorCompile(backend!, context, { feedback, instruction: typeof b.instruction === 'string' ? b.instruction : undefined }, meta(c, b));
      usageHeaders(c, r, t0);
      return c.json({ ambition: draftToAmbition(r.value, context), draft: r.value, model: r.model });
    } catch (e) {
      return fail(c, e);
    }
  });

  app.post('/api/llm/audience', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    if (!b.context) return c.json({ error: 'bad_request', message: 'esperado { context, history, message } (GameHost.audienceContext)' }, 400);
    try {
      const t0 = Date.now();
      const r = await audienceReply(backend!, { context: b.context as never, history: (Array.isArray(b.history) ? b.history : []) as never, message: String(b.message ?? ''), mood: typeof b.mood === 'string' ? b.mood : undefined, clientTools: clientTools(b) }, meta(c, b));
      usageHeaders(c, r, t0);
      const p = pendingReply(c, r);
      if (p) return p;
      // an inclination only: the engine clamps it (clampAudienceReply) and decides acceptance
      return c.json(r.value);
    } catch (e) {
      return fail(c, e);
    }
  });

  // internal audience (docs/03 § 3.7.6): a party or group leader answers; a deal uses the engine's menu ids only
  app.post('/api/llm/politics', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    if (!b.context) return c.json({ error: 'bad_request', message: 'esperado { context, history, message } (GameHost.politicsAudienceContext)' }, 400);
    try {
      const t0 = Date.now();
      const r = await politicsAudience(backend!, { context: b.context as never, history: (Array.isArray(b.history) ? b.history : []) as never, message: String(b.message ?? ''), mood: typeof b.mood === 'string' ? b.mood : undefined }, meta(c, b));
      usageHeaders(c, r, t0);
      return c.json(r.value);
    } catch (e) {
      return fail(c, e);
    }
  });

  // open agenda: the player's words framed as a package of asks (the engine judges it, the player confirms it)
  app.post('/api/llm/audience/frame', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    if (!b.context) return c.json({ error: 'bad_request', message: 'esperado { context, message, menu } (GameHost.audienceContext + agendaMenu)' }, 400);
    try {
      const t0 = Date.now();
      const r = await audienceFrame(backend!, { context: b.context as never, message: String(b.message ?? ''), menu: String(b.menu ?? ''), model: typeof b.model === 'string' ? b.model : undefined }, meta(c, b));
      usageHeaders(c, r, t0);
      return c.json(r.value);
    } catch (e) {
      return fail(c, e);
    }
  });

  app.post('/api/llm/chronicle/chapter', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    try {
      const t0 = Date.now();
      const r = await chronicleChapter(backend!, b.request as never, meta(c, b));
      usageHeaders(c, r, t0);
      return c.json({ prose: r.value.prose, title: r.value.title, memory: r.value.memory ?? [] });
    } catch (e) {
      return fail(c, e);
    }
  });

  // spec 0.16.0 jor-5 / vid-2 / cen-2: the yearly papers, the lives, the scenes (ids the model gets wrong are mapped
  // by order onto the request's: the engine keeps its own ids)
  app.post('/api/llm/press/edition', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    try {
      const t0 = Date.now();
      const r = await pressEdition(backend!, b.request as never, meta(c, b));
      usageHeaders(c, r, t0);
      const want = ((b.request as { payload?: { papers?: { id: string }[] } })?.payload?.papers ?? []).map((p) => p.id);
      const papers = r.value.papers.map((p, i) => ({ ...p, id: want.includes(p.id) ? p.id : (want[i] ?? p.id) }));
      return c.json({ papers });
    } catch (e) {
      return fail(c, e);
    }
  });
  app.post('/api/llm/lives/chapter', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    try {
      const t0 = Date.now();
      const r = await livesChapter(backend!, b.request as never, meta(c, b));
      usageHeaders(c, r, t0);
      const want = ((b.request as { payload?: { lives?: { id: string }[] } })?.payload?.lives ?? []).map((l) => l.id);
      const lives = r.value.lives.map((l, i) => ({ ...l, id: want.includes(l.id) ? l.id : (want[i] ?? l.id) })).filter((l) => want.includes(l.id));
      return c.json({ lives });
    } catch (e) {
      return fail(c, e);
    }
  });
  app.post('/api/llm/scene/text', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    try {
      const t0 = Date.now();
      const r = await sceneText(backend!, b.request as never, meta(c, b));
      usageHeaders(c, r, t0);
      return c.json(r.value);
    } catch (e) {
      return fail(c, e);
    }
  });

  // spec 0.6.0 blk-12: the AI blocs' yearly agenda
  app.post('/api/llm/director/blocs', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    try {
      const t0 = Date.now();
      const r = await directorBlocs(backend!, b.request as never, meta(c, b));
      usageHeaders(c, r, t0);
      return c.json({ result: r.value, model: r.model, attempts: r.attempts });
    } catch (e) {
      return fail(c, e);
    }
  });

  // spec 0.8.0 gab-8: the council's minutes (the engine validates and cuts)
  app.post('/api/llm/cabinet/minutes', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    try {
      const t0 = Date.now();
      const r = await cabinetMinutes(backend!, b.request as never, meta(c, b));
      usageHeaders(c, r, t0);
      return c.json({ result: r.value, model: r.model, attempts: r.attempts });
    } catch (e) {
      return fail(c, e);
    }
  });

  // spec 0.18.0 com-1..com-3: the War Commission (client tool loop like the advisor; the engine validates the plan)
  app.post('/api/llm/war/commission', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    try {
      const history = Array.isArray(b.history) ? (b.history as { who: string; text: string }[]).slice(-6).map((t) => ({ who: t.who === 'me' ? ('me' as const) : ('minister' as const), text: String(t.text ?? '').slice(0, 1200) })) : [];
      const t0 = Date.now();
      const r = await warCommission(backend!, { context: String(b.context ?? '').slice(0, 20000), question: String(b.question ?? '').slice(0, 1200), history, model: typeof b.model === 'string' ? b.model : undefined, clientTools: clientTools(b) }, meta(c, b));
      usageHeaders(c, r, t0);
      const p = pendingReply(c, r);
      if (p) return p;
      return c.json(r.value);
    } catch (e) {
      return fail(c, e);
    }
  });

  app.post('/api/llm/director/advisor', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    try {
      const t0 = Date.now();
      const r = await directorAdvisor(backend!, { briefing: b.briefing as never, question: String(b.question ?? ''), model: typeof b.model === 'string' ? b.model : undefined, menu: typeof b.menu === 'string' ? b.menu.slice(0, 16000) : undefined, clientTools: clientTools(b), world: worldOf(b) }, meta(c, b));
      usageHeaders(c, r, t0);
      const p = pendingReply(c, r);
      if (p) return p;
      return c.json({ text: r.value.text, speaker: r.value.speaker, actions: r.value.actions ?? [], orders: r.value.orders ?? [], featureRequest: r.value.featureRequest });
    } catch (e) {
      return fail(c, e);
    }
  });

  app.post('/api/llm/director/intervene', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    try {
      const history = Array.isArray(b.history) ? (b.history as { who: string; text: string }[]).slice(-8).map((t) => ({ who: t.who === 'director' ? ('director' as const) : ('player' as const), text: String(t.text ?? '').slice(0, 1200) })) : [];
      const t0 = Date.now();
      const r = await directorIntervene(
        backend!,
        { briefing: b.briefing as never, menu: String(b.menu ?? '').slice(0, 20000), request: String(b.request ?? '').slice(0, 1200), history, session: typeof b.session === 'string' ? b.session.slice(0, 6000) : undefined, model: typeof b.model === 'string' ? b.model : undefined, clientTools: clientTools(b), world: worldOf(b) },
        meta(c, b),
      );
      usageHeaders(c, r, t0);
      const p = pendingReply(c, r);
      if (p) return p;
      return c.json(r.value);
    } catch (e) {
      return fail(c, e);
    }
  });

  app.post('/api/llm/director/retcon', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    try {
      const t0 = Date.now();
      const r = await directorRetcon(backend!, b.request as never, meta(c, b));
      usageHeaders(c, r, t0);
      return c.json(r.value);
    } catch (e) {
      return fail(c, e);
    }
  });

  // ------------------------------------------------------------------ process audit (spec 0.19.0 aud-1)
  app.get('/api/llm/trace/:id', (c) => {
    try {
      const t = readTrace(c.req.param('id'));
      return t ? c.json(t) : c.json({ error: 'not_found' }, 404);
    } catch (e) {
      return c.json({ error: 'internal', message: (e as Error).message }, 500);
    }
  });
  /** the client's own steps (the engine tools it ran between rounds) */
  app.post('/api/llm/trace/:id/steps', async (c) => {
    const b = await body(c);
    try {
      appendTrace(c.req.param('id'), c.req.header('x-mp-game') ?? '', { at: Number(b.at) || Date.now(), fn: 'motor (no aparelho)', steps: Array.isArray(b.steps) ? (b.steps as unknown[]).slice(0, 40) : [] });
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ error: 'internal', message: (e as Error).message }, 500);
    }
  });

  // ------------------------------------------------------------------ jobs (spec 0.19.0 ses-1)
  // A job is one AI call that runs here to the end, tool rounds included (the engine tools run on the state the
  // client sent), so the player can leave the screen or the app. Pending → running → delivered | failed → seen.
  let swept = false;
  const sweep = () => {
    if (swept) return;
    swept = true;
    failInterruptedJobs();
  };
  const runJob = async (id: string, game: string, route: string, first: Record<string, unknown>, state: GameState | undefined) => {
    const t0 = Date.now();
    let reqBody = first;
    try {
      updateJob(id, { status: 'running' });
      for (let round = 0; ; round++) {
        const res = await app.request(route, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mp-req': `${id}-${round}`, 'x-mp-game': game }, body: JSON.stringify(reqBody) });
        const text = await res.text();
        let data: Record<string, unknown> | undefined;
        try {
          data = JSON.parse(text) as Record<string, unknown>;
        } catch {
          data = undefined;
        }
        if (!res.ok || !data) throw new Error((data?.message as string | undefined) ?? `servidor respondeu ${res.status}`);
        const pending = data.pending as { calls: { id: string; name: string; input: Record<string, unknown> }[]; transcript: unknown[] } | undefined;
        if (pending && reqBody.clientTools && state && round < 6) {
          const s0 = Date.now();
          const steps: unknown[] = [];
          const results = pending.calls.map((call) => {
            const c0 = Date.now();
            const content = runLlmTool(state, call.name, call.input ?? {});
            steps.push({ kind: 'tool_result', t: c0 - s0, ms: Date.now() - c0, name: call.name, chars: content.length, text: content.slice(0, 4000) });
            return { id: call.id, content };
          });
          appendTrace(id, game, { at: s0, fn: 'motor (no servidor)', steps });
          reqBody = { ...reqBody, clientTools: { ...(reqBody.clientTools as object), transcript: pending.transcript, results } };
          continue;
        }
        updateJob(id, { status: 'delivered', result: data, ms: Date.now() - t0 });
        return;
      }
    } catch (e) {
      updateJob(id, { status: 'failed', error: (e as Error).message.slice(0, 500), ms: Date.now() - t0 });
    }
  };
  app.post('/api/llm/jobs', async (c) => {
    const no = needLlm(c);
    if (no) return no;
    const b = await body(c);
    const route = String(b.route ?? '');
    if (!/^\/api\/llm\/[a-z.\/]+$/.test(route) || route.startsWith('/api/llm/jobs') || route.startsWith('/api/llm/trace')) return c.json({ error: 'bad_request', message: 'rota inválida' }, 400);
    if (!b.body || typeof b.body !== 'object') return c.json({ error: 'bad_request', message: 'pedido sem corpo' }, 400);
    try {
      sweep();
      const game = c.req.header('x-mp-game') ?? String(b.game ?? '');
      const id = `job${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      const job = createJob({ id, game, kind: String(b.kind ?? 'llm'), ref: String(b.ref ?? ''), label: String(b.label ?? '') });
      const state = b.state && typeof b.state === 'object' ? (b.state as GameState) : undefined;
      void runJob(id, game, route, b.body as Record<string, unknown>, state);
      return c.json(job);
    } catch (e) {
      return c.json({ error: 'internal', message: (e as Error).message }, 500);
    }
  });
  app.get('/api/llm/jobs', (c) => {
    try {
      sweep();
      const ids = (c.req.query('ids') ?? '').split(',').filter(Boolean);
      return c.json(listJobs(c.req.query('game') ?? c.req.header('x-mp-game') ?? '', ids));
    } catch (e) {
      return c.json({ error: 'internal', message: (e as Error).message }, 500);
    }
  });
  app.get('/api/llm/jobs/:id', (c) => {
    try {
      const j = readJob(c.req.param('id'));
      return j ? c.json(j) : c.json({ error: 'not_found' }, 404);
    } catch (e) {
      return c.json({ error: 'internal', message: (e as Error).message }, 500);
    }
  });
  app.post('/api/llm/jobs/:id/seen', (c) => {
    try {
      const j = readJob(c.req.param('id'));
      if (!j) return c.json({ error: 'not_found' }, 404);
      if (j.status === 'delivered') updateJob(j.id, { status: 'seen' });
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ error: 'internal', message: (e as Error).message }, 500);
    }
  });

  // engine LlmRequest fns without a server function yet (routine.*): answer 501 so the client falls back
  app.post('/api/llm/*', (c) => c.json({ error: 'not_implemented', message: `função ${c.req.path} não implementada` }, 501));

  // ------------------------------------------------------------------ feature requests (out of game)
  // Something the player wanted that the game does not offer, filed from a conversation (or by hand).
  // Appended to ~/.map-painter/feature-requests.jsonl, to be read by the developer or a coding agent.
  app.post('/api/feedback', async (c) => {
    const b = await body(c);
    const summary = String(b.summary ?? '').trim().slice(0, 200);
    const detail = String(b.detail ?? '').trim().slice(0, 2000);
    if (!summary) return c.json({ error: 'bad_request', message: 'esperado { summary, detail? }' }, 400);
    const g = (b.game ?? {}) as Record<string, unknown>;
    appendFeatureRequest({
      ts: new Date().toISOString(),
      source: String(b.source ?? 'manual').slice(0, 40),
      summary,
      detail,
      playerText: b.playerText ? String(b.playerText).slice(0, 2000) : undefined,
      game: { state: g.state ? String(g.state).slice(0, 10) : undefined, date: g.date ? String(g.date).slice(0, 40) : undefined, turn: Number.isFinite(Number(g.turn)) ? Number(g.turn) : undefined, version: VERSION },
    });
    return c.json({ ok: true, file: featureRequestsPath() });
  });
  app.get('/api/feedback', (c) => c.json(readFeatureRequests()));

  // ------------------------------------------------------------------ saves
  const savesError = (c: Context, e: unknown) => c.json({ error: 'saves', message: (e as Error).message }, 500);
  app.get('/api/saves', (c) => {
    try {
      return c.json(listSaves());
    } catch (e) {
      return savesError(c, e);
    }
  });
  app.post('/api/saves', async (c) => {
    const b = await body(c);
    if (!b.file || typeof b.file !== 'object') return c.json({ error: 'bad_request', message: 'save sem conteúdo' }, 400);
    try {
      return c.json(writeSave(b.file, { kind: b.kind === 'auto' ? 'auto' : 'manual', label: typeof b.label === 'string' ? b.label : undefined }));
    } catch (e) {
      const m = (e as Error).message;
      return /save sem/.test(m) ? c.json({ error: 'bad_request', message: m }, 400) : savesError(c, e);
    }
  });
  app.get('/api/saves/:id', (c) => {
    try {
      const s = readSave(Number(c.req.param('id')));
      return s === null ? c.json({ error: 'not_found' }, 404) : c.json(s as object);
    } catch (e) {
      return savesError(c, e);
    }
  });
  app.delete('/api/saves/:id', (c) => {
    try {
      return deleteSave(Number(c.req.param('id'))) ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404);
    } catch (e) {
      return savesError(c, e);
    }
  });

  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

  // ------------------------------------------------------------------ static web app
  const dist = resolve(opts.webDist ?? join(fileURLToPath(new URL('.', import.meta.url)), '../../web/dist'));
  app.get('*', (c) => {
    if (!existsSync(join(dist, 'index.html'))) return c.text('Web app não compilada: rode `pnpm build` (ou use `pnpm dev`).', 404);
    const rel = normalize(decodeURIComponent(c.req.path)).replace(/^([/\\])+/, '');
    let file = join(dist, rel);
    if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html');
    const type = MIME[extname(file)] ?? 'application/octet-stream';
    const cache = file.includes(`${join(dist, 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
    return c.body(readFileSync(file), 200, { 'content-type': type, 'cache-control': cache });
  });

  return { app, mode };
}
