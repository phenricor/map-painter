// Spec 0.15.0 ali-1..ali-5: treaty partners enter a war only when called, and weigh the call.
import { describe, expect, it } from 'vitest';
import type { StateId } from '@mp/shared';
import { Ctx, GameHost } from '../src/index';
import { makeRivals } from './helpers';
import { aiCalls, callAlly, callRows, callWill } from '../src/systems/allies';
import { addTreaty } from '../src/systems/diplomacy';
import { startWar, warForecast } from '../src/systems/war';
import { applyAction } from '../src/tick';
import { makeCommitment } from '../src/systems/commitments';

function game(player = 'SAR') {
  const h = new GameHost();
  h.newGame({ seed: `ali0150-${player}`, playerState: player });
  return new Ctx(h.state);
}
/** no treaties for these states: the test sets its own */
function bare(ctx: Ctx, ids: StateId[]) {
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((t) => !t.members.some((m) => ids.includes(m)));
  for (const id of ids) {
    const st = ctx.s.states[id];
    st.vassals = (st.vassals ?? []).filter((v) => !ids.includes(v));
  }
}
const goal = (by: StateId, target: StateId) => ({ kind: 'conquer', by, target, provinces: [] }) as never;

describe('ali-1 — nobody enters by treaty on its own', () => {
  it('an ally that would refuse stays out of an AI war; one that would come is called by the AI defender', () => {
    const ctx = game();
    bare(ctx, ['AUS', 'SAX', 'BAV', 'HAN']);
    addTreaty(ctx, 'alliance', ['SAX', 'BAV']);
    addTreaty(ctx, 'alliance', ['SAX', 'HAN']);
    // Bavaria likes Saxony and has nothing against the war; Hanover hates Saxony
    ctx.addRelation('BAV', 'SAX', 90 - ctx.relation('BAV', 'SAX'));
    ctx.addRelation('HAN', 'SAX', -90 - ctx.relation('HAN', 'SAX'));
    ctx.s.states.AUS.army.size /= 10; // no fear of Austria
    const willB = callWill(ctx, 'BAV', 'SAX', 'AUS', 'def', 'alliance', { mine: ['SAX'], theirs: ['AUS'] });
    const w = startWar(ctx, 'AUS', 'SAX', goal('AUS', 'SAX'), 'none', true);
    const bav = (w.calls ?? []).find((c) => c.ally === 'BAV');
    const han = (w.calls ?? []).find((c) => c.ally === 'HAN');
    expect(willB.joins).toBe(true);
    expect(bav?.result).toBe('joined');
    expect(w.defenders).toContain('BAV');
    // the AI never calls one that would refuse
    expect(han).toBeUndefined();
    expect(w.defenders).not.toContain('HAN');
  });

  it('the player declares without calling: no ally enters; a call later answers as the forecast said', () => {
    const ctx = game('SAR');
    bare(ctx, ['SAR', 'MOD', 'TUS', 'PAP']);
    addTreaty(ctx, 'alliance', ['SAR', 'TUS']);
    ctx.addRelation('TUS', 'SAR', 90 - ctx.relation('TUS', 'SAR'));
    const fc = warForecast(ctx, 'SAR', 'MOD')!;
    const tus = fc.attacker.find((m) => m.id === 'TUS')!;
    expect(tus.call?.treaty).toBe('alliance');
    const r = applyAction(ctx, { type: 'war.declare', target: 'MOD', goal: goal('SAR', 'MOD') });
    expect(r.ok, r.text).toBe(true);
    const w = Object.values(ctx.s.wars).find((x) => x.attackers[0] === 'SAR')!;
    expect(w.attackers).toEqual(['SAR']);
    const row = callRows(ctx, w, 'SAR').find((x) => x.id === 'TUS')!;
    const c = applyAction(ctx, { type: 'war.call', war: w.id, ally: 'TUS' });
    expect(c.ok, c.text).toBe(true);
    expect(w.attackers.includes('TUS')).toBe(row.will.joins);
    expect(w.attackers.includes('TUS')).toBe(tus.chance >= 1);
  });
});

describe('ali-4 — the refusal', () => {
  function refusal(side: 'att' | 'def') {
    const ctx = game();
    bare(ctx, ['AUS', 'SAX', 'BAV']);
    const [caller, enemy] = side === 'def' ? ['SAX', 'AUS'] : ['AUS', 'SAX'];
    addTreaty(ctx, 'alliance', [caller, 'BAV']);
    ctx.addRelation('BAV', caller, -60 - ctx.relation('BAV', caller));
    const w = side === 'def' ? startWar(ctx, enemy, caller, goal(enemy, caller), 'none', true) : startWar(ctx, caller, enemy, goal(caller, enemy), 'none', true);
    const prestige = ctx.s.states.BAV.prestige;
    const r = callAlly(ctx, w, caller, 'BAV');
    expect(r.joined).toBe(false);
    return { ctx, caller, prestige, w };
  }
  it('in the caller\'s defensive war it ends the alliance and costs prestige', () => {
    const { ctx, caller, prestige } = refusal('def');
    expect(ctx.hasTreaty(caller, 'BAV', 'alliance')).toBe(false);
    expect(ctx.s.states.BAV.prestige).toBe(prestige - ctx.bal.allies.refusePrestige);
  });
  it('in its offensive war the alliance stands', () => {
    const { ctx, caller, prestige } = refusal('att');
    expect(ctx.hasTreaty(caller, 'BAV', 'alliance')).toBe(true);
    expect(ctx.s.states.BAV.prestige).toBe(prestige);
  });
  it('one who refused cannot be called again before callRetryMonths', () => {
    const { ctx, caller, w } = refusal('att');
    const again = callAlly(ctx, w, caller, 'BAV');
    expect(again.ok).toBe(false);
    expect(again.text).toMatch(/de novo em 12 meses/);
    ctx.s.meta.turn += ctx.bal.allies.callRetryMonths;
    expect(callAlly(ctx, w, caller, 'BAV').ok).toBe(true);
  });
});

describe('ali-3 — each part moves the will the right way', () => {
  const base = () => {
    const ctx = game();
    bare(ctx, ['AUS', 'SAX', 'BAV']);
    addTreaty(ctx, 'alliance', ['SAX', 'BAV']);
    return ctx;
  };
  const will = (ctx: Ctx) => callWill(ctx, 'BAV', 'SAX', 'AUS', 'def', 'alliance', { mine: ['SAX'], theirs: ['AUS'] });
  it('weariness: a recent war weighs against', () => {
    const ctx = base();
    const a = will(ctx).S;
    ctx.s.states.BAV.flags.last_war_turn = ctx.turn - 6;
    expect(will(ctx).S).toBeLessThan(a);
    expect(will(ctx).parts.cansaco).toBeLessThan(0);
  });
  it('favours owed to the caller push it in', () => {
    const ctx = base();
    const a = will(ctx).S;
    ctx.s.diplomacy.favors['BAV>SAX'] = 10;
    expect(will(ctx).S).toBe(a + 10);
  });
  it('a belligerent people pushes, a pacifist one holds back', () => {
    const ctx = base();
    ctx.s.states.BAV.opinion = 60;
    const hawk = will(ctx).S;
    ctx.s.states.BAV.opinion = -60;
    expect(will(ctx).S).toBeLessThan(hawk);
  });
  it('a rival on the other side pushes it in', () => {
    const ctx = base();
    const a = will(ctx).S;
    makeRivals(ctx.s, 'BAV', 'AUS');
    // rivalry is read once per month (per Ctx): a fresh Ctx sees the new ambitions
    expect(will(new Ctx(ctx.s)).S).toBeGreaterThanOrEqual(a + ctx.bal.allies.rival - 1);
  });
  it('a far stronger enemy next door makes it afraid', () => {
    const ctx = base();
    expect(ctx.neighbors('BAV')).toContain('AUS');
    ctx.s.states.AUS.army.size *= 10;
    expect(will(ctx).parts.medo).toBeLessThan(0);
  });
  it('a promise to enter (refuse_call) adds its weight, and refusing breaks it', () => {
    const ctx = base();
    const a = will(ctx).S;
    const { commitment } = makeCommitment(ctx, { bound: 'BAV', party: 'SAX', text: 'Entrar na guerra contra a Áustria', months: 60, source: { kind: 'audience', title: 'Audiência' }, clauses: [{ on: 'refuse_call', target: 'AUS', then: [['state.prestige', -15]], text: 'prestígio −15' }] } as never);
    expect(commitment).toBeTruthy();
    expect(will(ctx).S).toBe(a + ctx.bal.allies.promise);
    // even so it refuses (hated caller): the promise breaks
    ctx.addRelation('BAV', 'SAX', -100 - ctx.relation('BAV', 'SAX'));
    ctx.s.states.BAV.flags.last_war_turn = ctx.turn;
    ctx.s.states.BAV.opinion = -100;
    const w = startWar(ctx, 'AUS', 'SAX', goal('AUS', 'SAX'), 'none', true);
    expect(w.defenders).not.toContain('BAV');
    const r = callAlly(ctx, w, 'SAX', 'BAV');
    expect(r.joined).toBe(false);
    expect(commitment!.status).toBe('broken');
  });
});

describe('ali-2 — the AI rule', () => {
  it('an AI attacker far stronger does not call; one that is not clearly stronger does', () => {
    const ctx = game();
    bare(ctx, ['AUS', 'SAX', 'BAV']);
    addTreaty(ctx, 'alliance', ['AUS', 'BAV']);
    ctx.addRelation('BAV', 'AUS', 90 - ctx.relation('BAV', 'AUS'));
    ctx.s.states.AUS.army.size *= 10;
    const w = startWar(ctx, 'AUS', 'SAX', goal('AUS', 'SAX'), 'none', true);
    expect(w.attackers).not.toContain('BAV');
    // the enemy grows: now the attacker calls
    ctx.s.states.AUS.army.size /= 10;
    ctx.s.states.SAX.army.size *= 20;
    aiCalls(ctx, w);
    const will = callWill(ctx, 'BAV', 'AUS', 'SAX', 'att', 'alliance', { mine: w.attackers, theirs: w.defenders });
    expect(w.attackers.includes('BAV')).toBe(will.joins);
  });
});
