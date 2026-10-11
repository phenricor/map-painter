// spec 0.10.0 cri-1..cri-7: a demand opens a crisis (the note), its weight prices it, backing down costs more at each
// step and with the opinion, a crisis without decision ends in 12 months, and full annexation needs the rule and is
// almost always refused.
import { describe, expect, it } from 'vitest';
import type { DiploPlay } from '@mp/shared';
import { Ctx, GameHost, stepInPlace } from '../src/index';
import { annexDemandBlock, openingCosts, raiseStep, retreatCost, targetMove } from '../src/systems/crises';
import { startPlay } from '../src/systems/plays';

function game(player = 'SAR', seed = 'cr0100') {
  const h = new GameHost();
  h.newGame({ seed: `${seed}-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}

/** the Foreign minister only advises: the player moves alone, no monthly event */
function quietCabinet(ctx: Ctx) {
  const cab = ctx.s.states[ctx.player].cabinet;
  if (cab) cab.portfolios['foreign.crises'] = 'advise';
}

describe('cri-1 a demand opens a crisis', () => {
  it('a demand for a province is a note, not a war', () => {
    const { ctx } = game('PRU');
    const pid = ctx.provincesOf('DEN')[0];
    const play = startPlay(ctx, 'PRU', 'DEN', { kind: 'conquer', by: 'PRU', target: 'DEN', provinces: [pid] })!;
    expect(play).toBeTruthy();
    expect(ctx.atWarWith('PRU', 'DEN')).toBe(false);
    if (play.status === 'open') expect(play.step).toBe(1);
    expect(play.weight).toBeGreaterThan(0);
  });
});

describe('cri-1b the size of the demand', () => {
  it('three provinces cost more infamy and tension than one', () => {
    const { ctx } = game('RUS');
    const ps = ctx.provincesOf('OTT').filter((p) => ctx.adjacency(p).some((n) => ctx.s.provinces[n]?.owner === 'RUS')).slice(0, 3);
    expect(ps.length).toBe(3);
    const one = openingCosts(ctx, 'RUS', 'OTT', { kind: 'conquer', by: 'RUS', target: 'OTT', provinces: ps.slice(0, 1) });
    const three = openingCosts(ctx, 'RUS', 'OTT', { kind: 'conquer', by: 'RUS', target: 'OTT', provinces: ps });
    expect(three.weight).toBeGreaterThan(one.weight);
    expect(three.infamy).toBeGreaterThan(one.infamy);
    expect(three.tension).toBeGreaterThan(one.tension);
  });

  it('with the rule off, full annexation is impossible, with the reason', () => {
    const { ctx } = game();
    ctx.s.settings.totalAnnexation = false;
    expect(annexDemandBlock(ctx, 'AUS', 'MOD')).toMatch(/anexação total está desligada/);
    ctx.s.settings.totalAnnexation = true;
    expect(annexDemandBlock(ctx, 'AUS', 'MOD')).toBeNull();
  });

  it('a medium state with allies refuses annexation', () => {
    const { ctx } = game();
    ctx.s.settings.totalAnnexation = true;
    const play = startPlay(ctx, 'RUS', 'PRU', { kind: 'conquer', by: 'RUS', target: 'PRU', annex: true })!;
    expect(play.weight).toBe(1);
    if (play.status === 'open') {
      raiseStep(ctx, play);
      expect(targetMove(ctx, play)).not.toBe('concede');
    }
  });
});

describe('cri-3 the price of backing down', () => {
  it('grows with the step and with a belligerent people', () => {
    const { ctx } = game();
    const play = { id: 'x', by: 'FRA', target: 'SPA', step: 1, goal: { kind: 'humiliate', by: 'FRA', target: 'SPA' } } as unknown as DiploPlay;
    ctx.s.states.FRA.opinion = 0;
    const p1 = retreatCost(ctx, play, 'FRA').prestige;
    play.step = 3;
    const p3 = retreatCost(ctx, play, 'FRA').prestige;
    expect(p3).toBeGreaterThan(p1);
    ctx.s.states.FRA.opinion = 100;
    expect(retreatCost(ctx, play, 'FRA').prestige).toBeGreaterThan(p3);
    ctx.s.states.FRA.opinion = -100;
    expect(retreatCost(ctx, play, 'FRA').prestige).toBeLessThan(p3);
  });
});

describe('cri-5 expiry', () => {
  it('a crisis with no decision ends in 12 months', () => {
    const { h, s, ctx } = game('SAR');
    quietCabinet(ctx);
    const r = h.act({ type: 'play.start', target: 'AUS', goal: { kind: 'humiliate', by: 'SAR', target: 'AUS' } } as never);
    expect(r.ok).toBe(true);
    const play = s.diplomacy.plays!.find((p) => p.by === 'SAR')!;
    for (let i = 0; i < 13 && play.status === 'open'; i++) stepInPlace(s, []);
    const after = s.diplomacy.plays!.find((p) => p.id === play.id)!;
    expect(after.status).not.toBe('open');
    expect(['expired', 'conceded', 'compromise', 'backed_down']).toContain(after.status);
  });
});

describe('min-2 foreign.crises', () => {
  it('with permission, the month\'s move becomes a decision for the player', () => {
    const { h, s, ctx } = game('SAR');
    const cab = ctx.s.states.SAR.cabinet!;
    cab.portfolios['foreign.crises'] = 'ask';
    h.act({ type: 'play.start', target: 'AUS', goal: { kind: 'humiliate', by: 'SAR', target: 'AUS' } } as never);
    stepInPlace(s, []);
    const open = s.diplomacy.plays!.some((p) => p.by === 'SAR' && p.status === 'open');
    if (open) expect(s.pendingEvents.some((pe) => pe.event.id === 'system.crisis_move')).toBe(true);
  });
});
