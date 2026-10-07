// Conversational diplomacy bands (docs/05 § 2): the LLM proposes a bounded delta; the engine clamps and decides.
import { describe, expect, it } from 'vitest';
import type { GameState } from '@mp/shared';
import { Ctx, clampReplyDelta, applyAudience, audienceAvailable, stepInPlace, GameHost, addTreaty } from '../src/index';
import { audienceTopics, concessionsCheck } from '../src/systems/audience';
import { fresh } from './helpers';

const P = 'SAR';
const T = 'FRA';

function setup(): { s: GameState; ctx: Ctx } {
  const s = fresh('audience', P);
  return { s, ctx: new Ctx(s) };
}

function audience(ctx: Ctx, delta: number, tags: string[] = ['novo']) {
  return applyAudience(ctx, { type: 'audience.apply', target: T, topic: 'alliance', delta, argumentTags: tags, characterId: ctx.s.states[T].ruler });
}

describe('clampReplyDelta', () => {
  it('caps each reply at ±5', () => {
    const { ctx } = setup();
    expect(ctx.bal.audience.deltaCapPerReply).toBe(5);
    expect(clampReplyDelta(ctx, T, 'alliance', 9, ['a'], 0).delta).toBe(5);
    expect(clampReplyDelta(ctx, T, 'alliance', 5, ['a'], 0).delta).toBe(5);
    expect(clampReplyDelta(ctx, T, 'alliance', 3, ['a'], 0).delta).toBe(3);
    expect(clampReplyDelta(ctx, T, 'alliance', -9, ['a'], 0).delta).toBe(-5);
    expect(clampReplyDelta(ctx, T, 'alliance', Number.NaN, ['a'], 0).delta).toBe(0);
    expect(clampReplyDelta(ctx, T, 'alliance', Number.POSITIVE_INFINITY, ['a'], 0).delta).toBe(0);
  });

  it('all argument tags already used → a positive delta becomes 0 (negative still applies)', () => {
    const { s, ctx } = setup();
    s.audiences.used[`${P}:${T}`] = ['tradição', 'comércio'];
    const r = clampReplyDelta(ctx, T, 'alliance', 3, ['tradição', 'comércio'], 0);
    expect(r.delta).toBe(0);
    expect(r.repeated).toBe(true);
    expect(clampReplyDelta(ctx, T, 'alliance', 3, ['tradição'], 0).delta).toBe(0);
    // one new argument is enough
    expect(clampReplyDelta(ctx, T, 'alliance', 3, ['tradição', 'ferrovias'], 0).delta).toBe(3);
    // no argument at all earns nothing positive
    expect(clampReplyDelta(ctx, T, 'alliance', 4, [], 0).delta).toBe(0);
    // insulting always works
    expect(clampReplyDelta(ctx, T, 'alliance', -4, ['tradição'], 0).delta).toBe(-4);
  });

  it('session band ±15', () => {
    const { ctx } = setup();
    expect(ctx.bal.audience.deltaPerAudience).toBe(15);
    expect(clampReplyDelta(ctx, T, 'alliance', 5, ['a'], 13).delta).toBe(2);
    expect(clampReplyDelta(ctx, T, 'alliance', 5, ['a'], 15).delta).toBe(0);
    expect(clampReplyDelta(ctx, T, 'alliance', -5, ['a'], -13).delta).toBe(-2);
    expect(clampReplyDelta(ctx, T, 'alliance', -5, ['a'], -15).delta).toBe(0);
    // a whole conversation never exceeds the band
    let session = 0;
    for (let i = 0; i < 10; i++) session += clampReplyDelta(ctx, T, 'alliance', 5, [`arg${i}`], session).delta;
    expect(session).toBe(15);
  });

  it('yearly +25 band per topic is honoured by the reply clamp', () => {
    const { s, ctx } = setup();
    s.audiences.yearlyDelta[`${P}:${T}:alliance:${s.meta.date.year}`] = 22;
    expect(clampReplyDelta(ctx, T, 'alliance', 5, ['a'], 0).delta).toBe(3);
    expect(clampReplyDelta(ctx, T, 'alliance', 5, ['a'], 2).delta).toBe(1);
    // other topics have their own band
    expect(clampReplyDelta(ctx, T, 'defensive_pact', 5, ['a'], 0).delta).toBe(5);
    // negative moves have no yearly ceiling
    expect(clampReplyDelta(ctx, T, 'alliance', -5, ['a'], 0).delta).toBe(-5);
  });
});

describe('audience.apply', () => {
  it('clamps the audience total to ±15', () => {
    const { s, ctx } = setup();
    expect(audience(ctx, 40).ok).toBe(true);
    expect(s.audiences.sOffsets[`${P}:${T}:alliance`]).toBe(15);
  });

  it('yearly +25 band across two audiences in the same year', () => {
    const { s, ctx } = setup();
    expect(audience(ctx, 15).ok).toBe(true);
    stepInPlace(s);
    const ctx2 = new Ctx(s);
    expect(s.meta.date.year).toBe(1840);
    expect(audience(ctx2, 15, ['outro']).ok).toBe(true);
    expect(s.audiences.sOffsets[`${P}:${T}:alliance`]).toBe(25);
    expect(s.audiences.yearlyDelta[`${P}:${T}:alliance:1840`]).toBe(25);
    stepInPlace(s);
    expect(audience(new Ctx(s), 15, ['terceiro']).ok).toBe(true);
    expect(s.audiences.sOffsets[`${P}:${T}:alliance`]).toBe(25);
    // a new year opens a new band
    while (s.meta.date.year === 1840) stepInPlace(s);
    expect(audience(new Ctx(s), 15, ['quarto']).ok).toBe(true);
    expect(s.audiences.sOffsets[`${P}:${T}:alliance`]).toBe(40);
  });

  it('respects 1 audience per month per state', () => {
    const { s, ctx } = setup();
    expect(audience(ctx, 3).ok).toBe(true);
    const offset = s.audiences.sOffsets[`${P}:${T}:alliance`];
    const second = audience(ctx, 3, ['de novo']);
    expect(second.ok).toBe(false);
    expect(second.text).toMatch(/mês/);
    expect(s.audiences.sOffsets[`${P}:${T}:alliance`]).toBe(offset);
    expect(audienceAvailable(ctx, T).ok).toBe(false);
    // another state is still available this month
    expect(audienceAvailable(ctx, 'GBR').ok).toBe(true);
    stepInPlace(s);
    expect(audience(new Ctx(s), 3, ['mês seguinte']).ok).toBe(true);
  });

  it('used arguments are remembered for the pair and fed back to the clamp; audience memory is recorded', () => {
    const host = new GameHost();
    host.newGame({ seed: 'audience-host', playerState: P });
    const ruler = host.state.states[T].ruler;
    expect(host.act({ type: 'audience.apply', target: T, topic: 'alliance', delta: 4, argumentTags: ['tradição'], characterId: ruler }).ok).toBe(true);
    expect(host.usedArguments(T)).toEqual(['tradição']);
    expect(host.clampAudienceReply(T, 'alliance', 4, ['tradição'], 0).delta).toBe(0);
    expect(host.state.characters[ruler].memory.some((m) => m.kind === 'audience' && m.withState === P)).toBe(true);
    // the engine (not the LLM) computes acceptance
    const score = host.audienceScore(T, 'alliance');
    expect(typeof score.S).toBe('number');
    expect(typeof score.T).toBe('number');
  });
});

describe('audience agendas and asks (what can actually be negotiated)', () => {
  it('independence is only an agenda for a vassal with its overlord; an existing union is off the table', () => {
    const { s, ctx } = setup();
    const topics = (t: string) => audienceTopics(ctx, t);
    expect(topics('TUS').map((x) => x.id)).not.toContain('request_independence');
    addTreaty(ctx, 'customs_union', ['SAR', 'TUS'], undefined, 'Lega doganale', 'SAR');
    const cu = topics('TUS').find((x) => x.id === 'customs_union')!;
    expect(cu.ok).toBe(false);
    expect(cu.reason).toMatch(/união aduaneira/);
    s.states.SAR.overlord = 'AUS';
    expect(topics('AUS').map((x) => x.id)).toContain('request_independence');
  });

  it('each ask is checked on its own, with reasons in Portuguese (no raw ids)', () => {
    const { ctx } = setup();
    addTreaty(ctx, 'customs_union', ['SAR', 'TUS'], undefined, 'Lega doganale', 'SAR');
    const r = concessionsCheck(ctx, 'TUS', [
      { kind: 'treaty', type: 'customs_union' },
      { kind: 'treaty', type: 'non_aggression' },
    ]);
    expect(r[0].invalid).toMatch(/já estão na mesma união aduaneira/);
    expect(r[0].invalid).not.toMatch(/customs_union/);
    expect(r[1].invalid).toBeUndefined();
    expect(r[1].value).toBeGreaterThan(0);
    // a union not yet shared is a valid ask: the player joins the interlocutor's union
    const r2 = concessionsCheck(ctx, 'MOD', [{ kind: 'treaty', type: 'customs_union' }]);
    expect(r2[0].invalid).toBeUndefined();
  });

  it('the audience context tells the interlocutor what already binds the two states', () => {
    const h = new GameHost();
    h.newGame({ seed: 'audience-ties', playerState: P });
    addTreaty(new Ctx(h.state), 'customs_union', ['SAR', 'TUS'], undefined, 'Lega doganale', 'SAR');
    const c = h.audienceContext('TUS', 'customs_union', h.state.states.TUS.ruler);
    expect(c.ties.join(' ')).toMatch(/união aduaneira/);
    expect(c.topicBlocked).toMatch(/união aduaneira/);
  });
});

describe('counter-offer (the interlocutor proposes another deal)', () => {
  it('becomes a topic with a bounded bonus; impossible deals get no bonus', () => {
    const { ctx } = setup();
    const h = new GameHost();
    h.newGame({ seed: 'counter', playerState: P });
    const plain = h.audienceScore('RUS', 'non_aggression');
    const co = h.counterOffer('RUS', { action: 'non_aggression' })!;
    expect(co.topic).toBe('non_aggression');
    expect(co.params.counterOffer).toBe(true);
    expect(co.S - plain.S).toBe(ctx.bal.audience.counterOfferBonus);
    expect(h.counterOffer('RUS', { action: 'declare_war' })).toBeNull();
    const imp = h.counterOffer('AUS', { action: 'integrate', level: 'annex' })!;
    expect(imp.ok).toBe(false);
    expect(imp.S).toBeLessThanOrEqual(h.audienceScore('AUS', 'integrate', { level: 'annex' }).S);
  });
});
