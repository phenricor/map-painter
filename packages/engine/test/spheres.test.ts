// Regions, interests, spheres as protectorates, dependencies and diplomatic plays (docs/11 §§ 5 and 7).
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { setBalanceOverride } from '../src/balance';
import {
  Ctx,
  GameHost,
  applyProtectorChoice,
  autonomyOf,
  credibilityOf,
  defensiveCoalition,
  enterSphere,
  hashState,
  interestsOf,
  playsMonthly,
  power,
  protectorShield,
  regionOf,
  replay,
  setAutonomy,
  sphereBlock,
  startPlay,
  stepInPlace,
  tributeShare,
} from '../src/index';
import { fresh, run } from './helpers';

describe('regions and interests', () => {
  it('every province has a continent; a state has interest in the continents where it holds land (spec 0.14.0 con-1)', () => {
    const s = fresh('regions');
    const ctx = new Ctx(s);
    for (const p of ctx.content.provinces) expect(regionOf(ctx, p.id)).not.toBe('other');
    const fra = interestsOf(ctx, 'FRA');
    expect(fra.has('europe')).toBe(true);
    expect(fra.has('africa')).toBe(true);
    expect(fra.has('oceania')).toBe(false);
  });

  it('declaring an interest costs prestige and takes effect the January after it matures; repeats are refused', () => {
    const host = new GameHost();
    host.newGame({ seed: 'interest', playerState: 'FRA' });
    const before = host.state.states.FRA.prestige;
    const r = host.act({ type: 'interest.declare', region: 'oceania' });
    expect(r.ok).toBe(true);
    expect(host.state.states.FRA.prestige).toBeLessThan(before);
    expect(host.act({ type: 'interest.declare', region: 'oceania' }).ok).toBe(false);
    for (let i = 0; i < 13; i++) stepInPlace(host.state);
    expect(host.state.states.FRA.interests).toContain('oceania');
  });

  it('a minor cannot declare interests', () => {
    const host = new GameHost();
    host.newGame({ seed: 'interest-minor', playerState: 'TUS' });
    const r = host.act({ type: 'interest.declare', region: 'balkans' });
    expect(r.ok).toBe(false);
  });
});

describe('spheres', () => {
  it('the 1840 spheres exist: Austrian Modena and Parma, British Portugal', () => {
    const s = fresh('spheres-1840');
    expect(s.states.MOD.sphereOf).toBe('AUS');
    expect(s.states.PAR.sphereOf).toBe('AUS');
    expect(s.states.POR.sphereOf).toBe('GBR');
    expect(s.diplomacy.treaties.some((t) => t.type === 'sphere' && t.members.includes('GBR') && t.members.includes('POR'))).toBe(true);
  });

  it('entry needs influence ≥ 60 and no strong rival', () => {
    const s = fresh('sphere-entry');
    const ctx = new Ctx(s);
    s.states.GRE.influence = { GBR: 50 };
    expect(sphereBlock(ctx, 'GBR', 'GRE')).toMatch(/Influência insuficiente/);
    s.states.GRE.influence = { GBR: 70, RUS: 45 };
    expect(sphereBlock(ctx, 'GBR', 'GRE')).toMatch(/também tem influência forte/);
    s.states.GRE.influence = { GBR: 70, RUS: 20 };
    expect(sphereBlock(ctx, 'GBR', 'GRE')).toBeNull();
    expect(sphereBlock(ctx, 'GRE', 'GBR')).toMatch(/grande potência/);
  });

  it('[INVARIANTE] a sphere deters: the protector counts on the defender side, weighted by credibility', () => {
    // Modena, in the Austrian sphere since 1815, threatened by Sardinia
    const s = fresh('sphere-deter');
    const shielded = defensiveCoalition(new Ctx(s), 'MOD', 'SAR');
    s.states.MOD.sphereOf = undefined;
    const free = defensiveCoalition(new Ctx(s), 'MOD', 'SAR');
    expect(shielded).toBeGreaterThan(free);
    s.states.MOD.sphereOf = 'AUS';
    // at the base credibility the protector counts for most of its power
    const c0 = new Ctx(s);
    expect(protectorShield(c0, 'MOD', 'SAR', (x) => power(c0, x))).toBeGreaterThan(power(c0, 'AUS') * 0.7);
    s.states.AUS.credibility = 10;
    const doubted = defensiveCoalition(new Ctx(s), 'MOD', 'SAR');
    expect(doubted).toBeLessThan(shielded);
    // entering a sphere through the engine sets both the field and the treaty
    s.states.GRE.influence = { GBR: 80 };
    enterSphere(new Ctx(s), 'GBR', 'GRE');
    expect(s.states.GRE.sphereOf).toBe('GBR');
    expect(new Ctx(s).hasTreaty('GBR', 'GRE', 'sphere')).toBe(true);
  });

  it('abandoning a protected state costs credibility and prestige, and it leaves the sphere', () => {
    const s = fresh('sphere-abandon', 'PRU');
    const ctx = new Ctx(s);
    const play = startPlay(ctx, 'FRA', 'POR', { kind: 'humiliate', by: 'FRA', target: 'POR' });
    expect(play).not.toBeNull();
    const cred = credibilityOf(ctx, 'GBR');
    // the AI protector has already chosen; force the abandon branch on a fresh play
    if (play!.protector?.choice !== 'abandon') {
      play!.protector = { id: 'GBR', choice: 'pending' };
      s.states.POR.sphereOf = 'GBR';
      applyProtectorChoice(ctx, play!, 'abandon');
    }
    expect(credibilityOf(ctx, 'GBR')).toBeLessThan(cred);
    expect(s.states.POR.sphereOf).toBeUndefined();
  });
});

describe('diplomatic plays', () => {
  // the single deadline of 0.9.2, kept behind the crises switch (spec 0.10.0 § 9.1); the ladder: crises-0100.test.ts
  beforeAll(() => setBalanceOverride({ features: { crises: false } }));
  afterAll(() => setBalanceOverride({}));
  it('a play gets a demand and a deadline; the protector reacts at once; it ends at the deadline', () => {
    const s = fresh('play-basic', 'PRU');
    const ctx = new Ctx(s);
    const play = startPlay(ctx, 'FRA', 'SAR', { kind: 'humiliate', by: 'FRA', target: 'SAR' })!;
    expect(play.demand.length).toBeGreaterThan(5);
    expect(play.deadlineTurn).toBe(s.meta.turn + 3);
    if (play.status === 'open') {
      run(s, 4);
      const p = s.diplomacy.plays!.find((x) => x.id === play.id)!;
      expect(p.status).not.toBe('open');
    }
    expect(s.stats.plays).toBeGreaterThanOrEqual(1);
  });

  it('the player target gets a demand event; yielding applies the goal without war and signs a truce', () => {
    const host = new GameHost();
    host.newGame({ seed: 'play-yield', playerState: 'SAR' });
    const ctx = new Ctx(host.state);
    const play = startPlay(ctx, 'AUS', 'SAR', { kind: 'humiliate', by: 'AUS', target: 'SAR' })!;
    const pe = host.state.pendingEvents.find((p) => p.event.id === 'system.play_demand');
    expect(pe).toBeDefined();
    const prestige = host.state.states.SAR.prestige;
    const r = host.act({ type: 'event.choose', uid: pe!.uid, choiceId: 'yield' });
    expect(r.ok).toBe(true);
    const p = host.state.diplomacy.plays!.find((x) => x.id === play.id)!;
    expect(p.status).toBe('conceded');
    expect(host.state.states.SAR.prestige).toBeLessThan(prestige);
    expect(new Ctx(host.state).hasTreaty('AUS', 'SAR', 'truce')).toBe(true);
    expect(new Ctx(host.state).atWarWith('AUS', 'SAR')).toBe(false);
  });

  it('the player can make a demand and withdraw it (losing prestige)', () => {
    const host = new GameHost();
    host.newGame({ seed: 'play-player', playerState: 'SAR' });
    const r = host.act({ type: 'play.start', target: 'TUS', goal: { kind: 'humiliate', by: 'SAR', target: 'TUS' } });
    expect(r.ok).toBe(true);
    const play = host.state.diplomacy.plays!.find((p) => p.by === 'SAR')!;
    if (play.status === 'open') {
      const prestige = host.state.states.SAR.prestige;
      expect(host.act({ type: 'play.withdraw', playId: play.id }).ok).toBe(true);
      expect(host.state.states.SAR.prestige).toBeLessThan(prestige);
      expect(play.status).toBe('backed_down');
    }
  });

  it('an unresolved play becomes a war with the sides already formed', () => {
    const s = fresh('play-war', 'PRU');
    const ctx = new Ctx(s);
    const play = startPlay(ctx, 'RUS', 'OTT', { kind: 'humiliate', by: 'RUS', target: 'OTT' })!;
    if (play.status !== 'open') return;
    // force a standoff: neither yields
    play.att.push('PRU');
    s.meta.turn = play.deadlineTurn;
    const ctx2 = new Ctx(s);
    const bal = ctx2.bal.plays;
    const old = { b: bal.backDownRatio, y: bal.yieldRatio };
    bal.backDownRatio = 0;
    bal.yieldRatio = 999;
    playsMonthly(ctx2);
    bal.backDownRatio = old.b;
    bal.yieldRatio = old.y;
    expect(play.status).toBe('war');
    const w = s.wars[play.warId!];
    expect(w.attackers).toContain('PRU');
  });

  it('plays and spheres replay deterministically from the log', () => {
    const host = new GameHost();
    host.newGame({ seed: 'play-replay', playerState: 'SAR' });
    host.act({ type: 'play.start', target: 'MOD', goal: { kind: 'humiliate', by: 'SAR', target: 'MOD' } });
    host.act({ type: 'interest.declare', region: 'balkans' });
    for (let i = 0; i < 30; i++) stepInPlace(host.state);
    expect(hashState(replay(host.state))).toBe(hashState(host.state));
  });
});

describe('dependencies', () => {
  it('autonomy sets the tribute; lowering it upsets the other dependencies of the same overlord', () => {
    const s = fresh('dependency', 'PRU');
    const ctx = new Ctx(s);
    expect(autonomyOf(ctx, 'SRB')).toBe('protectorate');
    expect(tributeShare(ctx, 'SRB')).toBeCloseTo(0.1);
    s.states.MOL.satisfaction = 60;
    expect(setAutonomy(ctx, 'OTT', 'SRB', 'vassal')).toBeNull();
    expect(tributeShare(ctx, 'SRB')).toBeCloseTo(0.15);
    expect(s.states.MOL.satisfaction).toBeLessThan(60);
    expect(setAutonomy(ctx, 'OTT', 'SRB', 'company')).toMatch(/companhia/);
    expect(setAutonomy(ctx, 'FRA', 'SRB', 'dominion')).toMatch(/Não é uma dependência/);
  });
});
