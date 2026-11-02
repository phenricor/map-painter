// Economy (docs/03 § 2): production, revenue, expenses, debt, investments, population.
import { eliteExemption } from './classes';
import { efficiency, stateEfficiency } from './localgov';
import { regionPrograms, reliefCosts } from './relief';
import { subregionOf } from './regions';
import { leverCosts, loanDebt, loanInterest, tradeIncome } from './trade';
import { ambitionCost } from './ambitions';
import { decide, noteBudget, noteDebtRoll, workYield } from './review';
import { grudgeFx, grudgeFxOf } from './grudge';
import { programEfficiency, programInterest, programMobilization } from './government';
import { lawFxOf } from './lawbook';
import { colonialIncomeAdj } from './colonial';
import { rebuildFactor } from './punitive';
import { knownTechs, techBonus } from './research';
import { debtLimit, rateCut } from './debt';
import { bankCut, concessionBonus, mineFactor } from './concessions';
import { tributeShare } from './spheres';
import type { BudgetPriorities, Investment, InvestmentKind, Province, StateId } from '@mp/shared';
import { addMonths, formatDatePt, sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { pushSystemEvent } from './events';
import { maxIndustryFor } from './tech';
import { focusRegions, populationYearly, regionPurpose } from './population';
import { EXTRACTION_TAGS, provinceGdp, provinceTaxable, resourceTags, stateGdp, taxableWithRail, wageIndex, type ResourceTag } from './gdp';
import { opiumRevenue } from './markets';

type ProdInputs = Pick<Province, 'population' | 'development' | 'industry' | 'infrastructure' | 'controller' | 'owner' | 'unrest' | 'poverty'>;
function baseProduction(ctx: Ctx, p: ProdInputs): number {
  const occupied = p.controller !== p.owner ? 0.4 : 1;
  // spec 0.9.0: poverty above povertyEffectFrom costs production; perHead keeps world output while population is historical
  const b = ctx.bal.population;
  const poor = 1 - b.productionPerPoverty * Math.max(0, (p.poverty ?? 0) - b.povertyEffectFrom);
  return p.population * ctx.bal.economy.productionPerHead * (p.development / 10) * (1 + 0.25 * p.industry) * (1 + 0.1 * p.infrastructure) * occupied * (1 - p.unrest / 250) * poor;
}

/** Production bonus of a province on a rail network of `size` provinces (docs/03 § 2.7). */
export function railBonus(ctx: Ctx, size: number): number {
  const b = ctx.bal.railways;
  return size > 0 ? Math.min(b.productionMax, b.productionBase + b.productionPerProvince * size) : 0;
}

/** the production of 0.9.2 (people, development, industry, infrastructure, railways, mines); with the GDP on, it only
 *  calibrates each state's tax rate (spec 0.10.0 pib-4) */
export function legacyProduction(ctx: Ctx, pid: string): number {
  const p = ctx.s.provinces[pid];
  const net = ctx.railNet(p.owner);
  return baseProduction(ctx, p) * (net.has(pid) ? 1 + railBonus(ctx, net.size) : 1) * mineFactor(ctx, pid);
}

/**
 * spec 0.10.0 pib-4: a state's rate on its taxable GDP, set so that its first month gives the revenue of 0.9.2 (the
 * production it had then over its taxable GDP). Stored by the tick (`ensureFiscal`); a pure read computes it.
 */
export function fiscalOf(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  const stored = st?.economy?.fiscal;
  if (stored !== undefined) return stored;
  let legacy = 0;
  let taxable = 0;
  for (const pid of ctx.provincesOf(id)) {
    legacy += legacyProduction(ctx, pid);
    const g = provinceGdp(ctx, pid);
    taxable += g.total - g.subsistence;
  }
  return taxable > 0 ? legacy / taxable : 1;
}

/** the tick stores each state's rate the first time it runs the economy (new states, old saves) */
export function ensureFiscal(ctx: Ctx): void {
  if (!ctx.bal.features.gdp) return;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.economy?.fiscal !== undefined) continue;
    const f = Math.round(fiscalOf(ctx, id) * 1e4) / 1e4;
    st.economy = { ...(st.economy ?? {}), fiscal: f };
  }
}

/** a province's output in the units of production: with the GDP on (pib-4), its taxable value added at its state's rate */
export function provinceProduction(ctx: Ctx, pid: string): number {
  if (!ctx.bal.features.gdp) return legacyProduction(ctx, pid);
  return provinceTaxable(ctx, pid) * fiscalOf(ctx, ctx.s.provinces[pid].owner);
}

function gdpProduction(ctx: Ctx, pid: string, prov: Province, rail?: number): number {
  const g = provinceGdp(ctx, pid, { prov, rail });
  return (g.total - g.subsistence) * fiscalOf(ctx, prov.owner);
}

function adminEfficiency(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  const hog = st.headOfGovernment ? ctx.s.characters[st.headOfGovernment] : undefined;
  const v = 0.45 + 0.12 * Math.min(4, st.tech.admin) + (hog && !hog.died ? 0.02 * hog.competence.admin : 0) + 0.02 * (st.reforms.constitution ?? 0) + lawFxOf(ctx, id, 'admin') / 100 + programEfficiency(ctx, id);
  return Math.max(0.5, Math.min(1, v));
}

/** spec 0.7.0 chn-1: how much of its people and output a state can reach — schooled officials, administration, and
 * the drag of sheer size on an agrarian empire. 0..1, with its parts for the screen. */
export function stateCapacityParts(ctx: Ctx, id: StateId): { value: number; literacy: number; admin: number; modern: number; size: number; reach: number; floor: number } {
  const st = ctx.s.states[id];
  const c = ctx.bal.capacity;
  if (!st) return { value: 1, literacy: 0, admin: 0, modern: 0, size: 1, reach: 0, floor: c.floor };
  const literacy = c.literacy * Math.min(1, ctx.avgLiteracy(id) / c.literacyFull);
  const admin = c.admin * Math.min(1, st.tech.admin / c.adminFull);
  // modernizing decisions (arms, arsenal, missions...) build a state apparatus of the new kind
  const modern = Math.min(c.modernMax, c.modernPerDecision * Object.keys(st.flags).filter((k) => k.startsWith('modernize_') && typeof st.flags[k] === 'number').length);
  const provs = ctx.provincesOf(id).length;
  // railways and the telegraph carry the state's reach across a vast country: they make up for its size
  const reach = provs ? Math.min(1, ctx.railNet(id).size / provs) : 0;
  const popM = ctx.population(id) / 1000;
  const raw = popM > c.sizeFromM ? Math.max(c.sizeMin, 1 - c.sizePerDecade * Math.log10(popM / c.sizeFromM)) : 1;
  // a network weighs only once it is dense (reach²): a few lines around the ports do not govern an empire
  const size = raw + (1 - raw) * reach * reach * c.railReach;
  const value = Math.max(0.05, Math.min(1, (c.floor + literacy + admin + modern) * size));
  return { value, literacy, admin, modern, size, reach, floor: c.floor };
}
const capacityMemo = new WeakMap<Ctx, Map<StateId, { v: number; rail: number; provs: number; admin: number }>>();
/** the capacity, once per Ctx while the rail network, the provinces and the administration hold */
export function stateCapacity(ctx: Ctx, id: StateId): number {
  let m = capacityMemo.get(ctx);
  if (!m) capacityMemo.set(ctx, (m = new Map()));
  const rail = ctx.railEpoch(id);
  const provs = ctx.provincesOf(id).length;
  const admin = ctx.s.states[id]?.tech.admin ?? 0;
  const hit = m.get(id);
  // spec 0.30.0 ADM-5: the capacity is carried by the local governments (efficiency relative to its reference); the
  // efficiency moves every month, so it is applied outside the memo (its own cache is dropped when it changes)
  const base = hit && hit.rail === rail && hit.provs === provs && hit.admin === admin ? hit.v : stateCapacityParts(ctx, id).value;
  if (!(hit && hit.v === base)) m.set(id, { v: base, rail, provs, admin });
  return Math.max(0.05, Math.min(1, base * efficiencyFactor(ctx, id)));
}

/** spec 0.30.0 ADM-5: the local governments' efficiency, relative to its reference (1 = as before 0.30) */
const effMemo = new WeakMap<Ctx, Map<StateId, number>>();
/** memoized per Ctx (one month, one answer; each action runs on its own Ctx): the capacity reads it for every state
 *  many times a month */
export function efficiencyFactor(ctx: Ctx, id: StateId): number {
  let m = effMemo.get(ctx);
  if (!m) effMemo.set(ctx, (m = new Map()));
  const hit = m.get(id);
  if (hit !== undefined) return hit;
  let any = false;
  for (const _ in ctx.s.power?.localGov ?? {}) {
    any = true;
    break;
  }
  const L = ctx.bal.power.localgov;
  const v = any ? Math.max(L.effFloor, Math.min(L.effCeil, stateEfficiency(ctx, id) / L.effRef)) : 1;
  m.set(id, v);
  return v;
}

/** spec 0.30.0 PRV-8: the elite's exempt share of the tax base, weighed by people */
export function eliteShare(ctx: Ctx, id: StateId): number {
  if (!ctx.s.power) return 0;
  let w = 0;
  let t = 0;
  for (const pid of ctx.provincesOf(id)) {
    const p = ctx.s.provinces[pid];
    w += p.population;
    t += p.population * eliteExemption(ctx, pid);
  }
  return w > 0 ? t / w : 0;
}

/** spec 0.7.0 chn-1: the share of taxes and customs a state actually collects */
export function collectReach(ctx: Ctx, id: StateId): number {
  return ctx.bal.capacity.taxBase + (1 - ctx.bal.capacity.taxBase) * stateCapacity(ctx, id);
}

export function wageFactor(ctx: Ctx, id: StateId): number {
  // spec 0.10.0 pib-9: with the GDP, the country's wage comes from its value added per head against the world's
  if (ctx.bal.features.gdp) return Math.max(0.4, Math.min(1.6, ctx.bal.gdp.wageMean * Math.pow(Math.max(0.05, wageIndex(ctx, id)), ctx.bal.gdp.wageExp)));
  return Math.max(0.4, Math.min(1.6, ctx.avgDevelopment(id) / 7));
}

function isBlockaded(ctx: Ctx, id: StateId): boolean {
  return ctx.s.states[id]?.flags.blockaded !== undefined;
}

/**
 * Pure: extra net revenue per month from extra production in one province — taxes (and tariffs in a port)
 * after administration and social costs, by the same rules as computeEconomy.
 */
export function marginalRevenue(ctx: Ctx, id: StateId, pid: string, dProd: number): number {
  const f = revenueFactors(ctx, id);
  return f ? dProd * (ctx.s.provinces[pid]?.port ? f.port : f.inland) : 0;
}

/** Net revenue per unit of extra production, inland and in a port (taxes, tariffs, minus administration and social). */
export function revenueFactors(ctx: Ctx, id: StateId): { inland: number; port: number } | null {
  const b = ctx.bal.economy;
  const st = ctx.s.states[id];
  if (!st) return null;
  const scale = b.moneyScale / 12;
  const inUnion = ctx.s.diplomacy.treaties.some((t) => t.type === 'customs_union' && t.members.includes(id));
  let mult = 1;
  if (inUnion) mult += b.customsUnionBonus;
  if (st.stability > 50) mult += 0.1;
  if (st.stability < -50) mult -= 0.15;
  if (ctx.s.worldFlags.crisis_active !== undefined) mult -= b.crisisIncomePenalty * (0.5 + 0.5 * Math.min(1, ctx.industryTotal(id) / 20)) * (1 + lawFxOf(ctx, id, 'crisis') / 100);
  const reach = collectReach(ctx, id);
  const tax = b.taxRate[st.taxLevel] * adminEfficiency(ctx, id) * reach * scale * mult * (1 + lawFxOf(ctx, id, 'revenue') / 100);
  let tariff = b.tariffRate[st.tariffLevel] * scale * 2 * reach * mult * (1 + concessionBonus(ctx, id, 'tariff'));
  if (st.flags.creditor_commission !== undefined) tariff *= 0.5;
  if (isBlockaded(ctx, id)) tariff *= 0.2;
  const provs = ctx.provincesOf(id);
  const accepted = new Set([st.primaryCulture, ...st.acceptedCultures]);
  const foreign = new Set(provs.map((q) => ctx.s.provinces[q].culture).filter((c) => !accepted.has(c)));
  const adminShare = Math.min(0.35, b.adminBase + b.adminPerSqrtProvince * Math.sqrt(provs.length) + b.adminPerUnacceptedCulture * 0.25 * foreign.size);
  const social = 0.02 * (st.reforms.public_education ?? 0) + 0.015 * (st.reforms.labor_laws ?? 0) + lawFxOf(ctx, id, 'socialSpending') / 100;
  const keep = 1 - adminShare - social;
  return { inland: tax * keep, port: (tax + tariff) * keep };
}

/** Pure: production of a province if one investment of `kind` were finished there (rail network as it is now). */
export function productionAfter(ctx: Ctx, pid: string, kind: InvestmentKind): number {
  const p = ctx.s.provinces[pid];
  const q = { ...p };
  if (kind === 'railway') q.infrastructure = Math.min(5, p.infrastructure + 1);
  else if (kind === 'industry') q.industry = Math.min(10, p.industry + 1);
  else if (kind === 'port') q.development = Math.min(20, p.development + 1);
  else if (kind === 'mine') q.mines = Math.min(ctx.bal.mines.max, (p.mines ?? 0) + 1);
  if (ctx.bal.features.gdp) return gdpProduction(ctx, pid, q);
  const net = ctx.railNet(p.owner);
  return baseProduction(ctx, q) * (net.has(pid) ? 1 + railBonus(ctx, net.size) : 1) * mineFactor(ctx, pid);
}

/**
 * Pure: extra net revenue per month once works of `kind` are finished in `pids`. Railways count the network: a line
 * that joins provinces to the capital raises the production of every province it connects (and the bonus of the rest).
 */
export function worksGain(ctx: Ctx, id: StateId, kind: InvestmentKind, pids: string[]): number {
  const f = revenueFactors(ctx, id);
  if (!f) return 0;
  const rev = (pid: string, d: number) => d * (ctx.s.provinces[pid].port ? f.port : f.inland);
  if (kind !== 'railway') return pids.reduce((t, pid) => t + rev(pid, productionAfter(ctx, pid, kind) - provinceProduction(ctx, pid)), 0);
  const boost = new Set(pids);
  const net = ctx.railNet(id, boost);
  const bonus = railBonus(ctx, net.size);
  let gain = 0;
  // the country's fiscal ratio, once (before the first economy pass it is a sum over all its provinces)
  const fiscal = ctx.bal.features.gdp ? fiscalOf(ctx, id) : 1;
  for (const q of ctx.provincesOf(id)) {
    const p = ctx.s.provinces[q];
    const prov = boost.has(q) ? { ...p, infrastructure: Math.min(5, p.infrastructure + 1) } : p;
    const rail = net.has(q) ? 1 + bonus : 1;
    // a province the works do not touch changes only by the railway factor
    const after = !ctx.bal.features.gdp ? baseProduction(ctx, prov) * rail * mineFactor(ctx, q) : prov === p ? taxableWithRail(ctx, q, rail) * fiscal : gdpProduction(ctx, q, prov, rail);
    const d = after - provinceProduction(ctx, q);
    if (Math.abs(d) > 1e-9) gain += rev(q, d);
  }
  return gain;
}

/** Pure: extra net revenue per month once one investment of `kind` is finished in `pid`. */
export function investmentGain(ctx: Ctx, id: StateId, kind: InvestmentKind, pid: string): number {
  return worksGain(ctx, id, kind, [pid]);
}

/** Obligations from investment contracts due this month (remittances to a country at war with us are withheld). */
export function contractPayments(ctx: Ctx, id: StateId): { guarantee: number; remit: number } {
  const out = { guarantee: 0, remit: 0 };
  for (const c of ctx.s.states[id]?.contracts ?? []) {
    if (c.startsIn > 0) continue;
    if (c.kind === 'remit' && c.investorState && ctx.atWarWith(id, c.investorState)) continue;
    out[c.kind] += c.perMonth;
  }
  return out;
}

function progressContracts(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  if (!st.contracts?.length) return;
  for (const c of st.contracts) {
    if (c.startsIn > 0) {
      c.startsIn--;
      // the works never came to be (the provinces were lost): the contract lapses
      if (c.startsIn === 0 && !c.provinces.some((p) => ctx.s.provinces[p]?.owner === id)) c.monthsLeft = 0;
    } else c.monthsLeft--;
  }
  const ended = st.contracts.filter((c) => c.monthsLeft <= 0);
  if (ended.length && ctx.isPlayer(id)) for (const c of ended) ctx.ticker(`Contrato encerrado: ${c.name} (${c.investor}).`, undefined, 1);
  st.contracts = st.contracts.filter((c) => c.monthsLeft > 0);
}

/** The date (pt-BR) of a turn, counted from now. */
export function turnDatePt(ctx: Ctx, turn: number): string {
  return formatDatePt(addMonths(ctx.date, turn - ctx.turn));
}

/** When the state last repudiated its debt (the default's stamp), or undefined. */
export function defaultSince(ctx: Ctx, id: StateId): number | undefined {
  const f = ctx.s.states[id]?.flags;
  if (!f) return undefined;
  if (typeof f.repudiated === 'number') return f.repudiated;
  return typeof f.defaulted_at === 'number' ? f.defaulted_at : undefined;
}

/** Turn the creditor commission on the customs ends (the halving applies up to it), or undefined. */
export function commissionUntil(ctx: Ctx, id: StateId): number | undefined {
  const c = ctx.s.states[id]?.flags.creditor_commission;
  return c === undefined ? undefined : Number(c) + ctx.bal.economy.restructuringCommissionMonths;
}

/** Pure: where the interest rate comes from (spec 0.5.0 eco-3): stability, the defaulter's mark, prestige,
 *  a renegotiated term and a national bank; `total` is the rate the month applies. */
export function interestParts(ctx: Ctx, id: StateId): { base: number; defaulted: number; prestige: number; renegotiated: number; bank: number; total: number } {
  const b = ctx.bal.economy;
  const st = ctx.s.states[id];
  const spread = (b.interestMax - b.interestMin) * (0.5 - st.stability / 200);
  const defaulted = st.defaulted ? spread * (b.defaultRateFactor - 1) : 0;
  const prestige = -Math.min(0.02, st.prestige / 5000);
  const cut = rateCut(ctx, id) + bankCut(ctx, id);
  // spec 0.17.0 leg-1: the banking and economic laws (points of interest)
  const laws = lawFxOf(ctx, id, 'interest') / 100 + programInterest(ctx, id) + grudgeFxOf(ctx, id, 'interest') / 100;
  const rate = b.interestMin + spread + defaulted + prestige + laws - cut;
  const total = Math.max(b.interestMin - cut, Math.min(b.interestMax, round4(rate)));
  return { base: b.interestMin + spread, defaulted, prestige, renegotiated: -rateCut(ctx, id), bank: -bankCut(ctx, id), total };
}

const PRIO_OF: Partial<Record<InvestmentKind, keyof BudgetPriorities>> = { railway: 'infrastructure', port: 'infrastructure', industry: 'industry' };

/** Full mode (spec 0.5.0 eco-12): the player's infrastructure / industry priority as cost and time of its works. */
export function prioFactors(ctx: Ctx, id: StateId, kind: InvestmentKind): { cost: number; time: number } {
  const k = PRIO_OF[kind];
  if (!k || !ctx.isPlayer(id) || ctx.s.settings.economyDetail !== 'full') return { cost: 1, time: 1 };
  const b = ctx.bal.economy;
  const lvl = ctx.s.states[id].budgetPriorities[k];
  return lvl === 2 ? { cost: b.prioCheapFactor, time: b.prioFastFactor } : lvl === 0 ? { cost: 1, time: b.prioSlowFactor } : { cost: 1, time: 1 };
}

/** Full mode: the monthly allotment of the infrastructure and industry priorities (negative: what Minimal saves). */
export function prioAllotment(ctx: Ctx, id: StateId): number {
  if (!ctx.isPlayer(id) || ctx.s.settings.economyDetail !== 'full') return 0;
  const b = ctx.bal.economy;
  const pr = ctx.s.states[id].budgetPriorities;
  let v = 0;
  for (const k of ['infrastructure', 'industry'] as const) v += pr[k] === 2 ? b.prioAllot : pr[k] === 0 ? -b.prioAllot / 2 : 0;
  return v;
}

/** Construction months of works of `kind` started now (balance, priorities in full mode). */
export function investmentMonths(ctx: Ctx, id: StateId, kind: InvestmentKind, pid?: string): number {
  // spec 0.10.0 gue-3: rebuilding up to the peak is faster
  const rebuild = pid ? rebuildFactor(ctx, pid, kind).time : 1;
  return Math.max(1, Math.round(ctx.bal.economy.investMonths[kind] * prioFactors(ctx, id, kind).time * rebuild));
}

/** `only`: compute one state (dry previews); the monthly tick computes them all. */
export function computeEconomy(ctx: Ctx, dryRun = false, only?: StateId): void {
  const b = ctx.bal.economy;
  const crisis = ctx.s.worldFlags.crisis_active !== undefined;
  // colonies by owner, in id order (one pass instead of one per state)
  const coloniesByOwner = new Map<string, (typeof ctx.s.exterior.colonies)[string][]>();
  for (const cid of sortedIds(ctx.s.exterior.colonies)) {
    const c = ctx.s.exterior.colonies[cid];
    if (!c.owner) continue;
    let arr = coloniesByOwner.get(c.owner);
    if (!arr) coloniesByOwner.set(c.owner, (arr = []));
    arr.push(c);
  }
  for (const id of only ? [only] : ctx.liveStates()) {
    const st = ctx.s.states[id];
    const provs = ctx.provincesOf(id);
    let prod = 0;
    let portProd = 0;
    if (ctx.bal.features.gdp) {
      // spec 0.10.0 pib-4: the month's taxable value added, summed once with the GDP, at the state's rate
      const g = stateGdp(ctx, id);
      const f = fiscalOf(ctx, id);
      prod = g.taxable * f;
      portProd = g.portTaxable * f;
    } else
      for (const pid of provs) {
        const v = provinceProduction(ctx, pid);
        prod += v;
        if (ctx.s.provinces[pid].port) portProd += v;
      }
    // spec 0.7.0 chn-1: what the state can collect, in taxes and at its customs houses
    const reach = collectReach(ctx, id);
    const eff = adminEfficiency(ctx, id) * reach;
    // spec 0.17.0 ran-2: the groups' strikes and boycotts (a strike stops the industry's share of the output)
    const gfx = grudgeFx(ctx, id);
    if (gfx.industry) {
      const share = Math.min(0.6, ctx.industryTotal(id) / Math.max(1, provs.length * 3));
      prod *= 1 + (gfx.industry / 100) * share;
    }
    const lawRevenue = (1 + lawFxOf(ctx, id, 'revenue') / 100) * (1 + (gfx.revenue ?? 0) / 100);
    const scale = b.moneyScale / 12;
    let tax = prod * b.taxRate[st.taxLevel] * eff * scale * (1 + techBonus(ctx, id, 'tax')) * lawRevenue * (1 - eliteShare(ctx, id));
    // a shipping company carries more trade through the ports (spec 0.5.0 eco-6)
    let tariffs = portProd * b.tariffRate[st.tariffLevel] * scale * 2 * reach * (1 + concessionBonus(ctx, id, 'tariff')) * (1 + (gfx.tariffRevenue ?? 0) / 100);
    // spec 0.10.0 pib-4/pib-11: with the markets, customs are levied on what is imported (at a rate per state set
    // the first month so that it gives the customs of 0.9.2)
    const imports = ctx.bal.features.markets ? st.economy?.trade?.imports : undefined;
    if (imports !== undefined && imports > 0) {
      const per = b.tariffRate[st.tariffLevel] * reach * (1 + concessionBonus(ctx, id, 'tariff'));
      if (!dryRun && st.economy && st.economy.tariffFiscal === undefined) st.economy.tariffFiscal = Math.round((tariffs / Math.max(1e-9, imports * per)) * 1e4) / 1e4;
      const k = st.economy?.tariffFiscal;
      if (k !== undefined) tariffs = imports * per * k;
    }
    if (st.flags.creditor_commission !== undefined) {
      if (ctx.turn > commissionUntil(ctx, id)!) delete st.flags.creditor_commission;
      else tariffs *= 0.5;
    }
    let colonies = 0;
    for (const c of coloniesByOwner.get(id) ?? []) colonies += c.value * b.colonyIncomePerValue * (1 - c.unrest / 200);
    if (colonies) colonies *= 1 + techBonus(ctx, id, 'colonyIncome');
    // spec 0.10.0 col-3..col-5: the regime and extraction of the colonial holdings move their share of the taxes
    if (st.colonialRule) colonies += colonialIncomeAdj(ctx, id, tax);
    let tribute = 0;
    for (const v of st.vassals) {
      const vs = ctx.s.states[v];
      if (vs && ctx.exists(v)) tribute += Math.max(0, vs.income) * tributeShare(ctx, v);
    }
    const inUnion = ctx.s.diplomacy.treaties.some((t) => t.type === 'customs_union' && t.members.includes(id));
    let mult = 1;
    if (inUnion) mult += b.customsUnionBonus;
    if (st.stability > 50) mult += 0.1;
    if (st.stability < -50) mult -= 0.15;
    if (crisis) mult -= b.crisisIncomePenalty * (0.5 + 0.5 * Math.min(1, ctx.industryTotal(id) / 20)) * (1 + lawFxOf(ctx, id, 'crisis') / 100);
    if (isBlockaded(ctx, id)) tariffs *= 0.2;
    // spec 0.6.2 cgr-2: the powers' embargo after a refused congress ruling
    if (Number(st.flags.embargo_until ?? -1) > ctx.turn) mult -= ctx.bal.rulings.embargoIncome;
    tax *= mult;
    tariffs *= mult;
    // spec 0.10.0 pib-14: the opium landed in China
    const opium = opiumRevenue(ctx, id);
    // spec 0.14.0 imi-8: the subsidies of the immigration treaties (the destination pays the country of origin)
    let treatyPaid = 0;
    let treatyGot = 0;
    for (const t of ctx.s.diplomacy.treaties)
      if (t.type === 'immigration' && t.immigration) {
        if (t.members[0] === id) treatyPaid += t.immigration.subsidy;
        else if (t.members[1] === id) treatyGot += t.immigration.subsidy;
      }
    // spec 0.15.0 pur-3: what the contract workers abroad send home
    const remit = st.remittances ?? 0;
    // spec 0.30.0 COM-4: the trade income (shares × volume × margin); interest on the loans the state made
    const trade = ctx.s.power ? tradeIncome(ctx, id) : 0;
    const loansIn = ctx.s.power ? loanInterest(ctx, id) : 0;
    const income = tax + tariffs + colonies + tribute + opium + treatyGot + remit + trade + loansIn;

    // expenses
    const wage = wageFactor(ctx, id);
    const armyCost = st.army.size * (b.armyCostPerK + b.armyCostPerQuality * st.army.quality) * wage * (st.army.mobilized ? 1 + 0.6 * programMobilization(ctx, id) : 1) * (0.7 + 0.15 * st.budgetPriorities.army) * (1 + lawFxOf(ctx, id, 'armyCost') / 100);
    const navyCost = st.navy.ships * b.navyCostPerShip * (0.5 + st.navy.quality / 100) * wage * (st.navy.steam ? 1.3 : 1);
    const accepted = new Set([st.primaryCulture, ...st.acceptedCultures]);
    const foreignCultures = new Set<string>();
    for (const pid of provs) {
      const c = ctx.s.provinces[pid].culture;
      if (!accepted.has(c)) foreignCultures.add(c);
    }
    const adminShare = Math.min(0.35, b.adminBase + b.adminPerSqrtProvince * Math.sqrt(provs.length) + b.adminPerUnacceptedCulture * 0.25 * foreignCultures.size);
    const admin = (tax + tariffs) * adminShare;
    const interest = (st.debt * st.interestRate) / 12;
    const social = (tax + tariffs) * (0.02 * (st.reforms.public_education ?? 0) + 0.015 * (st.reforms.labor_laws ?? 0) + lawFxOf(ctx, id, 'socialSpending') / 100);
    // spec 0.9.0 pop-6: poor relief, by the people (millions) and the wages of the country
    const relief = st.poorRelief ? poorReliefCost(ctx, id) : 0;
    const contracts = contractPayments(ctx, id);
    // a vassal's tribute is an expense like any other (spec 0.5.0 eco-8): the shown net is what the treasury gets
    const tributePaid = st.overlord && ctx.exists(st.overlord) ? Math.max(0, income) * tributeShare(ctx, id) : 0;
    // full mode: what the infrastructure and industry priorities cost or save (spec 0.5.0 eco-12)
    const allot = prioAllotment(ctx, id);
    // spec 0.12.0 dsl-3: troops stationed in dependencies are paid like the army, a little dearer abroad
    let garrisons = 0;
    for (const t of ctx.liveStates()) {
      const g = ctx.s.states[t].garrison;
      if (g?.by === id) garrisons += g.size * (b.armyCostPerK + b.armyCostPerQuality * st.army.quality) * wage * ctx.bal.orders.garrisonUpkeep;
    }
    // spec 0.13.0 imi-2: the passages and lots a state pays to settle immigrants in its focus provinces
    // spec 0.14.0 imi-7/imi-8: each focus region, and the subsidies of the immigration treaties it signed as destination
    // spec 0.15.0 pur-2: a Técnicos focus costs techCost times as much
    const focusWeight = focusRegions(ctx, id).reduce((t, r) => t + (regionPurpose(ctx, id, r) === 'tech' ? ctx.bal.population.purpose.techCost : 1), 0);
    const immigration = focusWeight * Math.max(0, income - treatyGot - remit) * ctx.bal.population.policy.focusCost + treatyPaid;
    // spec 0.30.0: the regional programs (PRV-10/11), the trade levers (COM-6), the loans owed (COM-7), the ambitions
    // over capacity (AMB-5)
    const progs = ctx.s.power ? reliefCosts(ctx, id) : { works: 0, relief: 0 };
    const levers = ctx.s.power ? leverCosts(ctx, id) : { subsidies: 0, bounties: 0 };
    const loansOut = ctx.s.power ? loanDebt(ctx, id) : 0;
    const ambOver = ctx.s.power ? ambitionCost(ctx, id).money : 0;
    const powerCost = progs.works + progs.relief + levers.subsidies + levers.bounties + loansOut + ambOver;
    const expenses = armyCost + navyCost + admin + interest + social + relief + contracts.guarantee + contracts.remit + tributePaid + allot + garrisons + immigration + powerCost;
    st.income = round2(income);
    st.expenses = round2(expenses);
    st.incomeBreakdown = { impostos: round2(tax), tarifas: round2(tariffs), colonias: round2(colonies), tributos: round2(tribute) };
    if (opium) st.incomeBreakdown.opio = round2(opium);
    if (treatyGot) st.incomeBreakdown.imigracao = round2(treatyGot);
    if (remit) st.incomeBreakdown.remessas_do_exterior = round2(remit);
    if (trade) st.incomeBreakdown.comercio = round2(trade);
    if (loansIn) st.incomeBreakdown.juros_recebidos = round2(loansIn);
    st.expenseBreakdown = { exercito: round2(armyCost), marinha: round2(navyCost), administracao: round2(admin), juros: round2(interest), social: round2(social) };
    if (relief) st.expenseBreakdown.socorro = round2(relief);
    if (garrisons) st.expenseBreakdown.guarnicoes = round2(garrisons);
    if (immigration) st.expenseBreakdown.imigracao = round2(immigration);
    if (contracts.guarantee) st.expenseBreakdown.garantias = round2(contracts.guarantee);
    if (contracts.remit) st.expenseBreakdown.remessas = round2(contracts.remit);
    if (tributePaid) st.expenseBreakdown.tributo = round2(tributePaid);
    if (allot) st.expenseBreakdown.obras = round2(allot);
    if (progs.works + progs.relief) st.expenseBreakdown.programas_regionais = round2(progs.works + progs.relief);
    if (levers.subsidies + levers.bounties) st.expenseBreakdown.alavancas = round2(levers.subsidies + levers.bounties);
    if (loansOut) st.expenseBreakdown.juros_emprestimos = round2(loansOut);
    if (ambOver) st.expenseBreakdown.ambicoes_extra = round2(ambOver);
    if (dryRun) continue;

    const net = income - expenses;
    // what investors project: a smoothed monthly net, so one bad month does not scare them off
    st.netTrend = round2(st.netTrend === undefined ? net : st.netTrend * 0.8 + net * 0.2);
    st.treasury += net;
    // spec 0.20.0 bal-2: the player's month, line by line
    if (ctx.isPlayer(id)) noteBudget(ctx, st.incomeBreakdown, st.expenseBreakdown);
    if (st.treasury < 0) {
      // insurgents live off levies and plunder: no credit market
      const roll = -st.treasury;
      if (st.tier !== 'insurgent') st.debt += roll;
      st.treasury = 0;
      if (ctx.isPlayer(id)) noteDebtRoll(ctx, 'deficit', roll, st.tier !== 'insurgent' ? roll : 0);
    } else if (st.debt > 0 && (!ctx.isPlayer(id) || ctx.s.settings.autoRepay) && st.treasury > Math.max(10, income * b.autoRepayAboveMonths)) {
      // the AI pays its debt down by itself; the player only with the setting on (spec 0.5.0 eco-1)
      const pay = Math.min(st.debt, st.treasury - income * b.autoRepayKeepMonths);
      st.debt -= pay;
      st.treasury -= pay;
      if (ctx.isPlayer(id)) noteDebtRoll(ctx, 'repay', -pay, -pay);
    }
    // the defaulter's mark fades (spec 0.5.0 eco-3)
    if (st.defaulted || st.flags.repudiated !== undefined) {
      const since = defaultSince(ctx, id);
      // a 0.4.2 save: the mark starts counting now
      if (since === undefined) st.flags.defaulted_at = ctx.turn;
      else if (ctx.turn - since >= b.defaultMemoryMonths) {
        delete st.defaulted;
        delete st.flags.repudiated;
        delete st.flags.defaulted_at;
        if (ctx.isPlayer(id)) ctx.ticker('Os banqueiros esqueceram o calote: os juros voltam ao normal.', { kind: 'state', id }, 2);
      }
    }
    // interest rate by stability, prestige and default history
    st.interestRate = interestParts(ctx, id).total;
    // debt limit → restructuring (docs/03 § 2.3)
    const lastRestr = st.flags.restructuring as number | undefined;
    // spec 0.10.0 pib-15: with the GDP, the line is the same limit the bankers lend up to (debtLimit)
    const line = ctx.bal.features.gdp ? debtLimit(ctx, id) : Math.max(5, income * 12 * b.debtLimitYears);
    if (st.debt > line && (lastRestr === undefined || ctx.turn - lastRestr > 60)) {
      if (income < 1.5 && !ctx.isPlayer(id)) {
        // micro-states: creditors quietly write off the excess
        st.debt = income * 12 * 2;
        st.flags.restructuring = ctx.turn;
      } else restructuring(ctx, id);
    }
    if (st.taxLevel === 'high') st.highTaxMonths++;
    else st.highTaxMonths = 0;
    progressInvestments(ctx, id);
    progressContracts(ctx, id);
    if (st.concessions?.length) st.concessions = st.concessions.filter((c) => c.until > ctx.turn);
    // spec 0.8.0 gab-4: with a cabinet, the player's works are the ministers' (at the council, above the reserve)
    if (!ctx.isPlayer(id) || (ctx.s.settings.economyDetail === 'simple' && (!ctx.s.states[id].cabinet || ctx.s.meta.autopilot))) autoInvest(ctx, id, net);
  }
  if (!dryRun && ctx.date.month === 1) {
    // spec 0.9.0: the demographic year (births, deaths, poverty, migration), then development and literacy
    populationYearly(ctx);
    developmentYearly(ctx);
  }
}

function restructuring(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const lastCount = st.flags.bankruptcy_counted as number | undefined;
  if (lastCount === undefined || ctx.turn - lastCount > 240) {
    ctx.s.stats.bankruptcies++;
    st.flags.bankruptcy_counted = ctx.turn;
  }
  st.flags.restructuring = ctx.turn;
  // the restructuring counts as a renegotiation for the bankers' interval (spec 0.5.0 eco-4)
  st.flags.renegotiated = ctx.turn;
  st.interestRate = ctx.bal.economy.interestMin;
  if (ctx.isPlayer(id)) {
    const fx = restructuringEffects(ctx, id);
    const limit = ctx.bal.features.gdp ? debtLimit(ctx, id) : Math.max(5, Math.max(0, st.income) * 12 * ctx.bal.economy.debtLimitYears);
    pushSystemEvent(ctx, id, {
      id: 'system.restructuring',
      kind: 'crisis',
      title: 'Os credores batem à porta',
      text: `A dívida de ${st.name} chegou a ${fmt0(st.debt)}, acima do que os banqueiros emprestam (${fmt0(limit)}): mais do que os banqueiros de Londres e Paris aceitam financiar. Uma comissão de credores propõe administrar as alfândegas; os radicais pedem o repúdio puro e simples.`,
      image: 'palace',
      choices: [
        { id: 'commission', label: 'Aceitar a comissão de credores', effects: [['state.prestige', -15], ['state.setFlag', 'creditor_commission', ctx.turn], ['state.stability', -5]], default: true },
        { id: 'repudiate', label: 'Repudiar a dívida', effects: [['state.infamy', 10], ['state.stability', -10], ['state.setFlag', 'repudiated', ctx.turn]] },
      ],
    });
    // the choices list what they really do, not only the generic effects (spec 0.5.0 eco-2)
    const pe = ctx.s.pendingEvents[ctx.s.pendingEvents.length - 1];
    if (pe?.event.id === 'system.restructuring') for (const c of pe.event.choices) c.tooltipEffects = fx[c.id as 'commission' | 'repudiate'];
  } else {
    const rng = ctx.rng(`restructuring/${id}`);
    if (rng.chance(0.75)) {
      st.flags.creditor_commission = ctx.turn;
      st.prestige = Math.max(0, st.prestige - 15);
      st.debt = Math.min(st.debt * 0.5, Math.max(0, st.income) * 24);
      ctx.chronicle('economy.crisis', [id], `${st.name} aceita uma comissão de credores estrangeiros sobre suas alfândegas.`, {}, 2);
    } else {
      st.debt = 0;
      st.defaulted = true;
      st.flags.defaulted_at = ctx.turn;
      st.infamy = Math.min(100, st.infamy + 10);
      for (const cr of ['GBR', 'FRA']) if (cr !== id && ctx.exists(cr)) ctx.addRelation(id, cr, -30);
      ctx.chronicle('economy.crisis', [id], `${st.name} repudia sua dívida externa; Londres e Paris protestam.`, {}, 2);
    }
  }
}

const fmt0 = (x: number) => String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
/** the bankers who protest a repudiation */
const CREDITORS = ['GBR', 'FRA'];

/** Pure: what each restructuring choice really does, in the event card (spec 0.5.0 eco-2); the same numbers
 *  `resolveRestructuring` applies. */
export function restructuringEffects(ctx: Ctx, id: StateId): { commission: string; repudiate: string } {
  const st = ctx.s.states[id];
  const b = ctx.bal.economy;
  const after = Math.min(st.debt * 0.5, Math.max(0, st.income) * 24);
  const creditors = CREDITORS.filter((cr) => cr !== id && ctx.exists(cr)).map((cr) => ctx.stateName(cr));
  const years = (m: number) => `${Math.round(m / 12)} anos`;
  return {
    commission: [`dívida ${fmt0(st.debt)} → ${fmt0(after)}`, `alfândegas rendem metade por ${years(b.restructuringCommissionMonths)}`, 'prestígio −15', 'estabilidade −5'].join(' · '),
    repudiate: [
      'dívida → 0',
      `juros ×${String(b.defaultRateFactor).replace('.', ',')} por ${years(b.defaultMemoryMonths)}`,
      `sem empréstimos por ${years(b.defaultNoCreditMonths)}`,
      'investidores ×0,5',
      ...(creditors.length ? [`relações com ${creditors.join(' e ')} −30`] : []),
      'infâmia +10',
      'estabilidade −10',
    ].join(' · '),
  };
}

/** Applied when the player picks the restructuring choice (effects run first). */
export function resolveRestructuring(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  if (st.flags.creditor_commission !== undefined && st.flags.creditor_commission === st.flags.restructuring) st.debt = Math.min(st.debt * 0.5, Math.max(0, st.income) * 24);
  if (st.flags.repudiated !== undefined) {
    st.debt = 0;
    st.defaulted = true;
    st.flags.defaulted_at = ctx.turn;
    for (const cr of CREDITORS) if (cr !== id && ctx.exists(cr)) ctx.addRelation(id, cr, -30);
  }
}

export function investmentAllowed(ctx: Ctx, id: StateId, kind: InvestmentKind, pid: string): string | null {
  const st = ctx.s.states[id];
  const p = ctx.s.provinces[pid];
  if (!p || p.owner !== id) return 'Província não é sua';
  if (st.investments.some((i) => i.province === pid && i.kind === kind)) return 'Já em andamento';
  switch (kind) {
    case 'railway':
      return p.infrastructure >= 5 ? 'Infraestrutura máxima' : null;
    case 'industry':
      if (p.infrastructure < 2) return 'Exige infraestrutura 2';
      if (p.literacy < 0.3) return 'Exige alfabetização de 30%';
      if (p.industry >= maxIndustryFor(st.tech.industry)) return 'Indústria no máximo da era';
      return null;
    case 'schools':
      if (p.literacy >= 0.95) return 'Alfabetização máxima';
      // parish and mosque schools stop at a literate minority: mass literacy needs a public school system
      if (p.literacy >= 0.35 && !(st.reforms.public_education ?? 0)) return 'Acima de 35% exige a reforma de educação pública';
      return null;
    case 'fortress': {
      if (p.fortLevel >= 3) return 'Fortaleza máxima';
      const border = ctx.adjacency(pid).some((n) => ctx.s.provinces[n]?.owner !== id);
      return border ? null : 'Só em províncias de fronteira';
    }
    case 'port':
      return p.port ? (p.development >= 20 ? 'Desenvolvimento máximo' : null) : 'Só em províncias costeiras';
    case 'university':
      if (!knownTechs(ctx, id).has('research_universities')) return 'Exige a tecnologia Universidades de pesquisa';
      if ((p.university ?? 0) >= 2) return 'Já há duas universidades';
      return p.literacy < 0.3 ? 'Exige alfabetização de 30%' : null;
    // spec 0.8.0 paz-1: the peacetime works
    case 'barracks':
      return (p.barracks ?? 0) >= ctx.bal.peaceWorks.barracksMax ? `Já há ${ctx.bal.peaceWorks.barracksMax} quartéis` : null;
    case 'arsenal': {
      if (ctx.provincesOf(id).some((q) => ctx.s.provinces[q].arsenal) || st.investments.some((i) => i.kind === 'arsenal')) return 'Só um arsenal por Estado';
      return p.industry < ctx.bal.peaceWorks.arsenalIndustry ? `Exige indústria ${ctx.bal.peaceWorks.arsenalIndustry}` : null;
    }
    case 'naval_base': {
      if (!p.port) return 'Só em províncias costeiras';
      if (p.navalBase) return 'Já há base naval';
      const n = ctx.provincesOf(id).filter((q) => ctx.s.provinces[q].navalBase).length + st.investments.filter((i) => i.kind === 'naval_base').length;
      return n >= ctx.bal.peaceWorks.navalBaseMax ? `No máximo ${ctx.bal.peaceWorks.navalBaseMax} bases navais` : null;
    }
    case 'police':
      return p.police ? 'Já há Guarda Civil' : null;
    // spec 0.10.1 rec-3: mines where there is ore (rubber from 1880), up to the maximum, counting works under way
    case 'mine': {
      if (!oreOf(ctx, pid).length) return 'Só em províncias com minério (carvão, ferro, salitre; borracha a partir de 1880)';
      const building = st.investments.filter((i) => i.kind === 'mine' && i.province === pid).length;
      return (p.mines ?? 0) + building >= ctx.bal.mines.max ? `Minas no nível máximo (${ctx.bal.mines.max})` : null;
    }
  }
}

/** spec 0.10.1 rec-3: the ores a province can mine now */
export function oreOf(ctx: Ctx, pid: string): ResourceTag[] {
  return resourceTags(ctx, pid).filter((t) => EXTRACTION_TAGS.includes(t) && (t !== 'rubber' || ctx.date.year >= 1880));
}

/** spec 0.8.0 paz-1: a state's peacetime works — barracks levels, arsenal, naval bases, policed provinces. */
export function peaceWorksOf(ctx: Ctx, id: StateId): { barracks: number; arsenal: boolean; navalBases: number; police: number } {
  let barracks = 0;
  let arsenal = false;
  let navalBases = 0;
  let police = 0;
  for (const pid of ctx.provincesOf(id)) {
    const p = ctx.s.provinces[pid];
    barracks += p.barracks ?? 0;
    if (p.arsenal) arsenal = true;
    if (p.navalBase) navalBases++;
    if (p.police) police++;
  }
  return { barracks, arsenal, navalBases: Math.min(navalBases, ctx.bal.peaceWorks.navalBaseMax), police };
}

/** spec 0.8.0 paz-2: why the yearly manoeuvres cannot be held now, or null */
export function maneuversBlocked(ctx: Ctx, id: StateId, scope: 'general' | 'capital'): string | null {
  const st = ctx.s.states[id];
  if (ctx.atWar(id)) return 'Em guerra, o exército não faz manobras.';
  if (st.flags.maneuvers_year === ctx.date.year) return 'O exército já fez manobras este ano.';
  const cost = scope === 'general' ? ctx.bal.peaceWorks.maneuversCost : ctx.bal.peaceWorks.maneuversCapitalCost;
  return st.treasury < cost ? `Faltam ${Math.ceil(cost - st.treasury)} no tesouro.` : null;
}

/** spec 0.8.0 paz-2: the army drills — paid now, a little quality that the drift toward the target slowly takes back */
export function holdManeuvers(ctx: Ctx, id: StateId, scope: 'general' | 'capital'): string | null {
  const why = maneuversBlocked(ctx, id, scope);
  if (why) return why;
  const b = ctx.bal.peaceWorks;
  const st = ctx.s.states[id];
  st.treasury -= scope === 'general' ? b.maneuversCost : b.maneuversCapitalCost;
  st.army.quality = Math.round(Math.min(100, st.army.quality + (scope === 'general' ? b.maneuversQuality : b.maneuversCapitalQuality)) * 10) / 10;
  st.flags.maneuvers_year = ctx.date.year;
  return null;
}

/** spec 0.8.0 paz-1: the manpower share the barracks add (+1% a level, capped) */
export function barracksManpower(ctx: Ctx, id: StateId): number {
  const b = ctx.bal.peaceWorks;
  return Math.min(b.barracksManpowerMax, peaceWorksOf(ctx, id).barracks * b.barracksManpowerPer);
}

export function investmentCost(ctx: Ctx, id: StateId, kind: InvestmentKind, pid: string): number {
  const p = ctx.s.provinces[pid];
  const base = ctx.bal.economy.investCost[kind] * prioFactors(ctx, id, kind).cost;
  const scale = Math.max(0.3, Math.sqrt(p.population / 600)) * wageFactor(ctx, id);
  const tech = techBonus(ctx, id, 'investCost') * (kind === 'railway' ? techBonus(ctx, id, 'railCost') : 1);
  const rebuild = rebuildFactor(ctx, pid, kind).cost;
  const laws = kind === 'industry' ? 1 - lawFxOf(ctx, id, 'industry') / 100 : 1;
  return Math.round(base * scale * tech * rebuild * laws * (kind === 'railway' ? 1 + p.infrastructure * 0.3 : kind === 'industry' ? 1 + p.industry * 0.25 : kind === 'university' ? 1 + (p.university ?? 0) * 0.5 : 1));
}

/** Why works cannot start now (spec 0.5.0 eco-6: what is missing in the treasury), or null. */
export function investmentBlocked(ctx: Ctx, id: StateId, kind: InvestmentKind, pid: string): string | null {
  const no = investmentAllowed(ctx, id, kind, pid);
  if (no) return no;
  const missing = investmentCost(ctx, id, kind, pid) - ctx.s.states[id].treasury;
  return missing > 0 ? `Faltam ${Math.ceil(missing)} no tesouro.` : null;
}

/** Start works; returns why not (pt-BR), or null. */
export function startInvestment(ctx: Ctx, id: StateId, kind: InvestmentKind, pid: string, auto = false): string | null {
  const st = ctx.s.states[id];
  const why = investmentBlocked(ctx, id, kind, pid);
  if (why) return why;
  const cost = investmentCost(ctx, id, kind, pid);
  st.treasury -= cost;
  const months = investmentMonths(ctx, id, kind, pid);
  const inv: Investment = { id: ctx.uid('inv'), kind, province: pid, monthsLeft: months, cost, months };
  if (auto) inv.auto = true;
  st.investments.push(inv);
  return null;
}

/** Pure: what cancelling works gives back (spec 0.5.0 eco-5): `cancelRefund` of the cost still to spend. */
export function cancelRefund(ctx: Ctx, inv: Investment): number {
  const total = Math.max(1, inv.months ?? ctx.bal.economy.investMonths[inv.kind]);
  return Math.round(ctx.bal.economy.cancelRefund * inv.cost * (Math.min(total, Math.max(0, inv.monthsLeft)) / total) * 10) / 10;
}

/** Why works cannot be cancelled, or null. */
export function cancelBlocked(ctx: Ctx, id: StateId, invId: string): string | null {
  const inv = ctx.s.states[id]?.investments.find((i) => i.id === invId);
  if (!inv) return 'Essa obra não está em andamento.';
  if (inv.offer) return 'Obra contratada com investidores: o contrato não deixa cancelar.';
  return null;
}

export function cancelInvestment(ctx: Ctx, id: StateId, invId: string): { ok: boolean; text: string } {
  const why = cancelBlocked(ctx, id, invId);
  if (why) return { ok: false, text: why };
  const st = ctx.s.states[id];
  const inv = st.investments.find((i) => i.id === invId)!;
  const back = cancelRefund(ctx, inv);
  st.treasury += back;
  st.investments = st.investments.filter((i) => i.id !== invId);
  return { ok: true, text: `Obra cancelada: ${investmentName(inv.kind)} em ${ctx.provinceName(inv.province)}. Voltam ${String(back).replace('.', ',')} ao tesouro.` };
}

/** Pure: literacy after one schools programme in a province (diminishing returns; big provinces need many). */
export function schoolsAfter(p: Pick<Province, 'literacy' | 'population'>): number {
  return Math.min(0.98, p.literacy + 0.06 * (1 - p.literacy) ** 2 * Math.min(1, 600 / Math.max(1, p.population)));
}

/** Pure: how many schools programmes take a province to `target` literacy (null: more than 20). */
export function schoolsToReach(p: Pick<Province, 'literacy' | 'population'>, target: number): number | null {
  let lit = p.literacy;
  for (let n = 0; n <= 20; n++) {
    if (lit >= target - 1e-9) return n;
    lit = schoolsAfter({ literacy: lit, population: p.population });
  }
  return null;
}

function progressInvestments(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  // works in a province that changed hands are lost with it (spec 0.5.0 eco-5)
  const lost = st.investments.filter((i) => ctx.s.provinces[i.province]?.owner !== id);
  if (lost.length) {
    if (ctx.isPlayer(id))
      for (const inv of lost) {
        const p = ctx.s.provinces[inv.province];
        ctx.ticker(`Obra perdida: ${investmentName(inv.kind)} de ${p?.name ?? inv.province} ficou com ${p ? ctx.stateName(p.owner) : 'outro Estado'} junto com a província.`, p ? { kind: 'province', id: p.id } : undefined, 2);
      }
    st.investments = st.investments.filter((i) => !lost.includes(i));
  }
  const done: Investment[] = [];
  for (const inv of st.investments) {
    inv.monthsLeft--;
    if (inv.monthsLeft <= 0) done.push(inv);
  }
  for (const inv of done) {
    const p = ctx.s.provinces[inv.province];
    // spec 0.20.0 bal-2: what the finished work adds to the treasury, claimed for its decision from now on
    if (p && p.owner === id && ctx.isPlayer(id) && inv.decision !== undefined) workYield(ctx, inv.decision, investmentGain(ctx, id, inv.kind, inv.province));
    if (p && p.owner === id) {
      switch (inv.kind) {
        case 'railway':
          p.infrastructure = Math.min(5, p.infrastructure + 1);
          ctx.railChanged(id);
          break;
        case 'industry':
          p.industry = Math.min(10, p.industry + 1);
          break;
        case 'schools':
          // diminishing returns: the first schools teach the towns, the last ones reach the remote villages
          // and a programme reaches a fixed number of pupils: a province of millions needs many of them
          p.literacy = schoolsAfter(p);
          break;
        case 'fortress':
          p.fortLevel = Math.min(3, p.fortLevel + 1) as 0 | 1 | 2 | 3;
          break;
        case 'port':
          p.development = Math.min(20, p.development + 1);
          break;
        case 'university':
          p.university = Math.min(2, (p.university ?? 0) + 1);
          break;
        case 'barracks':
          p.barracks = Math.min(ctx.bal.peaceWorks.barracksMax, (p.barracks ?? 0) + 1);
          break;
        case 'arsenal':
          p.arsenal = true;
          break;
        case 'naval_base':
          p.navalBase = true;
          break;
        case 'police':
          p.police = true;
          break;
        case 'mine':
          p.mines = Math.min(ctx.bal.mines.max, (p.mines ?? 0) + 1);
          break;
      }
      if (ctx.isPlayer(id)) ctx.ticker(`Concluído: ${investmentName(inv.kind)} em ${p.name}.`, { kind: 'province', id: p.id }, 1);
    }
  }
  st.investments = st.investments.filter((i) => !done.includes(i));
}

export function investmentName(k: InvestmentKind): string {
  return { railway: 'ferrovia', industry: 'fomento industrial', schools: 'escolas', fortress: 'fortaleza', port: 'porto e estaleiro', university: 'universidade', barracks: 'quartel', arsenal: 'arsenal', naval_base: 'base naval', police: 'Guarda Civil', mine: 'minas' }[k];
}

/** Simple mode / AI: spend part of surplus on investments by budget priorities (docs/03 § 2.2). */
function autoInvest(ctx: Ctx, id: StateId, net: number): void {
  const st = ctx.s.states[id];
  const extra = Math.floor(st.treasury / Math.max(1, st.income * 12));
  if (st.investments.filter((i) => !i.private).length >= Math.max(1, Math.ceil(ctx.provincesOf(id).length / 6)) + extra) return;
  const reserve = Math.max(5, st.income * 3);
  if (st.treasury < reserve || net < -st.income * 0.1) return;
  if (ctx.atWar(id) && st.treasury < reserve * 2) return;
  const pr = st.budgetPriorities;
  const pw = ctx.bal.peaceWorks;
  const options: { kind: InvestmentKind; w: number }[] = [
    { kind: 'railway', w: 1 + pr.infrastructure * 1.5 },
    { kind: 'industry', w: 1 + pr.industry * 1.5 },
    { kind: 'schools', w: 0.6 + pr.education * 1.2 },
    { kind: 'fortress', w: 0.15 + pr.army * 0.25 },
    { kind: 'port', w: 0.2 + pr.navy * 0.6 },
    { kind: 'university', w: 0.15 + pr.education * 0.4 },
    // spec 0.8.0 paz-1: the peacetime works, drawn with low weights from the same money
    { kind: 'barracks', w: pw.aiBarracks[0] + pw.aiBarracks[1] * pr.army },
    { kind: 'arsenal', w: pw.aiArsenal[0] + pw.aiArsenal[1] * pr.army },
    { kind: 'naval_base', w: pw.aiNavalBase[0] + pw.aiNavalBase[1] * pr.navy },
    { kind: 'police', w: avgUnrestOf(ctx, id) > pw.aiPoliceUnrest ? pw.aiPolice : 0 },
  ];
  const rng = ctx.rng(`invest/${id}`);
  const kind = rng.weighted(options, (o) => o.w)?.kind;
  if (!kind) return;
  // best province: highest population × development not already invested
  const cands = ctx
    .provincesOf(id)
    .filter((pid) => !investmentAllowed(ctx, id, kind, pid))
    .sort((a, b) => {
      const pa = ctx.s.provinces[a];
      const pb = ctx.s.provinces[b];
      return pb.population * pb.development - pa.population * pa.development || (a < b ? -1 : 1);
    });
  if (!cands.length) return;
  let pid = cands[Math.min(cands.length - 1, rng.int(Math.min(3, cands.length)))];
  // the Guarda Civil goes where the unrest is
  if (kind === 'police') pid = cands.slice().sort((a, b) => ctx.s.provinces[b].unrest - ctx.s.provinces[a].unrest || (a < b ? -1 : 1))[0];
  if (kind === 'railway') {
    // railways: grow the network — the capital first, then the busy provinces it can reach (best return per cost)
    const net = ctx.railNet(id);
    const near = cands.filter((c) => c === st.capital || net.has(c) || ctx.adjacency(c).some((n) => net.has(n)));
    const pool = (near.length ? near : cands).slice(0, 6);
    pid = pool.map((c) => [c, worksGain(ctx, id, 'railway', [c]) / Math.max(1, investmentCost(ctx, id, 'railway', c))] as const).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
  }
  const cost = investmentCost(ctx, id, kind, pid);
  const start = () => startInvestment(ctx, id, kind, pid, true);
  if (st.treasury - cost >= reserve * (1 - ctx.bal.economy.autoInvestShare) && !(ctx.isPlayer(id) ? decide(ctx, { area: 'eco', who: 'auto', by: 'Obras automáticas', title: `${investmentName(kind)} em ${ctx.provinceName(pid)}` }, start) : start()) && ctx.isPlayer(id))
    // simple mode: the government spends the player's treasury, and says so (spec 0.5.0 eco-12)
    ctx.ticker(`O governo iniciou: ${investmentName(kind)} em ${ctx.provinceName(pid)} (custo ${Math.round(cost)}).`, { kind: 'province', id: pid }, 1);
}

function avgUnrestOf(ctx: Ctx, id: StateId): number {
  const ps = ctx.provincesOf(id);
  return ps.reduce((t, pid) => t + ctx.s.provinces[pid].unrest, 0) / Math.max(1, ps.length);
}

const meansCache = new WeakMap<Ctx, Map<StateId, number>>();
/** what a state can spend on schools per inhabitant: income per million people over 3 (Prussia 1840 = 1), 0.2–1 */
function schoolMeans(ctx: Ctx, id: StateId): number {
  let m = meansCache.get(ctx);
  if (!m) meansCache.set(ctx, (m = new Map()));
  let v = m.get(id);
  if (v === undefined) {
    const pop = ctx.provincesOf(id).reduce((t, pid) => t + ctx.s.provinces[pid].population, 0) / 1000;
    v = Math.max(0.2, Math.min(1, (ctx.s.states[id]?.income ?? 0) / Math.max(0.1, pop) / 3));
    m.set(id, v);
  }
  return v;
}

/** spec 0.9.0 pop-6: the monthly cost of poor relief (shown before the click): a share of the revenue, more where the
 *  poor are more (a cost per head at the country's own wages; per head in money it broke the poor empires) */
export function poorReliefCost(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  const b = ctx.bal.population;
  let pop = 0;
  let pov = 0;
  for (const pid of ctx.provincesOf(id)) {
    const p = ctx.s.provinces[pid];
    pop += p.population;
    pov += (p.poverty ?? 0) * p.population;
  }
  const poor = pop ? pov / pop : 0;
  const revenue = (st.incomeBreakdown?.impostos ?? 0) + (st.incomeBreakdown?.tarifas ?? 0);
  return round2(Math.max(0, revenue) * b.reliefShare * Math.max(0.5, Math.min(1.5, poor / 40)));
}

function developmentYearly(ctx: Ctx): void {
  const rng = ctx.rng('development');
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    const st = ctx.s.states[p.owner];
    // slow development drift with industry/infrastructure
    if (p.industry + p.infrastructure > p.development / 2 && p.development < 20 && rng.chance(0.08)) p.development++;
    // literacy diffusion with public education, as far as the treasury pays teachers per inhabitant
    if (st) {
      // spec 0.30.0 ADM-5/ADM-13: the local government applies the school laws (efficiency); a deal with the notables
      // freezes them in the region
      const prog = ctx.s.power ? regionPrograms(ctx, p.owner, subregionOf(ctx, pid)) : undefined;
      const frozen = prog?.dealUntil !== undefined && prog.dealUntil > ctx.turn;
      const L = ctx.bal.power.localgov;
      const apply = ctx.s.power && Object.keys(ctx.s.power.localGov).length ? Math.max(L.effFloor, Math.min(L.effCeil, efficiency(ctx, pid) / L.effRef)) : 1;
      const edu = frozen ? 0 : (((st.reforms.public_education ?? 0) * 0.004 + st.budgetPriorities.education * 0.0015) * schoolMeans(ctx, p.owner) + lawFxOf(ctx, p.owner, 'literacy') / 100) * apply;
      p.literacy = Math.min(0.98, p.literacy + edu + 0.0015);
    }
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
