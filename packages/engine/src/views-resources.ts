// Spec 0.10.1 rec-2..rec-4 and pib-16: where the goods come from and what to do about them. The province's goods
// and mines, one good's producers and exporters with what to do when it is short, and the GDP compared over time.
// Reads only.
import { sortedIds, type GameState, type StateId } from '@mp/shared';
import { Ctx } from './ctx';
import { gdpMoney } from './systems/gdp';
import { computeMarkets, GOOD_PT, GOODS, industrySplit, marketsOn, provinceGoods, type Good } from './systems/markets';
import { investmentBlocked, investmentAllowed, investmentCost, investmentGain, investmentMonths, oreOf } from './systems/economy';
import { mineFactor } from './systems/concessions';
import { rivalsOf } from './systems/rivals';
import { ranksOf } from './systems/rankings';

const r1 = (x: number) => Math.round(x * 10) / 10;
const icon = (g: string) => `good_${g}`;
const ORE: Good[] = ['coal', 'iron', 'saltpeter', 'rubber'];
const INDUSTRIAL: Good[] = ['textiles', 'manufactures', 'arms'];
const FARM: Good[] = ['grain', 'cotton', 'colonial', 'opium'];

/** the yearly value of `units` of a good at the world price, in the budget's money */
function yearly(ctx: Ctx, g: Good, units: number): number {
  const price = (ctx.s.markets?.prices?.[g] as number | undefined) ?? 1;
  return units * price * 12 * ctx.bal.gdp.money;
}

/** one province's goods this month: what it makes of each, worth per year at the world price */
function goodsOf(ctx: Ctx, pid: string): Partial<Record<Good, number>> {
  const p = ctx.s.provinces[pid];
  const { goods, ind } = provinceGoods(ctx, pid);
  const sh = industrySplit(ctx, p.owner);
  const out: Partial<Record<Good, number>> = {};
  for (const g of GOODS) {
    const u = INDUSTRIAL.includes(g) ? ind * sh[g as 'arms' | 'textiles' | 'manufactures'] : goods[g];
    if (u > 1e-6) out[g] = u;
  }
  return out;
}

/** the techs that raise a sector's output, not yet known by `id` */
function missingTechs(ctx: Ctx, id: StateId, sector: 'agri' | 'ext' | 'ind'): { id: string; name: string; gain: number }[] {
  const known = new Set(ctx.s.states[id]?.research?.known ?? []);
  // only the techs the tree has (a lift keyed to a missing id never applies, so it is not offered)
  return Object.entries(ctx.bal.gdp.tech[sector] ?? {})
    .filter(([t]) => !known.has(t))
    .map(([t, gain]) => ({ id: t, def: ctx.content.techs.find((x) => x.id === t), gain: Math.round(gain * 100) }))
    .filter((x) => !!x.def)
    .map((x) => ({ id: x.id, name: x.def!.name, gain: x.gain }));
}

/** the mine works in a province for the player: level, what one more gives, cost, why not */
function mineOption(ctx: Ctx, player: StateId, pid: string) {
  const p = ctx.s.provinces[pid];
  const ores = oreOf(ctx, pid);
  if (!ores.length) return undefined;
  const mine = p.owner === player;
  const building = ctx.s.states[p.owner]?.investments.some((i) => i.kind === 'mine' && i.province === pid) ?? false;
  return {
    ores: ores.map((g) => ({ key: g, label: GOOD_PT[g as Good], icon: icon(g) })),
    level: p.mines ?? 0,
    max: ctx.bal.mines.max,
    perLevel: Math.round(ctx.bal.mines.perLevel * 100),
    building,
    factor: r1(mineFactor(ctx, pid) * 100) / 100,
    cost: mine ? investmentCost(ctx, player, 'mine', pid) : undefined,
    months: mine ? investmentMonths(ctx, player, 'mine', pid) : undefined,
    gain: mine ? Math.round(investmentGain(ctx, player, 'mine', pid) * 100) / 100 : undefined,
    blocked: mine ? investmentBlocked(ctx, player, 'mine', pid) : 'Província não é sua',
    /** blocked only by the treasury (the button can borrow) */
    allowed: mine ? !investmentAllowed(ctx, player, 'mine', pid) : false,
  };
}

/** rec-2: the province's goods and mines, for its panel */
export function provinceResourcesView(s: GameState, pid: string) {
  const ctx = new Ctx(s);
  const p = s.provinces[pid];
  if (!p || !ctx.bal.features.gdp) return undefined;
  const g = goodsOf(ctx, pid);
  const goods = (Object.keys(g) as Good[])
    .map((k) => ({ key: k, label: GOOD_PT[k], icon: icon(k), value: r1(yearly(ctx, k, g[k]!)) }))
    .filter((x) => x.value >= 0.1)
    .sort((a, b) => b.value - a.value);
  const player = s.meta.playerState;
  return {
    goods,
    mine: mineOption(ctx, player, pid),
    /** what raises the extraction here: the state's missing techs and the concessions */
    extTechs: oreOf(ctx, pid).length ? missingTechs(ctx, p.owner, 'ext').slice(0, 3) : [],
  };
}

/** rec-4: one good — the player's provinces that make it, the world's producers and exporters, the price over time,
 *  and, when it is short, what to do */
export function goodView(s: GameState, good: string, id: StateId = s.meta.playerState) {
  const ctx = new Ctx(s);
  const st = s.states[id];
  if (!st || !marketsOn(ctx) || !GOODS.includes(good as Good)) return undefined;
  const k = good as Good;
  const mk = computeMarkets(ctx);
  const row = mk.rows.get(id);
  const mine = ctx
    .provincesOf(id)
    .map((pid) => ({ pid, units: goodsOf(ctx, pid)[k] ?? 0 }))
    .filter((x) => x.units > 1e-6)
    .sort((a, b) => b.units - a.units || (a.pid < b.pid ? -1 : 1));
  const total = mine.reduce((t, x) => t + x.units, 0);
  const provinces = mine.slice(0, 8).map((x) => ({ id: x.pid, name: ctx.provinceName(x.pid), value: r1(yearly(ctx, k, x.units)), share: total > 0 ? Math.round((x.units / total) * 100) : 0, mine: ORE.includes(k) ? mineOption(ctx, id, x.pid) : undefined }));
  const world = Math.max(1e-9, mk.supply[k]);
  const by = (f: (r: NonNullable<typeof row>) => number) =>
    [...mk.rows.entries()]
      .map(([sid, r]) => ({ id: sid, v: f(r) }))
      .filter((x) => x.v > 1e-6)
      .sort((a, b) => b.v - a.v || (a.id < b.id ? -1 : 1))
      .slice(0, 5);
  const producers = by((r) => r.supply[k]).map((x) => ({ id: x.id, name: ctx.stateName(x.id), share: Math.round((x.v / world) * 100) }));
  const exporters = by((r) => r.exports[k]).map((x) => ({ id: x.id, name: ctx.stateName(x.id), value: r1(yearly(ctx, k, x.v)) }));
  const prices = (s.markets?.history ?? []).slice(-40).map((h) => ({ year: h.year, price: Math.round(((h.prices[k] as number | undefined) ?? 1) * 100) / 100 }));
  const scarce = !!st.economy?.trade?.scarce?.includes(k);
  // what to do: mines, imports, techs — in that order
  const hints: string[] = [];
  if (ORE.includes(k)) {
    const open = ctx
      .provincesOf(id)
      .filter((pid) => oreOf(ctx, pid).includes(k as never) && !investmentAllowed(ctx, id, 'mine', pid))
      .map((pid) => ({ pid, gain: investmentGain(ctx, id, 'mine', pid) }))
      .sort((a, b) => b.gain - a.gain || (a.pid < b.pid ? -1 : 1));
    if (open.length) hints.push(`Abrir minas em ${open.slice(0, 2).map((x) => ctx.provinceName(x.pid)).join(' ou ')} (+${Math.round(ctx.bal.mines.perLevel * 100)}% de extração).`);
    else if (!ctx.provincesOf(id).some((pid) => oreOf(ctx, pid).includes(k as never))) hints.push(`Nenhuma província sua tem ${GOOD_PT[k].toLowerCase()}: só importando, ou ganhando terra que tenha.`);
  }
  if (exporters.length && exporters[0].id !== id) {
    const tariff = st.tariffLevel === 'high' ? ' Sua tarifa é alta: baixá-la barateia a importação.' : '';
    hints.push(`Importar de ${exporters.filter((x) => x.id !== id).slice(0, 2).map((x) => x.name).join(' ou ')}.${tariff}`);
  }
  const sector = ORE.includes(k) ? 'ext' : INDUSTRIAL.includes(k) ? 'ind' : FARM.includes(k) ? 'agri' : null;
  const techs = sector ? missingTechs(ctx, id, sector) : [];
  if (techs.length) hints.push(`Pesquisar ${techs.slice(0, 2).map((t) => `${t.name} (+${t.gain}%)`).join(' ou ')}.`);
  if (INDUSTRIAL.includes(k)) hints.push('Fomento industrial nas províncias com ferrovia e alfabetização.');
  return {
    key: k,
    label: GOOD_PT[k],
    icon: icon(k),
    price: Math.round(((s.markets?.prices?.[k] as number | undefined) ?? 1) * 100) / 100,
    made: row ? r1(yearly(ctx, k, row.supply[k])) : 0,
    used: row ? r1(yearly(ctx, k, row.demand[k])) : 0,
    balance: row ? r1(yearly(ctx, k, row.exports[k] - row.imports[k])) : 0,
    scarce,
    provinces,
    producers,
    exporters,
    prices,
    hints,
  };
}

/** growth of a GDP history from `years` before its last year (percent), or undefined */
function growthOver(h: { year: number; gdp: number }[], years: number | 'all'): { pct: number; since: number } | undefined {
  if (h.length < 2) return undefined;
  const last = h[h.length - 1];
  const from = years === 'all' ? h[0] : (h.find((x) => x.year >= last.year - years) ?? h[0]);
  if (from === last || from.gdp <= 0) return undefined;
  return { pct: Math.round(((last.gdp - from.gdp) / from.gdp) * 1000) / 10, since: from.year };
}

/** pib-16: the GDP over time, against up to 4 states of the player's choice, with the defaults and the groups to pick
 *  from (rivals, neighbours in the GDP ranking, the great powers) */
export function gdpCompareView(s: GameState, compare?: StateId[], id: StateId = s.meta.playerState) {
  const ctx = new Ctx(s);
  const st = s.states[id];
  if (!st || !ctx.bal.features.gdp) return undefined;
  const money = ctx.bal.gdp.money * 12;
  const live = ctx.liveStates().filter((x) => ctx.provincesOf(x).length > 0);
  const byGdp = live.slice().sort((a, b) => (ranksOf(ctx, a)?.pos.gdp ?? 999) - (ranksOf(ctx, b)?.pos.gdp ?? 999) || (a < b ? -1 : 1));
  const at = byGdp.indexOf(id);
  const neighbours = [byGdp[at - 1], byGdp[at + 1], byGdp[at - 2], byGdp[at + 2]].filter((x): x is StateId => !!x && x !== id).slice(0, 4);
  const rivals = rivalsOf(ctx, id).filter((x) => live.includes(x));
  const great = sortedIds(s.states).filter((x) => x !== id && s.states[x].tier === 'great_power' && live.includes(x));
  const chosen = (compare?.length ? compare : [...neighbours.slice(0, 2), ...rivals]).filter((x, i, a) => x !== id && live.includes(x) && a.indexOf(x) === i).slice(0, 4);
  const line = (x: StateId) => {
    const h = s.states[x].economy?.history ?? [];
    return {
      id: x,
      name: s.states[x].name,
      color: s.states[x].color,
      points: h.map((p) => ({ year: p.year, gdp: Math.round(p.gdp * money) })),
      growth10: growthOver(h, 10)?.pct,
    };
  };
  const h = st.economy?.history ?? [];
  const all = growthOver(h, 'all');
  const pick = (ids: StateId[]) => ids.map((x) => ({ id: x, name: ctx.stateName(x) }));
  return {
    gdp: Math.round(gdpMoney(ctx, id)),
    growth1: growthOver(h, 1)?.pct,
    growth10: growthOver(h, 10)?.pct,
    growthAll: all?.pct,
    since: all?.since,
    series: [line(id), ...chosen.map(line)],
    chosen,
    groups: { rivals: pick(rivals), neighbours: pick(neighbours), great: pick(great.slice(0, 8)) },
    all: pick(byGdp.filter((x) => x !== id).slice(0, 60)),
  };
}
