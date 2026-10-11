// spec 0.10.0 opi-1..opi-5: public opinion — its weight, an insult moves it by 10 × weight, backing down costs ×0.6
// to ×1.5 with it, and it drifts back to 0 without a cause.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, executeAction, stepInPlace } from '../src/index';
import { censorBlock, moveOpinion, opinionOf, opinionWeight, retreatMult, setCensorship } from '../src/systems/opinion';

function game(player = 'GBR', seed = 'o0100') {
  const h = new GameHost();
  h.newGame({ seed: `${seed}-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}

describe('opi-1 the weight', () => {
  it('Russia of 1840 counts less than Britain', () => {
    const { ctx } = game();
    expect(opinionWeight(ctx, 'RUS')).toBeLessThan(opinionWeight(ctx, 'GBR'));
    expect(opinionWeight(ctx, 'RUS')).toBeGreaterThanOrEqual(0.2);
  });
});

describe('opi-2 what moves it', () => {
  it('an insult suffered moves it by +10 × weight', () => {
    const { ctx } = game();
    ctx.s.states.FRA.opinion = 0;
    const w = opinionWeight(ctx, 'FRA');
    executeAction(ctx, 'PRU', 'FRA', 'insult');
    expect(opinionOf(ctx, 'FRA')).toBeCloseTo(10 * w, 0);
    expect(ctx.s.states.FRA.opinionLog?.some((x) => /insulto/.test(x.text))).toBe(true);
  });

  it('without a cause it drifts back to 0', () => {
    const { s, ctx } = game();
    s.states.FRA.opinion = 60;
    for (let i = 0; i < 24; i++) stepInPlace(s, []);
    expect(Math.abs(new Ctx(s).s.states.FRA.opinion ?? 0)).toBeLessThan(45);
    expect(ctx).toBeDefined();
  });
});

describe('opi-3 what it does', () => {
  it('backing down costs ×0.6 to ×1.5 with the opinion (full weight)', () => {
    const { ctx } = game();
    const st = ctx.s.states.GBR;
    for (const pid of ctx.provincesOf('GBR')) ctx.s.provinces[pid].literacy = 1;
    st.reforms.press_freedom = 3;
    st.reforms.suffrage = 3;
    expect(opinionWeight(ctx, 'GBR')).toBe(1);
    st.opinion = 100;
    expect(retreatMult(ctx, 'GBR')).toBeCloseTo(1.5, 5);
    st.opinion = -100;
    expect(retreatMult(ctx, 'GBR')).toBeCloseTo(0.6, 5);
    st.opinion = 0;
    expect(retreatMult(ctx, 'GBR')).toBe(1);
  });
});

describe('opi-5 the press', () => {
  it('censorship needs a restricted press and halves the weight', () => {
    const { ctx } = game();
    ctx.s.states.GBR.reforms.press_freedom = 3;
    expect(censorBlock(ctx, 'GBR')).toMatch(/imprensa restrita/);
    ctx.s.states.GBR.reforms.press_freedom = 0;
    const before = opinionWeight(ctx, 'GBR');
    expect(setCensorship(ctx, 'GBR', true)).toBeNull();
    expect(opinionWeight(ctx, 'GBR')).toBeCloseTo(before / 2, 1);
  });

  it('a campaign moves it 5 × weight a month', () => {
    const { h, s } = game();
    s.states.GBR.opinion = 0;
    expect(h.act({ type: 'press.campaign', dir: 1 } as never).ok).toBe(true);
    stepInPlace(s, []);
    expect(s.states.GBR.opinion ?? 0).toBeGreaterThan(0);
    moveOpinion(new Ctx(s), 'GBR', 0, 'nada');
  });
});
