// Technology by eras (docs/03 § 7). Levels: 1.0 = 1840 era; frontier ≈ +1 era every ~13 years.
import { ERAS, TECH_AREAS } from '@mp/shared';
import type { Ctx } from '../ctx';

/** global frontier level for a year */
export function frontier(year: number, perYear: number): number {
  return 1 + Math.max(0, year - 1840) * perYear;
}

/** era index (0..4) reached by a tech level: thresholds at 1, 2, 3, 4, 5 */
export function eraOfLevel(level: number): number {
  return Math.max(0, Math.min(ERAS.length - 1, Math.floor(level + 1e-9) - 1));
}

export function maxIndustryFor(industryTech: number): number {
  return [4, 5, 6, 8, 10][eraOfLevel(industryTech)];
}

export function techYearly(ctx: Ctx): void {
  const b = ctx.bal.tech;
  const f = frontier(ctx.date.year, b.frontierPerYear);
  const rng = ctx.rng('tech');
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent') continue;
    const lit = ctx.avgLiteracy(id);
    const ind = Math.min(1, ctx.industryTotal(id) / 30);
    // contact: best neighbour level helps
    const neigh = ctx.neighbors(id).map((n) => ctx.s.states[n]);
    for (const area of TECH_AREAS) {
      const best = Math.max(st.tech[area], ...neigh.map((n) => n?.tech[area] ?? 0));
      const own = b.ownGrowth * (0.4 + lit * 1.4 + st.budgetPriorities.education * 0.15 + ind * 0.5 + (st.tier === 'great_power' ? 0.3 : 0));
      const catchup = Math.max(0, f - st.tech[area]) * b.diffusion * (0.6 + lit) + Math.max(0, best - st.tech[area]) * 0.04;
      const focus =
        area === 'military' ? 0.1 * st.budgetPriorities.army : area === 'naval' ? 0.1 * st.budgetPriorities.navy : area === 'industry' ? 0.1 * st.budgetPriorities.industry : 0.05 * st.budgetPriorities.education;
      let next = st.tech[area] + (own + catchup) * (1 + focus) * rng.noise(0.15);
      next = Math.min(next, f + 0.6); // leaders can't run away from the era
      st.tech[area] = Math.round(next * 1000) / 1000;
    }
    const milEra = eraOfLevel(st.tech.military);
    const doctrine = (['linear', 'rifled', 'rifled', 'breech', 'modern'] as const)[milEra];
    if (doctrine !== st.army.doctrine) {
      st.army.doctrine = doctrine;
      st.army.quality = Math.min(100, st.army.quality + 4);
      if (st.tier === 'great_power') ctx.chronicle('news', [id], `${st.name} adota nova doutrina militar (${doctrineName(doctrine)}).`, { doctrine }, 1);
    }
    if (!st.navy.steam && st.tech.naval >= 2) {
      st.navy.steam = true;
      st.navy.quality = Math.min(100, st.navy.quality + 5);
    }
  }
}

export function doctrineName(d: string): string {
  return { linear: 'linha', rifled: 'raiada', breech: 'retrocarga', modern: 'moderna' }[d] ?? d;
}

export function currentEraName(year: number): string {
  let name = ERAS[0].name;
  for (const e of ERAS) if (year >= e.year) name = e.name;
  return name;
}
