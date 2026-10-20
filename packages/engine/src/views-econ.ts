// Spec 0.10.0 rnk-5 and pib-15: the screens of the rankings and of the GDP. Pure reads of the state: the January ranks,
// the month's GDP, the markets and the private fund.
import type { GameState, StateId } from '@mp/shared';
import { Ctx } from './ctx';
import { computeRanks, RANK_CATS, RANK_CAT_PT, ranksOf, categoryParts, powerOf, type RankCat } from './systems/rankings';
import { gdpGrowth, gdpMoney, gdpPerHeadMoney, SECTOR_PT, SECTORS, stateGdp, wageIndex, type Sector } from './systems/gdp';
import { computeMarkets, cornLaws, GOOD_PT, GOODS, opiumRevenue, type Good } from './systems/markets';
import { fundInflow, incentiveCost } from './systems/fund';
import { rivalsOf } from './systems/rivals';
import { continentOf } from './views';
import { AUTONOMY_PT, autonomyOf } from './systems/spheres';
import { limitationOf } from './systems/punitive';

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

export type RankKey = RankCat | 'power' | 'score';
export const RANK_KEYS: { key: RankKey; label: string }[] = [
  { key: 'power', label: 'Poder' },
  { key: 'score', label: 'Pontuação' },
  ...RANK_CATS.map((c) => ({ key: c as RankKey, label: RANK_CAT_PT[c] })),
];

/** rnk-5: every ranked state with its places, values and grades in every category (the screen switches categories
 *  without asking the engine again) */
export function rankingsView(s: GameState) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const w = computeRanks(ctx);
  const rk = ctx.bal.rankings;
  const rows = w.ids
    .filter((id) => s.states[id].flags.native === undefined)
    .map((id) => {
      const st = s.states[id];
      const r = ranksOf(ctx, id)!;
      const pos: Record<string, number> = { ...r.pos };
      const value: Record<string, number> = { ...r.value, power: r.power, score: r.score };
      const note: Record<string, number> = { ...r.note };
      const delta: Record<string, number> = {};
      for (const k of Object.keys(pos)) if (r.prevPos?.[k] !== undefined) delta[k] = r.prevPos[k] - pos[k];
      const p = pos.power;
      // rnk-2: a secondary in the top 5 waits a year to be recognized; a great power from 6th to 8th is in decline
      const mark = st.tier !== 'great_power' && p <= rk.gpTop ? 'rising' : st.tier === 'great_power' && p > rk.gpTop ? 'falling' : undefined;
      // gue-6: a lock beside the army and navy grades a treaty caps
      const lim = limitationOf(ctx, id)?.limits;
      const locked = lim ? { army: lim.army !== undefined || undefined, navy: lim.navy !== undefined || undefined } : undefined;
      return { id, name: st.name, color: st.color, tier: st.tier, continent: continentOf(ctx, id), mine: id === me, pos, value, note, delta, mark, locked, subjects: r.subjects?.length };
    });
  const top = (k: RankKey) => Math.max(1e-9, ...rows.map((x) => x.value[k] ?? 0));
  const tops = Object.fromEntries(RANK_KEYS.map((k) => [k.key, top(k.key)]));
  return { year: ranksOf(ctx, me)?.year ?? ctx.date.year, player: me, keys: RANK_KEYS, rows, tops, continents: ['Europa', 'Américas', 'Ásia e Oceania', 'África'], gpTop: rk.gpTop, gpKeep: rk.gpKeep, secondaryTop: rk.secondaryTop };
}

/** rnk-2: why a state's Power is what it is: the hard grades and their weights */
export function powerWhy(s: GameState, id: StateId) {
  const ctx = new Ctx(s);
  const r = ranksOf(ctx, id);
  if (!r) return undefined;
  const w = ctx.bal.rankings.power as Record<string, number>;
  // rnk-6: with the commanded dependencies, the hard grades are the bloc's
  const note = { ...r.note, ...(r.blocNote ?? {}) } as Record<RankCat, number>;
  return {
    name: s.states[id]?.name ?? id,
    power: r1(r.blocNote ? r.power : powerOf(ctx, note)),
    own: r.ownPower !== undefined ? r1(r.ownPower) : undefined,
    subjects: (r.subjects ?? []).filter((x) => s.states[x]).map((x) => ({ id: x, name: s.states[x].name, autonomy: AUTONOMY_PT[autonomyOf(ctx, x)] })),
    pos: r.pos.power,
    parts: RANK_CATS.filter((c) => w[c]).map((c) => ({ key: c, label: RANK_CAT_PT[c], weight: w[c], note: Math.round(note[c]) })),
    categories: Object.fromEntries(RANK_CATS.map((c) => [c, categoryParts(ctx, id, c)])),
  };
}

/** rnk-5 "Seu lugar": Power and Score with the year's change, the ten places, the evolution against two rivals */
export function placeView(s: GameState, id: StateId = s.meta.playerState) {
  const ctx = new Ctx(s);
  const r = ranksOf(ctx, id);
  const st = s.states[id];
  if (!r || !st) return undefined;
  const d = (k: string) => (r.prevPos?.[k] !== undefined ? r.prevPos[k] - r.pos[k] : 0);
  // the comparison: its declared rivals, or the two nearest in Power
  const ranked = computeRanks(ctx).power;
  const at = ranked.indexOf(id);
  const near = [ranked[at - 1], ranked[at + 1], ranked[at - 2], ranked[at + 2]].filter((x): x is StateId => !!x);
  const others = [...rivalsOf(ctx, id), ...near].filter((x, i, a) => a.indexOf(x) === i && x !== id && s.states[x]).slice(0, 2);
  const series = (x: StateId) => ({ id: x, name: s.states[x].name, color: s.states[x].color, points: (s.states[x].rankHistory ?? []).map((h) => ({ year: h.year, power: h.power, score: h.score, pos: h.pos })) });
  // 0.19.7: the change since the first year on record, Power and Score from the start, the ten since their places are kept
  const hist = st.rankHistory ?? [];
  const firstCats = hist.find((h) => h.pos);
  const since = (now: number, then: number | undefined, year: number | undefined) => (then && year !== undefined && year < r.year ? { year, delta: then - now } : undefined);
  return {
    id,
    name: st.name,
    year: r.year,
    next: r.year + 1,
    power: { pos: r.pos.power, value: r1(r.power), delta: d('power'), since: since(r.pos.power, hist[0]?.power, hist[0]?.year) },
    score: { pos: r.pos.score, value: r.score, delta: d('score'), since: since(r.pos.score, hist[0]?.scorePos, hist[0]?.year) },
    ten: RANK_CATS.map((c, i) => ({ key: c, label: RANK_CAT_PT[c], pos: r.pos[c], note: Math.round(r.note[c]), delta: d(c), since: since(r.pos[c], firstCats?.pos?.[i], firstCats?.year) })),
    history: [series(id), ...others.map(series)],
    since1840: st.rankHistory?.length ? st.rankHistory[0].score : undefined,
  };
}

/** pib-15: the GDP line of the State summary (the block and its tip) */
export function gdpLineView(s: GameState, id: StateId = s.meta.playerState) {
  const ctx = new Ctx(s);
  if (!ctx.bal.features.gdp || !s.states[id]) return undefined;
  const g = stateGdp(ctx, id);
  const r = ranksOf(ctx, id);
  const tot = Math.max(1e-9, g.total);
  return {
    gdp: Math.round(gdpMoney(ctx, id)),
    growth: gdpGrowth(ctx, id),
    perThousand: r2(gdpPerHeadMoney(ctx, id)),
    wageIndex: r2(wageIndex(ctx, id)),
    worldPos: r?.pos.gdp,
    wealthPos: r?.pos.wealth,
    sectors: SECTORS.map((k) => ({ key: k, label: SECTOR_PT[k], value: Math.round((g.sectors[k] / tot) * 100) })),
  };
}

/** spec 0.10.1 rec-1: the kit's icon of each good */
export const goodIcon = (g: string) => `good_${g}`;
const GOOD_ICON = Object.fromEntries(GOODS.map((g) => [g, goodIcon(g)])) as Record<Good, string>;

/** pib-15: the GDP modal — the chart since 1840, the sectors, the market of each good, the private fund */
export function gdpDetailView(s: GameState, id: StateId = s.meta.playerState) {
  const ctx = new Ctx(s);
  const st = s.states[id];
  if (!ctx.bal.features.gdp || !st) return undefined;
  const money = ctx.bal.gdp.money * 12;
  const g = stateGdp(ctx, id);
  const tot = Math.max(1e-9, g.total);
  const workers = Math.max(1e-9, SECTORS.reduce((t, k) => t + g.employment[k], 0));
  // the chart: its GDP and the two largest economies near it
  const w = computeRanks(ctx);
  const byGdp = w.ids.slice().sort((a, b) => (ranksOf(ctx, a)?.pos.gdp ?? 999) - (ranksOf(ctx, b)?.pos.gdp ?? 999));
  const at = byGdp.indexOf(id);
  const peers = [byGdp[at - 1], byGdp[at + 1], byGdp[at - 2]].filter((x): x is StateId => !!x && x !== id).slice(0, 2);
  const series = (x: StateId) => ({ id: x, name: s.states[x].name, color: s.states[x].color, points: (s.states[x].economy?.history ?? []).map((h) => ({ year: h.year, gdp: Math.round(h.gdp * money) })) });
  // the market: what it makes and uses of each good, its trade, the world price and its trend
  const row = ctx.bal.features.markets ? computeMarkets(ctx).rows.get(id) : undefined;
  const hist = s.markets?.history ?? [];
  const last = hist.length >= 2 ? hist[hist.length - 2].prices : undefined;
  const goods = row
    ? GOODS.map((k) => {
        const price = (s.markets?.prices?.[k] as number | undefined) ?? 1;
        const before = (last?.[k] as number | undefined) ?? price;
        return {
          key: k,
          label: GOOD_PT[k],
          icon: GOOD_ICON[k],
          made: r1(row.supply[k]),
          used: r1(row.demand[k]),
          balance: r1(row.exports[k] - row.imports[k]),
          price: r2(price),
          trend: price > before * 1.02 ? 1 : price < before * 0.98 ? -1 : 0,
          scarce: !!st.economy?.trade?.scarce?.includes(k),
        };
      }).filter((x) => x.made > 0.05 || x.used > 0.05)
    : [];
  const fund = st.economy?.fund;
  return {
    id,
    name: st.name,
    gdp: Math.round(gdpMoney(ctx, id)),
    growth: gdpGrowth(ctx, id),
    perThousand: r2(gdpPerHeadMoney(ctx, id)),
    revenueShare: r1(((st.income * 12) / Math.max(1, gdpMoney(ctx, id))) * 100),
    sectors: SECTORS.map((k: Sector) => ({ key: k, label: SECTOR_PT[k], value: Math.round((g.sectors[k] / tot) * 100), workers: Math.round((g.employment[k] / workers) * 100) })),
    history: [series(id), ...peers.map(series)],
    trade: st.economy?.trade ? { exports: r1(st.economy.trade.exports), imports: r1(st.economy.trade.imports), opium: opiumRevenue(ctx, id) || undefined } : undefined,
    cornLaws: cornLaws(ctx, id),
    goods,
    fund:
      fund === undefined
        ? undefined
        : {
            value: Math.round(fund),
            inflow: Math.round(fundInflow(ctx, id).value),
            incentive: !!st.economy?.incentive,
            incentiveCost: incentiveCost(ctx, id),
            built: st.economy?.built ?? [],
          },
  };
}
