// Spec 0.10.0 pib-5..pib-7, pib-11, pib-14: goods, markets and prices. Each state's provinces make goods from their
// value added (grain and crops on the farms, coal, iron, saltpeter and rubber in the mines, textiles, manufactures and
// arms in industry); its people, its army and navy and its industry consume them. A customs union is one market. What
// is left over trades on the world market at a world price that moves with world supply and demand; freight falls with
// the century. A blockaded or closed country trades nothing and lives on what it makes: scarcity. Industry without its
// inputs slows down (`economy.inputs`, read by the GDP), an army without saltpeter fights weaker, a people without grain
// grows poorer. The world closes: everything exported is imported by someone.
import type { GroupType, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { provinceVa, resourceTags, stateGdp, wageIndex, type ResourceTag } from './gdp';
import { modernCountry } from './regions';
import { fiscalOf } from './economy';
import { openScriptedCrisis } from './crises';
import { openBill } from './bills';

export type Good = 'grain' | 'cotton' | 'colonial' | 'opium' | 'coal' | 'iron' | 'saltpeter' | 'rubber' | 'textiles' | 'manufactures' | 'arms';
export const GOODS: Good[] = ['grain', 'cotton', 'colonial', 'opium', 'coal', 'iron', 'saltpeter', 'rubber', 'textiles', 'manufactures', 'arms'];
export const GOOD_PT: Record<Good, string> = {
  grain: 'Grãos',
  cotton: 'Algodão',
  colonial: 'Coloniais',
  opium: 'Ópio',
  coal: 'Carvão',
  iron: 'Ferro',
  saltpeter: 'Salitre',
  rubber: 'Borracha',
  textiles: 'Têxteis',
  manufactures: 'Manufaturas',
  arms: 'Armamento',
};
const CROP: ResourceTag[] = ['cotton', 'colonial', 'opium'];
const EXT: ResourceTag[] = ['coal', 'iron', 'saltpeter', 'rubber'];
const TARIFF_LEVEL: Record<string, number> = { low: 0, medium: 1, high: 2, closed: 3 };
const INDUSTRIAL: ReadonlySet<Good> = new Set<Good>(['textiles', 'manufactures', 'arms']);
export const marketsOn = (ctx: Ctx) => !!ctx.bal.features.markets && !!ctx.bal.features.gdp;

type Book = Record<Good, number>;
const zero = (): Book => ({ grain: 0, cotton: 0, colonial: 0, opium: 0, coal: 0, iron: 0, saltpeter: 0, rubber: 0, textiles: 0, manufactures: 0, arms: 0 });

const tagSplit = new WeakMap<object, Map<string, { crops: Good[]; ext: Good[]; rubber: boolean }>>();
function splitOf(ctx: Ctx, pid: string): { crops: Good[]; ext: Good[]; rubber: boolean } {
  let m = tagSplit.get(ctx.content);
  if (!m) tagSplit.set(ctx.content, (m = new Map()));
  let v = m.get(pid);
  if (!v) {
    const tags = resourceTags(ctx, pid);
    v = { crops: tags.filter((t) => CROP.includes(t)) as Good[], ext: tags.filter((t) => EXT.includes(t) && t !== 'rubber') as Good[], rubber: tags.includes('rubber') };
    m.set(pid, v);
  }
  return v;
}

/** pib-5: the goods one province makes this month from its farms and mines (industry's goods are the state's split
 *  of its industry, `ind` here), in base-price units; spec 0.10.1 rec-4 reads it to say where each good comes from */
export function provinceGoods(ctx: Ctx, pid: string, into: Book = zero()): { goods: Book; ind: number } {
  const m = ctx.bal.markets;
  const late = ctx.date.year >= 1880;
  const { base, drag } = provinceVa(ctx, pid);
  const sp = splitOf(ctx, pid);
  // the month's value added (the GDP's unit): trade, GDP and prices share one scale
  const f = drag;
  const agri = base.va.agri * f;
  const cropPart = sp.crops.length ? m.cropShare : 0;
  into.grain += agri * (1 - cropPart);
  for (const c of sp.crops) into[c] += (agri * cropPart) / sp.crops.length;
  const n = sp.ext.length + (late && sp.rubber ? 1 : 0);
  if (n) {
    const e = (base.va.ext * f) / n;
    for (const g of sp.ext) into[g] += e;
    if (late && sp.rubber) into.rubber += e;
  }
  return { goods: into, ind: base.va.ind * f };
}

/** how a state's industry divides among arms, textiles and manufactures (shares of 1) */
export function industrySplit(ctx: Ctx, id: StateId): { arms: number; textiles: number; manufactures: number } {
  const m = ctx.bal.markets;
  const lift = Math.min(1, (ctx.s.states[id]?.research?.known?.length ?? 0) / m.manufacturesTechFull);
  const arms = m.armsShare;
  const tex = (1 - arms) * (m.textilesShare - (m.textilesShare - m.textilesLate) * lift);
  return { arms, textiles: tex, manufactures: 1 - arms - tex };
}

/** pib-5: what a state's provinces make this month, in base-price units */
export function stateSupply(ctx: Ctx, id: StateId): Book {
  const out = zero();
  let ind = 0;
  for (const pid of ctx.provincesOf(id)) ind += provinceGoods(ctx, pid, out).ind;
  const sh = industrySplit(ctx, id);
  out.arms = ind * sh.arms;
  out.textiles = ind * sh.textiles;
  out.manufactures = ind - out.arms - out.textiles;
  return out;
}

/** pib-6: what a state wants this month (people, the state, industry), before the world's normalization */
export function stateDemand(ctx: Ctx, id: StateId, supply: Book, worldPerHead: number): Book {
  const m = ctx.bal.markets;
  const st = ctx.s.states[id];
  const out = zero();
  if (!st) return out;
  const g = stateGdp(ctx, id);
  const pop = ctx.population(id);
  const inc = Math.max(0.3, Math.min(3, g.perHead / Math.max(1e-9, worldPerHead)));
  out.grain = pop * m.perHead.grain;
  out.textiles = pop * m.perHead.textiles * Math.sqrt(inc);
  out.colonial = pop * m.perHead.colonial * inc;
  out.manufactures = pop * m.perHead.manufactures * Math.pow(inc, 1.3);
  // pib-14: opium is wanted in China, banned or not
  if (opiumLand(ctx, st.capital)) out.opium = pop * m.perHead.opium;
  out.arms = st.army.size * m.armsPerK + st.navy.ships * m.armsPerShip;
  out.coal = (st.navy.steam ? st.navy.ships * m.coalPerSteamShip : 0) + ctx.railNet(id).size * m.coalPerRail;
  out.iron = st.navy.ships * m.ironPerShip;
  // industry's inputs
  out.cotton += supply.textiles * m.input.cotton;
  out.coal += (supply.textiles + supply.manufactures + supply.arms) * m.input.coal;
  out.iron += (supply.manufactures + supply.arms) * m.input.iron;
  out.saltpeter += supply.arms * m.input.saltpeter;
  if (ctx.date.year >= 1880) out.rubber += supply.manufactures * m.input.rubber;
  return out;
}

/** pib-7: freight, falling with the century and with Suez (1869) */
export function freight(ctx: Ctx): number {
  const m = ctx.bal.markets;
  const y = ctx.date.year;
  const f = m.freight1840 - (m.freight1840 - m.freight1910) * Math.max(0, Math.min(1, (y - 1840) / 70));
  return Math.max(0.02, f - (y >= 1869 ? m.suez : 0));
}

/** a closed market: blockaded, or a country closed to foreigners */
export function closedMarket(ctx: Ctx, id: StateId): boolean {
  const st = ctx.s.states[id];
  return !!st && (st.flags.blockaded !== undefined || st.flags.isolated !== undefined);
}

export interface TradeRow {
  supply: Book;
  demand: Book;
  exports: Book;
  imports: Book;
  exportsValue: number;
  importsValue: number;
  /** availability of each good against what is wanted, 0..1 */
  ratio: Book;
}

/** pib-7: one month of the world market (pure: returns the books and the new prices) */
export function computeMarkets(ctx: Ctx): { rows: Map<StateId, TradeRow>; prices: Book; supply: Book; demand: Book; norm: Book } {
  const m = ctx.bal.markets;
  const states = ctx.liveStates().filter((id) => ctx.provincesOf(id).length > 0 && ctx.s.states[id].tier !== 'insurgent');
  let pop = 0;
  let gdp = 0;
  for (const id of states) {
    pop += ctx.population(id);
    gdp += stateGdp(ctx, id).total;
  }
  const worldPerHead = gdp / Math.max(1, pop);
  const sup = new Map<StateId, Book>();
  const raw = new Map<StateId, Book>();
  const wS = zero();
  const wD = zero();
  for (const id of states) {
    const s = stateSupply(ctx, id);
    const d = stateDemand(ctx, id, s, worldPerHead);
    sup.set(id, s);
    raw.set(id, d);
    for (const g of GOODS) {
      wS[g] += s[g];
      wD[g] += d[g];
    }
  }
  // the world's demand is scaled once (1840) so that supply and demand meet at the base prices
  const norm = (ctx.s.markets?.norm as Book | undefined) ?? (Object.fromEntries(GOODS.map((g) => [g, wD[g] > 0 ? wS[g] / wD[g] : 1])) as Book);
  const dem = new Map<StateId, Book>();
  const totD = zero();
  for (const id of states) {
    const d = raw.get(id)!;
    const n = zero();
    for (const g of GOODS) {
      n[g] = d[g] * norm[g];
      totD[g] += n[g];
    }
    dem.set(id, n);
  }
  // a customs union is one market: its members pool what they make and want before the world
  const unionOf = new Map<StateId, string>();
  for (const t of ctx.s.diplomacy.treaties) if (t.type === 'customs_union') for (const x of t.members) unionOf.set(x, t.id);
  const markets = new Map<string, StateId[]>();
  for (const id of states) {
    const k = unionOf.get(id) ?? id;
    markets.set(k, [...(markets.get(k) ?? []), id]);
  }
  const prices = { ...((ctx.s.markets?.prices as Book | undefined) ?? (Object.fromEntries(GOODS.map((g) => [g, 1])) as Book)) };
  for (const g of GOODS) prices[g] ??= 1;
  // pib-7: the world price is made by what the open markets trade: their deficits against their surpluses, at last
  // month's prices (a blockaded country's cotton is not on sale; opium crosses a closed country)
  const sur0 = zero();
  const def0 = zero();
  const sPow0 = zero();
  const dPow0 = zero();
  for (const g of GOODS) {
    sPow0[g] = Math.pow(prices[g], m.supplyElasticity);
    dPow0[g] = Math.pow(prices[g], -m.demandElasticity);
  }
  for (const ids of markets.values()) {
    const open = ids.every((x) => !closedMarket(ctx, x));
    const smuggled = !open && ids.every((x) => ctx.s.states[x].flags.blockaded === undefined);
    const protect = Math.pow(1 + m.tariffProtection * (TARIFF_LEVEL[ctx.s.states[ids[0]].tariffLevel] ?? 1), -m.demandElasticity);
    for (const g of GOODS) {
      if (!open && !(smuggled && g === 'opium')) continue;
      let net = 0;
      for (const x of ids) net += sup.get(x)![g] * sPow0[g] - dem.get(x)![g] * dPow0[g];
      if (net > 0) sur0[g] += net;
      else def0[g] += -net * (INDUSTRIAL.has(g) ? protect : 1);
    }
  }
  for (const g of GOODS) {
    const p0 = prices[g];
    const atP = sur0[g] > 0 ? Math.max(0.25, Math.min(4, def0[g] / sur0[g])) : def0[g] > 0 ? 4 : 1;
    prices[g] = Math.max(m.priceMin, Math.min(m.priceMax, p0 * Math.pow(atP, m.priceExp)));
  }
  // the quantities at this month's prices
  const sP = zero();
  const dP = zero();
  for (const g of GOODS) {
    sP[g] = Math.pow(prices[g], m.supplyElasticity);
    dP[g] = Math.pow(prices[g], -m.demandElasticity);
  }
  for (const id of states) {
    const sb = sup.get(id)!;
    const db = dem.get(id)!;
    for (const g of GOODS) {
      sb[g] *= sP[g];
      db[g] *= dP[g];
    }
  }
  // the open markets' surpluses and deficits meet on the world market
  const sur = new Map<string, Book>();
  const def = new Map<string, Book>();
  const totSur = zero();
  const totDef = zero();
  for (const [k, ids] of markets) {
    const open = ids.every((x) => !closedMarket(ctx, x));
    // pib-14: opium crosses a country closed to foreigners (smuggling), not a blockade
    const smuggled = !open && ids.every((x) => ctx.s.states[x].flags.blockaded === undefined);
    const a = zero();
    const b = zero();
    // pib-11: the tariff makes industrial imports dearer: the market buys less of them abroad (the union's tariff is
    // its first member's)
    const protect = Math.pow(1 + m.tariffProtection * (TARIFF_LEVEL[ctx.s.states[ids[0]].tariffLevel] ?? 1), -m.demandElasticity);
    for (const g of GOODS) {
      const net = ids.reduce((t, x) => t + sup.get(x)![g] - dem.get(x)![g], 0);
      if (!open && !(smuggled && g === 'opium')) continue;
      if (net > 0) a[g] = net;
      else b[g] = -net * (INDUSTRIAL.has(g) ? protect : 1);
      totSur[g] += a[g];
      totDef[g] += b[g];
    }
    sur.set(k, a);
    def.set(k, b);
  }
  const fr = freight(ctx);
  const rows = new Map<StateId, TradeRow>();
  for (const [k, ids] of markets) {
    const a = sur.get(k)!;
    const b = def.get(k)!;
    // the market's trade and what it has of each good against what it wants
    const mS = zero();
    const mD = zero();
    for (const x of ids) for (const g of GOODS) {
      mS[g] += sup.get(x)![g];
      mD[g] += dem.get(x)![g];
    }
    const mEx = zero();
    const mIm = zero();
    const ratio = zero();
    for (const g of GOODS) {
      mEx[g] = a[g] * (totSur[g] > 0 ? Math.min(1, totDef[g] / totSur[g]) : 0);
      mIm[g] = b[g] * (totDef[g] > 0 ? Math.min(1, totSur[g] / totDef[g]) : 0);
      ratio[g] = mD[g] > 0 ? Math.max(0, Math.min(1, (mS[g] - mEx[g] + mIm[g]) / mD[g])) : 1;
    }
    // each member carries its share: of the exports by what it makes, of the imports by what it wants
    for (const id of ids) {
      const s = sup.get(id)!;
      const d = dem.get(id)!;
      const ex = zero();
      const im = zero();
      let exV = 0;
      let imV = 0;
      for (const g of GOODS) {
        ex[g] = mS[g] > 0 ? (mEx[g] * s[g]) / mS[g] : 0;
        im[g] = mD[g] > 0 ? (mIm[g] * d[g]) / mD[g] : 0;
        exV += ex[g] * prices[g];
        imV += im[g] * prices[g] * (1 + fr);
      }
      rows.set(id, { supply: s, demand: d, exports: ex, imports: im, exportsValue: exV, importsValue: imV, ratio: { ...ratio } });
    }
  }
  return { rows, prices, supply: wS, demand: totD, norm };
}

/** monthly: the world market, the inputs each industry found, the scarcities, the year's prices */
export function marketsMonthly(ctx: Ctx): void {
  if (!marketsOn(ctx)) return;
  const m = ctx.bal.markets;
  const r = computeMarkets(ctx);
  const mk: NonNullable<typeof ctx.s.markets> = (ctx.s.markets ??= { prices: {} });
  mk.prices = Object.fromEntries(GOODS.map((g) => [g, Math.round(r.prices[g] * 1000) / 1000]));
  if (!mk.norm) mk.norm = Object.fromEntries(GOODS.map((g) => [g, Math.round(r.norm[g] * 1e6) / 1e6]));
  for (const [id, row] of r.rows) {
    const st = ctx.s.states[id];
    const e = (st.economy ??= {});
    // the inputs industry found: coal for all of it, cotton for textiles, iron for the rest
    const need = row.demand;
    const w = (g: Good) => need[g];
    const tot = w('coal') + w('cotton') + w('iron');
    const inputs = tot > 0 ? (row.ratio.coal * w('coal') + row.ratio.cotton * w('cotton') + row.ratio.iron * w('iron')) / tot : 1;
    e.inputs = Math.round(Math.max(m.inputsFloor, Math.min(1, 0.4 + 0.6 * inputs)) * 1000) / 1000;
    const scarce = GOODS.filter((g) => row.ratio[g] < m.scarceBelow && need[g] > 0);
    e.trade = { exports: Math.round(row.exportsValue * 100) / 100, imports: Math.round(row.importsValue * 100) / 100, scarce: scarce.length ? scarce : undefined };
    // spec 0.30.0 PRV-5: what the baskets of the classes find
    e.avail = Object.fromEntries(GOODS.map((g) => [g, Math.round(Math.min(1, row.ratio[g]) * 1000) / 1000]));
    // pib-14: the opium sold and bought, at the world price
    const op = row.exports.opium * r.prices.opium;
    const opIn = row.imports.opium * r.prices.opium;
    if (op > 0.005) e.trade.opium = Math.round(op * 100) / 100;
    if (opIn > 0.005) e.trade.opiumIn = Math.round(opIn * 100) / 100;
    // a people without grain grows poorer (closed markets, mostly)
    if (row.ratio.grain < m.scarceBelow) for (const pid of ctx.provincesOf(id)) ctx.s.provinces[pid].poverty = Math.min(100, (ctx.s.provinces[pid].poverty ?? 0) + m.grainPoverty);
  }
  opiumMonthly(ctx);
  if (ctx.date.month === 1) {
    const h = (mk.history ??= []);
    h.push({ year: ctx.date.year, prices: { ...mk.prices } });
    if (h.length > 80) h.splice(0, h.length - 80);
  }
}

/** pib-7: an army without saltpeter fights a fifth weaker */
export function saltpeterShort(ctx: Ctx, id: StateId): boolean {
  return marketsOn(ctx) && !!ctx.s.states[id]?.economy?.trade?.scarce?.includes('saltpeter');
}

/** pib-11: the Corn Laws, a tariff of their own on grain */
export const cornLaws = (ctx: Ctx, id: StateId): boolean => marketsOn(ctx) && ctx.s.states[id]?.flags.corn_laws !== undefined;

/** pib-11: the price of grain at home (world price, dearer behind the Corn Laws) */
export function grainPrice(ctx: Ctx, id: StateId): number {
  const p = (ctx.s.markets?.prices?.grain as number | undefined) ?? 1;
  return p * (cornLaws(ctx, id) ? 1 + ctx.bal.markets.cornPremium : 1);
}


const moodMemo = new WeakMap<Ctx, Map<string, Record<string, number>>>();
/** pib-10: what the economy does to a group's approval (prices, wages, trade, the tariff), with its parts; once per
 *  Ctx, state and group type */
export function economicMood(ctx: Ctx, id: StateId, type: GroupType): Record<string, number> {
  let m = moodMemo.get(ctx);
  if (!m) moodMemo.set(ctx, (m = new Map()));
  const key = `${id}|${type}`;
  const hit = m.get(key);
  if (hit) return hit;
  const v = moodOf(ctx, id, type);
  m.set(key, v);
  return v;
}

/** what every group of a state reads: the grain price, the tariff, trade against the GDP, wages, inputs */
const baseMemo = new WeakMap<Ctx, Map<StateId, { grain: number; tariff: number; tradeShare: number; wage: number; inputs: number; corn: boolean }>>();
function moodBase(ctx: Ctx, id: StateId) {
  let m = baseMemo.get(ctx);
  if (!m) baseMemo.set(ctx, (m = new Map()));
  let b = m.get(id);
  if (!b) {
    const st = ctx.s.states[id];
    const trade = st.economy?.trade;
    const gdp = Math.max(1e-6, st.economy?.perHead !== undefined ? st.economy.perHead * ctx.population(id) : stateGdp(ctx, id).total);
    b = { grain: grainPrice(ctx, id) - 1, tariff: TARIFF_LEVEL[st.tariffLevel] ?? 1, tradeShare: trade ? (trade.exports + trade.imports) / gdp : 0, wage: wageIndex(ctx, id), inputs: st.economy?.inputs ?? 1, corn: cornLaws(ctx, id) };
    m.set(id, b);
  }
  return b;
}

function put(out: Record<string, number>, k: string, v: number): void {
  if (Math.abs(v) >= 0.5) out[k] = Math.round(v * 10) / 10;
}

function moodOf(ctx: Ctx, id: StateId, type: GroupType): Record<string, number> {
  const out: Record<string, number> = {};
  if (!marketsOn(ctx) || !ctx.s.states[id]) return out;
  const b = moodBase(ctx, id);
  switch (type) {
    case 'landed':
      put(out, 'preço dos grãos', b.grain * 20);
      if (b.corn) put(out, 'Leis do Trigo', 8);
      break;
    case 'capital':
      put(out, 'comércio', Math.min(8, b.tradeShare * 40));
      put(out, 'tarifa', (1 - b.tariff) * 4);
      break;
    case 'industry':
      put(out, 'insumos', (b.inputs - 0.85) * 30);
      put(out, 'tarifa', (b.tariff - 1) * 4);
      break;
    case 'workers':
      put(out, 'salário', Math.max(-8, Math.min(8, (b.wage - 1) * 8)));
      put(out, 'preço do pão', -b.grain * 20);
      if (b.corn) put(out, 'Leis do Trigo', -6);
      break;
    case 'peasantry':
      put(out, 'preço dos grãos', Math.max(-6, Math.min(6, b.grain * 15)));
      break;
  }
  return out;
}

/** pib-14: the lands where opium is wanted (content: balance.markets.opiumCountries, the modern countries of the map) */
function opiumLand(ctx: Ctx, pid: string): boolean {
  return ctx.bal.markets.opiumCountries.includes(modernCountry(ctx, pid) ?? '');
}

/** pib-14: does `id` (or its overlord) hold a port in China, where the opium is landed? */
export function chinaPort(ctx: Ctx, id: StateId): boolean {
  const ids = [id, ctx.s.states[id]?.overlord].filter((x): x is StateId => !!x);
  for (const x of ids) for (const pid of ctx.provincesOf(x)) if (ctx.s.provinces[pid].port && opiumLand(ctx, pid)) return true;
  return false;
}

/** pib-14: the revenue opium brings its exporter, when it can land it in China (income line "ópio") */
export function opiumRevenue(ctx: Ctx, id: StateId): number {
  const v = ctx.s.states[id]?.economy?.trade?.opium ?? 0;
  if (!marketsOn(ctx) || v <= 0 || !chinaPort(ctx, id)) return 0;
  return Math.round(v * ctx.bal.markets.opiumRevenue * fiscalOf(ctx, id) * 100) / 100;
}

/** pib-14: the opium China buys, per head against its people (the poverty part and the ports' unrest read it) */
export function opiumLoad(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  const v = st?.economy?.trade?.opiumIn ?? 0;
  if (!marketsOn(ctx) || v <= 0 || !st || !opiumLand(ctx, st.capital)) return 0;
  const per = st.economy?.perHead !== undefined ? st.economy.perHead * ctx.population(id) : stateGdp(ctx, id).total;
  return per > 0 ? Math.min(1, v / per / ctx.bal.markets.opiumShareFull) : 0;
}

/** pib-14: monthly — restless ports in China; under the ban, a yearly chance the main exporter forces the question */
function opiumMonthly(ctx: Ctx): void {
  const b = ctx.bal.markets;
  for (const id of ctx.liveStates()) {
    const load = opiumLoad(ctx, id);
    if (!load) continue;
    for (const pid of ctx.provincesOf(id)) {
      const p = ctx.s.provinces[pid];
      if (p.port) p.unrest = Math.min(100, p.unrest + b.opiumUnrest * load);
    }
    const st = ctx.s.states[id];
    if (ctx.date.month !== 1 || st.flags.opium_ban === undefined) continue;
    let top: StateId | undefined;
    let best = 0;
    for (const x of ctx.liveStates()) {
      const v = ctx.s.states[x].economy?.trade?.opium ?? 0;
      if (v > best) (best = v), (top = x);
    }
    // the company's opium is its overlord's quarrel
    const by = top && ctx.s.states[top].overlord && ctx.exists(ctx.s.states[top].overlord!) ? ctx.s.states[top].overlord! : top;
    if (!by || by === id || ctx.s.diplomacy.plays?.some((p) => p.status === 'open' && ((p.by === by && p.target === id) || (p.by === id && p.target === by)))) continue;
    // spec 0.10.0 col-1: once the treaty ports are open to it, the exporter has nothing left to fight for
    if (ctx.s.diplomacy.treaties.some((t) => t.type === 'unequal' && t.members[0] === by && t.members[1] === id)) continue;
    if (ctx.rng(`opium:${ctx.date.year}:${id}`).chance(b.opiumCrisisChance)) {
      const play = openScriptedCrisis(ctx, 'opium', by, id);
      if (play) ctx.chronicle('news', [by, id], `${ctx.stateName(id)} queima o ópio contrabandeado; ${ctx.stateName(by)} exige reparação.`, {}, 2);
    }
  }
}

/** pib-11: enact or repeal the Corn Laws. With organized politics it is a bill (spec 0.11.0 pau-6): the landowners
 * fight for it, the workers and the industry against it. */
export function setCornLaws(ctx: Ctx, id: StateId, on: boolean): string | null {
  const st = ctx.s.states[id];
  if (!marketsOn(ctx) || !st) return 'Os mercados não existem nesta partida.';
  if (cornLaws(ctx, id) === on) return on ? 'As Leis do Trigo já vigoram.' : 'Não há Leis do Trigo a revogar.';
  if (st.politics) {
    const k = on ? 1 : -1;
    const r = openBill(ctx, id, {
      origin: ctx.isPlayer(id) ? 'player' : 'ai',
      government: true,
      draft: {
        title: on ? 'Leis do Trigo' : 'Revogação das Leis do Trigo',
        summary: on ? 'Tarifa sobre o trigo importado: renda para os proprietários, pão mais caro.' : 'Fim da tarifa sobre o trigo: pão mais barato, proprietários furiosos.',
        size: 'small',
        effects: on ? [['state.setFlag', 'corn_laws', ctx.turn]] : [['state.clearFlag', 'corn_laws']],
        stances: [
          { group: 'landed', stance: 2 * k, why: on ? 'a renda da terra sobe' : 'perde a proteção do trigo' },
          { group: 'workers', stance: -2 * k, why: on ? 'o pão encarece' : 'o pão barateia' },
          { group: 'industry', stance: -1 * k, why: on ? 'salários mais altos para pagar o pão' : 'salários mais baixos' },
          { group: 'capital', stance: -1 * k, why: on ? 'menos comércio' : 'mais comércio' },
        ],
      },
    });
    return r.ok ? null : r.text;
  }
  if (on) st.flags.corn_laws = ctx.turn;
  else delete st.flags.corn_laws;
  ctx.chronicle('news', [id], on ? `${st.name} protege o trigo nacional com Leis do Trigo.` : `${st.name} revoga as Leis do Trigo: pão mais barato, lordes furiosos.`, {}, 2);
  return null;
}
