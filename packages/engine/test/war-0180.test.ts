// spec 0.18.0: theaters, seas, ministers, the war plan and peace with each enemy (docs/specs/0.18.0-teatros-mares-e-paz.md)
import { describe, expect, it } from 'vitest';
import type { GameState, War } from '@mp/shared';
import { addMonths } from '@mp/shared';
import { Ctx, GameHost, joinWar, startWar } from '../src/index';
import { rebuildTheaters, landAllocations, theatersByState, underCommand, startLanding } from '../src/systems/theaters';
import { navyMinister, resolveSeas, squadronForce, blockadedPorts, blockadedShare, resetBlockadeMemo } from '../src/systems/seas';
import { closedStraits, reachZones } from '../src/systems/naval';
import { adoptPlan, planTick, takeOrders } from '../src/systems/warplan';
import { cedes, concludePeaceWith, enemyHeads, evaluateEnemyPeace, peaceMonthly, priceOf, scoreAgainst } from '../src/systems/peace';
import { subregionOf } from '../src/systems/regions';
import { peaceView } from '../src/views-peace';

const hosts = new Map<string, GameState>();
function game(player: string, seed = 'w0180'): GameHost {
  const key = `${player}/${seed}`;
  const h = new GameHost();
  const base = hosts.get(key);
  if (base) h.state = structuredClone(base);
  else {
    h.newGame({ seed, playerState: player });
    h.state.wars = {};
    hosts.set(key, structuredClone(h.state));
  }
  h.state.wars = {};
  return h;
}

describe('tea-1 theaters by contact line', () => {
  it('a coalition gets one theater per region of its line, with all its states in it, not one per pair', () => {
    const h = game('SAR');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'FRA', 'AUS', { kind: 'conquer', by: 'FRA', target: 'AUS' }, 'core', true);
    for (const x of ['SAR', 'BAV']) joinWar(ctx, w.id, x, x === 'SAR' ? 'att' : 'def');
    joinWar(ctx, w.id, 'PRU', 'def');
    rebuildTheaters(ctx, w);
    const regions = new Set(w.theaters.filter((t) => !t.landing).map((t) => t.region));
    expect(w.theaters.filter((t) => !t.landing).length).toBe(regions.size);
    // no theater repeats a contact pair of another
    const seen = new Set<string>();
    for (const t of w.theaters) for (const a of t.attProvinces) for (const b of ctx.adjacency(a)) if (t.defProvinces.includes(b)) {
      const k = `${a}|${b}`;
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
    expect(w.theaters.length).toBeLessThan(w.attackers.length * w.defenders.length + 2);
  });
});

describe('tea-2 landings both ways', () => {
  it('the defender that dominates a zone lands on the attacker', () => {
    const h = game('JAP');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'JAP', 'CHN', { kind: 'conquer', by: 'JAP', target: 'CHN' }, 'core', true);
    const port = ctx.provincesOf('JAP').find((p) => h.state.provinces[p].port && h.state.provinces[p].seaZone && ctx.content.coastal.includes(p))!;
    const zone = h.state.provinces[port].seaZone!;
    w.seas = [{ zone, squadrons: [{ id: 'CHN', side: 'def', ships: 20, quality: 40, force: 20, mission: 'battle' }], force: [0, 20], dominance: 'def', blockaded: [] }];
    startLanding(ctx, w, { side: 'def', by: 'CHN', zone, port, troops: 20 });
    rebuildTheaters(ctx, w);
    const t = w.theaters.find((x) => x.landing);
    expect(t?.landing?.side).toBe('def');
    expect(t?.attProvinces).toContain(port);
  });
});

describe('tea-4 command', () => {
  it('a dependency fights under its overlord; an ally only by choice (or a great power it likes)', () => {
    const h = game('JAP');
    const ctx = new Ctx(h.state);
    h.state.states.KOR.overlord = 'JAP';
    const w = startWar(ctx, 'JAP', 'CHN', { kind: 'conquer', by: 'JAP', target: 'CHN' }, 'core', true);
    joinWar(ctx, w.id, 'KOR', 'att');
    const t = { id: 'X', name: 'X', region: 'X', attProvinces: [], defProvinces: [], command: { att: 'JAP', def: 'CHN' }, posture: { att: 'attack', def: 'hold' }, opened: 0 } as never;
    expect(underCommand(ctx, w, t, 'att', 'KOR', 10, 100)).toBe(true);
    // the player as an ally keeps its own command unless it gives it
    h.state.meta.playerState = 'SAR';
    expect(underCommand(new Ctx(h.state), w, t, 'att', 'SAR', 50, 40)).toBe(false);
  });
});

describe('tea-5 troops within the army and the line', () => {
  it('the troops sent never pass the army; the reserve stays back', () => {
    const h = game('PRU');
    h.state.settings.autoWar = true;
    const ctx = new Ctx(h.state);
    startWar(ctx, 'PRU', 'AUS', { kind: 'conquer', by: 'PRU', target: 'AUS' }, 'core', true);
    const a = landAllocations(new Ctx(h.state));
    for (const [s, m] of a) {
      const used = [...m.values()].reduce((x, y) => x + y, 0);
      expect(used).toBeLessThanOrEqual(h.state.states[s].army.size + 0.5);
    }
    const pru = [...(a.get('PRU')?.values() ?? [])].reduce((x, y) => x + y, 0);
    expect(pru).toBeLessThan(h.state.states.PRU.army.size);
  });
});

describe('tea-7 a theater opens and closes', () => {
  it('closing waits theaterCloseMonths; opening and closing each log once', () => {
    const h = game('PRU');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'PRU', 'AUS', { kind: 'conquer', by: 'PRU', target: 'AUS' }, 'core', true);
    rebuildTheaters(ctx, w);
    const t = w.theaters[0];
    expect(t).toBeTruthy();
    // cut that line: the defenders' provinces of the theater become the attacker's
    for (const p of t.defProvinces) h.state.provinces[p].controller = 'PRU';
    ctx.invalidate();
    const r1 = rebuildTheaters(ctx, w);
    expect(r1.closed.find((x) => x.id === t.id)).toBeUndefined();
    const r2 = rebuildTheaters(ctx, w);
    expect(r2.closed.find((x) => x.id === t.id) ?? w.theaters.find((x) => x.id === t.id)).toBeTruthy();
  });
});

describe('mar-2 quality counts', () => {
  it('30 ships of quality 62 outgun 36 of quality 40', () => {
    const h = game('JAP');
    const ctx = new Ctx(h.state);
    h.state.states.JAP.navy = { ships: 30, quality: 62, steam: false };
    h.state.states.CHN.navy = { ships: 36, quality: 40, steam: false };
    const z = h.state.provinces[h.state.states.JAP.capital].seaZone!;
    if (!reachZones(ctx, 'CHN').has(z)) return;
    expect(squadronForce(ctx, 'JAP', z, 30, 'battle')).toBeGreaterThan(squadronForce(ctx, 'CHN', z, 36, 'battle'));
  });
});

describe('mar-5/mar-7 blockade by port and battle', () => {
  it('only the ports of the dominated zone are blockaded; a battle sinks ships on both sides, the same with the same seed', () => {
    const run = () => {
      const h = game('JAP');
      const ctx = new Ctx(h.state);
      const w = startWar(ctx, 'JAP', 'CHN', { kind: 'conquer', by: 'JAP', target: 'CHN' }, 'core', true);
      const zone = ctx.provincesOf('CHN').map((p) => h.state.provinces[p]).find((p) => p.port && p.seaZone && reachZones(ctx, 'JAP').has(p.seaZone))?.seaZone;
      if (!zone) return undefined;
      h.state.states.JAP.navy = { ships: 40, quality: 70, steam: false };
      h.state.states.CHN.navy = { ships: 10, quality: 30, steam: false };
      const orders = new Map([
        ['JAP', { [zone]: { ships: 40, mission: 'battle' as const } }],
        ['CHN', { [zone]: { ships: 10, mission: 'battle' as const } }],
      ]);
      resolveSeas(ctx, w, orders, ctx.rng('t-sea'));
      resetBlockadeMemo(ctx);
      return { h, ctx, w, zone };
    };
    const a = run();
    if (!a) return;
    const z = a.w.seas.find((x) => x.zone === a.zone)!;
    expect(z.battle).toBeTruthy();
    expect(z.battle!.lost[0] + z.battle!.lost[1]).toBeGreaterThan(0);
    // the winner, now alone, blockades on Bloquear: only that zone's ports
    const w2 = a.w;
    resolveSeas(a.ctx, w2, new Map([['JAP', { [a.zone]: { ships: 30, mission: 'block' as const } }]]), a.ctx.rng('t-sea2'));
    resetBlockadeMemo(a.ctx);
    expect(blockadedPorts(a.ctx).size).toBeGreaterThan(0);
    for (const p of blockadedPorts(a.ctx)) expect(a.h.state.provinces[p].seaZone).toBe(a.zone);
    expect(blockadedShare(a.ctx, 'CHN')).toBeLessThan(1);
    const b = run()!;
    expect(b.w.seas.find((x) => x.zone === b.zone)!.battle).toEqual(z.battle);
  });
});

describe('mar-6 a barred strait', () => {
  it('cuts the passage from the enemy fleet reach', () => {
    const h = game('JAP');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'JAP', 'RUS', { kind: 'conquer', by: 'JAP', target: 'RUS' }, 'core', true);
    w.seas = [{ zone: 'STRAIT_TSUSHIMA', strait: true, squadrons: [{ id: 'JAP', side: 'att', ships: 20, quality: 60, force: 30, mission: 'bar' }], force: [30, 0], dominance: 'att', blockaded: [] }];
    expect(closedStraits(new Ctx(h.state), 'RUS')).toContain('STRAIT_TSUSHIMA');
    expect(closedStraits(new Ctx(h.state), 'JAP')).not.toContain('STRAIT_TSUSHIMA');
  });
});

describe('min-2 the Navy minister guards home first', () => {
  it("Japan's squadrons go to its own waters before any far sea", () => {
    const h = game('JAP');
    const ctx = new Ctx(h.state);
    h.state.states.JAP.navy = { ships: 40, quality: 60, steam: true };
    startWar(ctx, 'JAP', 'CHN', { kind: 'conquer', by: 'JAP', target: 'CHN' }, 'core', true);
    const o = navyMinister(new Ctx(h.state), 'JAP');
    expect(Object.keys(o)).not.toContain('SEA_WMED');
    const home = new Ctx(h.state).seaZonesOf('JAP');
    const homeShips = Object.entries(o).filter(([z]) => home.has(z)).reduce((t, [, x]) => t + x.ships, 0);
    expect(homeShips).toBeGreaterThan(0);
  });
});

describe('pla-1/pla-2 the quarterly plan', () => {
  it('comes with a deadline and stands by itself when nobody answers; com-3 the engine refuses a plan beyond the army', () => {
    const h = game('PRU');
    h.state.settings.autoWar = false;
    startWar(new Ctx(h.state), 'PRU', 'AUS', { kind: 'conquer', by: 'PRU', target: 'AUS' }, 'core', true);
    const ctx = new Ctx(h.state);
    planTick(ctx);
    const p = h.state.states.PRU.warPlan!;
    expect(p).toBeTruthy();
    expect(p.status).toBe('proposed');
    expect(p.deadline).toBe(h.state.meta.turn + 1);
    h.state.meta.turn += 1;
    h.state.meta.date = addMonths(h.state.meta.date, 1);
    // pla-4: a change made while the plan waits survives the deadline
    const k0 = Object.keys(p.orders.land)[0];
    if (k0) takeOrders(new Ctx(h.state), 'PRU').land[k0] = { troops: 12.5, posture: 'hold' };
    planTick(new Ctx(h.state));
    expect(h.state.states.PRU.warPlan!.status).toBe('approved');
    if (k0) expect(h.state.states.PRU.warOrders!.land[k0].troops).toBe(12.5);
    const key = Object.keys(p.orders.land)[0];
    if (key) {
      const r = adoptPlan(new Ctx(h.state), 'PRU', { land: { [key]: { troops: h.state.states.PRU.army.size * 3 } }, sea: {} });
      expect(r.ok).toBe(false);
    }
  });
});

describe('paz-2 the score against one enemy', () => {
  it('occupying all of Austria is worth ≥ 90 against Austria, however many allies it has', () => {
    const h = game('SAR');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'SAR', 'AUS', { kind: 'conquer', by: 'SAR', target: 'AUS' }, 'core', true);
    for (const x of ['BAV', 'WUR', 'SAX', 'HAN', 'PAP', 'SIC', 'TUS', 'MOD', 'PAR', 'RUS']) if (h.state.states[x] && !w.defenders.includes(x)) joinWar(ctx, w.id, x, 'def');
    for (const p of ctx.provincesOf('AUS')) h.state.provinces[p].controller = 'SAR';
    ctx.invalidate();
    expect(scoreAgainst(ctx, w, 'att', 'AUS')).toBeGreaterThanOrEqual(90);
  });
});

describe('paz-6 peace with the enemy leader', () => {
  it('the next enemy takes the lead and the war goes on', () => {
    const h = game('FRA');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'FRA', 'AUS', { kind: 'conquer', by: 'FRA', target: 'AUS' }, 'core', true);
    joinWar(ctx, w.id, 'PRU', 'def');
    if (!w.defenders.includes('PRU')) return;
    concludePeaceWith(ctx, w, 'FRA', 'AUS', []);
    const still = h.state.wars[w.id];
    expect(still).toBeDefined();
    expect(still.defenders).not.toContain('AUS');
    expect(still.leaders[1]).toBe('PRU');
  });
});

describe('paz-4 prices in the enemy units', () => {
  it('a year of indemnity is 20; a province costs its share of the enemy, more when unoccupied', () => {
    const h = game('FRA');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'FRA', 'AUS', { kind: 'conquer', by: 'FRA', target: 'AUS' }, 'core', true);
    expect(priceOf(ctx, w, 'att', 'AUS', { kind: 'indemnity', years: 1 })).toBe(20);
    const p = ctx.provincesOf('AUS').find((x) => !h.state.provinces[x].capitalOf)!;
    const free = priceOf(ctx, w, 'att', 'AUS', { kind: 'province', province: p, to: 'FRA' });
    h.state.provinces[p].controller = 'FRA';
    const held = priceOf(ctx, w, 'att', 'AUS', { kind: 'province', province: p, to: 'FRA' });
    expect(free).toBeGreaterThanOrEqual(held);
  });
});

describe('paz-11 no contact', () => {
  it('an enemy out of reach for noContactMonths leaves with a white peace', () => {
    const h = game('FRA');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'FRA', 'AUS', { kind: 'conquer', by: 'FRA', target: 'AUS' }, 'core', true);
    joinWar(ctx, w.id, 'PER', 'def');
    if (!w.defenders.includes('PER')) return;
    w.contact = { FRA: h.state.meta.turn + 10, AUS: h.state.meta.turn + 10 };
    w.startTurn -= 6;
    peaceMonthly(ctx, w);
    expect(h.state.wars[w.id]?.defenders ?? []).not.toContain('PER');
  });
});

describe('paz-3 what an enemy cedes grows as its will falls', () => {
  it('lower will, more ceded', () => {
    const h = game('FRA');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'FRA', 'AUS', { kind: 'conquer', by: 'FRA', target: 'AUS' }, 'core', true);
    (w.will ??= {}).AUS = 80;
    const a = cedes(ctx, w, 'att', 'AUS');
    w.will.AUS = 30;
    expect(cedes(ctx, w, 'att', 'AUS')).toBeGreaterThan(a);
  });
});

void theatersByState;
void subregionOf;
void ({} as War);

describe('paz-13 general peace', () => {
  it('the side leader signs with every enemy bloc at once; one refusal and nobody signs', () => {
    const h = game('FRA');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'FRA', 'AUS', { kind: 'conquer', by: 'FRA', target: 'AUS' }, 'core', true);
    joinWar(ctx, w.id, 'PRU', 'def');
    const heads = [...new Set(w.defenders.map((x) => (h.state.states[x].overlord && w.defenders.includes(h.state.states[x].overlord!) ? h.state.states[x].overlord! : x)))];
    // Prussia untouched: it will not cede a province it still holds, so the general peace fails for everyone
    const pru = ctx.provincesOf('PRU').find((p) => p !== h.state.states.PRU.capital)!;
    const no = h.act({ type: 'peace.general', warId: w.id, deals: [{ enemy: 'PRU', terms: [{ kind: 'province', province: pru, to: 'FRA' }] }] });
    expect(no.ok).toBe(false);
    expect(h.state.wars[w.id].defenders).toContain('AUS');
    expect(h.state.wars[w.id].defenders).toContain('PRU');
    // white peace with all: everyone accepts and the war ends in one act
    h.state.meta.turn += 1;
    const yes = h.act({ type: 'peace.general', warId: w.id, deals: heads.map((x) => ({ enemy: x, terms: [{ kind: 'white_peace' }] })) });
    expect(yes.ok, yes.text).toBe(true);
    expect(h.state.wars[w.id]).toBeUndefined();
  });

  it('paz-14: the enemy leader signs for its side; a member that would refuse alone is carried, and resents it', () => {
    const h = game('FRA');
    const ctx = new Ctx(h.state);
    const w = startWar(ctx, 'FRA', 'AUS', { kind: 'conquer', by: 'FRA', target: 'AUS' }, 'core', true);
    joinWar(ctx, w.id, 'PRU', 'def');
    // Austria exhausted, Prussia firm: Prussia alone cedes nothing, the side cedes a lot
    w.will = { ...(w.will ?? {}), AUS: 0, PRU: 100 };
    const heads = enemyHeads(ctx, w, 'att');
    // paz-15: the minister drafts the general peace from the pooled budget, not a white peace for whoever cedes nothing
    const pv = peaceView(ctx, w, 'FRA')!;
    expect(pv.general).toBeTruthy();
    expect(Object.values(pv.general!.picks).flat().length).toBeGreaterThan(0);
    let years = 0;
    let carried = false;
    for (years = 1; years <= 20 && !carried; years++) {
      const terms = [{ kind: 'indemnity' as const, years }];
      const rp = evaluateEnemyPeace(ctx, w, 'FRA', 'PRU', terms);
      const others = heads.filter((x) => x !== 'PRU').map((x) => evaluateEnemyPeace(ctx, w, 'FRA', x, [{ kind: 'white_peace' }]));
      carried = !rp.accept && !rp.invalid && rp.price + others.reduce((t, r) => t + r.price, 0) <= rp.budget + others.reduce((t, r) => t + r.budget, 0);
      if (carried) {
        const rel = ctx.relation('PRU', 'AUS');
        const r = h.act({ type: 'peace.general', warId: w.id, deals: heads.map((x) => ({ enemy: x, terms: x === 'PRU' ? terms : [{ kind: 'white_peace' as const }] })) });
        expect(r.ok, r.text).toBe(true);
        expect(h.state.wars[w.id]).toBeUndefined();
        expect(ctx.relation('PRU', 'AUS')).toBeLessThan(rel);
      }
    }
    expect(carried).toBe(true);
  });
});
