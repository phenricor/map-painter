// Fixtures → engine (docs/09 § 3). The LLM only proposes; the engine validates, rejects, falls back.
import { describe, expect, it } from 'vitest';
import { Ctx, validateProposal, signature, type GameHost } from '@mp/engine';
import { AgendaFrameSchema, AmbitionDraftSchema, AudienceReplySchema, DirectorProposalSchema, draftToAmbition, parseJsonOutput, parseOutput, type AmbitionDraft } from '../src';
import type { CompileContext } from '../src/prompts/compile';
import { byFn, fx, newHost } from './helpers';

function stateOf(f: { request: unknown }): string {
  const b = (f.request as { payload: { briefing: { dynamic: string } } }).payload.briefing.dynamic;
  return /\[([A-Z]{3})\]/.exec(b)![1];
}

/** Declares the compiled ambition so the Director (and its fallback) has something to serve. */
function withAmbition(h: GameHost, compileName: string): void {
  const f = fx('director.compile', compileName);
  const draft = AmbitionDraftSchema.parse(f.response) as AmbitionDraft;
  const ctx = (f.request as { context: CompileContext }).context;
  const amb = draftToAmbition(draft, ctx);
  expect(h.validateAmbition(amb)).toEqual({ ok: true, errors: [] });
  expect(h.act({ type: 'ambition.set', ambition: amb }).ok).toBe(true);
}
const ambitionFor: Record<string, string> = { SAR: 'sar-italy', OTT: 'ott-tanzimat', LUX: 'lux-naval-colonial' };

const directorEvents = (h: GameHost) => h.state.pendingEvents.filter((p) => p.event.source === 'director');
const fallbackEvents = (h: GameHost) => h.state.pendingEvents.filter((p) => p.event.source === 'fallback');

describe('ambition compile fixtures → engine', () => {
  for (const f of byFn('director.compile')) {
    it(`${f.name}: compiles in the engine DSL and is accepted by ambition.set`, () => {
      const ctx = (f.request as { context: CompileContext }).context;
      const h = newHost(ctx.state);
      withAmbition(h, f.name);
      const a = h.state.ambitions.player.find((x) => x.status === 'active')!;
      expect(a.id).toMatch(/^player\./);
      expect(a.owner).toBe(ctx.state);
      expect(a.milestones.length).toBeGreaterThanOrEqual(3);
    });
  }
});

describe('valid director proposals become pending events', () => {
  for (const f of byFn('director.propose').filter((x) => x.expect === 'valid')) {
    it(f.name, () => {
      const st = stateOf(f);
      const h = newHost(st);
      withAmbition(h, ambitionFor[st]);
      const proposal = DirectorProposalSchema.parse(f.response);
      const v = validateProposal(new Ctx(h.state), proposal);
      expect(v.rejections).toEqual([]);
      const before = directorEvents(h).length;
      const r = h.act({ type: 'director.proposal', requestId: 'fixture', proposal });
      expect(r.ok).toBe(true);
      const n = proposal.opportunities.length + proposal.complications.length + (proposal.twists?.length ?? 0);
      expect(directorEvents(h).length - before).toBe(n);
      // tooltips come from the engine, never from the LLM
      for (const p of directorEvents(h)) for (const c of p.event.choices) expect(typeof c.tooltipEffects).toBe('string');
      expect(h.state.director.rejections).toEqual([]);
    });
  }
});

describe('invalid proposals (docs/04 § 8.2) are rejected with the right code; nothing is applied; fallback runs', () => {
  const rejects = byFn('director.propose').filter((x) => x.expect && !['valid', 'schema', 'anachronism'].includes(x.expect));
  it('covers every row of the table', () => {
    expect(rejects.map((f) => f.expect).sort()).toEqual(['budget', 'cap_exceeded', 'choice_invariant', 'dedupe', 'forbidden_effect', 'unknown_id']);
  });
  for (const f of rejects) {
    it(`${f.name} → ${f.expect}`, () => {
      const st = stateOf(f);
      const h = newHost(st);
      withAmbition(h, ambitionFor[st]);
      const proposal = DirectorProposalSchema.parse(f.response); // structurally valid: the engine is the one rejecting
      if (f.expect === 'dedupe') {
        const it0 = proposal.opportunities[0];
        h.state.director.proposals.push({ id: 'director.old', turn: h.state.meta.turn, kind: 'opportunity', title: 'Proposta de 1847', anchors: it0.anchors, theme: it0.theme, signature: signature({ kind: 'opportunity', anchors: it0.anchors, theme: it0.theme }), source: 'director' } as never);
      }
      // 1) pure validation: right code, state untouched (hash)
      const hash0 = h.hash();
      const v = validateProposal(new Ctx(h.state), proposal);
      expect(v.rejections.map((r) => r.code)).toContain(f.expect);
      expect(h.hash()).toBe(hash0);
      // 2) intake through the host: rejection recorded, no director event, fallback delivered
      const evBefore = h.state.pendingEvents.length;
      h.act({ type: 'director.proposal', requestId: 'fixture', proposal });
      expect(directorEvents(h)).toHaveLength(0);
      expect(h.state.director.rejections.some((r) => r.reason.startsWith(`${f.expect}:`))).toBe(true);
      expect(fallbackEvents(h).length).toBeGreaterThan(0);
      expect(h.state.pendingEvents.length).toBeGreaterThan(evBefore);
    });
  }

  it('the only state change from a rejected intake is the record + log + fallback (no effect applied)', () => {
    const f = fx('director.propose', 'reject-cap-stability40');
    const h = newHost('SAR');
    withAmbition(h, 'sar-italy');
    const st0 = structuredClone(h.state.states.SAR);
    h.act({ type: 'director.proposal', requestId: 'fixture', proposal: f.response });
    expect(h.state.states.SAR.stability).toBe(st0.stability);
    expect(h.state.states.SAR.treasury).toBe(st0.treasury);
  });

  it('anachronism: effects kept, text rewritten by the engine', () => {
    const f = fx('director.propose', 'anachronism-telefone');
    const h = newHost('SAR');
    withAmbition(h, 'sar-italy');
    h.act({ type: 'director.proposal', requestId: 'fixture', proposal: DirectorProposalSchema.parse(f.response) });
    const evs = directorEvents(h);
    expect(evs).toHaveLength(1);
    expect(evs[0].event.text.toLowerCase()).not.toContain('telefone');
    expect(evs[0].event.choices[0].effects).toEqual([['state.prestige', 2]]);
  });
});

describe('schema-invalid outputs never reach the engine as proposals; the engine also rejects them; timeout → fallback', () => {
  for (const f of byFn('director.propose').filter((x) => x.expect === 'schema')) {
    it(f.name, () => {
      const parsed = typeof f.response === 'string' ? parseJsonOutput(DirectorProposalSchema, f.response) : parseOutput(DirectorProposalSchema, f.response);
      expect(parsed.ok).toBe(false);
      // defence in depth: even if the raw payload were forwarded, the engine rejects it without throwing
      const h = newHost('SAR');
      const hash0 = h.hash();
      const v = validateProposal(new Ctx(h.state), f.response);
      expect(v.accepted).toHaveLength(0);
      expect(v.rejections.map((r) => r.code)).toContain((f as { engine?: string }).engine);
      expect(h.hash()).toBe(hash0);
    });
  }

  it('server failure → llm.timeout → fallback events next turn', () => {
    const h = newHost('SAR');
    withAmbition(h, 'sar-italy');
    const adv = h.advance(1);
    const req = adv.llmRequests.find((r) => r.fn === 'director.propose');
    expect(req).toBeTruthy();
    expect(fallbackEvents(h)).toHaveLength(0);
    h.act({ type: 'llm.timeout', requestId: req!.id });
    h.advance(1);
    expect(fallbackEvents(h).length).toBeGreaterThan(0);
    expect(directorEvents(h)).toHaveLength(0);
  });
});

describe('audience fixtures → engine', () => {
  const target = 'FRA';
  const topic = 'alliance' as const;
  it('delta 9 is rejected by the schema (never reaches the engine)', () => {
    expect(parseOutput(AudienceReplySchema, fx('audience', 'schema-delta-9').response).ok).toBe(false);
  });
  it('the engine still clamps an out-of-band delta to ±5 (defence in depth)', () => {
    const h = newHost('SAR');
    expect(h.clampAudienceReply(target, topic, 9, ['brand_new_argument'], 0).delta).toBe(5);
  });
  it('concrete offer keeps +3; repeated arguments are cut to 0', () => {
    const h = newHost('SAR');
    const offer = AudienceReplySchema.parse(fx('audience', 'concrete-offer-plus3').response);
    expect(h.clampAudienceReply(target, topic, offer.delta, offer.argumentTags, 0)).toMatchObject({ delta: 3, repeated: false });
    const ch = h.state.states[target].ruler;
    h.act({ type: 'audience.apply', target, topic, delta: 3, argumentTags: offer.argumentTags, promise: offer.promiseDetected as never, mood: offer.mood, characterId: ch });
    const rep = AudienceReplySchema.parse(fx('audience', 'repeated-argument').response);
    expect(rep.delta).toBeGreaterThan(0);
    expect(h.clampAudienceReply(target, topic, rep.delta, rep.argumentTags, 0)).toMatchObject({ delta: 0, repeated: true });
  });
  it('flattery stays ≤ 0', () => {
    const h = newHost('SAR');
    const r = AudienceReplySchema.parse(fx('audience', 'flattery-minus1').response);
    expect(h.clampAudienceReply(target, topic, r.delta, r.argumentTags, 0).delta).toBeLessThanOrEqual(0);
  });
  it('a detected promise becomes a memory entry via audience.apply', () => {
    const h = newHost('SAR');
    const offer = AudienceReplySchema.parse(fx('audience', 'concrete-offer-plus3').response);
    const ch = h.state.states[target].ruler;
    const res = h.act({ type: 'audience.apply', target, topic, delta: 3, argumentTags: offer.argumentTags, promise: offer.promiseDetected as never, mood: offer.mood, characterId: ch });
    expect(res.ok).toBe(true);
    const mem = h.state.characters[ch].memory;
    const p = mem.find((m) => m.kind === 'promise');
    expect(p).toBeTruthy();
    expect(p!.withState).toBe('SAR');
    expect(p!.condition).toEqual(['owns', 'FRA', 'PROV_SAVOY']);
    expect(h.usedArguments(target)).toEqual(expect.arrayContaining(offer.argumentTags));
  });
});

describe('chronicle fixture → engine', () => {
  it('prose lands in the chapter entry via chronicle.prose', () => {
    const h = newHost('SAR');
    // advance stops at every LLM request (the bloc agenda in January, spec 0.6.0 blk-12): one month at a time
    const start = h.state.meta.date.year;
    for (let m = 0; m < 14 && h.state.meta.date.year === start; m++) h.advance(1);
    const year = h.state.meta.date.year - 1;
    const prose = (fx('chronicle.chapter', 'sar-1840').response as { prose: string }).prose;
    expect(h.act({ type: 'chronicle.prose', year, prose }).ok).toBe(true);
    expect(h.state.chronicle.find((e) => e.kind === 'chapter' && e.date.year === year)?.prose).toBe(prose);
  });
});

describe('open agenda fixtures → engine', () => {
  it('the framed asks become a package the engine judges: an unready annexation is refused with its reason, a league is negotiable', () => {
    const h = newHost('SAR');
    const union = AgendaFrameSchema.parse(fx('audience.frame', 'sar-1-tus-union').response);
    const p1 = h.agendaPreview('TUS', union.asks);
    expect(p1.items[0].label).toMatch(/Anexação consentida/);
    expect(p1.impossible).toBe(true);
    expect(p1.reason).toMatch(/laço prévio/);
    const league = AgendaFrameSchema.parse(fx('audience.frame', 'sar-2-league').response);
    const p2 = h.agendaPreview('TUS', league.asks);
    expect(p2.items.map((i) => i.ok)).toEqual([true, true]);
    expect(p2.impossible).toBe(false);
    expect(p2.params.package.asks).toHaveLength(2);
    expect(league.featureRequest?.summary).toBeTruthy();
    expect(h.agendaMenu('TUS')).toMatch(/integrate level=annex terms=plebiscite/);
  });
});
