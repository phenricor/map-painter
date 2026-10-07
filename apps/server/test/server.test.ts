// In-process HTTP tests of the server in fake-LLM mode (fixtures only, no network).
import { mkdtempSync } from 'node:fs';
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

  it('saves round-trip (gzip) and reject path traversal', async () => {
    const s = await js(post(app, '/api/saves', { name: 'Sardenha 1840', file: host.save() }));
    expect(s.name).toMatch(/^sardenha-1840-\d{8}-\d{6}$/);
    const list = await js(app.request('/api/saves'));
    expect(list[0].name).toBe(s.name);
    const back = await js(app.request(`/api/saves/${s.name}`));
    const h2 = new GameHost();
    h2.load(back);
    expect(h2.hash()).toBe(host.hash());
    expect((await app.request('/api/saves/..%2F..%2Fetc%2Fpasswd')).status).toBe(404);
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
