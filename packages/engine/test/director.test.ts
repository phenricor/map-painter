// Director contract (docs/04 § 6–8, docs/09 § 3): fallback output, budget, rejection table, malformed payloads.
import { describe, expect, it } from 'vitest';
import type { GameState } from '@mp/shared';
import { Ctx, GameHost, validateProposal, intakeProposal, directorBudget, hashState, DEFAULT_SETTINGS, worldIndex } from '../src/index';
import type { ProposalItem } from '../src/index';
import { fresh, playerAmbition } from './helpers';

const P = 'SAR';

function setup(seed = 'director'): { s: GameState; ctx: Ctx; prov: string } {
  const s = fresh(seed, P);
  playerAmbition(s, P);
  // the player's ambition alone (no rival ahead: the budget is the base) and no trigger left from the setup
  s.power.ambitions = s.power.ambitions.filter((a) => a.owner === P);
  s.director.pendingTriggers = [];
  const ctx = new Ctx(s);
  const prov = ctx.provincesOf(P).find((p) => !s.provinces[p].capitalOf)!;
  return { s, ctx, prov };
}

let n = 0;
function opp(prov: string, over: Partial<ProposalItem> = {}): ProposalItem {
  n++;
  return {
    kind: 'opportunity',
    title: `Uma oferta de Turim ${n}`,
    text: 'Um consórcio de banqueiros oferece financiar obras em troca de concessões alfandegárias por vinte anos.',
    anchors: [P, prov],
    theme: 'industrialization',
    expiresInTurns: 4,
    choices: [
      { id: 'accept', label: 'Aceitar', effects: [['province.infrastructure', prov, 1], ['state.treasury', -5]] },
      { id: 'refuse', label: 'Recusar', effects: [] },
    ],
    ...over,
  };
}

/** state minus the parts a rejected proposal is allowed to touch (rejection log, fallback delivery) */
function coreHash(s: GameState): string {
  const c = structuredClone(s) as Partial<GameState> & { meta: GameState['meta'] };
  delete c.director;
  delete c.pendingEvents;
  delete c.chronicle;
  c.meta = { ...c.meta, nextUid: 0 };
  return hashState(c);
}

describe('fallback Director (models off)', () => {
  it('produces ≥ 1 opportunity for a player with an ambition; every event honours the choice invariants', () => {
    const host = new GameHost();
    host.newGame({ seed: 'fallback', playerState: P, settings: { models: { ...DEFAULT_SETTINGS.models, director: 'off' } } });
    playerAmbition(host.state, P);
    const seen = new Map<string, GameState['pendingEvents'][number]>();
    for (let m = 0; m < 24; m++) {
      const r = host.advance(1);
      expect(r.llmRequests).toEqual([]);
      for (const pe of host.state.pendingEvents) if (pe.event.source === 'fallback' || pe.event.source === 'director') seen.set(pe.uid, structuredClone(pe));
    }
    const s = host.state;
    const opportunities = s.director.proposals.filter((p) => p.source === 'fallback' && p.kind === 'opportunity');
    expect(opportunities.length).toBeGreaterThanOrEqual(1);
    expect(seen.size).toBeGreaterThanOrEqual(1);
    const ctx = new Ctx(s);
    for (const pe of seen.values()) {
      const ev = pe.event;
      expect(ev.choices.length, ev.title).toBeGreaterThanOrEqual(2);
      const defaults = ev.choices.filter((c) => c.default);
      expect(defaults.length, ev.title).toBe(1);
      if (ev.kind === 'opportunity') expect((defaults[0].effects as unknown[]).length, `${ev.title}: default is the neutral choice`).toBe(0);
      expect(ev.expiresInTurns).toBeGreaterThanOrEqual(3);
      expect(pe.expiresTurn - pe.firedTurn).toBeGreaterThanOrEqual(3);
      expect(ev.anchors.length).toBeGreaterThanOrEqual(1);
      for (const a of ev.anchors) expect(!!(s.states[a] || s.provinces[a] || s.characters[a] || s.movements[a] || ctx.content.aliases[a]), `anchor ${a}`).toBe(true);
    }
  });

  it('no ambition → no Director events, but the game runs', () => {
    const host = new GameHost();
    host.newGame({ seed: 'fallback-none', playerState: P, settings: { models: { ...DEFAULT_SETTINGS.models, director: 'off' } } });
    host.state.power.ambitions = host.state.power.ambitions.filter((a) => a.owner !== P);
    host.advance(6);
    expect(host.state.director.proposals).toEqual([]);
  });
});

describe('budget (docs/04 § 6)', () => {
  it('weights summing exactly to the budget are accepted; +1 is rejected with code budget', () => {
    const { ctx, prov } = setup('budget');
    const B = directorBudget(ctx, undefined);
    expect(B.opportunities).toBe(12);
    const exact = opp(prov, { choices: [{ id: 'take', label: 'Aceitar', effects: [['province.addCore', prov, 'FRA'], ['state.reform', 'suffrage', 1]] }, { id: 'no', label: 'Recusar', effects: [] }] });
    const r1 = validateProposal(ctx, { opportunities: [exact] });
    expect(r1.rejections).toEqual([]);
    expect(r1.totals.opportunities).toBe(12);
    expect(r1.accepted.length).toBe(1);
    const over = opp(prov, { choices: [{ id: 'take', label: 'Aceitar', effects: [['province.addCore', prov, 'FRA'], ['state.reform', 'suffrage', 1], ['state.relations', 'FRA', 5]] }, { id: 'no', label: 'Recusar', effects: [] }] });
    const r2 = validateProposal(ctx, { opportunities: [over] });
    expect(r2.totals.opportunities).toBe(13);
    expect(r2.accepted).toEqual([]);
    expect(r2.rejections.map((r) => r.code)).toEqual(['budget']);
    // the budget is per call: two items whose sum overflows reject the whole proposal
    const half = (k: number) => opp(prov, { choices: [{ id: 'take', label: 'Aceitar', effects: [['province.addCore', prov, 'FRA'], ['state.relations', 'GBR', k]] }, { id: 'no', label: 'Recusar', effects: [] }] });
    const r3 = validateProposal(ctx, { opportunities: [half(5), half(5)] });
    expect(r3.accepted).toEqual([]);
    expect(r3.rejections.at(-1)?.code).toBe('budget');
  });
});

describe('rejection table (docs/04 § 8.2)', () => {
  const codesFor = (ctx: Ctx, item: ProposalItem) => validateProposal(ctx, { opportunities: [item] }).rejections.map((r) => r.code);

  it('["state.stability", 40] → cap_exceeded', () => {
    const { ctx, prov } = setup();
    expect(codesFor(ctx, opp(prov, { choices: [{ id: 'a', label: 'A', effects: [['state.stability', 40]] }, { id: 'b', label: 'B', effects: [] }] }))).toEqual(['cap_exceeded']);
    expect(codesFor(ctx, opp(prov, { choices: [{ id: 'a', label: 'A', effects: [['state.stability', -40]] }, { id: 'b', label: 'B', effects: [] }] }))).toEqual(['cap_exceeded']);
    expect(codesFor(ctx, opp(prov, { choices: [{ id: 'a', label: 'A', effects: [['state.stability', 20]] }, { id: 'b', label: 'B', effects: [] }] }))).toEqual([]);
  });

  it('["province.transfer", ...] → forbidden_effect', () => {
    const { ctx, prov } = setup();
    const crete = ctx.resolveProvince('PROV_CRETE');
    expect(codesFor(ctx, opp(prov, { choices: [{ id: 'a', label: 'A', effects: [['province.transfer', crete, 'OTT']] }, { id: 'b', label: 'B', effects: [] }] }))).toEqual(['forbidden_effect']);
    expect(codesFor(ctx, opp(prov, { choices: [{ id: 'a', label: 'A', effects: [['diplo.declareWar', 'AUS', '$PLAYER', 'conquer']] }, { id: 'b', label: 'B', effects: [] }] }))).toEqual(['forbidden_effect']);
  });

  it('anchor CHAR_NAPOLEON_IV → unknown_id (with valid anchors) / anchors (alone)', () => {
    const { ctx, prov } = setup();
    expect(codesFor(ctx, opp(prov, { anchors: [P, 'CHAR_NAPOLEON_IV'] }))).toEqual(['unknown_id']);
    expect(codesFor(ctx, opp(prov, { anchors: ['CHAR_NAPOLEON_IV'] }))).toEqual(['anchors']);
    expect(codesFor(ctx, opp(prov, { anchors: [] }))).toEqual(['anchors']);
    expect(codesFor(ctx, opp(prov, { choices: [{ id: 'a', label: 'A', effects: [['character.opinion', 'CHAR_NAPOLEON_IV', P, 10]] }, { id: 'b', label: 'B', effects: [] }] }))).toEqual(['unknown_id']);
  });

  it('opportunity with 1 choice → choice_invariant; no penalty-free decline → choice_invariant', () => {
    const { ctx, prov } = setup();
    expect(codesFor(ctx, opp(prov, { choices: [{ id: 'a', label: 'Aceitar', effects: [['state.prestige', 5]] }] }))).toEqual(['choice_invariant']);
    expect(codesFor(ctx, opp(prov, { choices: [{ id: 'a', label: 'A', effects: [['state.prestige', 5]] }, { id: 'b', label: 'B', effects: [['state.prestige', -5]] }] }))).toEqual(['choice_invariant']);
    const comp = validateProposal(ctx, { complications: [{ ...opp(prov), kind: 'complication', choices: [{ id: 'a', label: 'A', effects: [['state.stability', -5]] }] }] });
    expect(comp.rejections.map((r) => r.code)).toEqual(['choice_invariant']);
  });

  it('same signature within 36 months → dedupe; older than 36 months → accepted', () => {
    const { s, ctx, prov } = setup();
    const item = opp(prov);
    const first = intakeProposal(ctx, 'req1', { opportunities: [item] });
    expect(first.rejections).toEqual([]);
    expect(first.accepted.length).toBe(1);
    expect(codesFor(ctx, opp(prov, { title: 'Outro título' }))).toEqual(['dedupe']);
    // a proposal of "1847" (30 months ago) with the same signature
    for (const p of s.director.proposals) p.turn = s.meta.turn - 30;
    expect(codesFor(ctx, opp(prov))).toEqual(['dedupe']);
    for (const p of s.director.proposals) p.turn = s.meta.turn - 37;
    expect(codesFor(ctx, opp(prov))).toEqual([]);
  });

  it('"telefone" in 1848 → kept, text rewritten, effects intact', () => {
    const { s, ctx, prov } = setup();
    s.meta.date = { year: 1848, month: 3 };
    const item = opp(prov, { title: 'O telefone de Turim', text: 'Um inventor oferece ao governo um telefone capaz de ligar Turim a Gênova em segundos.' });
    const r = validateProposal(ctx, { opportunities: [item] });
    expect(r.rejections).toEqual([]);
    expect(r.accepted[0].anachronisms).toContain('telefone');
    const before = s.pendingEvents.length;
    intakeProposal(ctx, 'req-ana', { opportunities: [item] });
    const ev = s.pendingEvents.slice(before).find((p) => p.event.source === 'director')!.event;
    expect(ev).toBeDefined();
    expect(`${ev.title} ${ev.text}`.toLowerCase()).not.toContain('telefone');
    expect(ev.text).toContain('telégrafo');
    expect(ev.choices.map((c) => c.effects)).toEqual(item.choices.map((c) => c.effects));
    // after 1876 the word is fine
    s.meta.date = { year: 1880, month: 1 };
    expect(validateProposal(ctx, { opportunities: [opp(prov, { anchors: [P], text: 'Um telefone novo.' })] }).accepted[0].anachronisms).toEqual([]);
  });
});

describe('malformed payloads', () => {
  const longText = Array.from({ length: 500 }, (_, i) => `palavra${i}`).join(' ');
  const cases: [string, (prov: string) => unknown, string][] = [
    ['null', () => null, 'schema'],
    ['undefined', () => undefined, 'schema'],
    ['empty string', () => '', 'schema'],
    ['truncated JSON', () => '{"opportunities": [{"title": "Um', 'schema'],
    ['array', (p) => [opp(p)], 'schema'],
    ['extra field', (p) => ({ opportunities: [opp(p)], hack: true }), 'schema'],
    ['opportunities not a list', () => ({ opportunities: { a: 1 } }), 'schema'],
    ['5 choices', (p) => ({ opportunities: [opp(p, { choices: Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, label: `C${i}`, effects: [] })) })] }), 'schema'],
    ['500-word text', (p) => ({ opportunities: [opp(p, { text: longText })] }), 'schema'],
    ['81-char title', (p) => ({ opportunities: [opp(p, { title: 'x'.repeat(81) })] }), 'schema'],
    ['invalid theme enum', (p) => ({ opportunities: [opp(p, { theme: 'aliens' as never })] }), 'schema'],
    ['expiresInTurns 1', (p) => ({ opportunities: [opp(p, { expiresInTurns: 1 })] }), 'expiry'],
    ['unknown effect', (p) => ({ opportunities: [opp(p, { choices: [{ id: 'a', label: 'A', effects: [['state.nuke', 1]] }, { id: 'b', label: 'B', effects: [] }] })] }), 'dsl'],
    ['effect not an array', (p) => ({ opportunities: [opp(p, { choices: [{ id: 'a', label: 'A', effects: ['boom' as never] }, { id: 'b', label: 'B', effects: [] }] })] }), 'dsl'],
  ];

  for (const [name, make, code] of cases) {
    it(`${name} → rejected (${code}) without exception, state unchanged`, () => {
      const { s, ctx, prov } = setup(`malformed-${name}`);
      const raw = make(prov);
      const h0 = hashState(s);
      let r!: ReturnType<typeof validateProposal>;
      expect(() => (r = validateProposal(ctx, raw))).not.toThrow();
      expect(r.accepted).toEqual([]);
      expect(r.rejections.map((x) => x.code)).toContain(code);
      expect(hashState(s)).toBe(h0);
      // through the logged action: rejection recorded, fallback may deliver, nothing else moves
      const core0 = coreHash(s);
      const rej0 = s.director.rejections.length;
      expect(() => intakeProposal(ctx, 'req-bad', raw)).not.toThrow();
      expect(s.director.rejections.length).toBeGreaterThan(rej0);
      expect(s.pendingEvents.every((p) => p.event.source !== 'director')).toBe(true);
      expect(coreHash(s)).toBe(core0);
    });
  }

  it('the world index only knows live entities', () => {
    const { s, ctx } = setup('index');
    const idx = worldIndex(ctx);
    expect(idx.states.has(P)).toBe(true);
    expect(idx.characters.has('CHAR_NAPOLEON_IV')).toBe(false);
    void s;
  });
});

describe('Director pace (queued triggers merge into one call)', () => {
  it('on a yearly pace, a burst of triggers yields one call, then nothing until the gap and the year pass', async () => {
    const { directorMonthly } = await import('../src/director/director');
    const { s, ctx } = setup('pace');
    s.settings.directorPace = 'yearly';
    s.worldFlags.llm_available = true;
    s.director.nextScheduledTurn = ctx.turn + 100; // only triggers matter here
    for (const kind of ['milestone', 'war_declared', 'congress', 'ruler_died'] as const) s.director.pendingTriggers.push({ kind, turn: ctx.turn });
    const calls: number[] = [];
    const triggers: string[] = [];
    for (let m = 0; m < 12; m++) {
      const c = new Ctx(s);
      directorMonthly(c);
      if (c.out.llmRequests.length) {
        calls.push(m);
        triggers.push(String((c.out.llmRequests[0].payload as { trigger: string }).trigger));
        delete s.worldFlags.director_pending; // as if the answer arrived
      }
      if (m === 1) s.director.pendingTriggers.push({ kind: 'peace', turn: c.turn }); // a new trigger soon after
      s.meta.turn++;
    }
    // one merged call now; the trigger of month 1 waits for the 4-month gap
    expect(calls[0]).toBe(0);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toBe(ctx.bal.director.triggerGapMonths.yearly);
    expect(triggers).toEqual(['milestone, war_declared, congress, ruler_died', 'peace']);
  });
});

describe('spec 0.12.0 ia-5 — a reserve event says why it came without AI', () => {
  it('a Director call that timed out yields reserve events that say so, in "Por que agora" too', async () => {
    const { directorMonthly } = await import('../src/director/director');
    const { s, ctx } = setup('ia5');
    s.worldFlags.llm_available = true;
    s.director.nextScheduledTurn = ctx.turn;
    const c0 = new Ctx(s);
    directorMonthly(c0);
    const req = c0.out.llmRequests.find((r) => r.fn === 'director.propose')!;
    expect(req).toBeDefined();
    const { applyAction } = await import('../src/tick');
    applyAction(new Ctx(s), { type: 'llm.timeout', requestId: req.id, reason: 'timeout' });
    const before = s.pendingEvents.length;
    directorMonthly(new Ctx(s));
    const fresh = s.pendingEvents.slice(before).map((p) => p.event);
    expect(fresh.length).toBeGreaterThan(0);
    for (const ev of fresh) {
      expect(ev.noAi).toMatch(/não respondeu a tempo/);
      expect(ev.why).toMatch(/^Sem IA: o Diretor não respondeu a tempo/);
    }
  });

  it('with the AI switched off, the reserve says the AI is off', async () => {
    const { directorMonthly } = await import('../src/director/director');
    const { s, ctx } = setup('ia5b');
    s.settings.models.director = 'off';
    s.director.nextScheduledTurn = ctx.turn;
    const before = s.pendingEvents.length;
    directorMonthly(new Ctx(s));
    const fresh = s.pendingEvents.slice(before).map((p) => p.event);
    expect(fresh.length).toBeGreaterThan(0);
    expect(fresh[0].noAi).toMatch(/desligada/);
  });
});
