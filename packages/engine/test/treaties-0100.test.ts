// spec 0.10.0 tra-1..tra-5: treaties with a term and clauses — a 5-year treaty warns and lapses, a secret clause leaks
// with its penalties, a third party never sees a secret clause, and the term and clauses weigh on the answer.
import { afterAll, describe, expect, it } from 'vitest';
import { Ctx, GameHost, acceptance, executeAction, stepInPlace } from '../src/index';
import { setBalanceOverride } from '../src/balance';
import { leak, visibleClauses } from '../src/systems/treaties';

function game(player = 'GBR', seed = 't0100') {
  const h = new GameHost();
  h.newGame({ seed: `${seed}-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}

function clear(ctx: Ctx, a: string) {
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((t) => !t.members.includes(a));
  ctx.treatiesChanged();
}

afterAll(() => setBalanceOverride({}));

describe('tra-1 the term', () => {
  it('20 years asks more, 5 years less', () => {
    const { ctx } = game();
    clear(ctx, 'GBR');
    expect(acceptance(ctx, 'GBR', 'POR', 'alliance', { years: 20 }).parts.prazo).toBe(-10);
    expect(acceptance(ctx, 'GBR', 'POR', 'alliance', { years: 5 }).parts.prazo).toBe(5);
    expect(acceptance(ctx, 'GBR', 'POR', 'alliance', { years: 10 }).parts.prazo).toBeUndefined();
  });

  it('a 5-year treaty warns six months before and then lapses', () => {
    const { s, ctx } = game();
    clear(ctx, 'GBR');
    executeAction(ctx, 'GBR', 'POR', 'alliance', { years: 5 });
    const t = s.diplomacy.treaties.find((x) => x.type === 'alliance' && x.members.includes('GBR') && x.members.includes('POR'))!;
    expect(t.years).toBe(5);
    expect(t.expires!.year).toBe(s.meta.date.year + 5);
    let warned = false;
    for (let i = 0; i < 61; i++) {
      stepInPlace(s, []);
      warned ||= s.pendingEvents.some((pe) => pe.event.id === 'system.treaty_expiring');
      // let the warning lapse unanswered (default: let it expire)
    }
    expect(warned).toBe(true);
    expect(s.diplomacy.treaties.some((x) => x.id === t.id)).toBe(false);
  });
});

describe('tra-2 clauses', () => {
  it('each clause costs acceptance; a subsidy from the proposer helps', () => {
    const { ctx } = game();
    clear(ctx, 'GBR');
    const base = acceptance(ctx, 'GBR', 'POR', 'alliance', {}).S;
    const neutral = acceptance(ctx, 'GBR', 'POR', 'alliance', { clauses: [{ kind: 'neutrality' }] });
    expect(neutral.parts.neutralidade).toBe(-5);
    const support = acceptance(ctx, 'GBR', 'POR', 'alliance', { clauses: [{ kind: 'support', against: 'FRA' }] });
    expect(support.parts.apoio_contra_rival).toBe(-15);
    const paid = acceptance(ctx, 'GBR', 'POR', 'alliance', { clauses: [{ kind: 'subsidy', amount: 50 }] });
    expect(paid.parts.subsidio).toBeGreaterThan(0);
    expect(paid.S).toBeGreaterThan(base);
  });
});

describe('tra-3 secret clauses', () => {
  it('a third party does not see a secret clause; the signatory does', () => {
    const { s, ctx } = game();
    clear(ctx, 'GBR');
    executeAction(ctx, 'GBR', 'POR', 'alliance', { clauses: [{ kind: 'support', against: 'ESP', secret: true }] });
    const t = s.diplomacy.treaties.find((x) => x.type === 'alliance' && x.members.includes('POR') && x.members.includes('GBR'))!;
    expect(visibleClauses(t, 'GBR')).toHaveLength(1);
    expect(visibleClauses(t, 'FRA')).toHaveLength(0);
  });

  it('with a sure chance it leaks in January, with the penalties', () => {
    setBalanceOverride({ treaties: { leakBase: 1 } });
    const { s, ctx } = game();
    clear(ctx, 'GBR');
    executeAction(ctx, 'GBR', 'POR', 'alliance', { clauses: [{ kind: 'support', against: 'ESP', secret: true }] });
    const t = s.diplomacy.treaties.find((x) => x.type === 'alliance' && x.members.includes('POR') && x.members.includes('GBR'))!;
    const infamy = s.states.GBR.infamy;
    const rel = ctx.relation('ESP', 'GBR');
    while (s.meta.date.month !== 1) stepInPlace(s, []);
    if (!t.clauses![0].leaked) stepInPlace(s, []);
    expect(t.clauses![0].leaked).toBe(true);
    expect(s.states.GBR.infamy).toBeGreaterThan(infamy);
    expect(new Ctx(s).relation('ESP', 'GBR')).toBeLessThan(rel);
    expect(s.chronicle.some((e) => /cláusula secreta/.test(e.text))).toBe(true);
    setBalanceOverride({});
    expect(visibleClauses(t, 'FRA')).toHaveLength(1);
    leak(ctx, t, t.clauses![0]);
  });
});
