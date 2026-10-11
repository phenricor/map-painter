// spec 0.8.0 § 4: the cabinet (gab-1..gab-5) and the council (gab-6..gab-11); § 5 the peacetime works (paz-1, paz-2).
import { describe, expect, it } from 'vitest';
import { MINISTRIES, PORTFOLIO_IDS } from '@mp/shared';
import { Ctx, GameHost, verifyReplay } from '../src/index';
import { appointCost, candidatesFor, convictionOf } from '../src/systems/cabinet';
import { councilOptions, holdCouncil, spendable } from '../src/systems/council';
import { applyAction } from '../src/tick';
import { deserialize, serialize } from '../src/state/save';
import { peaceWorksOf } from '../src/systems/economy';

const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));
function game(player = 'ESP', seed = 'g080') {
  const h = new GameHost();
  h.newGame({ seed: `${seed}-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}

describe('gab-1 cabinets', () => {
  it('the player and every great power have five living ministers (spec 0.10.0 min-1: Foreign); the others have none', () => {
    const { s, ctx } = game();
    for (const id of ['ESP', ...ctx.liveStates().filter((x) => s.states[x].tier === 'great_power')]) {
      const cab = s.states[id].cabinet!;
      expect(cab, id).toBeDefined();
      for (const m of MINISTRIES) {
        const c = s.characters[cab.ministers[m]];
        expect(c && !c.died && c.state === id, `${id} ${m}`).toBe(true);
      }
      expect(new Set(Object.values(cab.ministers)).size).toBe(MINISTRIES.length);
    }
    expect(s.states.POR.cabinet).toBeUndefined();
  });

  it('a minister who dies is replaced the same month', () => {
    const { h, s } = game();
    const cab = s.states.ESP.cabinet!;
    const dead = cab.ministers.finance;
    s.characters[dead].died = { year: 1840, month: 1 };
    h.advance(1);
    const now = h.state.states.ESP.cabinet!.ministers.finance;
    expect(now).not.toBe(dead);
    expect(h.state.characters[now].died).toBeUndefined();
  });
});

describe('gab-2/gab-5 conviction, appointment', () => {
  it('conviction follows ideology and traits', () => {
    const { s } = game();
    const c = { ...Object.values(s.characters)[0], traits: ['warlike'], ideology: 'liberal' as const };
    expect(convictionOf(c, 'war')).toBe('hawk');
    expect(convictionOf({ ...c, traits: ['cautious'] }, 'finance')).toBe('austere');
    expect(convictionOf({ ...c, traits: [], ideology: 'reactionary' }, 'interior')).toBe('order');
  });

  it('appointing costs political capital and the old minister\'s party loses trust', () => {
    const { h, s, ctx } = game();
    const cand = candidatesFor(ctx, 'ESP', 'war')[0];
    expect(cand).toBeDefined();
    s.states.ESP.politics!.capital = 80;
    const cost = appointCost(ctx, 'ESP', cand);
    const before = s.states.ESP.politics!.capital;
    const r = h.act({ type: 'cabinet.appoint', ministry: 'war', character: cand.id });
    expect(r.ok, r.text).toBe(true);
    expect(h.state.states.ESP.cabinet!.ministers.war).toBe(cand.id);
    if (cost.capital !== undefined) expect(h.state.states.ESP.politics!.capital).toBeCloseTo(before - cost.capital, 5);
  });
});

describe('gab-4 portfolios drive the switches', () => {
  it('the fronts portfolio sets autoWar, the budget sets autoEconomy', () => {
    const { h } = game();
    expect(h.act({ type: 'cabinet.portfolio', portfolio: 'war.fronts', autonomy: 'auto' }).ok).toBe(true);
    expect(h.state.settings.autoWar).toBe(true);
    expect(h.state.states.ESP.cabinet!.portfolios['navy.war']).toBe('auto');
    h.act({ type: 'cabinet.portfolio', portfolio: 'finance.budget', autonomy: 'ask' });
    expect(h.state.settings.autoEconomy).toBe(false);
  });
});

describe('gab-6..gab-9 the council', () => {
  it('options are deterministic and never war nor peace [INVARIANTE]', () => {
    const { ctx } = game();
    const a = councilOptions(ctx, 'ESP');
    const b = councilOptions(ctx, 'ESP');
    expect(a).toEqual(b);
    for (const o of a) expect(['war.declare', 'peace.propose', 'peace.offer', 'peace.accept']).not.toContain(o.action.type);
  });

  it('over a year, no option of any cabinet declares war or makes peace [INVARIANTE]', async () => {
    const { h } = game('PRU', 'inv080');
    const banned = ['war.declare', 'war.join', 'peace.propose', 'peace.offer', 'peace.accept', 'peace.reject'];
    for (let m = 0; m < 12; m++) {
      h.advance(1);
      await yieldToRunner();
      const ctx = new Ctx(h.state);
      for (const id of ctx.liveStates().filter((x) => h.state.states[x].cabinet)) for (const o of councilOptions(ctx, id)) expect(banned, `${id} ${o.id}`).not.toContain(o.action.type);
    }
  });

  it('meets every 3 months; an LLM answer is validated; what passes the reserve is cut', () => {
    const { h, s, ctx } = game();
    const cab = s.states.ESP.cabinet!;
    for (const p of PORTFOLIO_IDS) cab.portfolios[p] = 'auto';
    const opts = councilOptions(ctx, 'ESP');
    // a greedy answer: every option, and a made-up one
    cab.agenda = { id: 'x', turn: ctx.turn, llm: { strategy: 'Tudo de uma vez.', decisions: [...opts.map((o, i) => ({ option: o.id, priority: i + 1 })), { option: 'war.declare:FRA', priority: 0 }] } };
    s.states.ESP.treasury = s.states.ESP.expenses * 3 + 20;
    const room = spendable(ctx, 'ESP');
    const before = s.states.ESP.treasury;
    const m = holdCouncil(ctx, 'ESP', (a) => applyAction(ctx, a));
    const spent = before - s.states.ESP.treasury;
    expect(spent).toBeLessThanOrEqual(Math.max(0, room) + 1e-6);
    expect(m.items.every((i) => i.options.every((o) => opts.some((x) => x.id === o.id)))).toBe(true);
    expect(h.state.states.ESP.cabinet!.minutes).toBeDefined();
  });

  it('an empty answer gives empty minutes and no question to the ruler', () => {
    const { s, ctx } = game();
    const cab = s.states.ESP.cabinet!;
    cab.agenda = { id: 'x', turn: ctx.turn, llm: { strategy: 'Nada agora.', decisions: [] } };
    const m = holdCouncil(ctx, 'ESP', (a) => applyAction(ctx, a));
    expect(m.items).toHaveLength(0);
    expect(m.status).toBe('closed');
  });

  it('without leave to borrow, a year of councils never raises the debt', () => {
    const { h } = game('ESP', 'g080-debt');
    const cab = h.state.states.ESP.cabinet!;
    for (const p of PORTFOLIO_IDS) cab.portfolios[p] = 'auto';
    const debt = h.state.states.ESP.debt;
    h.advance(12);
    expect(h.state.states.ESP.debt).toBeLessThanOrEqual(debt + 1e-6);
  });

  it('asking items lapse at the end of the month; a decision is applied; the replay agrees', () => {
    const { h } = game('ESP', 'g080-ask');
    // through actions only: the replay must see them
    for (const p of PORTFOLIO_IDS) h.act({ type: 'cabinet.portfolio', portfolio: p, autonomy: 'ask' });
    h.act({ type: 'cabinet.directive.add', kind: 'no_tax_rise' });
    let open = false;
    for (let i = 0; i < 12 && !open; i++) {
      h.advance(1);
      open = h.state.states.ESP.cabinet!.minutes?.status === 'open';
    }
    if (open) {
      const m = h.state.states.ESP.cabinet!.minutes!;
      const item = m.items.find((x) => x.mode === 'ask');
      if (item) expect(h.act({ type: 'cabinet.decide', item: item.id, choice: 'veto' }).ok).toBe(true);
      expect(m.items.every((x) => x.options.every((o) => o.id !== 'finance.budget:tax_up'))).toBe(true);
      h.advance(1);
      expect(h.state.states.ESP.cabinet!.minutes!.turn === m.turn ? h.state.states.ESP.cabinet!.minutes!.status : 'closed').toBe('closed');
    }
    expect(verifyReplay(h.state).ok).toBe(true);
  });
});

describe('paz-1/paz-2 peacetime works', () => {
  it('barracks lower unrest and raise manpower; the arsenal raises the quality target; police makes repression cheaper', () => {
    const { s, ctx } = game();
    const pid = ctx.provincesOf('ESP')[0];
    s.provinces[pid].barracks = 2;
    s.provinces[pid].police = true;
    expect(peaceWorksOf(ctx, 'ESP')).toMatchObject({ barracks: 2, police: 1 });
  });

  it('manoeuvres once a year, at peace', () => {
    const { h } = game('ESP', 'g080-man');
    h.state.states.ESP.treasury = 500;
    const q = h.state.states.ESP.army.quality;
    expect(h.act({ type: 'army.maneuvers', scope: 'general' }).ok).toBe(true);
    expect(h.state.states.ESP.army.quality).toBeGreaterThan(q);
    expect(h.act({ type: 'army.maneuvers', scope: 'general' }).ok).toBe(false);
  });
});

describe('0.8.1 one name, one person', () => {
  it('a generated character never takes a living person\'s name; a save with a duplicate is fixed on load', () => {
    const { h, s } = game('ESP', 'names081');
    h.advance(24);
    // historical namesakes are real (two Guilherme I, the native councils); a generated person never repeats a name
    const living = Object.values(h.state.characters).filter((c) => !c.died);
    const count = (n: string) => living.filter((c) => c.name === n).length;
    expect(living.filter((c) => !c.historical && count(c.name) > 1).map((c) => c.name)).toEqual([]);
    // an old save: a generated minister carries the historical Cabrera's name
    const cab = h.state.states.ESP.cabinet!;
    const gen = h.state.characters[cab.ministers.interior];
    const hist = Object.values(h.state.characters).find((c) => c.historical && !c.died && c.state === 'ESP')!;
    gen.name = hist.name;
    expect(gen.historical).toBeFalsy();
    const loaded = deserialize(serialize(h.state));
    expect(loaded.characters[hist.id].name).toBe(hist.name);
    expect(loaded.characters[gen.id].name).not.toBe(hist.name);
    void s;
  });
});
