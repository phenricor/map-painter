// Spec 0.10.2 gab-13/gab-14: every minister has a line in the minutes; what the reserve cut is shown and can be
// approved anyway.
import { describe, expect, it } from 'vitest';
import { MINISTRIES, PORTFOLIO_IDS } from '@mp/shared';
import { Ctx, GameHost } from '../src/index';
import { councilOptions, holdCouncil, spendable } from '../src/systems/council';
import { applyAction } from '../src/tick';

function game(seed = 'g0102') {
  const h = new GameHost();
  h.newGame({ seed, playerState: 'ESP' });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}

describe('gab-13 a line per minister', () => {
  it('every minister appears, by an item or by his word', () => {
    const { s, ctx } = game();
    s.states.ESP.cabinet!.agenda = { id: 'x', turn: ctx.turn, llm: { strategy: 'Nada agora.', decisions: [] } };
    const m = holdCouncil(ctx, 'ESP', (a) => applyAction(ctx, a));
    const seen = new Set([...m.items.map((i) => i.ministry), ...(m.positions ?? []).map((p) => p.ministry)]);
    expect([...seen].sort()).toEqual([...MINISTRIES].sort());
    expect((m.positions ?? []).every((p) => p.text.length > 10)).toBe(true);
  });

  it('the rule council too, over a year', () => {
    const { h } = game('g0102-rule');
    for (let i = 0; i < 12; i++) {
      h.advance(1);
      const m = h.state.states.ESP.cabinet!.minutes;
      if (!m) continue;
      const seen = new Set([...m.items.map((x) => x.ministry), ...(m.positions ?? []).map((p) => p.ministry)]);
      expect(seen.size).toBe(MINISTRIES.length);
    }
  });
});

describe('gab-14 the cuts in view', () => {
  function cutCouncil() {
    const g = game('g0102-cut');
    const { s, ctx } = g;
    const cab = s.states.ESP.cabinet!;
    for (const p of PORTFOLIO_IDS) cab.portfolios[p] = 'auto';
    const opts = councilOptions(ctx, 'ESP').filter((o) => o.cost > 0);
    expect(opts.length).toBeGreaterThan(0);
    cab.agenda = { id: 'x', turn: ctx.turn, llm: { strategy: 'Tudo.', decisions: opts.map((o, i) => ({ option: o.id, priority: i + 1 })) } };
    // the treasury just above the reserve: everything that costs is cut
    s.states.ESP.treasury = Math.max(0, s.states.ESP.expenses) * ctx.bal.cabinet.reserveMonths + 0.5;
    const m = holdCouncil(ctx, 'ESP', (a) => applyAction(ctx, a));
    return { ...g, m };
  }

  it('a spending cut by the reserve shows as "deferred" with its cost, and the ruler can approve it anyway', () => {
    const { h, s, m } = cutCouncil();
    const def = m.items.filter((i) => i.mode === 'deferred');
    expect(def.length).toBeGreaterThan(0);
    expect(def[0].text).toMatch(/custa|capital|saldo/);
    // the minutes ask nothing because of a cut: no warning, no alert
    const v = h.openMinutes()!;
    expect(v.needsDecision).toBe(m.items.some((i) => i.mode === 'ask' || i.mode === 'advise' || i.mode === 'dispute'));
    // approve anyway once the treasury covers it
    const o = def[0].options[0];
    s.states.ESP.treasury = o.cost + 100;
    const before = s.states.ESP.treasury;
    const r = h.act({ type: 'cabinet.decide', item: def[0].id, choice: 'approve' });
    expect(r.ok).toBe(true);
    expect(s.states.ESP.treasury).toBeLessThan(before);
  });

  it('a cut the treasury still cannot pay stays open for another try', () => {
    const { h, s, m } = cutCouncil();
    const def = m.items.find((i) => i.mode === 'deferred' && i.options[0].cost > 1)!;
    s.states.ESP.treasury = 0;
    expect(h.act({ type: 'cabinet.decide', item: def.id, choice: 'approve' }).ok).toBe(false);
    expect(def.decided).toBeUndefined();
    expect(spendable(new Ctx(s), 'ESP')).toBeLessThanOrEqual(0);
  });
});
