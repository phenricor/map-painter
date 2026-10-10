// spec 0.7.0 § 5: standing diplomatic orders (aut-1) and the automatic budget (aut-2), for the player only.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, verifyReplay } from '../src/index';
import { automationMonthly } from '../src/systems/automation';

function game(player = 'ESP', seed = 'a070') {
  const h = new GameHost();
  h.newGame({ seed: `${seed}-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}

describe('aut-1 standing orders', () => {
  it('"improve relations up to 50" acts when the six months allow it and rests at the goal', () => {
    const { h } = game();
    new Ctx(h.state).setRelation('ESP', 'POR', 0);
    expect(h.act({ type: 'order.set', kind: 'improve', target: 'POR', goal: 50 }).ok).toBe(true);
    h.advance(1);
    const first = h.state.worldFlags['improve:ESP:POR'];
    expect(first).toBeDefined();
    h.advance(3);
    expect(h.state.worldFlags['improve:ESP:POR']).toBe(first);
    expect(h.state.automation!.orders[0].last!.text).toMatch(/aguarda/);
    new Ctx(h.state).setRelation('ESP', 'POR', 60);
    h.advance(1);
    expect(h.state.automation!.orders[0].last!.text).toMatch(/meta atingida/);
  });

  it('orders and the automatic budget are logged actions: the replay agrees', () => {
    const { h } = game('ESP', 'a070-replay');
    h.act({ type: 'order.set', kind: 'improve', target: 'POR', goal: 100 });
    h.act({ type: 'settings.set', settings: { autoEconomy: true } as never });
    h.advance(7);
    expect(verifyReplay(h.state).ok).toBe(true);
  });

  it('a standing subsidy never takes the treasury below three months of expenses', () => {
    const { h, s, ctx } = game();
    ctx.setRelation('ESP', 'POR', 0);
    h.act({ type: 'order.set', kind: 'subsidy', target: 'POR', goal: 75, amount: 50 });
    s.states.ESP.expenses = 40;
    s.states.ESP.treasury = 150;
    automationMonthly(ctx);
    expect(s.states.ESP.treasury).toBe(150);
    expect(s.automation!.orders[0].last!.text).toMatch(/3 meses de despesa/);
    s.states.ESP.treasury = 500;
    automationMonthly(ctx);
    expect(s.states.ESP.treasury).toBe(450);
  });

  it('the AI is not concerned, and influence is only for a great power', () => {
    const { h } = game();
    expect(h.act({ type: 'order.set', kind: 'influence', target: 'POR', goal: 50 }).ok).toBe(false);
  });
});

describe('aut-2 the government balances the budget', () => {
  it('a deficit with a short treasury raises the tax, or cuts the dearest priority, and says why', () => {
    const { h, s, ctx } = game();
    h.act({ type: 'settings.set', settings: { autoEconomy: true } as never });
    const st = s.states.ESP;
    // spec 0.8.0 gab-4: with a cabinet the Finance minister does this at the council; here, the government without one
    delete st.cabinet;
    st.taxLevel = 'medium';
    st.stability = 10;
    st.income = 50;
    st.expenses = 70;
    st.treasury = 30;
    s.meta.date.month = 4;
    automationMonthly(ctx);
    expect(st.taxLevel).toBe('high');
    expect(s.automation!.economyLog[0].text).toMatch(/déficit/);
    st.budgetPriorities = { army: 1, navy: 2, education: 1, infrastructure: 1, industry: 1 };
    s.meta.date.month = 7;
    automationMonthly(ctx);
    expect(st.budgetPriorities.navy).toBe(1);
    expect(s.automation!.economyLog[0].text).toMatch(/marinha/);
  });
});
