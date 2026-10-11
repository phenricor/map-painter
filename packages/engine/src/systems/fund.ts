// Spec 0.10.0 pib-8: private investment. A share of the profits of industry and mining forms, in each state, a private
// fund; every January the fund builds on its own (industry or railway) where the return is highest, at the cost of the
// works of today, and the works run like the state's. Serfdom starves it; free association and a low tariff feed it.
import type { InvestmentKind, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { investmentAllowed, investmentCost, investmentMonths, productionAfter, provinceProduction } from './economy';
import { stateGdp } from './gdp';

/** the fund's yearly inflow, with the factor of the laws */
export function fundInflow(ctx: Ctx, id: StateId): { value: number; laws: number } {
  const st = ctx.s.states[id];
  const f = ctx.bal.fund;
  if (!st || !ctx.bal.features.gdp) return { value: 0, laws: 0 };
  const g = stateGdp(ctx, id);
  const modern = g.total > 0 ? (g.sectors.ind + g.sectors.ext) / g.total : 0;
  let laws = 1;
  if ((st.reforms.serfdom_abolition ?? 3) === 0) laws *= f.serfdom;
  if ((st.reforms.association ?? 0) >= 2) laws *= f.association;
  if (st.tariffLevel === 'low') laws *= f.lowTariff;
  if (st.economy?.incentive) laws *= f.incentive;
  return { value: Math.max(0, st.income) * 12 * modern * f.profitShare * laws, laws };
}

/** January: the fund grows and builds what returns most for its cost */
export function fundYearly(ctx: Ctx): void {
  if (!ctx.bal.features.gdp || ctx.date.month !== 1) return;
  const f = ctx.bal.fund;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent' || st.flags.rebel || st.flags.native !== undefined) continue;
    const e = (st.economy ??= {});
    const inflow = fundInflow(ctx, id).value;
    // min-2: the incentives are paid by the treasury
    if (e.incentive) st.treasury = Math.round((st.treasury - incentiveCost(ctx, id)) * 10) / 10;
    e.fund = Math.round(Math.min((e.fund ?? 0) + inflow, inflow * f.capYears) * 10) / 10;
    e.built = [];
    for (let n = 0; n < f.maxPerYear && (e.fund ?? 0) >= f.minFund; n++) {
      const best = bestProject(ctx, id);
      if (!best || best.cost > (e.fund ?? 0)) break;
      e.fund = Math.round(((e.fund ?? 0) - best.cost) * 10) / 10;
      st.investments.push({ id: ctx.uid('inv'), kind: best.kind, province: best.pid, monthsLeft: investmentMonths(ctx, id, best.kind, best.pid), cost: best.cost, months: investmentMonths(ctx, id, best.kind, best.pid), private: true });
      e.built.push(`${best.kind === 'industry' ? 'indústria' : 'ferrovia'} em ${ctx.provinceName(best.pid)}`);
    }
  }
}

/** the works with the best return per cost among the state's most developed provinces */
function bestProject(ctx: Ctx, id: StateId): { kind: InvestmentKind; pid: string; cost: number } | undefined {
  const provs = ctx
    .provincesOf(id)
    .filter((p) => ctx.s.provinces[p].controller === id && (!investmentAllowed(ctx, id, 'industry', p) || !investmentAllowed(ctx, id, 'railway', p)))
    .sort((a, b) => ctx.s.provinces[b].development - ctx.s.provinces[a].development || (a < b ? -1 : 1))
    .slice(0, ctx.bal.fund.candidates);
  let best: { kind: InvestmentKind; pid: string; cost: number; r: number } | undefined;
  for (const pid of provs)
    for (const kind of ['industry', 'railway'] as InvestmentKind[]) {
      if (investmentAllowed(ctx, id, kind, pid)) continue;
      const cost = investmentCost(ctx, id, kind, pid);
      // the gain in the province itself (the network effect of a railway is left to the state's planners)
      const r = (productionAfter(ctx, pid, kind) - provinceProduction(ctx, pid)) / Math.max(1, cost);
      if (r > 0 && (!best || r > best.r)) best = { kind, pid, cost, r };
    }
  return best;
}

/** min-2: what the incentives to the private fund cost the treasury a year (now, or if they were turned on) */
export function incentiveCost(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  const inflow = fundInflow(ctx, id).value * (st?.economy?.incentive ? 1 : ctx.bal.fund.incentive);
  return Math.round(inflow * ctx.bal.fund.incentiveCost * 10) / 10;
}

/** min-2: turn the incentives on or off */
export function setFundIncentive(ctx: Ctx, id: StateId, on: boolean): string | null {
  const st = ctx.s.states[id];
  if (!ctx.bal.features.gdp || !st) return 'O fundo privado não existe nesta partida.';
  const e = (st.economy ??= {});
  if (!!e.incentive === on) return on ? 'Os incentivos já estão em vigor.' : 'Não há incentivos a retirar.';
  if (on) e.incentive = true;
  else delete e.incentive;
  return null;
}
