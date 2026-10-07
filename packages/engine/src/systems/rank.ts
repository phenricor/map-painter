// Prestige ranking and tiers (docs/03 § 1.2 step 13).
import { sortedIds } from '@mp/shared';
import type { StateId, Tier } from '@mp/shared';
import type { Ctx } from '../ctx';

const rankCache = new WeakMap<object, { turn: number; key: string; ranking: StateId[] }>();

export function militaryStrength(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  if (!st) return 0;
  return st.army.size * (st.army.quality / 50) * (st.army.mobilized ? 1 : 1) + st.navy.ships * st.navy.quality * 0.05;
}

export function powerScore(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  return st.prestige + militaryStrength(ctx, id) * 0.05 + ctx.industryTotal(id) * 1.5 + ctx.population(id) / 1000;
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

/** January recalculation of tiers by rank (top 6 GPs, next 12 secondaries). */
export function recalcTiers(ctx: Ctx): void {
  if (ctx.date.year <= 1840) return;
  const ranking = prestigeRanking(ctx);
  ranking.forEach((id, i) => {
    const st = ctx.s.states[id];
    let tier: Tier = i < 5 && st.prestige >= 50 ? 'great_power' : i < 18 ? 'secondary' : 'minor';
    // hysteresis: GPs keep their status while in the top 8
    if (st.tier === 'great_power' && i < 8) tier = 'great_power';
    // promotion needs two consecutive years in the top 5
    if (tier === 'great_power' && st.tier !== 'great_power') {
      const k = `gp_candidate`;
      if (st.flags[k] !== ctx.date.year - 1) {
        st.flags[k] = ctx.date.year;
        tier = st.tier === 'insurgent' ? 'insurgent' : i < 18 ? 'secondary' : 'minor';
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
    if (!ctx.exists(id) && !st.dead) st.dead = true;
  }
}
