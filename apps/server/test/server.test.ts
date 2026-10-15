// In-process HTTP tests of the server in fake-LLM mode (fixtures only, no network).
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { GameHost } from '@mp/engine';
import { FakeBackend, LlmCallError, type LlmBackend } from '@mp/llm';
import { loadFixtures } from '@mp/llm/node';
import { createApp } from '../src/app';

const js = async (r: Response | Promise<Response>): Promise<any> => (await r).json();

let host: GameHost;
beforeAll(() => {
  process.env.MP_HOME = mkdtempSync(join(tmpdir(), 'mp-server-'));
  host = new GameHost();
  host.newGame({ seed: 'server-test', playerState: 'SAR' });
  host.act({ type: 'llm.available', on: true });
});

const post = (app: ReturnType<typeof createApp>['app'], path: string, body: unknown) => app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('server (fake LLM)', () => {
  const { app } = createApp({ backend: new FakeBackend(loadFixtures()), webDist: '/nonexistent' });

  it('health reports llm + models', async () => {
    const j = await js(app.request('/api/health'));
    expect(j).toMatchObject({ ok: true, llm: true, mode: 'fake' });
    expect(j.models).toContain('claude-opus-5-5');
  });

  it('director.propose → { proposal } that the engine accepts', async () => {
    const req = { id: 'dir_t', fn: 'director.propose', turn: 0, payload: { briefing: host.briefing(), model: 'claude-opus-5-5' } };
    const r = await post(app, '/api/llm/director/propose', { request: req });
    expect(r.status).toBe(200);
    const { proposal } = await js(r);
    expect(proposal.opportunities.length).toBeGreaterThan(0);
  });

  it('feature requests: the advisor can flag one; /api/feedback appends it to a JSONL file the developer reads', async () => {
    // the second advisor fixture asks for a map mode the game does not have
    let fr: { summary: string; detail: string } | undefined;
    for (let i = 0; i < 2 && !fr; i++) {
      const j = await js(post(app, '/api/llm/director/advisor', { briefing: host.briefing(), question: 'Quero ver as ferrovias no mapa' }));
      fr = j.featureRequest;
    }
    expect(fr?.summary).toMatch(/ferrovias/);
    expect((await post(app, '/api/feedback', { summary: '' })).status).toBe(400);
    const r = await js(post(app, '/api/feedback', { ...fr, source: 'advisor', playerText: 'Quero ver as ferrovias no mapa', game: { state: 'SAR', date: 'janeiro de 1840', turn: 0 } }));
    expect(r.ok).toBe(true);
    expect(r.file).toContain('feature-requests.jsonl');
    const list = await js(app.request('/api/feedback'));
    expect(list.at(-1)).toMatchObject({ source: 'advisor', summary: fr!.summary, game: { state: 'SAR', turn: 0 } });
  });

  it('director.compile → Ambition accepted by validateAmbition and ambition.set', async () => {
    const r = await post(app, '/api/llm/director/compile', { context: host.compileContext('Quero a Itália') });
    const { ambition } = await js(r);
    expect(ambition).toMatchObject({ owner: 'SAR', status: 'active', progress: 0 });
    expect(ambition.id).toMatch(/^player\./);
    expect(host.validateAmbition(ambition).ok).toBe(true);
  });

  it('audience → AudienceReply; the engine still clamps it', async () => {
    const ctx = host.audienceContext('FRA', 'alliance', host.state.states.FRA.ruler);
    const r = await post(app, '/api/llm/audience', { context: ctx, history: [], message: 'Saboia e Nice.' });
    const rep = await js(r);
    expect(rep.delta).toBeGreaterThanOrEqual(-5);
    expect(rep.delta).toBeLessThanOrEqual(5);
    expect(rep).not.toHaveProperty('accepted');
  });

  it('chapter / advisor / retcon', async () => {
    const ch = await js(post(app, '/api/llm/chronicle/chapter', { request: { payload: { year: 1840, log: [], state: 'Sardenha' } } }));
    expect(ch.title).toBeTruthy();
    expect(ch.prose.length).toBeGreaterThan(100);
    const adv = await js(post(app, '/api/llm/director/advisor', { briefing: host.briefing(), question: 'E agora?' }));
    expect(adv.text).toBeTruthy();
    const rc = await js(post(app, '/api/llm/director/retcon', { request: { payload: { diff: 'x', briefing: host.briefing() } } }));
    expect(rc.proposal.opportunities).toEqual([]);
    expect(rc.narration).toBeTruthy();
  });

  it('usage is recorded and summarized', async () => {
    const { app: a2 } = createApp({ fake: true, webDist: '/nonexistent' });
    await post(a2, '/api/llm/director/advisor', { briefing: host.briefing(), question: 'E agora?', game: 'g-usage' });
    const u = await js(a2.request('/api/usage?game=g-usage'));
    expect(u).toMatchObject({ calls: 1, totalUsd: 0 });
    expect(u.byFn['director.advisor'].calls).toBe(1);
  });

  it('LLM responses carry call telemetry headers (model, cost, tokens, attempts, server time) for the AI log', async () => {
    const req = { id: 'dir_h', fn: 'director.propose', turn: 0, payload: { briefing: host.briefing(), model: 'claude-opus-5-5' } };
    const r = await post(app, '/api/llm/director/propose', { request: req });
    expect(r.status).toBe(200);
    expect(r.headers.get('x-mp-model')).toBeTruthy();
    expect(Number(r.headers.get('x-mp-attempts'))).toBeGreaterThanOrEqual(1);
    expect(r.headers.get('x-mp-usd')).toMatch(/^\d+\.\d+$/);
    expect(r.headers.get('x-mp-tokens')).toMatch(/^\d+\/\d+$/);
    expect(Number(r.headers.get('x-mp-ms'))).toBeGreaterThanOrEqual(0);
  });

  it('saves live in SQLite: manual saves add rows, the autosaves rotate over three rows per campaign, legacy files are imported', async () => {
    // a save from an earlier version, before the database exists
    const dir = join(process.env.MP_HOME!, 'saves');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'antigo-20260101-120000.mps.gz'), gzipSync(Buffer.from(JSON.stringify(host.save()))));

    const a = await js(post(app, '/api/saves', { file: host.save() }));
    expect(a).toMatchObject({ kind: 'manual', state: 'SAR', stateName: 'Sardenha-Piemonte', date: 'jan 1840', turn: 0 });
    const b = await js(post(app, '/api/saves', { file: host.save(), label: 'Antes da guerra' }));
    expect(b.id).not.toBe(a.id);
    expect(b.label).toBe('Antes da guerra');
    // three autosave cycles leave three distinct rows (spec 0.5.0 ui-10); the fourth overwrites the oldest
    const autos = [];
    for (let i = 0; i < 4; i++) {
      if (i) host.advance(1, false);
      autos.push(await js(post(app, '/api/saves', { file: host.save(), kind: 'auto' })));
    }
    expect(new Set(autos.slice(0, 3).map((x) => x.id)).size).toBe(3);
    const auto2 = autos[3];
    expect(auto2.id).toBe(autos[0].id); // rotated: the oldest row was overwritten, not a fourth one added
    expect(auto2.date).toBe('abr 1840');

    const list = await js(app.request('/api/saves'));
    expect(list.filter((x: { kind: string }) => x.kind === 'auto').map((x: { date: string }) => x.date)).toEqual(['abr 1840', 'mar 1840', 'fev 1840']);
    expect(list.some((x: { label: string }) => x.label === 'antigo-20260101-120000')).toBe(true);
    expect(list[0].id).toBe(auto2.id); // most recent first
    expect(list[0]).not.toHaveProperty('data');

    const back = await js(app.request(`/api/saves/${auto2.id}`));
    const h2 = new GameHost();
    h2.load(back);
    expect(h2.hash()).toBe(host.hash());

    expect((await app.request(`/api/saves/${a.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await app.request(`/api/saves/${a.id}`)).status).toBe(404);
    expect((await app.request('/api/saves/..%2F..%2Fetc%2Fpasswd')).status).toBe(404);
    expect((await post(app, '/api/saves', { file: { nope: 1 } })).status).toBe(400);
    expect(existsSync(join(process.env.MP_HOME!, 'map-painter.db'))).toBe(true);
  });
});

describe('subscription backend', () => {
  it('claudeCli → health mode "claude-cli" (the CLI is only spawned on an LLM call)', async () => {
    const prev = process.env.MP_HOME;
    process.env.MP_HOME = mkdtempSync(join(tmpdir(), 'mp-home-'));
    const { app, mode } = createApp({ claudeCli: true, webDist: '/nonexistent' });
    expect(mode).toBe('claude-cli');
    expect(await js(app.request('/api/health'))).toMatchObject({ llm: true, mode: 'claude-cli' });
    process.env.MP_HOME = prev;
  });
});

describe('server failures', () => {
  it('no backend → 503 on LLM endpoints, health llm:false', async () => {
    const { app } = createApp({ backend: null, webDist: '/nonexistent' });
    expect((await js(app.request('/api/health'))).llm).toBe(false);
    expect((await post(app, '/api/llm/director/propose', { request: {} })).status).toBe(503);
  });
  it('refusal / max_tokens / schema failures → 502', async () => {
    for (const code of ['refusal', 'max_tokens', 'schema'] as const) {
      const be: LlmBackend = {
        kind: 'fake',
        call: async () => {
          throw new LlmCallError(code, code);
        },
      };
      const { app } = createApp({ backend: be, webDist: '/nonexistent' });
      const r = await post(app, '/api/llm/director/propose', { request: { payload: { briefing: host.briefing() } } });
      expect(r.status).toBe(502);
      expect((await js(r)).error).toBe(code);
    }
  });
});

describe('ia-1 a call with an id runs once (spec 0.10.1)', () => {
  const counting = () => {
    const fake = new FakeBackend(loadFixtures());
    let calls = 0;
    const be: LlmBackend = {
      kind: 'fake',
      call: async (spec) => {
        calls++;
        await new Promise((r) => setTimeout(r, 30));
        return fake.call(spec);
      },
    };
    return { be, calls: () => calls };
  };
  const ask = (app: ReturnType<typeof createApp>['app'], id?: string) =>
    app.request('/api/llm/director/propose', { method: 'POST', headers: { 'content-type': 'application/json', ...(id ? { 'x-mp-req': id } : {}) }, body: JSON.stringify({ request: { id: 'dir_r', fn: 'director.propose', turn: 0, payload: { briefing: host.briefing(), model: 'claude-opus-5-5' } } }) });

  it('a repeat after the answer gets the stored reply; the model is called once', async () => {
    const c = counting();
    const { app } = createApp({ backend: c.be, webDist: '/nonexistent' });
    const a = await ask(app, 'req-1');
    const before = c.calls();
    const b = await ask(app, 'req-1');
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(await b.text()).toBe(await a.text());
    expect(c.calls()).toBe(before);
  });

  it('a repeat while the first is running waits for the same answer', async () => {
    const c = counting();
    const { app } = createApp({ backend: c.be, webDist: '/nonexistent' });
    const [a, b] = await Promise.all([ask(app, 'req-2'), ask(app, 'req-2')]);
    expect(await b.text()).toBe(await a.text());
    const one = c.calls();
    await ask(app, 'req-3');
    expect(c.calls()).toBe(one * 2);
  });

  it('without an id, every call runs', async () => {
    const c = counting();
    const { app } = createApp({ backend: c.be, webDist: '/nonexistent' });
    await ask(app);
    const one = c.calls();
    await ask(app);
    expect(c.calls()).toBe(one * 2);
  });

  it('a failure is not kept: the repeat runs again', async () => {
    let calls = 0;
    const be: LlmBackend = {
      kind: 'fake',
      call: async () => {
        calls++;
        throw new LlmCallError('refusal', 'refusal');
      },
    };
    const { app } = createApp({ backend: be, webDist: '/nonexistent' });
    expect((await ask(app, 'req-4')).status).toBe(502);
    const one = calls;
    expect((await ask(app, 'req-4')).status).toBe(502);
    expect(calls).toBe(one * 2);
  });
});

describe('ses-1/aud-1 jobs and the process of a call (spec 0.19.0)', () => {
  it('a job runs on the server to the end — the engine tools on the state it carried — and keeps its process', async () => {
    const fake = new FakeBackend(loadFixtures());
    let asked = 0;
    // the model asks for one engine tool, then answers with the recorded reply
    const be: LlmBackend = {
      kind: 'fake',
      call: async (spec) => {
        asked++;
        if (spec.clientTools && !spec.clientTools.results?.length)
          return { output: null, model: 'm', usage: { ts: '', fn: spec.fn, model: 'm', input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, usd: 0 }, pending: { calls: [{ id: 't1', name: 'estado', input: { estado: 'FRA' } }], transcript: [], hop: 1 }, trace: [{ kind: 'tool_call', t: 0, name: 'estado' }] };
        expect(spec.clientTools?.results?.[0].content).toMatch(/FRA|França/);
        return fake.call(spec);
      },
    };
    const { app } = createApp({ backend: be, webDist: '/nonexistent' });
    const ctx = host.interventionContext('Quero Milão');
    const r = await post(app, '/api/llm/jobs', { route: '/api/llm/director/intervene', kind: 'story', ref: 's1', label: 'Milão', body: { briefing: ctx.briefing, menu: ctx.menu, request: 'Quero Milão', clientTools: { defs: host.llmToolDefs(['estado']) } }, state: host.state });
    const job = await js(r);
    expect(job.status).toBe('pending');
    let info: any;
    for (let i = 0; i < 100; i++) {
      [info] = await js(app.request(`/api/llm/jobs?ids=${job.id}`));
      if (info.status === 'delivered' || info.status === 'failed') break;
      await new Promise((res) => setTimeout(res, 20));
    }
    expect(info.status, info.error).toBe('delivered');
    expect(asked).toBe(2);
    const full = await js(app.request(`/api/llm/jobs/${job.id}`));
    expect(full.result.reply).toBeTruthy();
    // the process: the model's call, the engine's answer (run here), the output
    const tr = await js(app.request(`/api/llm/trace/${job.id}`));
    const kinds = tr.rounds.flatMap((x: any) => x.steps.map((s: any) => s.kind));
    expect(kinds).toContain('tool_call');
    expect(kinds).toContain('tool_result');
    expect(kinds).toContain('output');
    await post(app, `/api/llm/jobs/${job.id}/seen`, {});
    expect((await js(app.request(`/api/llm/jobs/${job.id}`))).status).toBe('seen');
  });
});
