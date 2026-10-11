// spec 0.10.0 riv-1..riv-4 and min-5: declared rivals — the limits, the cost of dropping one, what a rivalry does,
// the enemy of my enemy, the AI's choice, and the Foreign minister who never sends a diplomat to a rival.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, acceptance, stepInPlace } from '../src/index';
import { baselineParts } from '../src/systems/diplomacy';
import { declareBlock, declareRival, removeBlock, removeRival, rivalsOf, victoryMult, demandInfamyMult } from '../src/systems/rivals';
import { relationsPriorities } from '../src/systems/automation';

function game(player = 'SAR', seed = 'r0100') {
  const h = new GameHost();
  h.newGame({ seed: `${seed}-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}

/** a clean slate: no rivals declared by anyone (the AI declares at its first month) */
function clearRivals(ctx: Ctx) {
  for (const id in ctx.s.states) {
    ctx.s.states[id].rivals = [];
    ctx.s.states[id].rivalsSince = {};
  }
}

describe('riv-1 declaring', () => {
  it('Britain may declare Russia; Russia not the Uruguay of 1840 (far weaker, no shared continent); three at most', () => {
    const { ctx } = game();
    clearRivals(ctx);
    expect(declareBlock(ctx, 'GBR', 'RUS')).toBeNull();
    expect(declareBlock(ctx, 'RUS', 'URU')).toMatch(/Poder muito diferente/);
    expect(declareRival(ctx, 'GBR', 'RUS')).toBeNull();
    // France is an ally in 1840 (the Quadruple Alliance): not a rival while allied
    expect(declareBlock(ctx, 'GBR', 'FRA')).toMatch(/aliado/);
    // the second and third rivals: whoever is comparable in Power or shares a border or region (China's Power in 1840,
    // since the 0.10.0 weights, is too far from Britain's, and they share no region at medium interest yet)
    for (let i = 0; i < 2; i++) {
      const next = ['CHN', 'OTT', 'AUS', 'USA', 'PRU', 'NLD', 'SPA'].find((x) => !declareBlock(ctx, 'GBR', x))!;
      expect(declareRival(ctx, 'GBR', next)).toBeNull();
    }
    expect(rivalsOf(ctx, 'GBR')).toHaveLength(3);
    expect(declareBlock(ctx, 'GBR', 'PRU')).toMatch(/Limite de 3/);
  });

  it('dropping a rival before 5 years is impossible, with the reason; afterwards it costs 10 prestige', () => {
    const { ctx } = game();
    clearRivals(ctx);
    declareRival(ctx, 'GBR', 'RUS');
    expect(removeBlock(ctx, 'GBR', 'RUS')).toMatch(/5 anos/);
    ctx.s.states.GBR.rivalsSince!.RUS = ctx.turn - 61;
    const before = ctx.s.states.GBR.prestige;
    expect(removeRival(ctx, 'GBR', 'RUS')).toBeNull();
    expect(ctx.s.states.GBR.prestige).toBeCloseTo(before - 10, 5);
    expect(rivalsOf(ctx, 'GBR')).not.toContain('RUS');
  });

  it('the player declares through the action, and the screen lists it', () => {
    const { h } = game('FRA');
    clearRivals(new Ctx(h.state));
    h.state.states.FRA.rivals = [];
    const r = h.act({ type: 'rival.declare', target: 'PRU' } as never);
    expect(r.ok).toBe(true);
    expect(h.rivalsView()!.mine.map((x) => x.id)).toEqual(['PRU']);
  });
});

describe('riv-2 what a rivalry does', () => {
  it('the relation drifts toward the floor; a victory is worth more; a demand costs less infamy', () => {
    const { ctx } = game();
    clearRivals(ctx);
    const calm = baselineParts(ctx, 'FRA', 'PRU').total;
    declareRival(ctx, 'FRA', 'PRU');
    expect(baselineParts(ctx, 'FRA', 'PRU').total).toBeLessThanOrEqual(calm);
    expect(baselineParts(ctx, 'FRA', 'PRU').parts.some((p) => /declarou/.test(p.text))).toBe(true);
    expect(victoryMult(ctx, 'FRA', ['PRU'])).toBe(1.5);
    expect(victoryMult(ctx, 'FRA', ['SPA'])).toBe(1);
    expect(demandInfamyMult(ctx, 'FRA', 'PRU')).toBe(0.7);
  });
});

describe('riv-3 the enemy of my enemy', () => {
  it('Britain and the Ottomans both rival Russia: "+15 rival comum" in an alliance', () => {
    const { ctx } = game();
    clearRivals(ctx);
    expect(declareRival(ctx, 'GBR', 'RUS')).toBeNull();
    expect(declareRival(ctx, 'OTT', 'RUS')).toBeNull();
    expect(acceptance(ctx, 'GBR', 'OTT', 'alliance').parts.rival_comum).toBe(15);
    expect(acceptance(ctx, 'GBR', 'PRU', 'alliance').parts.rival_comum).toBeUndefined();
  });

  it('the Foreign minister never sends a diplomat to a rival, and looks after the rivals of rivals', () => {
    const { ctx } = game('GBR');
    clearRivals(ctx);
    declareRival(ctx, 'GBR', 'RUS');
    declareRival(ctx, 'OTT', 'RUS');
    ctx.setRelation('GBR', 'OTT', 10);
    const list = relationsPriorities(ctx, 'GBR').map((x) => x.id);
    expect(list).not.toContain('RUS');
    expect(list).toContain('OTT');
  });
});

describe('riv-4 the AI declares', () => {
  it('after the first month France and Russia have declared their rivals from their contain weight', () => {
    const { s } = game('SAR');
    stepInPlace(s, []);
    const ctx = new Ctx(s);
    // France is allied with Britain in 1840, so it rivals the German powers it contains
    expect(rivalsOf(ctx, 'FRA').some((x) => x === 'AUS' || x === 'PRU')).toBe(true);
    expect(rivalsOf(ctx, 'RUS').some((x) => x === 'GBR' || x === 'OTT')).toBe(true);
    expect(rivalsOf(ctx, 'SAR')).toHaveLength(0);
  });
});

describe('min-2 foreign.rivals', () => {
  it('the Foreign minister suggests a rival in the council, from the hidden weight', async () => {
    const { councilOptions } = await import('../src/systems/council');
    const { ctx } = game('FRA');
    clearRivals(ctx);
    const o = councilOptions(ctx, 'FRA').find((x) => x.portfolio === 'foreign.rivals');
    expect(o?.label).toMatch(/Declarar .* rival/);
    expect((o?.action as { type: string }).type).toBe('rival.declare');
  });
});
