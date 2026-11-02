// Spec 0.30.0 LIG-1..LIG-8 (docs/specs/poder/02-regras.md): the leagues. The world league (the great powers), a
// regional league on each continent, and the rest. A yearly score (weighted geometric mean of six grades), relative
// cuts with hysteresis, and a proof of merit to enter the world league. The tier field keeps the league:
// great_power = world, secondary = regional (of the capital's continent), minor = the rest.
import type { LeagueTable, LeagueStanding, StateId, Tier, War } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { computeRanks, ranksOf } from './rankings';
import { militaryStrength } from './rank';
import { continentOf } from './areas';

const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 10000) / 10000;

export function standingOf(ctx: Ctx, id: StateId): LeagueStanding {
  return (ctx.s.power.standing[id] ??= { below: 0, domainYears: 0, penalties: [], achieved: [], failures: [] });
}

export interface LeagueDims {
  economy: number;
  trade: number;
  military: number;
  influence: number;
  ambitions: number;
  stability: number;
}

const scoreMemo = new WeakMap<Ctx, Map<StateId, { score: number; dims: LeagueDims; penalty: number }>>();
function maxTrade(ctx: Ctx): number {
  let m = 1;
  for (const v of Object.values(ctx.s.power?.trade.income ?? {})) m = Math.max(m, v);
  return m;
}

/** LIG-2: the score of a state (0..100) with its six grades and its penalties */
export function leagueScore(ctx: Ctx, id: StateId): { score: number; dims: LeagueDims; penalty: number } {
  let m = scoreMemo.get(ctx);
  if (!m) scoreMemo.set(ctx, (m = new Map()));
  const hit = m.get(id);
  if (hit) return hit;
  const b = ctx.bal.power.league;
  const n = ranksOf(ctx, id)?.note;
  const S = ctx.s.power?.standing[id];
  const dims: LeagueDims = {
    economy: n ? (n.gdp + n.industry) / 2 : 0,
    trade: (100 * (ctx.s.power?.trade.income[id] ?? 0)) / maxTrade(ctx),
    military: n ? (n.army + n.navy) / 2 : 0,
    influence: n?.influence ?? 0,
    ambitions: Math.min(100, 15 * (S?.achieved.length ?? 0)),
    stability: n?.stability ?? 0,
  };
  let tw = 0;
  let acc = 0;
  for (const k of Object.keys(b.weights) as (keyof LeagueDims)[]) {
    tw += b.weights[k];
    acc += b.weights[k] * Math.log(Math.max(b.floor, dims[k]));
  }
  const penalty = (S?.penalties ?? []).filter((p) => p.until > ctx.turn).reduce((t, p) => t + p.pts, 0);
  const score = Math.max(0, r2(Math.exp(acc / tw) - penalty));
  for (const k of Object.keys(dims) as (keyof LeagueDims)[]) dims[k] = Math.round(dims[k]);
  const out = { score, dims, penalty: r2(penalty) };
  m.set(id, out);
  return out;
}

function ranked(ctx: Ctx): StateId[] {
  return ctx.liveStates().filter((id) => ctx.s.states[id].tier !== 'insurgent' && ctx.s.states[id].flags.rebel === undefined && ctx.provincesOf(id).length > 0);
}
const sumMemo = new WeakMap<Ctx, { world: number; cont: Map<string, number> }>();
function sums(ctx: Ctx): { world: number; cont: Map<string, number> } {
  const hit = sumMemo.get(ctx);
  if (hit) return hit;
  const ids = ranked(ctx);
  const scores = ids.map((id) => leagueScore(ctx, id).score).sort((a, b) => b - a);
  const world = scores.slice(0, ctx.bal.power.league.refTop).reduce((a, b) => a + b, 0) || 1;
  // a continent's reference: the top scores of its states outside the world league (the regional table's field)
  const byCont = new Map<string, number[]>();
  for (const id of ids) {
    if (ctx.s.states[id].tier === 'great_power') continue;
    const c = continentOf(ctx, id);
    (byCont.get(c) ?? byCont.set(c, []).get(c)!).push(leagueScore(ctx, id).score);
  }
  const cont = new Map<string, number>();
  for (const [c, xs] of byCont) cont.set(c, xs.sort((a, b) => b - a).slice(0, ctx.bal.power.league.regionalRefTop).reduce((a, b) => a + b, 0));
  const out = { world, cont };
  sumMemo.set(ctx, out);
  return out;
}
export function worldShare(ctx: Ctx, id: StateId): number {
  return r4(leagueScore(ctx, id).score / sums(ctx).world);
}
export function continentShare(ctx: Ctx, id: StateId): number {
  return r4(leagueScore(ctx, id).score / (sums(ctx).cont.get(continentOf(ctx, id)) || 1));
}
/** the share that matters for the next promotion: the continent's for the minor, the world's for the rest */
export function leagueShare(ctx: Ctx, id: StateId): number {
  return ctx.s.states[id]?.tier === 'minor' ? continentShare(ctx, id) : worldShare(ctx, id);
}
export function promotionCut(ctx: Ctx, id: StateId): number {
  const b = ctx.bal.power.league;
  return ctx.s.states[id]?.tier === 'minor' ? b.regionalUp : b.worldUp;
}
export function keepCut(ctx: Ctx, id: StateId): number {
  const b = ctx.bal.power.league;
  const base = ctx.s.states[id]?.tier === 'great_power' ? b.worldKeep : b.regionalKeep;
  return base + ((ctx.s.states[id]?.stability ?? 0) < 0 ? b.unstableKeep : 0);
}
/** the league above (an area id for the ascent ambition) */
export function nextLeague(ctx: Ctx, id: StateId): string {
  return ctx.s.states[id]?.tier === 'minor' ? continentOf(ctx, id) : 'world';
}
export function leagueName(ctx: Ctx, id: StateId): string {
  const t = ctx.s.states[id]?.tier;
  if (t === 'great_power') return 'Liga mundial';
  if (t === 'secondary') return `Liga regional (${CONT_PT[continentOf(ctx, id)] ?? continentOf(ctx, id)})`;
  return 'Demais';
}
const CONT_PT: Record<string, string> = { europe: 'Europa', asia: 'Ásia', africa: 'África', north_america: 'América do Norte', south_america: 'América do Sul', oceania: 'Oceania' };

// ---------------------------------------------------------------- LIG-4: proofs of merit
/** LIG-4 (1): the merit each belligerent earns in a war, monthly — its forces engaged where the war is fought */
export function warMeritMonthly(ctx: Ctx): void {
  for (const wid of Object.keys(ctx.s.wars).sort()) {
    const w = ctx.s.wars[wid];
    const merit = (w.merit ??= {});
    const engaged = (w.engaged ??= {});
    const troops = new Map<StateId, number>();
    for (const t of w.theaters) {
      const last = t.last;
      if (!last) continue;
      for (const c of [...last.att, ...last.def]) {
        merit[c.id] = r2((merit[c.id] ?? 0) + c.force);
        troops.set(c.id, (troops.get(c.id) ?? 0) + c.troops);
      }
    }
    for (const [id, tr] of troops) {
      const army = Math.max(1, ctx.s.states[id]?.army.size ?? 1);
      engaged[id] = Math.max(engaged[id] ?? 0, Math.round(Math.min(1, tr / army) * 100) / 100);
    }
  }
}

/** LIG-4 (1): at a peace won, a candidate that led or carried its side against a world power earns the proof */
export function recordWarProof(ctx: Ctx, w: War, winner: 'att' | 'def'): void {
  const b = ctx.bal.power.league;
  const mine = winner === 'att' ? w.attackers : w.defenders;
  const theirs = winner === 'att' ? w.defenders : w.attackers;
  const leader = winner === 'att' ? w.leaders[0] : w.leaders[1];
  const merit = w.merit ?? {};
  const sideMerit = mine.reduce((t, x) => t + (merit[x] ?? 0), 0) || 1;
  const beaten = theirs.find((x) => ctx.s.states[x]?.tier === 'great_power' && (w.engaged?.[x] ?? 0) >= b.engagedShare);
  if (!beaten) return;
  for (const x of mine) {
    const st = ctx.s.states[x];
    if (!st || st.tier === 'great_power') continue;
    if (x !== leader && (merit[x] ?? 0) / sideMerit < b.meritShare) continue;
    standingOf(ctx, x).proof = { kind: 'war', year: ctx.date.year, with: beaten };
    ctx.chronicle('news', [x, beaten], `${st.name} vence ${ctx.stateName(beaten)} com mérito próprio: o mundo passa a levá-la a sério.`, {}, 2);
  }
}

function treatyProof(ctx: Ctx, id: StateId): StateId | undefined {
  const b = ctx.bal.power.league;
  const me = militaryStrength(ctx, id);
  for (const t of ctx.treatiesOf(id)) {
    if (t.type !== 'alliance' && t.type !== 'defensive_pact') continue;
    for (const m of t.members)
      if (m !== id && ctx.s.states[m]?.tier === 'great_power' && me >= b.treatyRatio * militaryStrength(ctx, m)) return m;
  }
  return undefined;
}

export function proofValid(ctx: Ctx, id: StateId): boolean {
  const p = ctx.s.power?.standing[id]?.proof;
  return !!p && ctx.date.year - p.year < ctx.bal.power.league.proofYears;
}

// ---------------------------------------------------------------- LIG-3, LIG-5, LIG-7: January
function setTier(ctx: Ctx, id: StateId, tier: Tier): void {
  const st = ctx.s.states[id];
  const was = st.tier;
  if (was === tier || was === 'insurgent') return;
  st.tier = tier;
  const up = (tier === 'great_power' ? 2 : tier === 'secondary' ? 1 : 0) > (was === 'great_power' ? 2 : was === 'secondary' ? 1 : 0);
  const name = tier === 'great_power' ? 'a liga mundial' : tier === 'secondary' ? `a liga regional (${CONT_PT[continentOf(ctx, id)] ?? continentOf(ctx, id)})` : 'as demais';
  ctx.chronicle('news', [id], up ? `${st.name} sobe para ${name}.` : `${st.name} cai para ${name}.`, { league: tier }, tier === 'great_power' || was === 'great_power' ? 3 : 1);
  if (ctx.isPlayer(id)) ctx.ticker(up ? `Promoção: ${st.name} sobe para ${name}.` : `Rebaixamento: ${st.name} cai para ${name}.`, undefined, 3, true);
}

/** LIG-3..LIG-7: the yearly championship — scores, cuts with hysteresis, proofs, promotions, relegations, tables */
export function leagueYearly(ctx: Ctx): void {
  scoreMemo.delete(ctx);
  sumMemo.delete(ctx);
  computeRanks(ctx);
  const b = ctx.bal.power.league;
  const ids = ranked(ctx);
  const prev = ctx.s.power.leagues.at(-1);
  const prevScore = new Map<StateId, number>();
  for (const t of prev?.tables ?? []) for (const r of t.rows) prevScore.set(r.id, r.score);
  const first = ctx.date.year <= 1840;
  // proofs that can be read now: treaty and domain
  const byCont = new Map<string, StateId[]>();
  for (const id of ids) {
    const c = continentOf(ctx, id);
    if (!byCont.has(c)) byCont.set(c, []);
    byCont.get(c)!.push(id);
  }
  for (const [, members] of byCont) {
    const leader = members.filter((x) => ctx.s.states[x].tier === 'secondary').sort((a, c) => leagueScore(ctx, c).score - leagueScore(ctx, a).score || (a < c ? -1 : 1))[0];
    for (const x of members) {
      const S = standingOf(ctx, x);
      if (x === leader && worldShare(ctx, x) >= b.worldUp) S.domainYears++;
      else if (ctx.s.states[x].tier !== 'great_power') S.domainYears = 0;
      if (S.domainYears >= b.domainYears) S.proof = { kind: 'domain', year: ctx.date.year };
      const ally = ctx.s.states[x].tier === 'secondary' ? treatyProof(ctx, x) : undefined;
      if (ally && !proofValid(ctx, x)) S.proof = { kind: 'treaty', year: ctx.date.year, with: ally };
    }
  }
  if (!first) {
    for (const id of sortedIds(Object.fromEntries(ids.map((x) => [x, 1])))) {
      const st = ctx.s.states[id];
      const S = standingOf(ctx, id);
      const blocked = !!st.overlord || st.flags.isolated !== undefined;
      if (st.tier === 'great_power') {
        if (worldShare(ctx, id) < keepCut(ctx, id) || blocked) S.below++;
        else S.below = 0;
        if (S.below >= 2) {
          S.below = 0;
          setTier(ctx, id, continentShare(ctx, id) >= b.regionalKeep ? 'secondary' : 'minor');
        }
      } else if (st.tier === 'secondary') {
        if (!blocked && worldShare(ctx, id) >= b.worldUp && proofValid(ctx, id)) {
          S.below = 0;
          setTier(ctx, id, 'great_power');
          continue;
        }
        if (continentShare(ctx, id) < keepCut(ctx, id)) S.below++;
        else S.below = 0;
        if (S.below >= 2) {
          S.below = 0;
          setTier(ctx, id, 'minor');
        }
      } else if (st.tier === 'minor') {
        if (continentShare(ctx, id) >= b.regionalUp && !blocked && st.flags.native === undefined && !st.flags.rebel && leagueScore(ctx, id).score >= b.regionalFloor) setTier(ctx, id, 'secondary');
      }
    }
  }
  // the concert is the world league
  ctx.s.diplomacy.concert.members = ids.filter((id) => ctx.s.states[id].tier === 'great_power').sort((a, c) => leagueScore(ctx, c).score - leagueScore(ctx, a).score || (a < c ? -1 : 1));
  // places for the screens (the powers panel reads the rank flags)
  const order = ids.slice().sort((a, c) => leagueScore(ctx, c).score - leagueScore(ctx, a).score || (a < c ? -1 : 1));
  order.forEach((id, i) => {
    const st = ctx.s.states[id];
    st.flags.rank_prev = Number(st.flags.rank_now ?? i + 1);
    st.flags.rank_now = i + 1;
  });
  // LIG-7: the tables
  const tables: LeagueTable[] = [];
  const row = (id: StateId, zone: LeagueTable['rows'][number]['zone'], share: number) => ({ id, score: leagueScore(ctx, id).score, share, delta: r2(leagueScore(ctx, id).score - (prevScore.get(id) ?? leagueScore(ctx, id).score)), zone });
  const world = order.filter((id) => ctx.s.states[id].tier === 'great_power');
  const candidates = order.filter((id) => ctx.s.states[id].tier === 'secondary').slice(0, 4);
  tables.push({
    kind: 'world',
    up: b.worldUp,
    keep: b.worldKeep,
    rows: [
      ...world.map((id) => row(id, worldShare(ctx, id) < keepCut(ctx, id) ? 'danger' : 'safe', worldShare(ctx, id))),
      ...candidates.map((id) => row(id, worldShare(ctx, id) >= b.worldUp ? (proofValid(ctx, id) ? 'up' : 'candidate') : 'candidate', worldShare(ctx, id))),
    ],
  });
  for (const c of [...byCont.keys()].sort()) {
    const members = order.filter((id) => continentOf(ctx, id) === c && ctx.s.states[id].tier === 'secondary');
    const minors = order.filter((id) => continentOf(ctx, id) === c && ctx.s.states[id].tier === 'minor').slice(0, 3);
    if (!members.length && !minors.length) continue;
    tables.push({
      kind: 'regional',
      continent: c,
      up: b.regionalUp,
      keep: b.regionalKeep,
      rows: [...members.map((id) => row(id, continentShare(ctx, id) < keepCut(ctx, id) ? 'danger' : 'safe', continentShare(ctx, id))), ...minors.map((id) => row(id, continentShare(ctx, id) >= b.regionalUp ? 'up' : 'candidate', continentShare(ctx, id)))],
    });
  }
  const L = ctx.s.power.leagues;
  L.push({ year: ctx.date.year, tables });
  if (L.length > 40) L.splice(0, L.length - 40);
  // the dead are marked (insurgents end with their civil war)
  for (const id of sortedIds(ctx.s.states)) {
    const st = ctx.s.states[id];
    if (!ctx.exists(id) && !st.dead && st.tier !== 'insurgent' && st.flags.rebel === undefined) st.dead = true;
  }
}

/** the latest championship tables */
export function latestTables(ctx: Ctx): LeagueTable[] {
  return ctx.s.power?.leagues.at(-1)?.tables ?? [];
}

/** LIG-6: the acceptance bonus a minor gets for protection (guarantee, neutrality) */
export function protectionBonus(ctx: Ctx, asker: StateId): number {
  return ctx.s.states[asker]?.tier === 'minor' ? ctx.bal.power.league.protectionAcceptance : 0;
}
