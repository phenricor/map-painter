// spec 0.7.0 § 2: commitments — agreements the engine keeps and checks (cmp-1..cmp-4, engine side).
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, applyEffect, executeAction, hashState, verifyReplay } from '../src/index';
import { commitmentsMonthly, defaultCommitment, makeCommitment, validateCommitment, wouldFire } from '../src/systems/commitments';
import { breaksOf } from '../src/tick';
import { grievancesBetween } from '../src/systems/grievance';

function game(player = 'GBR', seed = 'c070') {
  const h = new GameHost();
  h.newGame({ seed: `${seed}-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}
function subjectOf(s: GameHost['state'], ctx: Ctx, lord: string): string {
  return s.states[lord].vassals.find((v) => ctx.exists(v) && s.states[v].overlord === lord)!;
}

describe('cmp-1/cmp-3 a promise not to lower a dominion’s autonomy', () => {
  it('warns first and does nothing; confirmed, it applies the clause, breaks the commitment and is remembered', () => {
    const { h, s, ctx } = game();
    const sub = subjectOf(s, ctx, 'GBR');
    s.states[sub].autonomy = 'dominion';
    const c = defaultCommitment(ctx, 'rung', 'GBR', sub, { rung: 'domínio', title: 'Audiência de teste' })!;
    expect(c.text).toMatch(/Não reduzir a autonomia/);
    const warn = h.act({ type: 'dependency.autonomy', subject: sub, level: 'protectorate' });
    expect(warn.ok).toBe(false);
    expect(warn.breaks?.[0]).toMatchObject({ commitment: c.text, source: 'Audiência de teste' });
    expect(s.states[sub].autonomy).toBe('dominion');
    expect(c.status).toBe('active');
    const before = h.state.states.GBR.prestige;
    const done = h.act({ type: 'dependency.autonomy', subject: sub, level: 'protectorate', confirmBreak: true } as never);
    expect(done.ok).toBe(true);
    const st = h.state;
    const cmt = st.diplomacy.commitments!.find((x) => x.id === c.id)!;
    expect(cmt.status).toBe('broken');
    expect(st.states.GBR.prestige).toBeLessThan(before);
    expect(st.diplomacy.casusBelli.some((x) => x.from === sub && x.to === 'GBR' && x.type === 'treaty_violation')).toBe(true);
    expect(grievancesBetween(new Ctx(st), sub, 'GBR').some((g) => /rompeu o compromisso/.test(g.why))).toBe(true);
  });

  it('a commitment by the Intervention, a warning and a confirmed break replay to the same game', () => {
    const { h, s, ctx } = game('GBR', 'c070-replay');
    const sub = subjectOf(s, ctx, 'GBR');
    expect(h.editor({ op: 'commitment_add', bound: 'GBR', party: sub, text: 'Não exigir nada deles', clauses: [{ on: 'demand', then: [['state.prestige', -10]], text: 'prestígio −10' }] })).toBeNull();
    expect(h.editor({ op: 'commitment_add', bound: 'GBR', party: 'FRA', text: 'Não ofender a França', clauses: [{ on: 'insult', then: [['state.infamy', 10]], text: 'infâmia +10' }] })).toBeNull();
    expect(h.act({ type: 'diplo', action: 'insult', target: 'FRA' }).ok).toBe(false);
    expect(h.act({ type: 'diplo', action: 'insult', target: 'FRA', confirmBreak: true } as never).ok).toBe(true);
    h.advance(1);
    expect(h.state.diplomacy.commitments!.find((c) => c.party === 'FRA')!.status).toBe('broken');
    expect(verifyReplay(h.state).ok).toBe(true);
  });

  it('without the LLM, the engine writes the same commitment when a subject enters the empire', () => {
    const { s, ctx } = game('FRA');
    executeAction(ctx, 'FRA', 'BAD', 'offer_subjection', { rung: 'protectorate' });
    const c = s.diplomacy.commitments!.find((x) => x.bound === 'FRA' && x.party === 'BAD')!;
    expect(c.source.kind).toBe('engine');
    expect(c.clauses[0].on).toBe('autonomy_down');
  });

  it('the warning reads the commitment without touching the state', () => {
    const { s, ctx } = game();
    const sub = subjectOf(s, ctx, 'GBR');
    s.states[sub].autonomy = 'dominion';
    defaultCommitment(ctx, 'rung', 'GBR', sub, { title: 't' });
    const h0 = hashState(s);
    expect(breaksOf(ctx, { type: 'dependency.autonomy', subject: sub, level: 'vassal' })).toHaveLength(1);
    expect(hashState(s)).toBe(h0);
  });
});

describe('cmp-2 kept and broken, on both sides', () => {
  it('a promise not to do something stays active until its end, then is kept and rewarded', () => {
    const { s, ctx } = game();
    const c = makeCommitment(ctx, {
      bound: 'RUS',
      party: 'GBR',
      text: 'Não apoiar agitadores na Grã-Bretanha',
      months: 24,
      source: { kind: 'audience', title: 'Audiência de teste' },
      clauses: [{ on: 'support_movement', then: [['diplo.grantCb', '$FROM', '$THIS', 'treaty_violation', 24]], text: 'a Grã-Bretanha ganha motivo de guerra' }],
    }).commitment!;
    s.meta.turn++;
    commitmentsMonthly(ctx);
    expect(c.status).toBe('active');
    const rel = ctx.relation('RUS', 'GBR');
    s.meta.turn = c.until;
    commitmentsMonthly(ctx);
    expect(c.status).toBe('kept');
    expect(ctx.relation('RUS', 'GBR')).toBeCloseTo(Math.min(100, rel + ctx.bal.commitments.keptRelations), 5);
  });

  it('the AI that breaks its word: the player hears of it and gets what the clause gives', () => {
    const { s, ctx } = game();
    makeCommitment(ctx, {
      bound: 'RUS',
      party: 'GBR',
      text: 'Não apoiar agitadores na Grã-Bretanha',
      source: { kind: 'audience', title: 'Audiência de teste' },
      clauses: [{ on: 'support_movement', then: [['diplo.grantCb', '$FROM', '$THIS', 'treaty_violation', 24]], text: 'a Grã-Bretanha ganha motivo de guerra' }],
    });
    applyEffect(['movement.spawn', 'GBR', 'liberal', null, 'reform', 30], ctx, 'GBR', { $THIS: 'GBR' }, { source: 'scripted' } as never);
    const mid = s.states.GBR.movements.at(-1)!;
    s.states.RUS.treasury = 10_000;
    executeAction(ctx, 'RUS', 'GBR', 'support_movement', { movement: mid });
    expect(s.pendingEvents.some((p) => p.event.id === 'system.commitment_broken')).toBe(true);
    expect(s.diplomacy.casusBelli.some((x) => x.from === 'GBR' && x.to === 'RUS' && x.type === 'treaty_violation')).toBe(true);
  });

  it('the AI does not declare a war its own commitment forbids', () => {
    const { ctx } = game();
    defaultCommitment(ctx, 'non_aggression', 'RUS', 'OTT', { title: 't' });
    expect(wouldFire(ctx, 'RUS', 'war', 'OTT').some((f) => f.breaks)).toBe(true);
  });
});

describe('cmp-1 [INVARIANTE] no war in a commitment', () => {
  it('a clause that declares war is refused, in Portuguese', () => {
    const { ctx } = game();
    const r = validateCommitment(ctx, {
      bound: 'GBR',
      party: 'FRA',
      text: 'Não tocar na Bélgica',
      source: { kind: 'audience', title: 't' },
      clauses: [{ on: 'war', target: 'BEL', then: [['diplo.declareWar', 'FRA', 'GBR', 'conquer']], text: 'a França declara guerra' }],
    });
    expect(r.commitment).toBeNull();
    expect(r.dropped.join(' ')).not.toMatch(/diplo\.|forbidden/);
    expect(r.dropped.length).toBeGreaterThan(0);
  });
});
