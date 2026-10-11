// spec 0.10.0 min-1 and min-5: the Foreign ministry (filled in an old save too), and its upkeep of relations — an
// ally slipping below the margin gets a gesture the next month when the portfolio is autonomous, a standing order
// comes first, and otherwise the gesture goes to the council.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, deserialize, serialize, stepInPlace } from '../src/index';
import { relationsPriorities } from '../src/systems/automation';
import { councilOptions } from '../src/systems/council';

function game(player = 'GBR', seed = 'c0100') {
  const h = new GameHost();
  h.newGame({ seed: `${seed}-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}

/** only the treaties a test makes (the British of 1840 already guarantee Greece and others) */
function clearTreaties(ctx: Ctx, a: string) {
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((t) => !t.members.includes(a));
  ctx.treatiesChanged();
}

function allyWith(ctx: Ctx, a: string, b: string, rel: number) {
  ctx.s.diplomacy.treaties.push({ id: `t-${a}-${b}`, type: 'alliance', members: [a, b], started: { ...ctx.s.meta.date } });
  ctx.treatiesChanged();
  ctx.setRelation(a, b, rel);
  ctx.setRelation(b, a, rel);
}

describe('min-1 the Foreign ministry', () => {
  it('the player has a foreign minister, named on the state too', () => {
    const { s } = game();
    const cab = s.states.GBR.cabinet!;
    const c = s.characters[cab.ministers.foreign];
    expect(c && !c.died && c.state === 'GBR').toBe(true);
    expect(s.states.GBR.foreignMinister).toBe(cab.ministers.foreign);
    expect(cab.portfolios['foreign.relations']).toBe('auto');
  });

  it('a save without the ministry gets it filled at the next month', () => {
    const { h } = game();
    const file = serialize(h.state) as unknown as { state: { states: Record<string, { cabinet?: { ministers: Record<string, string>; portfolios: Record<string, string> } }> } };
    const old = file.state.states.GBR.cabinet!;
    delete old.ministers.foreign;
    delete old.portfolios['foreign.relations'];
    const s = deserialize(file as never);
    stepInPlace(s, []);
    expect(s.states.GBR.cabinet!.ministers.foreign).toBeTruthy();
    expect(s.states.GBR.cabinet!.portfolios['foreign.relations']).toBeDefined();
  });
});

describe('min-5 the upkeep of relations', () => {
  it('an ally below the margin is first in line; a standing order is left to itself', () => {
    const { ctx } = game();
    clearTreaties(ctx, 'GBR');
    allyWith(ctx, 'GBR', 'POR', 20);
    allyWith(ctx, 'GBR', 'NLD', 60);
    const list = relationsPriorities(ctx, 'GBR');
    expect(list[0].id).toBe('POR');
    expect(list.map((x) => x.id)).toContain('NLD');
    ctx.s.automation = { orders: [{ id: 'o1', kind: 'improve', target: 'POR', goal: 80, since: 0 }], economyLog: [] };
    expect(relationsPriorities(ctx, 'GBR').map((x) => x.id)).not.toContain('POR');
  });

  it('autonomous: the minister makes the gesture the next month', () => {
    const { s, ctx } = game();
    clearTreaties(ctx, 'GBR');
    allyWith(ctx, 'GBR', 'POR', 20);
    const before = ctx.relation('GBR', 'POR');
    stepInPlace(s, []);
    expect(ctx.relation('GBR', 'POR')).toBeGreaterThan(before + 4);
    expect(s.states.GBR.cabinet!.record.some((r) => r.ministry === 'foreign' && /Portugal/.test(r.text))).toBe(true);
  });

  it('with permission: the gesture goes to the council', () => {
    const { s, ctx } = game();
    clearTreaties(ctx, 'GBR');
    allyWith(ctx, 'GBR', 'POR', 20);
    s.states.GBR.cabinet!.portfolios['foreign.relations'] = 'ask';
    expect(councilOptions(ctx, 'GBR').some((o) => o.id === 'foreign.relations:improve_POR')).toBe(true);
  });
});
