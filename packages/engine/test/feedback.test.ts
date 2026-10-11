// Player feedback, 2026-10-07: guarantees only of weaker states, mobilization that stays, liberation only of
// nations that can exist on their own, a "how to advance" checklist per milestone, and the Statuto path.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, acceptance, ambitionFromDef, conditionGuide, isReleasable, nationDef, peaceOptions } from '../src/index';
import { loadContent } from '@mp/content';

function host(player = 'SAR', seed = 'feedback') {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
}

describe('guarantees', () => {
  it('a secondary power cannot guarantee a great power; a great power can guarantee a minor', () => {
    const h = host('SAR');
    const ctx = new Ctx(h.state);
    const a = acceptance(ctx, 'SAR', 'FRA', 'guarantee');
    expect(a.impossible).toBe(true);
    expect(a.reason).toMatch(/menor e mais fraco/);
    expect(acceptance(ctx, 'SAR', 'PAR', 'guarantee').impossible).toBeFalsy();
    const r = h.act({ type: 'diplo', action: 'guarantee', target: 'FRA' });
    expect(r.ok).toBe(false);
    expect(new Ctx(h.state).hasTreaty('SAR', 'FRA', 'guarantee')).toBe(false);
  });
});

describe('mobilization', () => {
  it('the player stays mobilized at peace until they stand down', () => {
    const h = host('SAR');
    h.act({ type: 'war.mobilize', mobilize: true });
    h.advance(3);
    expect(h.state.states.SAR.army.mobilized).toBe(true);
    h.act({ type: 'war.mobilize', mobilize: false });
    expect(h.state.states.SAR.army.mobilized).toBe(false);
  });
});

describe('liberation', () => {
  it('national states are releasable; multinational projects are only formed', () => {
    const ctx = new Ctx(host().state);
    expect(isReleasable(nationDef(ctx, 'hungary'))).toBe(true);
    expect(isReleasable(nationDef(ctx, 'poland'))).toBe(true);
    expect(isReleasable(nationDef(ctx, 'latin_empire'))).toBe(false);
    expect(isReleasable(nationDef(ctx, 'danubian_confederation'))).toBe(false);
  });

  it('the peace table never offers to liberate the Latin Empire from Switzerland', () => {
    const h = host('SAR');
    h.act({ type: 'war.declare', target: 'SWI', goal: { kind: 'conquer' } as never });
    const w = Object.values(h.state.wars).find((x) => x.attackers[0] === 'SAR')!;
    const opt = peaceOptions(new Ctx(h.state), w, 'SAR')!;
    expect(opt.liberate.map((l) => l.nation)).not.toContain('latin_empire');
  });
});

describe('the Statuto path', () => {
  it('constitution level 1 turns an absolute monarchy constitutional (the granted charter)', () => {
    const h = host('SAR');
    expect(h.state.states.SAR.government).toBe('absolute_monarchy');
    for (let i = 0; i < 6 && h.state.states.SAR.government === 'absolute_monarchy'; i++) {
      h.act({ type: 'reform.propose', reform: 'constitution', direction: 1 });
      h.advance(12);
    }
    expect(h.state.states.SAR.government).toBe('constitutional_monarchy');
    expect((h.state.states.SAR.reforms.constitution ?? 0) >= 1).toBe(true);
  });
});

describe('how to advance (milestone guide)', () => {
  it('turns each milestone of the Italian ambition into checklist lines with current values and actions', () => {
    const h = host('SAR');
    const def = loadContent().ambitions.find((a) => a.id === 'SAR.historical.italy')!;
    h.act({ type: 'ambition.set', ambition: ambitionFromDef(def, 'SAR') });
    const ms = h.ambitions()[0].milestones;
    const statuto = ms.find((m) => m.id === 'statuto')!;
    expect(statuto.guide[0].ok).toBe(false);
    expect(statuto.guide[0].actions[0].action).toEqual({ type: 'reform.propose', reform: 'constitution', direction: 1 });
    const cavour = ms.find((m) => m.id === 'cavour_program')!;
    expect(cavour.guide.find((l) => l.text.startsWith('Indústria'))?.progress).toMatch(/agora: .*\/7/);
    const lombardy = ms.find((m) => m.id === 'lombardy')!;
    expect(lombardy.guide[0].actions.some((a) => a.label.startsWith('Comprar Milão'))).toBe(true);
    const duchies = ms.find((m) => m.id === 'central_italy')!;
    expect(duchies.guide[0].actions.some((a) => a.label.includes('plebiscito'))).toBe(true);
    // pure
    const ctx = new Ctx(h.state);
    const or = conditionGuide(ctx, ['or', ['owns', '$THIS', 'PROV_MILAN'], ['relations', '$THIS', 'FRA', 99]], 'SAR');
    expect(or[0].any).toHaveLength(2);
  });
});

describe('no repeated gestures (bug: marrying the same country again and again)', () => {
  it('marriage, insult, subsidy, recognition and re-signing a treaty cannot be repeated for free', () => {
    const h = host('SAR');
    h.state.audiences.sOffsets['SAR:SIC:dynastic_marriage'] = 60;
    expect(h.act({ type: 'diplo', action: 'dynastic_marriage', target: 'SIC' }).ok).toBe(true);
    const r2 = h.act({ type: 'diplo', action: 'dynastic_marriage', target: 'SIC' });
    expect(r2.ok).toBe(false);
    expect(r2.text).toMatch(/casamento/);
    expect(h.act({ type: 'diplo', action: 'insult', target: 'AUS' }).ok).toBe(true);
    const prestige = h.state.states.SAR.prestige;
    expect(h.act({ type: 'diplo', action: 'insult', target: 'AUS' }).ok).toBe(false);
    expect(h.state.states.SAR.prestige).toBe(prestige);
    h.state.states.SAR.treasury = 500;
    expect(h.act({ type: 'diplo', action: 'subsidy', target: 'PAR' }).ok).toBe(true);
    const t = h.state.states.SAR.treasury;
    expect(h.act({ type: 'diplo', action: 'subsidy', target: 'PAR' }).ok).toBe(false);
    expect(h.state.states.SAR.treasury).toBe(t);
    // a treaty already signed cannot be signed again for another +relations
    const ctx = new Ctx(h.state);
    h.state.audiences.sOffsets['SAR:FRA:non_aggression'] = 60;
    expect(h.act({ type: 'diplo', action: 'non_aggression', target: 'FRA' }).ok).toBe(true);
    const rel = ctx.relation('SAR', 'FRA');
    const again = h.act({ type: 'diplo', action: 'non_aggression', target: 'FRA' });
    expect(again.ok).toBe(false);
    expect(new Ctx(h.state).relation('SAR', 'FRA')).toBeLessThanOrEqual(rel);
    // the limit shows in the menu
    const opt = h.diplomacyOptions('SIC').find((o) => o.action === 'dynastic_marriage')!;
    expect(opt.reason).toMatch(/casamento/);
  });

  it('a law in debate cannot be proposed again (spec 0.11.0); a movement repressed once every 6 months', () => {
    const h = host('SAR');
    expect(h.act({ type: 'reform.propose', reform: 'press_freedom', direction: 1 }).action).toBe('reform.propose');
    const lvl = h.state.states.SAR.reforms.press_freedom ?? 0;
    const again = h.act({ type: 'reform.propose', reform: 'press_freedom', direction: 1 });
    expect(again.ok).toBe(false);
    expect(again.text).toMatch(/em debate/);
    expect(h.state.states.SAR.reforms.press_freedom ?? 0).toBe(lvl);
    const mid = h.state.states.SAR.movements.find((m) => !h.state.movements[m].dead)!;
    h.act({ type: 'movement.repress', movement: mid });
    const stab = h.state.states.SAR.stability;
    expect(h.act({ type: 'movement.repress', movement: mid }).ok).toBe(false);
    expect(h.state.states.SAR.stability).toBe(stab);
    // the next year (advance stops at interrupts: crises and treaties ask the player more often since 0.10.0)
    const year = h.state.meta.date.year;
    for (let i = 0; i < 24 && h.state.meta.date.year === year; i++) h.advance(1);
    expect(h.act({ type: 'reform.propose', reform: 'press_freedom', direction: 1 }).text).not.toMatch(/em debate/);
  });
});
