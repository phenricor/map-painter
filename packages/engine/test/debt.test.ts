// Debt the player can act on (docs/specs/0.4.2 § 2): pay part or all, borrow up to the limit, renegotiate with the
// bankers, make a defeated enemy take over part of the debt, and the Director's effect on debt.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, advisorActions, applyEffect, desiredTerms, compileEffects, concludePeace, debtLimit, debtView, describeEffect, peaceOptions, verifyReplay, worldIndex } from '../src/index';

const setup = (seed: string, debt: number, treasury: number) => {
  const h = new GameHost();
  h.newGame({ seed, playerState: 'SAR' });
  const st = h.state.states.SAR;
  st.debt = debt;
  st.treasury = treasury;
  return { h, st };
};

describe('debt (spec 0.4.2 § 2)', () => {
  it('pays part: treasury 50, debt 80, pay 30 → 20 and 50, and next month’s interest falls in proportion', () => {
    const { h, st } = setup('debt-part', 80, 50);
    const rate = st.interestRate;
    expect(h.act({ type: 'debt.repay', amount: 30 }).ok).toBe(true);
    expect(st.treasury).toBeCloseTo(20, 5);
    expect(st.debt).toBeCloseTo(50, 5);
    h.advance(1);
    expect(h.state.states.SAR.expenseBreakdown!.juros).toBeCloseTo((50 * rate) / 12, 1);
  });

  it('asking for more than the treasury pays only the treasury; with no debt there is nothing to pay', () => {
    const { h, st } = setup('debt-more', 80, 20);
    expect(h.act({ type: 'debt.repay', amount: 999 }).ok).toBe(true);
    expect(st.treasury).toBeCloseTo(0, 5);
    expect(st.debt).toBeCloseTo(60, 5);
    st.debt = 0;
    st.treasury = 10;
    expect(h.act({ type: 'debt.repay', amount: 5 }).ok).toBe(false);
  });

  it('pays all: "Pagar o que der" clears it and next month has no interest', () => {
    const { h, st } = setup('debt-all', 40, 100);
    const v = debtView(new Ctx(h.state), 'SAR');
    const all = v.repay.find((o) => o.label === 'Pagar o que der')!;
    expect(h.act({ type: 'debt.repay', amount: all.amount }).ok).toBe(true);
    expect(st.debt).toBe(0);
    h.advance(1);
    expect(h.state.states.SAR.expenseBreakdown!.juros).toBe(0);
  });

  it('the preview’s interest saving equals what the engine applies (±0,1)', () => {
    const { h, st } = setup('debt-preview', 120, 60);
    const v = debtView(new Ctx(h.state), 'SAR');
    const half = v.repay[0];
    const shown = Number(half.gains[0].match(/economiza ([\d,]+)/)![1].replace(',', '.'));
    const before = (st.debt * st.interestRate) / 12;
    h.act({ type: 'debt.repay', amount: half.amount });
    const after = (st.debt * st.interestRate) / 12;
    expect(Math.abs(before - after - shown)).toBeLessThanOrEqual(0.1);
  });

  it('borrows up to the limit, refuses beyond with a reason in Portuguese', () => {
    const { h, st } = setup('debt-borrow', 0, 0);
    const limit = debtLimit(new Ctx(h.state), 'SAR');
    expect(h.act({ type: 'debt.borrow', amount: 10 }).ok).toBe(true);
    expect(st.debt).toBeCloseTo(10, 5);
    expect(st.treasury).toBeCloseTo(10, 5);
    const r = h.act({ type: 'debt.borrow', amount: limit });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/teto/);
    expect(debtView(new Ctx(h.state), 'SAR').borrow.at(-1)!.amount).toBeCloseTo(limit - 10, 0);
  });

  it('renegotiates: a longer term lowers the rate; then waits; a recent default blocks it', () => {
    const { h } = setup('debt-reneg', 100, 0);
    const twin = setup('debt-reneg', 100, 0).h;
    expect(h.act({ type: 'debt.renegotiate', option: 'extend' }).ok).toBe(true);
    h.advance(1);
    twin.advance(1);
    // two points off, less the small discount the prestige paid for it would have given
    const cut = twin.state.states.SAR.interestRate - h.state.states.SAR.interestRate;
    expect(cut).toBeGreaterThan(0.018);
    expect(cut).toBeLessThanOrEqual(0.021);
    const again = h.act({ type: 'debt.renegotiate', option: 'commission' });
    expect(again.ok).toBe(false);
    expect(again.text).toMatch(/de novo em/);
    const b = setup('debt-reneg-2', 100, 0);
    b.st.flags.repudiated = b.h.state.meta.turn;
    expect(b.h.act({ type: 'debt.renegotiate', option: 'extend' }).text).toMatch(/calote/);
    const c = setup('debt-reneg-3', 100, 0);
    expect(c.h.act({ type: 'debt.renegotiate', option: 'commission' }).ok).toBe(true);
    expect(c.st.debt).toBeCloseTo(75, 5);
    expect(c.st.flags.creditor_commission).toBeDefined();
  });

  it('"Assumir dívida": offered when the winner has debt, and the peace moves it within the limits', () => {
    const h = new GameHost();
    h.newGame({ seed: 'debt-peace', playerState: 'SAR' });
    const s = h.state;
    const w = Object.values(s.wars).find((x) => x.attackers.includes('FRA') || x.defenders.includes('FRA'))!;
    const side = w.attackers.includes('FRA') ? 'att' : 'def';
    const enemy = side === 'att' ? w.defenders[0] : w.attackers[0];
    s.states.FRA.debt = 200;
    const opt = peaceOptions(new Ctx(s), w, 'FRA')!;
    expect(opt.debtTransfer).toBeTruthy();
    const amount = opt.debtTransfer!.amount;
    expect(amount).toBeLessThanOrEqual(200);
    const enemyDebt = s.states[enemy].debt;
    concludePeace(new Ctx(s), w, [{ kind: 'debt_transfer' }], side);
    expect(s.states.FRA.debt).toBeCloseTo(200 - amount, 0);
    expect(s.states[enemy].debt).toBeCloseTo(enemyDebt + amount, 0);
  });

  it('Director: state.debt validates and describes; a huge write-off is cut at the cap; state.loan refuses negatives', () => {
    const { h, st } = setup('debt-dsl', 500, 0);
    const ctx = new Ctx(h.state);
    const idx = worldIndex(ctx);
    expect(() => compileEffects([['state.debt', -20]], idx, { director: true, enforceCaps: true })).not.toThrow();
    expect(describeEffect(['state.debt', -20], ctx, 'SAR', { $THIS: 'SAR' })).toBe('Dívida −20');
    expect(() => compileEffects([['state.loan', -10]], idx, { director: true })).toThrow();
    const cap = Math.max(10, st.income * 12);
    applyEffect(['state.debt', -500], ctx, 'SAR', { $THIS: 'SAR' }, { source: 'director' } as never);
    expect(st.debt).toBeCloseTo(500 - cap, 5);
    applyEffect(['state.debt', -9999], ctx, 'SAR', { $THIS: 'SAR' }, { source: 'event' } as never);
    expect(st.debt).toBe(0);
  });

  it('the new actions are logged: the replay reproduces the game', { timeout: 60_000 }, () => {
    const h = new GameHost();
    h.newGame({ seed: 'debt-replay', playerState: 'SAR' });
    expect(h.act({ type: 'debt.borrow', amount: 20 }).ok).toBe(true);
    h.advance(1);
    expect(h.act({ type: 'debt.repay', amount: 5 }).ok).toBe(true);
    expect(h.act({ type: 'debt.renegotiate', option: 'extend' }).ok).toBe(true);
    for (let m = 0; m < 3; m++) h.advance(1);
    expect(verifyReplay(h.state).ok).toBe(true);
  });

  it('an indebted AI winner asks the loser to take over part of its debt', () => {
    const h = new GameHost();
    h.newGame({ seed: 'debt-ai', playerState: 'SAR' });
    const s = h.state;
    const w = Object.values(s.wars).find((x) => x.attackers.includes('FRA') || x.defenders.includes('FRA'))!;
    const side = w.attackers.includes('FRA') ? 'att' : 'def';
    s.states.FRA.debt = Math.max(0, s.states.FRA.income) * 36;
    const terms = desiredTerms(new Ctx(s), w, side, 100);
    expect(terms.some((t) => t.kind === 'debt_transfer')).toBe(true);
    s.states.FRA.debt = 0;
    expect(desiredTerms(new Ctx(s), w, side, 100).some((t) => t.kind === 'debt_transfer')).toBe(false);
  });

  it('the Advisor can suggest paying the debt, with gain and loss', () => {
    const { h } = setup('debt-advisor', 80, 50);
    const out = advisorActions(h.state, [{ kind: 'debt', debt: 'repay', price: 30, why: 'juros altos' }]);
    expect(out[0].action).toEqual({ type: 'debt.repay', amount: 30 });
    expect(out[0].outcome!.gains[0]).toMatch(/economiza/);
    expect(advisorActions(h.state, [{ kind: 'debt', debt: 'borrow', price: 99999, why: 'x' }])[0].invalid).toMatch(/teto/);
  });
});
