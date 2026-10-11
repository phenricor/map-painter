// Spec 0.10.0 pib-5..pib-7, pib-11, pib-14: goods, markets and prices. Each state's provinces make goods from their
// value added (grain and crops on the farms, coal, iron, saltpeter and rubber in the mines, textiles, manufactures and
// arms in industry); its people, its army and navy and its industry consume them. A customs union is one market. What
// is left over trades on the world market at a world price that moves with world supply and demand; freight falls with
// the century. A blockaded or closed country trades nothing and lives on what it makes: scarcity. Industry without its
// inputs slows down (`economy.inputs`, read by the GDP), an army without saltpeter fights weaker, a people without grain
// grows poorer. The world closes: everything exported is imported by someone.
import type { StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { provinceVa, resourceTags, stateGdp, type ResourceTag } from './gdp';
import { regionOf } from './regions';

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

/** pib-5: what a state's provinces make this month, in base-price units */
export function stateSupply(ctx: Ctx, id: StateId): Book {
  const m = ctx.bal.markets;
  const out = zero();
  const lift = Math.min(1, (ctx.s.states[id]?.research?.known?.length ?? 0) / m.manufacturesTechFull);
  const late = ctx.date.year >= 1880;
  let ind = 0;
  for (const pid of ctx.provincesOf(id)) {
    const { base, drag } = provinceVa(ctx, pid);
    const sp = splitOf(ctx, pid);
    const f = drag / 12;
    const agri = base.va.agri * f;
    const cropPart = sp.crops.length ? m.cropShare : 0;
    out.grain += agri * (1 - cropPart);
    for (const c of sp.crops) out[c] += (agri * cropPart) / sp.crops.length;
    const n = sp.ext.length + (late && sp.rubber ? 1 : 0);
    if (n) {
      const e = (base.va.ext * f) / n;
      for (const g of sp.ext) out[g] += e;
      if (late && sp.rubber) out.rubber += e;
    }
    ind += base.va.ind * f;
  }
  const arms = ind * m.armsShare;
  const tex = (ind - arms) * (m.textilesShare - (m.textilesShare - m.textilesLate) * lift);
  out.arms = arms;
  out.textiles = tex;
  out.manufactures = ind - arms - tex;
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
  if (regionOf(ctx, st.capital) === 'china') out.opium = pop * m.perHead.opium;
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
  // demand falls and supply rises with the price (elasticities): the price moves toward where they meet
  for (const g of GOODS) {
    const p0 = prices[g];
    const atP = wS[g] > 0 && totD[g] > 0 ? (totD[g] * Math.pow(p0, -m.demandElasticity)) / (wS[g] * Math.pow(p0, m.supplyElasticity)) : 1;
    prices[g] = Math.max(m.priceMin, Math.min(m.priceMax, p0 * Math.pow(atP, m.priceExp)));
  }
  // the quantities at this month's prices
  const dP = (g: Good) => Math.pow(prices[g], -m.demandElasticity);
  const sP = (g: Good) => Math.pow(prices[g], m.supplyElasticity);
  for (const id of states) {
    const sb = sup.get(id)!;
    const db = dem.get(id)!;
    for (const g of GOODS) {
      sb[g] *= sP(g);
      db[g] *= dP(g);
    }
  }
  // the open markets' surpluses and deficits meet on the world market
  const sur = new Map<string, Book>();
  const def = new Map<string, Book>();
  const totSur = zero();
  const totDef = zero();
  for (const [k, ids] of markets) {
    const open = ids.every((x) => !closedMarket(ctx, x));
    const a = zero();
    const b = zero();
    for (const g of GOODS) {
      const net = ids.reduce((t, x) => t + sup.get(x)![g] - dem.get(x)![g], 0);
      if (!open) continue;
      if (net > 0) a[g] = net;
      else b[g] = -net;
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
    // a people without grain grows poorer (closed markets, mostly)
    if (row.ratio.grain < m.scarceBelow) for (const pid of ctx.provincesOf(id)) ctx.s.provinces[pid].poverty = Math.min(100, (ctx.s.provinces[pid].poverty ?? 0) + m.grainPoverty);
  }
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
