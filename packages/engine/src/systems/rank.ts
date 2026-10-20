// Prestige ranking and tiers (docs/03 § 1.2 step 13).
import { note } from './review';
import { saltpeterShort } from './markets';
import { sortedIds } from '@mp/shared';
import type { StateId, Tier } from '@mp/shared';
import { overseasProvinces } from './colonize';
import type { Ctx } from '../ctx';
import { computeRanks, ranksOf } from './rankings';

const rankCache = new WeakMap<object, { turn: number; key: string; ranking: StateId[] }>();

/** the fighting worth of a doctrine (one table for the ranking, the forecast, battles and the AI) */
export const DOCTRINE: Record<string, number> = { linear: 1, rifled: 1.15, breech: 1.35, modern: 1.6 };

/** spec 0.7.0 chn-4: the same army worth as the war forecast (troops × quality × doctrine), plus the navy */
export function militaryStrength(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  if (!st) return 0;
  // spec 0.10.0 pib-7: an army without saltpeter fights a fifth weaker
  const powder = saltpeterShort(ctx, id) ? 0.8 : 1;
  return st.army.size * (st.army.quality / 50) * (DOCTRINE[st.army.doctrine] ?? 1) * powder + st.navy.ships * st.navy.quality * 0.05;
}

/** A state's own power (no vassals). Spec 0.10.0 rnk-2: Power, the weighted geometric mean of the hard grades kept in
 *  January; before it, prestige, army and navy, industry and population. */
export function ownPowerScore(ctx: Ctx, id: StateId): number {
  if (ctx.bal.features.power) {
    const r = ranksOf(ctx, id);
    return r?.ownPower ?? r?.power ?? 0;
  }
  const st = ctx.s.states[id];
  return st.prestige + militaryStrength(ctx, id) * 0.05 + ctx.industryTotal(id) * 1.5 + ctx.population(id) / 1000;
}

/** What the overlord's power gains from its vassals: a share of each one's own power (spec 0.5.0 vas-3); a vassal's
 * own vassals are not counted again. */
export function vassalPower(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  if (!st) return 0;
  // spec 0.6.0 blk-3: each subject counts by its rung (a vassal as before, a dominion less, the sphere a little)
  const w = ctx.bal.blocs.rungWeight;
  let v = 0;
  for (const x of st.vassals) if (ctx.s.states[x]?.overlord === id && ctx.exists(x)) v += ownPowerScore(ctx, x) * (w[ctx.s.states[x].autonomy ?? 'protectorate'] ?? ctx.bal.bonds.vassalPowerShare);
  for (const x of ctx.liveStates()) if (ctx.s.states[x].sphereOf === id && !ctx.s.states[x].overlord) v += ownPowerScore(ctx, x) * (w.sphere ?? 0);
  return ctx.bal.features.power ? v * ctx.bal.rankings.subjectShare : v;
}

/** how many times stronger `a` is than `b`. Spec 0.10.0 rnk-2: the grades compress the gaps (a great power is about
 *  6× a minor state in Power, 20× in the old score), so the ratio is raised to `rankings.ratioExp` to keep the old
 *  thresholds (2× a kin state, "your strength" in subjection, 1,5× to protect) meaning what they meant */
export function strengthRatio(ctx: Ctx, a: StateId, b: StateId): number {
  const r = powerScore(ctx, a) / Math.max(0.01, powerScore(ctx, b));
  return ctx.bal.features.power ? Math.pow(r, ctx.bal.rankings.ratioExp) : r;
}

export function powerScore(ctx: Ctx, id: StateId): number {
  return ownPowerScore(ctx, id) + vassalPower(ctx, id);
}

export function prestigeRanking(ctx: Ctx): StateId[] {
  const key = `${ctx.s.meta.turn}`;
  const c = rankCache.get(ctx.s);
  if (c && c.key === key) return c.ranking;
  const live = ctx.liveStates().filter((id) => ctx.s.states[id].tier !== 'insurgent');
  const ranking = live
    .map((id) => ({ id, v: powerScore(ctx, id) }))
    .sort((a, b) => b.v - a.v || (a.id < b.id ? -1 : 1))
    .map((x) => x.id);
  rankCache.set(ctx.s, { turn: ctx.s.meta.turn, key, ranking });
  return ranking;
}

/** Yearly prestige that does not come from war (docs/03 § 1.2 step 13, "prestígio relativo"):
 * industry relative to the leader, schooling, railways, internal order, colonies and diplomatic standing,
 * minus a slow erosion above a floor, so prestige won in battle fades unless the state also prospers.
 * Pure: the same function feeds the yearly update and the UI breakdown. */
function maxIndustry(ctx: Ctx): number {
  let m = 1;
  for (const x of ctx.liveStates()) m = Math.max(m, ctx.industryTotal(x));
  return m;
}

export function prestigeSources(ctx: Ctx, id: StateId, maxInd = maxIndustry(ctx)): Record<string, number> {
  const b = ctx.bal.progression;
  const st = ctx.s.states[id];
  const out: Record<string, number> = {};
  if (!st || st.tier === 'insurgent' || st.flags.rebel) return out;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  // a small state's schools and railways impress less than a large one's: scale by size (population)
  const size = Math.max(0.3, Math.min(1, Math.sqrt(ctx.population(id) / 1000 / 10)));
  out['indústria'] = r1(size * b.industry * Math.sqrt(ctx.industryTotal(id) / maxInd));
  out['educação'] = r1(size * b.literacy * Math.max(0, ctx.avgLiteracy(id) - 0.3) / 0.7);
  const provs = ctx.provincesOf(id);
  const infra = provs.length ? provs.reduce((a, p) => a + ctx.s.provinces[p].infrastructure, 0) / provs.length : 0;
  out['ferrovias'] = r1(size * b.infrastructure * Math.min(1, infra / 4));
  out['ordem interna'] = st.stability >= 40 && !ctx.atWar(id) ? r1(size * b.stability) : 0;
  let colonies = 0;
  for (const cid of sortedIds(ctx.s.exterior.colonies)) if (ctx.s.exterior.colonies[cid].owner === id) colonies++;
  colonies += overseasProvinces(ctx, id) / 5;
  out['colônias'] = r1(Math.min(b.colonyCap, colonies * b.colonyEach));
  let standing = 0;
  for (const t of ctx.s.diplomacy.treaties) {
    if (t.type === 'guarantee' && t.members[0] === id) standing++;
    else if (t.type === 'customs_union' && t.leader === id) standing += t.members.length - 1;
    else if (t.type === 'sphere' && t.members[0] === id) standing++;
    else if (t.type === 'confederation' && t.leader === id) standing++;
  }
  out['diplomacia'] = r1(Math.min(b.treatyCap, standing * b.treatyEach));
  out['erosão'] = r1(-Math.max(0, st.prestige - b.prestigeFloor) * b.prestigeDecay);
  for (const k of Object.keys(out)) if (out[k] === 0) delete out[k];
  return out;
}

export function prestigeYearly(ctx: Ctx): void {
  if (ctx.date.year <= 1840) return;
  const mx = maxIndustry(ctx);
  const sources = new Map(ctx.liveStates().map((id) => [id, prestigeSources(ctx, id, mx)] as const));
  for (const [id, src] of sources) {
    const st = ctx.s.states[id];
    const before = st.prestige;
    st.prestige = Math.max(0, Math.round((st.prestige + Object.values(src).reduce((a, v) => a + v, 0)) * 10) / 10);
    // spec 0.20.0 bal-2: the player's yearly prestige, by source
    if (ctx.isPlayer(id) && ctx.rev) {
      const tot = Object.values(src).reduce((a, v) => a + v, 0);
      const k = Math.abs(tot) > 1e-6 ? (st.prestige - before) / tot : 0;
      for (const [label, v] of Object.entries(src)) note(ctx, `p:prestige:${label}`, 'prestige', v * k, label.charAt(0).toUpperCase() + label.slice(1));
    }
  }
}

/** secondary powers: the top of the prestige ranking after the great powers (18 for Europe alone, 30 for the world) */
export const SECONDARY_TOP = 30;

/** January recalculation of tiers by rank (top 5 GPs, then secondaries up to SECONDARY_TOP). */
export function recalcTiers(ctx: Ctx): void {
  if (ctx.date.year <= 1840) return;
  const full = ctx.bal.features.power ? computeRanks(ctx).power : prestigeRanking(ctx);
  // spec 0.10.0 rnk-2: a subject (a vassal, a company) or a country closed to the world takes no great-power seat;
  // it is ranked after the others
  const seated = (id: StateId) => !ctx.bal.features.power || (!ctx.s.states[id].overlord && ctx.s.states[id].flags.isolated === undefined);
  const seats = full.filter(seated);
  const ranking = full;
  ranking.forEach((id, i) => {
    const st = ctx.s.states[id];
    // the great-power seats count only the seated states; the secondary line is the place itself
    const seat = seated(id) ? seats.indexOf(id) : Infinity;
    // last year's place, for the rises and falls of the powers panel
    st.flags.rank_prev = Number(st.flags.rank_now ?? i + 1);
    st.flags.rank_now = i + 1;
    // spec 0.10.0 rnk-2: the place in Power and nothing else decides (prestige counts through Influence)
    const rk = ctx.bal.rankings;
    const power = !!ctx.bal.features.power;
    let tier: Tier = (power ? seat < rk.gpTop : i < 5 && st.prestige >= 50) ? 'great_power' : i < (power ? rk.secondaryTop : SECONDARY_TOP) ? 'secondary' : 'minor';
    // hysteresis: GPs keep their status while in the top 8
    if (st.tier === 'great_power' && (power ? seat < rk.gpKeep : i < 8)) tier = 'great_power';
    // promotion needs two consecutive years in the top 5
    if (tier === 'great_power' && st.tier !== 'great_power') {
      const k = `gp_candidate`;
      if (st.flags[k] !== ctx.date.year - 1) {
        st.flags[k] = ctx.date.year;
        tier = st.tier === 'insurgent' ? 'insurgent' : i < SECONDARY_TOP ? 'secondary' : 'minor';
      }
    }
    if (tier !== st.tier && st.tier !== 'insurgent') {
      const was = st.tier;
      st.tier = tier;
      if (tier === 'great_power' && was !== 'great_power')
        ctx.chronicle('news', [id], `${st.name} passa a ser reconhecida como grande potência.`, { id }, 2);
      if (was === 'great_power' && tier !== 'great_power')
        ctx.chronicle('news', [id], `${st.name} deixa o círculo das grandes potências.`, { id }, 2);
    }
  });
  const concert = ctx.s.diplomacy.concert;
  concert.members = ranking.filter((id) => ctx.s.states[id].tier === 'great_power');
  for (const id of sortedIds(ctx.s.states)) {
    const st = ctx.s.states[id];
    // insurgents own no land (they only control it): they end with their civil war, not here
    if (!ctx.exists(id) && !st.dead && st.tier !== 'insurgent' && st.flags.rebel === undefined) st.dead = true;
  }
}
