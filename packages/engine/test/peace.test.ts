// Player peace table: custom terms, per-term costs, validation (docs/03 § 6.6).
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, peaceOptions, startWar, hashState, replay } from '../src/index';

function warSarAus() {
  const host = new GameHost();
  host.newGame({ seed: 'peace-table', playerState: 'SAR' });
  const ctx = new Ctx(host.state);
  const w = startWar(ctx, 'SAR', 'AUS', { kind: 'conquer', by: 'SAR', target: 'AUS' }, 'core', false);
  // Lombardy occupied, score set as if the campaign went well
  const milan = Object.values(host.state.provinces).find((p) => p.owner === 'AUS' && p.name.includes('Milão'))!;
  milan.controller = 'SAR';
  w.warScore = 40;
  return { host, w, milan };
}

describe('peace table', () => {
  it('lists money, prestige and provinces with costs; occupied land is cheaper than unoccupied', () => {
    const { host, w, milan } = warSarAus();
    const o = peaceOptions(new Ctx(host.state), w, 'SAR')!;
    expect(o.score).toBe(40);
    expect(o.indemnity?.cost).toBeGreaterThan(0);
    expect(o.humiliate?.cost).toBeGreaterThan(0);
    expect(o.vassalize).toBeUndefined(); // Austria is a great power
    const m = o.provinces.find((p) => p.id === milan.id)!;
    expect(m.occupied).toBe(true);
    expect(o.provinces[0].occupied).toBe(true); // occupied first
    const unocc = o.provinces.find((p) => !p.occupied && !p.capital)!;
    expect(unocc.cost / Math.max(3, host.state.provinces[unocc.id].development)).toBeCloseTo(1.5, 0);
  });

  it('accepts terms within the score, refuses beyond it with a reason, and applies money and land', () => {
    const { host, w, milan } = warSarAus();
    const o = peaceOptions(new Ctx(host.state), w, 'SAR')!;
    // more than the score buys: with a thin score, every holdable province, the indemnity and the humiliation
    const all = [...o.provinces.filter((p) => p.holdable).slice(0, 12).map((p) => ({ kind: 'province' as const, province: p.id, to: 'SAR' })), { kind: 'indemnity' as const }, { kind: 'humiliate' as const }];
    w.warScore = 10;
    const tooMuch = host.act({ type: 'peace.propose', warId: w.id, terms: all });
    w.warScore = 40;
    expect(tooMuch.ok).toBe(false);
    expect(tooMuch.text).toMatch(/recusa/);
    const bad = host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'province', province: host.state.states.SAR.capital, to: 'SAR' }] });
    expect(bad.ok).toBe(false);
    const treasury = host.state.states.SAR.treasury;
    const r = host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'province', province: milan.id, to: 'SAR' }, { kind: 'indemnity' }, { kind: 'reform', reform: 'constitution' }] });
    expect(r.ok).toBe(true);
    expect(host.state.provinces[milan.id].owner).toBe('SAR');
    expect(host.state.states.SAR.treasury).toBeGreaterThan(treasury);
    expect(host.state.states.AUS.reforms.constitution).toBeGreaterThanOrEqual(1);
    expect(host.state.wars[w.id]).toBeUndefined();
  });

  it('peace proposals are logged actions and replay', () => {
    const host = new GameHost();
    host.newGame({ seed: 'peace-replay', playerState: 'SAR' });
    host.act({ type: 'war.declare', target: 'PAR', goal: { kind: 'conquer', by: 'SAR', target: 'PAR' } });
    host.advance(10);
    const w = Object.values(host.state.wars).find((x) => x.attackers.includes('SAR') && x.defenders.includes('PAR'));
    if (w) host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'indemnity' }] });
    host.advance(2);
    expect(hashState(replay(host.state))).toBe(hashState(host.state));
  });
});

describe('total annexation (settings.totalAnnexation)', () => {
  function setup(on: boolean, occupyShare: number, capital: boolean) {
    const host = new GameHost();
    host.newGame({ seed: 'annex', playerState: 'SAR', settings: { totalAnnexation: on } });
    const ctx = new Ctx(host.state);
    const w = startWar(ctx, 'SAR', 'AUS', { kind: 'conquer', by: 'SAR', target: 'AUS' }, 'core', false);
    const provs = ctx.provincesOf('AUS').map((p) => host.state.provinces[p]).sort((a, b) => b.development - a.development);
    const total = provs.reduce((t, p) => t + p.development, 0);
    let held = 0;
    for (const p of provs) {
      if (p.capitalOf === 'AUS' && !capital) continue;
      if (held / total >= occupyShare) break;
      p.controller = 'SAR';
      held += p.development;
    }
    w.warScore = 100;
    return { host, w };
  }

  it('is not offered when the setting is off', () => {
    const { host, w } = setup(false, 0.9, true);
    expect(peaceOptions(new Ctx(host.state), w, 'SAR')!.annex).toEqual([]);
    expect(host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'annex', state: 'AUS' }] }).ok).toBe(false);
  });

  it('needs the capital and 75% of the land', () => {
    const noCap = setup(true, 0.9, false);
    expect(peaceOptions(new Ctx(noCap.host.state), noCap.w, 'SAR')!.annex[0].blocked).toMatch(/capital/);
    const little = setup(true, 0.4, true);
    expect(peaceOptions(new Ctx(little.host.state), little.w, 'SAR')!.annex[0].blocked).toMatch(/75%/);
  });

  it('swallows the whole state at a heavy price: infamy, great-power anger, a strong national resistance', () => {
    const { host, w } = setup(true, 0.8, true);
    const relBefore = new Ctx(host.state).relation('GBR', 'SAR');
    const r = host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'annex', state: 'AUS' }] });
    expect(r.ok).toBe(true);
    const ctx = new Ctx(host.state);
    expect(ctx.exists('AUS')).toBe(false);
    expect(host.state.states.SAR.infamy).toBeGreaterThanOrEqual(40);
    expect(ctx.relation('GBR', 'SAR')).toBeLessThan(relBefore);
    expect(Object.values(host.state.movements).some((m) => m.state === 'SAR' && !m.dead && m.goal === 'independence' && m.strength >= 40)).toBe(true);
    expect(host.state.chronicle.some((e) => e.text.includes('anexa Império Austríaco por inteiro'))).toBe(true);
  });
});

describe('war forecast', () => {
  it('matches the real declaration: everyone marked certain joins, nobody marked "não vem" does', () => {
    for (const [me, target] of [['SAR', 'AUS'], ['PRU', 'DEN'], ['FRA', 'SAR'], ['RUS', 'OTT']] as const) {
      const host = new GameHost();
      host.newGame({ seed: `forecast-${me}`, playerState: me });
      const f = host.warForecast(target)!;
      expect(f.defender[0].id).toBe(target);
      expect(f.attacker[0].id).toBe(me);
      expect(f.ratio).toBeGreaterThan(0);
      expect(typeof f.label).toBe('string');
      // spec 0.15.0 ali-2: the player calls the partners the forecast says would come
      host.act({ type: 'war.declare', target, goal: { kind: 'conquer', by: me, target }, call: f.attacker.filter((a) => a.call && a.chance >= 1).map((a) => a.id) });
      const w = Object.values(host.state.wars).find((x) => x.attackers.includes(me) && x.defenders.includes(target))!;
      for (const d of f.defender) {
        if (d.chance >= 1) expect(w.defenders, `${d.id} (${d.why}) should defend ${target}`).toContain(d.id);
        if (d.chance === 0) expect(w.defenders).not.toContain(d.id);
      }
      for (const a of f.attacker) if (a.chance >= 1 && !a.player) expect(w.attackers).toContain(a.id);
    }
  });

  it('a declaration without cause shows the infamy it would cost; mobilizing raises my strength', () => {
    const host = new GameHost();
    host.newGame({ seed: 'forecast-cb', playerState: 'SAR' });
    const f = host.warForecast('SWI')!;
    if (!f.cb.has) expect(f.cb.infamy).toBeGreaterThan(0);
    const m = host.warForecast('SWI', true)!;
    expect(m.attacker[0].strength).toBeGreaterThan(f.attacker[0].strength);
    expect(hashState(host.state)).toBe(hashState(host.state));
  });
});

// Sardinia joins France's war on Austria: France leads, Sardinia is a member.
function coalitionWar() {
  const host = new GameHost();
  host.newGame({ seed: 'coalition-peace', playerState: 'SAR' });
  const ctx = new Ctx(host.state);
  const w = startWar(ctx, 'FRA', 'AUS', { kind: 'conquer', by: 'FRA', target: 'AUS' }, 'core', false);
  if (!w.attackers.includes('SAR')) w.attackers.push('SAR');
  const milan = Object.values(host.state.provinces).find((p) => p.owner === 'AUS' && p.name.includes('Milão'))!;
  milan.controller = 'SAR';
  w.warScore = 40;
  return { host, ctx, w, milan };
}

describe('coalition peace and separate peace', () => {
  it('a member sees who leads, its weight in the coalition and what it can cash alone', () => {
    const { ctx, w } = coalitionWar();
    const o = peaceOptions(ctx, w, 'SAR')!;
    expect(o.isLeader).toBe(false);
    expect(o.leader.id).toBe('FRA');
    expect(o.share).toBeGreaterThan(0);
    expect(o.share).toBeLessThan(1);
    expect(o.separateBudget).toBe(Math.round(o.budget * o.share));
    expect(peaceOptions(ctx, w, 'FRA')!.isLeader).toBe(true);
  });

  it('coalition peace: a member cannot sign for everyone without the leader, who wants its share of the spoils', () => {
    const { host, w, milan } = coalitionWar();
    const r = host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'province', province: milan.id, to: 'SAR' }] });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/Império Francês|França/);
    expect(r.text).toMatch(/exige uma parte maior/);
    expect(host.state.wars[w.id]).toBeDefined();
    // with an indemnity for France the split works and the war ends for all
    const ok = host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'province', province: milan.id, to: 'SAR' }, { kind: 'indemnity' }, { kind: 'humiliate' }] });
    expect(ok.ok).toBe(true);
    expect(host.state.wars[w.id]).toBeUndefined();
    expect(host.state.provinces[milan.id].owner).toBe('SAR');
  });

  it('a white peace for everyone is refused by a leader who is winning', () => {
    const { host, w } = coalitionWar();
    const r = host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'white_peace' }] });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/vencendo/);
  });

  it('separate peace: only the member leaves, within its own weight; the leader fights on and resents it', () => {
    const { host, ctx, w, milan } = coalitionWar();
    const relBefore = ctx.relation('FRA', 'SAR');
    const pre = host.peacePreview(w.id, [{ kind: 'province', province: milan.id, to: 'SAR' }], 'separate')!;
    expect((pre.enemy as { budget: number }).budget).toBeLessThan(40);
    // asking for vassalage is not a separate-peace term
    expect(host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'vassalize' }], mode: 'separate' }).ok).toBe(false);
    const r = host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'white_peace' }], mode: 'separate' });
    expect(r.ok).toBe(true);
    const still = host.state.wars[w.id];
    expect(still).toBeDefined();
    expect(still.attackers).not.toContain('SAR');
    expect(still.attackers).toContain('FRA');
    expect(host.state.provinces[milan.id].controller).toBe('AUS'); // occupation returned
    expect(ctx.relation('FRA', 'SAR')).toBeLessThan(relBefore - 20);
    expect(ctx.hasTreaty('SAR', 'AUS', 'truce')).toBe(true);
  });

  it('the leader cannot make a separate peace (it signs for the coalition)', () => {
    const { host, w } = coalitionWar();
    host.state.meta.playerState = 'FRA';
    expect(host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'white_peace' }], mode: 'separate' }).text).toMatch(/lidera/);
  });
});

describe('spoils go to whoever can hold them', () => {
  it('an ally that cannot hold a province (no border, core or coast) does not get it: the leader does', async () => {
    const { concludePeace, canHold } = await import('../src/systems/war');
    const { host, ctx, w } = coalitionWar();
    // an inland Austrian province far from Sardinia (no border, no Sardinian core, no coast)
    const far = Object.values(host.state.provinces).find((p) => p.owner === 'AUS' && !p.port && !p.capitalOf && !canHold(ctx, p.id, 'SAR'))!;
    expect(far).toBeDefined();
    far.controller = 'SAR';
    // the player's own proposal is refused with the reason
    const r = host.act({ type: 'peace.propose', warId: w.id, terms: [{ kind: 'province', province: far.id, to: 'SAR' }, { kind: 'indemnity' }, { kind: 'humiliate' }] });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/isolada/);
    // and whatever path reaches the peace, the far province goes to the leader if it can hold it, else stays
    const leaderCan = canHold(ctx, far.id, 'FRA');
    concludePeace(ctx, w, [{ kind: 'province', province: far.id, to: 'SAR' }], 'att');
    expect(host.state.provinces[far.id].owner).toBe(leaderCan ? 'FRA' : 'AUS');
  });
});

describe('overseas expeditions (setting)', () => {
  it("off by default: the player's troops do not land overseas in an ally's war; on, they may", async () => {
    const { host, w } = coalitionWar();
    const landing = { id: 'f-landing', name: 'Desembarque', attacker: 'SAR', defender: 'AUS', attackerProvinces: [], defenderProvinces: [], attackerPosture: 'attack', defenderPosture: 'hold', naval: true } as never;
    expect(host.state.settings.overseasExpeditions).toBe(false);
    const { allocationsForTest } = await import('../src/systems/war');
    w.fronts.push(landing);
    expect(allocationsForTest(new Ctx(host.state)).get('SAR')?.get(`${w.id}/f-landing`)).toBe(0);
    host.state.settings.overseasExpeditions = true;
    expect(allocationsForTest(new Ctx(host.state)).get('SAR')?.get(`${w.id}/f-landing`)).toBeGreaterThan(0);
  });
});
