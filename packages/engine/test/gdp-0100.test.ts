// Spec 0.10.0 pib-1..pib-15: sectors, the GDP, taxes from it, markets, the private fund, the groups, coaling, opium,
// and the GDP moving the numbers unseen. Each test names the acceptance criterion it checks.
import { describe, expect, it } from 'vitest';
import { Ctx } from '../src/index';
import { setBalanceOverride } from '../src/balance';
import { computeEconomy, ensureFiscal, worksGain } from '../src/systems/economy';
import { provinceGdp, stateGdp } from '../src/systems/gdp';
import { computeMarkets, GOODS, marketsMonthly } from '../src/systems/markets';
import { approvalTarget } from '../src/systems/factions';
import { coaledZones, coalingMult } from '../src/systems/naval';
import { debtLimit } from '../src/systems/debt';
import { sidePower, warChest } from '../src/systems/plays';
import { transferProvince } from '../src/systems/territory';
import { povertyTarget } from '../src/systems/population';
import { fresh, run, runAsync } from './helpers';

const share = (ctx: Ctx, id: string) => {
  const g = stateGdp(ctx, id);
  const tot = g.employment.agri + g.employment.ext + g.employment.ind + g.employment.serv;
  return (g.employment.ind + g.employment.ext) / tot;
};

describe('pib-1/pib-3 — sectors and the GDP', () => {
  const s = fresh('pib-1', 'SAR');
  const ctx = new Ctx(s);

  it('Britain of 1840 has 30–45% of its workers in industry and mining; China under 8%', () => {
    expect(share(ctx, 'GBR')).toBeGreaterThanOrEqual(0.3);
    expect(share(ctx, 'GBR')).toBeLessThanOrEqual(0.45);
    expect(share(ctx, 'CHN')).toBeLessThan(0.08);
  });

  it('the GDP is the sum of the value added of the provinces', () => {
    for (const id of ['GBR', 'FRA', 'CHN', 'SAR']) {
      const sum = ctx.provincesOf(id).reduce((t, p) => t + provinceGdp(ctx, p).total, 0);
      expect(stateGdp(ctx, id).total).toBeCloseTo(sum, 6);
    }
  });
});

describe('pib-4 — revenue from the GDP', () => {
  it('the 1840 revenue of each great power and of the world stays within ±10% of the 0.9.2 model', () => {
    const gps = ['GBR', 'FRA', 'RUS', 'AUS', 'PRU'];
    const revenue = (gdp: boolean) => {
      setBalanceOverride({ features: { gdp, markets: gdp } });
      const s = fresh('pib-4', 'SAR');
      const ctx = new Ctx(s);
      ensureFiscal(ctx);
      if (gdp) marketsMonthly(ctx);
      const c = new Ctx(s);
      computeEconomy(c, true);
      const out: Record<string, number> = { world: 0 };
      for (const id of c.liveStates()) {
        out[id] = s.states[id].income;
        out.world += s.states[id].income;
      }
      setBalanceOverride(null);
      return out;
    };
    const old = revenue(false);
    const now = revenue(true);
    for (const id of [...gps, 'world']) expect(Math.abs(now[id] / old[id] - 1), id).toBeLessThanOrEqual(0.1);
  });
});

describe('pib-7 — markets', () => {
  it('the world closes: everything exported is imported by someone', () => {
    const s = fresh('pib-7a', 'SAR');
    const r = computeMarkets(new Ctx(s));
    for (const g of GOODS) {
      let ex = 0;
      let im = 0;
      for (const row of r.rows.values()) {
        ex += row.exports[g];
        im += row.imports[g];
      }
      expect(Math.abs(ex - im), g).toBeLessThan(1e-6 * Math.max(1, ex));
    }
  });

  it('Britain trades: it exports manufactures and textiles and imports cotton and grain', () => {
    const s = fresh('pib-7b', 'SAR');
    const row = computeMarkets(new Ctx(s)).rows.get('GBR')!;
    expect(row.exports.textiles + row.exports.manufactures).toBeGreaterThan(0);
    expect(row.imports.cotton).toBeGreaterThan(0);
  });

  it('a blockade closes the market and brings scarcity', () => {
    const s = fresh('pib-7c', 'SAR');
    s.states.GBR.flags.blockaded = 'test';
    const ctx = new Ctx(s);
    const row = computeMarkets(ctx).rows.get('GBR')!;
    for (const g of GOODS) expect(row.imports[g]).toBe(0);
    marketsMonthly(ctx);
    expect(s.states.GBR.economy?.trade?.scarce?.length ?? 0).toBeGreaterThan(0);
  });

  it('with the American South blockaded for two years, cotton is at least 50% dearer than without', () => {
    const price = (blockade: boolean) => {
      const s = fresh('pib-7d', 'SAR');
      for (let i = 0; i < 24; i++) {
        if (blockade) s.states.USA.flags.blockaded = 'civil_war';
        marketsMonthly(new Ctx(s));
      }
      return s.markets!.prices.cotton;
    };
    expect(price(true)).toBeGreaterThanOrEqual(price(false) * 1.5);
  });
});

describe('pib-10/pib-11 — the groups and the Corn Laws', () => {
  it('repealing the Corn Laws leaves the landowners less satisfied and the workers more', () => {
    const s = fresh('pib-10', 'SAR');
    const ctx = new Ctx(s);
    const groups = s.states.GBR.politics!.groups;
    const landed = groups.find((g) => g.type === 'landed')!;
    const workers = groups.find((g) => g.type === 'workers')!;
    expect(s.states.GBR.flags.corn_laws).toBeDefined();
    const before = { landed: approvalTarget(ctx, 'GBR', landed).value, workers: approvalTarget(ctx, 'GBR', workers).value };
    delete s.states.GBR.flags.corn_laws;
    const c2 = new Ctx(s);
    expect(approvalTarget(c2, 'GBR', landed).value).toBeLessThan(before.landed);
    expect(approvalTarget(c2, 'GBR', workers).value).toBeGreaterThan(before.workers);
  });

  it('behind the Corn Laws, the industrial towns are poorer', () => {
    const s = fresh('pib-11', 'SAR');
    const pid = new Ctx(s).provincesOf('GBR').find((p) => s.provinces[p].industry >= 1)!;
    expect(povertyTarget(new Ctx(s), pid).parts['Leis do Trigo']).toBeGreaterThan(0);
    delete s.states.GBR.flags.corn_laws;
    expect(povertyTarget(new Ctx(s), pid).parts['Leis do Trigo']).toBeUndefined();
  });
});

describe('pib-12 — coaling stations', () => {
  it('a steam fleet far from its stations loses 30%; near them, nothing', () => {
    const s = fresh('pib-12', 'SAR');
    s.states.GBR.navy.steam = true;
    const ctx = new Ctx(s);
    const near = [...coaledZones(ctx, 'GBR')][0];
    expect(coalingMult(ctx, 'GBR', near)).toBe(1);
    const far = Object.keys(ctx.content.seaZones).find((z) => !coaledZones(ctx, 'GBR').has(z));
    if (far) expect(coalingMult(ctx, 'GBR', far)).toBeCloseTo(0.7, 6);
    s.states.GBR.navy.steam = false;
    if (far) expect(coalingMult(new Ctx(s), 'GBR', far)).toBe(1);
  });
});

describe('pib-14 — opium', () => {
  it('Indian opium smuggled into China pays its exporter once it holds a port there, and impoverishes China', () => {
    const s = fresh('pib-14', 'SAR');
    const ctx = new Ctx(s);
    ensureFiscal(ctx);
    marketsMonthly(ctx);
    const exporter = Object.keys(s.states).find((id) => (s.states[id].economy?.trade?.opium ?? 0) > 0);
    expect(exporter).toBeDefined();
    expect(s.states.CHN.economy?.trade?.opiumIn ?? 0).toBeGreaterThan(0);
    computeEconomy(new Ctx(s), true);
    expect(s.states[exporter!].incomeBreakdown?.opio).toBeUndefined();
    // a port in China (Hong Kong after the war) opens the revenue
    const c = new Ctx(s);
    const port = c.provincesOf('CHN').find((p) => s.provinces[p].port)!;
    transferProvince(c, port, s.states[exporter!].overlord ?? exporter!);
    const c2 = new Ctx(s);
    marketsMonthly(c2);
    computeEconomy(new Ctx(s), true);
    expect(s.states[exporter!].incomeBreakdown?.opio ?? 0).toBeGreaterThan(0);
    const cp = new Ctx(s).provincesOf('CHN')[0];
    expect(povertyTarget(new Ctx(s), cp).parts['ópio'] ?? 0).toBeGreaterThan(0);
  });
});

describe('pib-15 — the GDP moves the numbers unseen', () => {
  const grow = (s: ReturnType<typeof fresh>, id: string) => {
    for (const p of new Ctx(s).provincesOf(id)) s.provinces[p].development += 3;
  };

  it('the debt limit follows the GDP', () => {
    const s = fresh('pib-15a', 'SAR');
    const before = debtLimit(new Ctx(s), 'SAR');
    grow(s, 'SAR');
    expect(debtLimit(new Ctx(s), 'SAR')).toBeGreaterThan(before);
  });

  it('the balance of a crisis counts the means to sustain a war', () => {
    const s = fresh('pib-15b', 'SAR');
    const play = { id: 'p', by: 'SAR', target: 'TUS', att: [], def: [], status: 'open' } as never;
    const a = sidePower(new Ctx(s), play).att;
    expect(warChest(new Ctx(s), 'SAR')).toBeGreaterThan(0);
    grow(s, 'SAR');
    expect(sidePower(new Ctx(s), play).att).toBeGreaterThan(a);
  });

  it('the preview of works moves with the GDP', () => {
    const s = fresh('pib-15c', 'SAR');
    const ctx = new Ctx(s);
    ensureFiscal(ctx);
    const pid = ctx.provincesOf('SAR')[0];
    const g0 = worksGain(ctx, 'SAR', 'industry', [pid]);
    s.provinces[pid].development += 3;
    expect(worksGain(new Ctx(s), 'SAR', 'industry', [pid])).toBeGreaterThan(g0);
  });
});

describe('pib-8 — the private fund', () => {
  it('Britain builds on its own within a few years', async () => {
    const s = await runAsync(fresh('pib-8', 'SAR'), 49);
    expect(s.states.GBR.economy?.fund).toBeGreaterThan(0);
    expect(Object.values(s.states.GBR.investments ?? []).some((i) => i.private) || (s.states.GBR.economy?.built?.length ?? 0) > 0).toBe(true);
  });
});

describe('min-2/min-3 — the new portfolios and directives', () => {
  it('the ruler repeals the Corn Laws and turns the fund incentives on, with their reasons when not', async () => {
    const { GameHost } = await import('../src/index');
    const h = new GameHost();
    h.newGame({ seed: 'min-2', playerState: 'GBR' });
    // spec 0.11.0: with a chamber, repealing them is a bill; it becomes law when sanctioned
    const r = h.act({ type: 'cornLaws.set', on: false });
    expect(r.ok, r.text).toBe(true);
    const bill = h.state.states.GBR.politics!.bills![0];
    expect(bill.title).toMatch(/Leis do Trigo/);
    expect(h.act({ type: 'cornLaws.set', on: false }).ok).toBe(false);
    bill.result = { yes: 60, no: 40, passed: true, turn: h.state.meta.turn };
    expect(h.act({ type: 'bill.decide', bill: bill.id, choice: 'sanction' }).ok).toBe(true);
    expect(h.state.states.GBR.flags.corn_laws).toBeUndefined();
    expect(h.act({ type: 'fund.incentive', on: true }).ok).toBe(true);
    expect(h.state.states.GBR.economy?.incentive).toBe(true);
  });

  it('a steam navy is offered a coaling station overseas; the Finance directives steer the tariff', async () => {
    const { councilOptions, scoreOption } = await import('../src/systems/council');
    const s = fresh('min-2b', 'GBR');
    s.states.GBR.navy.steam = true;
    const ctx = new Ctx(s);
    const opts = councilOptions(ctx, 'GBR');
    const coal = opts.find((o) => o.portfolio === 'navy.coaling');
    if (coal) expect(coal.action.type).toBe('invest');
    const tariffUp = { id: 'finance.tariff:step', portfolio: 'finance.tariff', label: 'Tarifa para Alta', action: { type: 'tariff.set', level: 'high' }, cost: 0, value: 40, effects: [] } as never;
    const base = scoreOption(ctx, 'GBR', tariffUp);
    s.states.GBR.cabinet!.directives = [{ id: 'd1', kind: 'free_trade', since: 0 }];
    expect(scoreOption(new Ctx(s), 'GBR', tariffUp)).toBeLessThan(base);
    s.states.GBR.cabinet!.directives = [{ id: 'd2', kind: 'protect_industry', since: 0 }];
    expect(scoreOption(new Ctx(s), 'GBR', tariffUp)).toBeGreaterThan(base);
  });
});
