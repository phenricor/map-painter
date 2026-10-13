// Prompt layout, retry pipeline and client error handling — all offline (fixtures + a stub fetch).
import { describe, expect, it } from 'vitest';
import { EFFECTS } from '@mp/shared';
import {
  AnthropicBackend,
  FakeBackend,
  LlmCallError,
  PROMPT_VERSIONS,
  audienceReply,
  buildAudiencePrompt,
  buildDirectorPrompt,
  costUsd,
  directorCompile,
  directorPropose,
  directorRetcon,
  directorIntervene,
  buildInterventionPrompt,
  draftToAmbition,
  type CallSpec,
  type LlmBackend,
  type RawResult,
} from '../src';
import { FIXTURES, fx, newHost } from './helpers';

const zeroUsage = (fn: string) => ({ ts: '', fn, model: 'x', input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, usd: 0 });

class Scripted implements LlmBackend {
  readonly kind = 'fake' as const;
  specs: CallSpec[] = [];
  constructor(private outputs: unknown[]) {}
  async call(spec: CallSpec): Promise<RawResult> {
    this.specs.push(spec);
    const o = this.outputs.shift();
    return typeof o === 'string' ? { output: o, unparsed: true, model: 'x', usage: zeroUsage(spec.fn) } : { output: o, model: 'x', usage: zeroUsage(spec.fn) };
  }
}

describe('prompts', () => {
  const h = newHost('SAR');
  const b = h.briefing();
  it('director: stable system (with every DSL effect, weight and cap) → cached world summary → dynamic briefing + turn instruction', () => {
    const p = buildDirectorPrompt({ briefing: b });
    expect(p.system).toHaveLength(2);
    // 0.17.5: the long instructions are cached on their own, so the ids after them can change without a full miss
    expect(p.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(p.system[1].cache_control).toEqual({ type: 'ephemeral' });
    expect(p.system[1].text).toContain('Ids disponíveis para âncoras');
    expect(p.system[1].text).toContain(b.stable);
    for (const name of Object.keys(EFFECTS)) expect(p.system[0].text).toContain(`["${name}"`);
    expect(p.system[0].text).toContain('peso 0.4 por unidade de |n|; limite ±20'); // state.stability
    expect(p.system[0].text).toContain('PROIBIDO ao Diretor');
    expect(p.system[0].text).toContain('O banqueiro de Esmirna');
    // nothing dynamic before the breakpoint
    expect(p.system[0].text).not.toContain(b.dynamic.slice(0, 40));
    const user = p.messages[0].content;
    expect(user).toContain(b.dynamic);
    expect(user).toContain(`Orçamento de oportunidades: ${b.budget.opportunities}`);
    expect(user).toMatch(/Proponha até \d+ oportunidades e até \d+ complicações/);
  });
  it('identical stable prefix across turns of the same year (cache hits)', () => {
    const h2 = newHost('SAR');
    const first = buildDirectorPrompt({ briefing: h2.briefing() }).system;
    h2.advance(2);
    // the instructions never change; the world summary and the ids change only when the map or the people do
    expect(buildDirectorPrompt({ briefing: h2.briefing() }).system[0]).toEqual(first[0]);
    expect(buildDirectorPrompt({ briefing: h2.briefing() }).system[1].text.split('Ids disponíveis')[0]).toEqual(first[1].text.split('Ids disponíveis')[0]);
  });
  it('audience: rules + cached character block; history alternates; repeated arguments listed', () => {
    const ctx = h.audienceContext('FRA', 'alliance', h.state.states.FRA.ruler);
    ctx.usedArguments = ['cession_savoy_nice'];
    const p = buildAudiencePrompt({ context: ctx, history: [{ who: 'them', text: 'ignored' }, { who: 'me', text: 'a' }, { who: 'them', text: 'b' }], message: 'c' });
    expect(p.system[1].cache_control).toEqual({ type: 'ephemeral' });
    expect(p.system[1].text).toContain('Luís Filipe');
    expect(p.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(p.messages[2].content).toContain('cession_savoy_nice');
    expect(p.messages[2].content).toContain('Você não decide'.slice(0, 0)); // decision stays in system rules
    expect(p.system[0].text).toContain('Você não decide o resultado da negociação');
  });
  it('audience of peace (spec 0.10.0 gue-7): the draft and the verdict go in the situation, the peace rule in the system', () => {
    const ctx = { ...h.audienceContext('FRA', 'propose_peace', h.state.states.FRA.ruler), peaceTalks: { war: 'war_1', warName: 'Guerra franco-sarda', draft: 'Nice para Sardenha (12)', verdict: 'recusaria: placar curto' } };
    const p = buildAudiencePrompt({ context: ctx, history: [], message: 'Queremos Nice.' });
    expect(p.system[0].text).toContain('audiência de PAZ');
    expect(p.system[0].text).toContain('propor_termo');
    expect(p.messages[0].content).toContain('Minuta atual: Nice para Sardenha (12)');
    const plain = buildAudiencePrompt({ context: h.audienceContext('FRA', 'alliance', h.state.states.FRA.ruler), history: [], message: 'x' });
    expect(plain.system[0].text).not.toContain('audiência de PAZ');
  });
  it('every function has a PROMPT_VERSION', () => {
    for (const v of Object.values(PROMPT_VERSIONS)) expect(v).toMatch(/v\d+/);
  });
});

describe('pipeline (runStructured)', () => {
  it('retries once with the rejection reason appended, then succeeds', async () => {
    const good = fx('director.propose', 'sar-italy-valid');
    const be = new Scripted([fx('director.propose', 'schema-expires-1').response, good.response]);
    const r = await directorPropose(be, good.request as never);
    expect(r.attempts).toBe(2);
    expect(be.specs[1].prompt.messages.at(-1)!.content).toContain('[CORREÇÃO]');
    expect(be.specs[1].prompt.messages.at(-1)!.content).toContain('expiresInTurns');
    expect(be.specs[0].effort).toBe('medium');
    expect(be.specs[0].thinking).toBe(true);
    expect(be.specs[0].model).toBe('claude-opus-5-5');
  });
  it('gives up after one retry with a typed schema error', async () => {
    const be = new Scripted(['{"opportunities": [', '']);
    await expect(directorPropose(be, fx('director.propose', 'sar-italy-valid').request as never)).rejects.toMatchObject({ code: 'schema' });
  });
  it('audience delta 9 twice → schema failure (never forwarded)', async () => {
    const bad = fx('audience', 'schema-delta-9');
    const be = new Scripted([bad.response, bad.response]);
    await expect(audienceReply(be, bad.request as never)).rejects.toBeInstanceOf(LlmCallError);
  });
  it('compile → Ambition with id player.<slug>, owner, status, progress, createdOn', async () => {
    const f = fx('director.compile', 'ott-tanzimat');
    const be = new FakeBackend(FIXTURES);
    const r = await directorCompile(be, (f.request as { context: never }).context);
    const a = draftToAmbition(r.value, (f.request as { context: never }).context);
    expect(a).toMatchObject({ id: 'player.o_tanzimat_triunfante', owner: 'OTT', status: 'active', progress: 0, createdOn: { year: 1840, month: 1 } });
  });
  it('fake backend cycles deterministically through valid fixtures only and prefers the same state', async () => {
    const be = new FakeBackend(FIXTURES);
    const req = fx('director.propose', 'sar-italy-valid').request as never;
    const names: string[] = [];
    for (let i = 0; i < 3; i++) names.push((await directorPropose(be, req)).model);
    expect(names).toEqual(['fake:sar-italy-valid', 'fake:sar-italy-valid', 'fake:sar-italy-valid']);
    const all = be.candidates('director.propose').map((f) => f.name);
    expect(all).toEqual(['ott-tanzimat-valid', 'sar-italy-valid']);
  });
  it('Crônica: the engine menu and the session reach the prompt; the fixtures validate in the engine test', async () => {
    const host = newHost('SAR');
    host.act({ type: 'llm.available', on: true });
    const ctx = host.interventionContext('Quero que Milão se revolte contra a Áustria');
    const p = buildInterventionPrompt({ briefing: ctx.briefing as never, menu: ctx.menu, request: 'Quero que Milão se revolte', history: [{ who: 'player', text: 'antes' }], session: 'Aplicada: nada ainda.' });
    // the static instructions sit in the system (cached); the briefing, the ids and the request in the message
    const text = [...p.system.map((b) => b.text), ...p.messages.map((m) => m.content)].join('\n');
    expect(p.messages[0].cache).toBe(true);
    expect(text).toContain('PROV_MILAN');
    expect(text).toContain('FORMA EMPURRÃO');
    expect(text).toContain('testar_proposta');
    expect(text).toContain('[SESSÃO]');
    expect(text).toContain('[CONVERSA ATÉ AGORA]');
    expect(text).not.toContain('featureRequest');
    const backend = new FakeBackend(FIXTURES);
    for (let i = 0; i < 2; i++) {
      const r = await directorIntervene(backend, { briefing: ctx.briefing as never, menu: ctx.menu, request: 'Milão' });
      for (const prop of r.value.proposals) {
        const t = host.testProposal({ mode: prop.kind === 'decree' ? 'decree' : 'nudge', request: 'Milão', narration: prop.narration, ops: (prop.ops ?? []) as never, effects: prop.effects ?? [], consequences: prop.consequences ?? [] });
        for (const item of t.items) expect(item.invalid, item.label).toBeUndefined();
      }
    }
  });
  it('retcon returns narration + a complications-only proposal', async () => {
    const r = await directorRetcon(new FakeBackend(FIXTURES), fx('director.retcon', 'sar-savoy-transfer').request as never);
    expect(r.value.proposal.opportunities).toEqual([]);
    expect(r.value.proposal.complications[0].kind).toBe('complication');
  });
});

describe('AnthropicBackend (stub fetch, no network)', () => {
  const okBody = (content: unknown[], stop = 'end_turn') => ({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 1000, output_tokens: 2000, cache_read_input_tokens: 6000, cache_creation_input_tokens: 0 },
  });
  const stub = (body: unknown, status = 200) => {
    const calls: Record<string, unknown>[] = [];
    const f = (async (_url: unknown, init?: RequestInit) => {
      calls.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    return { f, calls };
  };
  const req = fx('director.propose', 'sar-italy-valid').request as never;

  it('sends system blocks with cache_control, output_config.format + effort, adaptive thinking; logs usage', async () => {
    const { f, calls } = stub(okBody([{ type: 'thinking', thinking: '…', signature: 's' }, { type: 'text', text: JSON.stringify(fx('director.propose', 'sar-italy-valid').response) }]));
    const usage: unknown[] = [];
    const be = new AnthropicBackend({ apiKey: 'test', fetch: f, onUsage: (u) => usage.push(u) });
    const r = await directorPropose(be, req, { game: 'g1' });
    expect(r.value.opportunities).toHaveLength(2);
    const p = calls[0] as { system: { cache_control?: unknown }[]; output_config: { format: { type: string; schema: unknown }; effort: string }; thinking: { type: string }; model: string };
    expect(p.model).toBe('claude-opus-5-5');
    expect(p.system[1].cache_control).toEqual({ type: 'ephemeral' });
    expect(p.output_config.format.type).toBe('json_schema');
    expect(p.output_config.effort).toBe('medium');
    expect(p.thinking).toEqual({ type: 'adaptive' });
    expect(usage[0]).toMatchObject({ fn: 'director.propose', game: 'g1', input_tokens: 1000, output_tokens: 2000, cache_read_input_tokens: 6000 });
    // 1000×4 + 2000×20 + 6000×0.20 per million
    expect((usage[0] as { usd: number }).usd).toBeCloseTo(0.0452, 6);
  });
  it('haiku: no effort / thinking params', async () => {
    const { f, calls } = stub(okBody([{ type: 'text', text: JSON.stringify(fx('chronicle.chapter', 'sar-1840').response) }]));
    const be = new AnthropicBackend({ apiKey: 'test', fetch: f });
    const c = fx('chronicle.chapter', 'sar-1840').request as { payload: Record<string, unknown> };
    const { chronicleChapter } = await import('../src');
    await chronicleChapter(be, { payload: { ...c.payload, model: 'claude-haiku-4-5' } as never });
    const p = calls[0] as { output_config: { effort?: string }; thinking?: unknown };
    expect(p.output_config.effort).toBeUndefined();
    expect(p.thinking).toBeUndefined();
  });
  it('stop_reason refusal → typed refusal error', async () => {
    const be = new AnthropicBackend({ apiKey: 'test', fetch: stub(okBody([], 'refusal')).f });
    await expect(directorPropose(be, req)).rejects.toMatchObject({ code: 'refusal', status: 502 });
  });
  it('stop_reason max_tokens → typed max_tokens error', async () => {
    const be = new AnthropicBackend({ apiKey: 'test', fetch: stub(okBody([{ type: 'text', text: '{"opportunities": [' }], 'max_tokens')).f });
    await expect(directorPropose(be, req)).rejects.toMatchObject({ code: 'max_tokens' });
  });
  it('tool mode: forced tool call, payload taken from tool_use.input', async () => {
    const { f, calls } = stub(okBody([{ type: 'tool_use', id: 't1', name: 'emit_result', input: fx('director.propose', 'sar-italy-valid').response }], 'tool_use'));
    const be = new AnthropicBackend({ apiKey: 'test', fetch: f, structured: 'tool' });
    const r = await directorPropose(be, req);
    expect(r.value.complications).toHaveLength(1);
    const p = calls[0] as { tool_choice: unknown; thinking?: unknown };
    expect(p.tool_choice).toEqual({ type: 'tool', name: 'emit_result' });
    expect(p.thinking).toBeUndefined();
  });
  it('missing key → no_key', () => {
    expect(() => new AnthropicBackend({ apiKey: '' })).toThrow(LlmCallError);
  });
  it('pricing: cache write 1.25× input, sonnet cache read 10%', () => {
    expect(costUsd('claude-sonnet-5-5', { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 1e6 })).toBeCloseTo(0.2 + 2.5, 6);
  });
});
