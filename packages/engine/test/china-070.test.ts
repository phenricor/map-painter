// spec 0.7.0 § 3: a Qing China of its time — state capacity (chn-1), research that does not reward size alone
// (chn-2), the weight of history (chn-3: the banners, the Taiping, the opium question) and one army worth (chn-4).
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, applyEffects, collectReach, stateCapacity, stateCapacityParts } from '../src/index';
import { militaryStrength } from '../src/systems/rank';
import { researchPoints } from '../src/systems/research';
import { takeDecision } from '../src/systems/tech';

function game(player = 'GBR') {
  const h = new GameHost();
  h.newGame({ seed: `c070-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}

describe('chn-1 state capacity', () => {
  it('the schooled powers of 1840 reach their people; a vast agrarian empire does not', () => {
    const { ctx } = game();
    expect(stateCapacity(ctx, 'GBR')).toBeGreaterThan(0.95);
    expect(stateCapacity(ctx, 'FRA')).toBeGreaterThan(0.95);
    expect(stateCapacity(ctx, 'CHN')).toBeLessThan(0.35);
    // Russia is large but not China: its size barely counts, its schooling does
    expect(stateCapacityParts(ctx, 'RUS').size).toBeGreaterThan(0.95);
    expect(stateCapacity(ctx, 'RUS')).toBeGreaterThan(stateCapacity(ctx, 'CHN'));
    // what it collects, and so its income, is below Britain's despite eleven times the people
    expect(collectReach(ctx, 'CHN')).toBeLessThan(0.5);
  });

  it('schools, administration, modernization and a dense rail network lift it close to Europe (acceptance 5)', () => {
    const { s, ctx } = game('CHN');
    const before = stateCapacity(ctx, 'CHN');
    for (const pid of ctx.provincesOf('CHN')) {
      s.provinces[pid].literacy = 0.6;
      s.provinces[pid].infrastructure = Math.max(ctx.bal.railways.level, s.provinces[pid].infrastructure);
    }
    s.states.CHN.tech.admin = 1.2;
    for (const d of ['modernize_arms', 'modernize_arsenal', 'modernize_missions']) s.states.CHN.flags[d] = s.meta.turn;
    ctx.railChanged('CHN');
    const p = stateCapacityParts(ctx, 'CHN');
    expect(p.reach).toBeGreaterThan(0.9);
    expect(p.value).toBeGreaterThan(before + 0.4);
    // army quality takes most of its target back
    const q = ctx.bal.capacity.qualityBase + (1 - ctx.bal.capacity.qualityBase) * p.value;
    expect(q).toBeGreaterThan(0.85);
  });
});

describe('chn-2 research', () => {
  it('China, with eleven times the people and a third of the literacy, researches less than Britain', () => {
    const { ctx } = game();
    expect(researchPoints(ctx, 'CHN')).toBeLessThan(researchPoints(ctx, 'GBR'));
  });
});

describe('chn-3 the weight of history', () => {
  it('the banners decline until China modernizes its arms', () => {
    const { s, ctx } = game('CHN');
    expect(s.states.CHN.flags.banner_decline).toBeDefined();
    delete s.states.CHN.flags.isolated;
    s.states.CHN.treasury = 10_000;
    expect(takeDecision(ctx, 'CHN', 'modernize_arms')).toBeNull();
    expect(s.states.CHN.flags.banner_decline).toBeUndefined();
  });

  it('the Taiping rise in the south: a named movement in arms, a civil war', () => {
    const { s, ctx } = game();
    const south = ['PROV_GUANGXI_1_5', 'PROV_NANJING'];
    applyEffects([['movement.spawn', 'CHN', 'clerical', null, 'republic', 60, 'Reino Celestial Taiping', south], ['movement.rise', 'CHN', 'clerical']], ctx, 'CHN', {}, { source: 'scripted' } as never);
    const m = Object.values(s.movements).find((x) => x.name === 'Reino Celestial Taiping')!;
    expect(m.supportProvinces).toEqual(south);
    const w = Object.values(s.wars).find((x) => x.civil?.movement === m.id);
    expect(w).toBeDefined();
    expect(w!.defenders).toContain('CHN');
  });

  it('the opium question gives Britain its casus belli; the rising cannot be used by the Director', () => {
    const { s, ctx } = game();
    applyEffects([['diplo.grantCb', 'GBR', 'CHN', 'humiliation', 60]], ctx, 'GBR', {}, { source: 'scripted' } as never);
    expect(s.diplomacy.casusBelli.some((c) => c.from === 'GBR' && c.to === 'CHN')).toBe(true);
    const ev = ctx.content.events.find((e) => e.id === 'scripted.taiping_rising')!;
    expect(ev.choices.every((c) => c.effects.some((e) => (e as unknown[])[0] === 'movement.rise'))).toBe(true);
  });
});

describe('chn-4 one army worth', () => {
  it('the ranking counts the doctrine, as the war forecast does', () => {
    const { s, ctx } = game();
    const st = s.states.FRA;
    st.army.doctrine = 'linear';
    const linear = militaryStrength(ctx, 'FRA');
    st.army.doctrine = 'breech';
    expect(militaryStrength(ctx, 'FRA') - linear).toBeCloseTo(st.army.size * (st.army.quality / 50) * 0.35, 3);
  });
});
