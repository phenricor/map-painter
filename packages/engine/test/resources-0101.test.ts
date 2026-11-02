// Spec 0.10.1 rec-2..rec-4 and pib-16: the province's goods, opening mines, one good's sources and hints, the GDP
// compared over time.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, stepInPlace } from '../src/index';
import { oreOf } from '../src/systems/economy';
import { provinceGdp } from '../src/systems/gdp';
import { runAsync } from './helpers';

function game(player = 'GBR') {
  const h = new GameHost();
  h.newGame({ seed: `res-${player}`, playerState: player });
  return h;
}

describe('rec-3 opening mines', () => {
  it('a level of mines adds 20% to the extraction of that province, and to its GDP, and nowhere else', () => {
    const h = game();
    const s = h.state;
    const ctx = new Ctx(s);
    const pid = ctx.provincesOf('GBR').find((p) => oreOf(ctx, p).includes('coal'))!;
    expect(pid).toBeTruthy();
    const other = ctx.provincesOf('GBR').find((p) => p !== pid)!;
    const before = provinceGdp(ctx, pid);
    const otherBefore = provinceGdp(ctx, other).total;
    s.provinces[pid].mines = 1;
    const c2 = new Ctx(s);
    const after = provinceGdp(c2, pid);
    expect(after.va.ext / before.va.ext).toBeCloseTo(1.2, 2);
    expect(after.total).toBeGreaterThan(before.total);
    expect(provinceGdp(c2, other).total).toBeCloseTo(otherBefore, 6);
  });

  it('the works are offered only where there is ore, cost money, end in a level, and stop at the maximum', () => {
    const h = game();
    const s = h.state;
    const ctx = new Ctx(s);
    const pid = ctx.provincesOf('GBR').find((p) => oreOf(ctx, p).length)!;
    const none = ctx.provincesOf('GBR').find((p) => !oreOf(ctx, p).length)!;
    expect(h.province(none)!.investments.some((w) => w.kind === 'mine')).toBe(false);
    const w = h.province(pid)!.investments.find((x) => x.kind === 'mine')!;
    expect(w.cost).toBeGreaterThan(0);
    expect(w.gain).toBeGreaterThan(0);
    s.states.GBR.treasury = 1e6;
    expect(h.act({ type: 'invest', kind: 'mine', province: pid } as never).ok).toBe(true);
    for (let i = 0; i < 30; i++) stepInPlace(s, []);
    expect(s.provinces[pid].mines).toBe(1);
    s.provinces[pid].mines = 3;
    expect(h.province(pid)!.investments.find((x) => x.kind === 'mine')!.blocked).toMatch(/máximo/);
  });
});

describe('rec-2 and rec-4 where goods come from', () => {
  it('the province lists its goods with icons, and its mines', () => {
    const h = game();
    const ctx = new Ctx(h.state);
    const pid = ctx.provincesOf('GBR').find((p) => oreOf(ctx, p).includes('coal'))!;
    const v = h.provinceResources(pid)!;
    expect(v.goods.some((g) => g.key === 'coal' && g.icon === 'good_coal' && g.value > 0)).toBe(true);
    expect(v.mine?.level).toBe(0);
  });

  it("a good's view lists the player's provinces that make it, the world's producers, and what to do", () => {
    const h = game();
    stepInPlace(h.state, []);
    const v = h.good('coal')!;
    expect(v.provinces.length).toBeGreaterThan(0);
    expect(v.producers[0].share).toBeGreaterThan(0);
    expect(v.hints.length).toBeGreaterThan(0);
    expect(v.hints.join(' ')).toMatch(/Abrir minas/);
  });

  it('a good the player lacks still has at least one hint', () => {
    const h = game('SAR');
    stepInPlace(h.state, []);
    for (const k of ['rubber', 'saltpeter', 'cotton', 'arms']) expect(h.good(k)!.hints.length, k).toBeGreaterThan(0);
  });
});

describe('pib-16 the GDP compared', () => {
  it('growth over 1 and 10 years and since the first year, with rivals and neighbours by default', async () => {
    const h = game('FRA');
    await runAsync(h.state, 12 * 11 + 1);
    const v = h.gdpCompare()!;
    expect(v.growth10).toBeDefined();
    expect(v.since).toBeLessThanOrEqual(h.state.meta.date.year - 10);
    expect(v.series[0].id).toBe('FRA');
    expect(v.series.length).toBeGreaterThan(1);
    const hist = h.state.states.FRA.economy!.history!;
    const last = hist[hist.length - 1];
    const ten = hist.find((x) => x.year >= last.year - 10)!;
    expect(v.growth10).toBeCloseTo(((last.gdp - ten.gdp) / ten.gdp) * 100, 0);
    const gp = h.gdpCompare(v.groups.great.slice(0, 3).map((x) => x.id))!;
    expect(gp.series.map((x) => x.id).slice(1)).toEqual(v.groups.great.slice(0, 3).map((x) => x.id));
  });
});

describe('pib-17 the GDP techs exist', () => {
  it('every tech the GDP lifts is in the tree', () => {
    const h = game();
    const ctx = new Ctx(h.state);
    const ids = new Set(ctx.content.techs.map((t) => t.id));
    for (const [sector, table] of Object.entries(ctx.bal.gdp.tech)) for (const t of Object.keys(table)) expect(ids.has(t), `${sector}: ${t}`).toBe(true);
  });
});
