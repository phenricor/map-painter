// Spec 0.30.0 PRV-10/PRV-11 and the local levers' state: public works and relief in a region, and the bookkeeping of
// every regional program (works, relief, concession, visit, siege, deal). Costs are shares of the monthly revenue,
// weighted by the region's share of the people.
import type { RegionPrograms, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { subregionOf } from './regions';

export const progKey = (owner: StateId, region: string) => `${owner}|${region}`;

export function regionPrograms(ctx: Ctx, owner: StateId, region: string): RegionPrograms | undefined {
  return ctx.s.power?.programs[progKey(owner, region)];
}
export function ensurePrograms(ctx: Ctx, owner: StateId, region: string): RegionPrograms {
  const m = ctx.s.power.programs;
  return (m[progKey(owner, region)] ??= {});
}

/** the provinces a state holds in a region */
export function ownedIn(ctx: Ctx, owner: StateId, region: string): string[] {
  return byRegion(ctx, owner).get(region) ?? [];
}
/** the regions a state holds land in, in id order */
export function regionsOf(ctx: Ctx, owner: StateId): string[] {
  return [...byRegion(ctx, owner).keys()].sort();
}
const regionMemo = new WeakMap<Ctx, Map<StateId, { n: string[]; m: Map<string, string[]> }>>();
/** a state's provinces by region, once per owner index (the Ctx rebuilds the index when land changes hands) */
function byRegion(ctx: Ctx, owner: StateId): Map<string, string[]> {
  let all = regionMemo.get(ctx);
  if (!all) regionMemo.set(ctx, (all = new Map()));
  const provs = ctx.provincesOf(owner);
  const hit = all.get(owner);
  if (hit && hit.n === provs) return hit.m;
  const m = new Map<string, string[]>();
  for (const p of provs) {
    const r = subregionOf(ctx, p);
    (m.get(r) ?? m.set(r, []).get(r)!).push(p);
  }
  all.set(owner, { n: provs, m });
  return m;
}

/** the region's share of the state's people */
export function popShare(ctx: Ctx, owner: StateId, region: string): number {
  let all = 0;
  let mine = 0;
  for (const pid of ctx.provincesOf(owner)) {
    const p = ctx.s.provinces[pid];
    all += p.population;
    if (subregionOf(ctx, pid) === region) mine += p.population;
  }
  return all > 0 ? mine / all : 0;
}

/** the state's monthly revenue (taxes + tariffs), the base of the levers' costs */
export function revenueOf(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  return Math.max(1, (st?.incomeBreakdown?.impostos ?? 0) + (st?.incomeBreakdown?.tarifas ?? 0));
}

/** PRV-10/PRV-11: what the works and the relief cost this month, by region */
export function reliefCosts(ctx: Ctx, id: StateId): { works: number; relief: number } {
  const b = ctx.bal.power.relief;
  const rev = revenueOf(ctx, id);
  let works = 0;
  let relief = 0;
  for (const r of regionsOf(ctx, id)) {
    const p = regionPrograms(ctx, id, r);
    if (!p) continue;
    const sh = popShare(ctx, id, r);
    if (p.works !== undefined) works += rev * sh * b.worksCost;
    if (p.relief !== undefined) relief += rev * sh * b.reliefCost;
  }
  return { works: Math.round(works * 100) / 100, relief: Math.round(relief * 100) / 100 };
}

/** what the region's programs do to a province's unrest target (ADM-11, PRV-10, PRV-11, ADM-13) */
export function programUnrest(ctx: Ctx, pid: string): number {
  const p = ctx.s.provinces[pid];
  const prog = regionPrograms(ctx, p.owner, subregionOf(ctx, pid));
  if (!prog) return 0;
  const b = ctx.bal.power.relief;
  const l = ctx.bal.power.localgov;
  const t = ctx.turn;
  let v = 0;
  if (prog.works !== undefined) v -= b.worksUnrest;
  if (prog.worksEnded !== undefined && t - prog.worksEnded < b.worksEndMonths) v += b.worksEndUnrest;
  if (prog.reliefCut !== undefined && t - prog.reliefCut < b.reliefCutMonths) v += b.reliefCutUnrest;
  if (prog.concessionRevoked !== undefined && t - prog.concessionRevoked < 6) v += l.revokeUnrest;
  if (prog.siegeUntil !== undefined && t < prog.siegeUntil) v -= l.siegeUnrest / 2;
  return v;
}

/** PRV-10: a province's production while the region has public works */
export function worksBoost(ctx: Ctx, pid: string): number {
  const p = ctx.s.provinces[pid];
  const prog = ctx.s.power ? regionPrograms(ctx, p.owner, subregionOf(ctx, pid)) : undefined;
  return prog?.works !== undefined ? 1 + ctx.bal.power.relief.worksProduction : 1;
}

/** monthly: the works lift the poor (up to a cap); programs of regions the state no longer holds end */
export function reliefMonthly(ctx: Ctx): void {
  const b = ctx.bal.power.relief;
  const progs = ctx.s.power.programs;
  for (const key of Object.keys(progs).sort()) {
    const [owner, region] = key.split('|');
    const prog = progs[key];
    if (!ctx.exists(owner) || !ownedIn(ctx, owner, region).length) {
      delete progs[key];
      continue;
    }
    if (prog.works !== undefined && (ctx.turn - prog.works) * b.worksPoverty <= b.worksPovertyMax)
      for (const pid of ownedIn(ctx, owner, region)) {
        const p = ctx.s.provinces[pid];
        p.poverty = Math.max(0, Math.round(((p.poverty ?? 0) - b.worksPoverty) * 10) / 10);
      }
  }
}

/** PRV-10: start or end the public works of a region */
export function setWorks(ctx: Ctx, id: StateId, region: string, on: boolean): { ok: boolean; text: string } {
  if (!ownedIn(ctx, id, region).length) return { ok: false, text: 'Essa região não é sua.' };
  const prog = ensurePrograms(ctx, id, region);
  if (on) {
    if (prog.works !== undefined) return { ok: false, text: 'As obras já estão em andamento.' };
    prog.works = ctx.turn;
    return { ok: true, text: 'Obras públicas abertas: emprego para os pobres da região.' };
  }
  if (prog.works === undefined) return { ok: false, text: 'Não há obras em andamento.' };
  if (ctx.turn - prog.works >= ctx.bal.power.relief.worksMinMonths) prog.worksEnded = ctx.turn;
  delete prog.works;
  return { ok: true, text: prog.worksEnded === ctx.turn ? 'Obras encerradas: os desempregados voltam às ruas (agitação por 6 meses).' : 'Obras encerradas.' };
}

/** PRV-11: start or cut the relief of a region (cutting it in a scarcity costs unrest) */
export function setRelief(ctx: Ctx, id: StateId, region: string, on: boolean): { ok: boolean; text: string } {
  if (!ownedIn(ctx, id, region).length) return { ok: false, text: 'Essa região não é sua.' };
  const prog = ensurePrograms(ctx, id, region);
  if (on) {
    if (prog.relief !== undefined) return { ok: false, text: 'O socorro já está ativo.' };
    prog.relief = ctx.turn;
    return { ok: true, text: 'Socorro e subsídio do pão na região.' };
  }
  if (prog.relief === undefined) return { ok: false, text: 'Não há socorro ativo.' };
  delete prog.relief;
  const scarce = (ctx.s.states[id]?.economy?.avail?.grain ?? 1) < 0.85;
  if (scarce) prog.reliefCut = ctx.turn;
  return { ok: true, text: scarce ? 'Socorro cortado em plena escassez: a região se agita.' : 'Socorro encerrado.' };
}
