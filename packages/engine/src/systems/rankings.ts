// Spec 0.10.0 rnk-1..rnk-3: ten categories with a value, a grade (0..100) and a place in the world; Power, the weighted
// geometric mean of the "hard" grades, decides who is a great power; the Score (0..1000) measures the whole country.
// Recomputed in January with the tiers and kept in the state (the screens, the AI and a loaded save read the same).
import type { StateId, StateRanks } from '@mp/shared';
import type { Ctx } from '../ctx';
import { DOCTRINE } from './rank';
import { saltpeterShort } from './markets';
import { gdpMoney, gdpPerHeadMoney, stateGdp } from './gdp';
import { lawLevel } from './factions';
import { interestsAtLeast } from './regions';
import { blocList } from './blocs';
import { autonomyOf } from './spheres';

export type RankCat = 'gdp' | 'wealth' | 'industry' | 'population' | 'army' | 'navy' | 'influence' | 'stability' | 'liberty' | 'education';
export const RANK_CATS: RankCat[] = ['gdp', 'wealth', 'industry', 'population', 'army', 'navy', 'influence', 'stability', 'liberty', 'education'];
export const RANK_CAT_PT: Record<RankCat, string> = {
  gdp: 'PIB',
  wealth: 'Riqueza',
  industry: 'Industrialização',
  population: 'População',
  army: 'Exército',
  navy: 'Marinha',
  influence: 'Influência',
  stability: 'Estabilidade',
  liberty: 'Liberdade',
  education: 'Educação',
};
/** the categories whose grade uses the square-root scale, so that a giant does not flatten everyone else */
const ROOT: ReadonlySet<RankCat> = new Set<RankCat>(['gdp', 'population', 'army']);

const r1 = (v: number) => Math.round(v * 10) / 10;

interface InfluenceIndex {
  spheres: Map<StateId, number>;
  alliances: Map<StateId, number>;
  guarantees: Map<StateId, number>;
  blocs: Map<StateId, number>;
}
const sphereMemo = new WeakMap<Ctx, InfluenceIndex>();
/** what each state's influence counts: its sphere, alliances, guarantees given and blocs led (one pass per Ctx) */
function influenceIndex(ctx: Ctx): InfluenceIndex {
  let ix = sphereMemo.get(ctx);
  if (!ix) {
    ix = { spheres: new Map(), alliances: new Map(), guarantees: new Map(), blocs: new Map() };
    const inc = (m: Map<StateId, number>, k: StateId) => m.set(k, (m.get(k) ?? 0) + 1);
    for (const x of ctx.liveStates()) {
      const o = ctx.s.states[x].sphereOf;
      if (o) inc(ix.spheres, o);
    }
    for (const t of ctx.s.diplomacy.treaties) {
      if (t.type === 'alliance') for (const m of t.members) inc(ix.alliances, m);
      else if (t.type === 'guarantee' && t.members[0]) inc(ix.guarantees, t.members[0]);
    }
    for (const b of blocList(ctx)) inc(ix.blocs, b.leader);
    sphereMemo.set(ctx, ix);
  }
  return ix;
}

/** rnk-1: a category's value with its parts (for the tooltip) */
export function categoryParts(ctx: Ctx, id: StateId, cat: RankCat): Record<string, number> {
  const st = ctx.s.states[id];
  if (!st) return {};
  switch (cat) {
    case 'gdp':
      return { 'PIB do ano': r1(gdpMoney(ctx, id)) };
    case 'wealth':
      return { 'PIB por mil habitantes': Math.round(gdpPerHeadMoney(ctx, id) * 1000) / 1000 };
    case 'industry': {
      // the industry's value added, weighed by its share of the GDP (its depth): a vast country of workshops does not
      // count as an industrial one (docs/DECISIONS "Industrialização no ranking")
      const g = stateGdp(ctx, id);
      const share = g.total > 0 ? g.sectors.ind / g.total : 0;
      const depth = Math.sqrt(Math.min(1, share / ctx.bal.gdp.industryCap));
      return { 'indústria × profundidade': r1(g.sectors.ind * 12 * ctx.bal.gdp.money * depth) };
    }
    case 'population':
      return { 'habitantes (mil)': Math.round(ctx.population(id)) };
    case 'army': {
      const powder = saltpeterShort(ctx, id) ? 0.8 : 1;
      const field = st.army.size * (st.army.quality / 50) * (DOCTRINE[st.army.doctrine] ?? 1) * powder;
      const conscription = ctx.bal.factions.manpowerByConscription[st.reforms.conscription ?? 1] ?? 1;
      // the men it could raise, trained as its army is
      const reserve = ((ctx.population(id) * ctx.bal.economy.manpowerPerHead * conscription * ctx.bal.rankings.reserveWeight * st.army.quality) / 50) * (DOCTRINE[st.army.doctrine] ?? 1) * powder;
      return { 'tropas × qualidade × doutrina': r1(field), reserva: r1(reserve) };
    }
    case 'navy':
      return { 'navios × qualidade': r1(st.navy.ships * (st.navy.quality / 50) * (st.navy.steam ? ctx.bal.rankings.steamWeight : 1) * (1 + 0.1 * st.tech.naval)) };
    case 'influence': {
      const w = ctx.bal.rankings.influence;
      const ix = influenceIndex(ctx);
      const spheres = ix.spheres.get(id) ?? 0;
      const alliances = ix.alliances.get(id) ?? 0;
      const guarantees = ix.guarantees.get(id) ?? 0;
      const vassals = st.vassals.filter((v) => ctx.s.states[v]?.overlord === id && ctx.exists(v)).length;
      const blocs = ix.blocs.get(id) ?? 0;
      const regions = interestsAtLeast(ctx, id, 'high').size;
      const out: Record<string, number> = {
        prestígio: r1(st.prestige),
        esferas: spheres * w.sphere,
        vassalos: vassals * w.vassal,
        alianças: alliances * w.alliance,
        garantias: guarantees * w.guarantee,
        blocos: blocs * w.bloc,
        'continentes de interesse alto': regions * w.region,
      };
      for (const k of Object.keys(out)) if (!out[k]) delete out[k];
      return out;
    }
    case 'stability': {
      const provs = ctx.provincesOf(id);
      const unrest = provs.length ? provs.reduce((t, p) => t + ctx.s.provinces[p].unrest, 0) / provs.length : 0;
      const strong = st.movements.filter((m) => (ctx.s.movements[m]?.strength ?? 0) >= ctx.bal.rankings.strongMovement).length;
      const out: Record<string, number> = { estabilidade: r1(st.stability / 2), legitimidade: r1(st.legitimacy / 2), agitação: r1(-unrest / 2), 'movimentos fortes': -strong * ctx.bal.rankings.movementWeight };
      for (const k of Object.keys(out)) if (!out[k]) delete out[k];
      return out;
    }
    case 'liberty': {
      const laws = ['suffrage', 'press_freedom', 'association', 'religious_tolerance', 'constitution', 'serfdom_abolition'] as const;
      const out: Record<string, number> = {};
      for (const l of laws) out[l] = r1((lawLevel(ctx, id, l) / 3) * (100 / laws.length));
      return out;
    }
    case 'education': {
      let uni = 0;
      for (const p of ctx.provincesOf(id)) uni += ctx.s.provinces[p].university ?? 0;
      const out: Record<string, number> = { alfabetização: r1(ctx.avgLiteracy(id) * 100), universidades: uni * ctx.bal.rankings.universityWeight };
      if (!out.universidades) delete out.universidades;
      return out;
    }
  }
}

export function categoryValue(ctx: Ctx, id: StateId, cat: RankCat): number {
  return Math.max(0, Object.values(categoryParts(ctx, id, cat)).reduce((t, v) => t + v, 0));
}

/** the states that are ranked: alive, not insurgents */
export function rankedStates(ctx: Ctx): StateId[] {
  return ctx.liveStates().filter((id) => ctx.s.states[id].tier !== 'insurgent');
}

/** rnk-2: the weighted geometric mean of the hard grades (a grade under 1 counts as 1) */
export function powerOf(ctx: Ctx, notes: Record<RankCat, number>): number {
  const w = ctx.bal.rankings.power as Partial<Record<RankCat, number>>;
  // an industry grade near zero (Russia's of 1840, measured by depth) weighs, but does not sink the whole Power
  const floors = ctx.bal.rankings.noteFloor as Partial<Record<RankCat, number>>;
  let tw = 0;
  let acc = 0;
  for (const c of RANK_CATS) {
    const k = w[c] ?? 0;
    if (!k) continue;
    tw += k;
    acc += k * Math.log(Math.max(1, floors[c] ?? 1, notes[c]));
  }
  return tw ? Math.exp(acc / tw) : 0;
}

/** rnk-3: 10 × the weighted mean of the grades, 0..1000 */
export function scoreOf(ctx: Ctx, notes: Record<RankCat, number>): number {
  const w = ctx.bal.rankings.score as Partial<Record<RankCat, number>>;
  let tw = 0;
  let acc = 0;
  for (const c of RANK_CATS) {
    const k = w[c] ?? 0;
    tw += k;
    acc += k * notes[c];
  }
  return tw ? (10 * acc) / tw : 0;
}

export interface WorldRanks {
  ids: StateId[];
  ranks: Map<StateId, StateRanks>;
  /** the Power ranking, its commanded dependencies counted (rnk-6) */
  power: StateId[];
}

/** rnk-6: the categories a commanded dependency adds to its overlord's (its men, ships, output and people serve the
 *  overlord's foreign policy); the rest (wealth per head, influence, stability, liberty, education) stay each state's own */
export const BLOC_CATS: readonly RankCat[] = ['gdp', 'industry', 'population', 'army', 'navy'];

/** rnk-6: the dependencies whose foreign policy and army the overlord commands (every rung but the dominion, which
 *  decides its own wars, as Canada did) */
export function commandedSubjects(ctx: Ctx, id: StateId): StateId[] {
  const st = ctx.s.states[id];
  if (!st) return [];
  return st.vassals.filter((x) => ctx.s.states[x]?.overlord === id && ctx.exists(x) && ctx.s.states[x].tier !== 'insurgent' && autonomyOf(ctx, x) !== 'dominion');
}

const grade = (c: RankCat, v: number, m: number) => (m <= 0 ? 0 : Math.round((ROOT.has(c) ? (100 * Math.sqrt(v)) / Math.sqrt(m) : (100 * v) / m) * 10) / 10);

const worldMemo = new WeakMap<Ctx, WorldRanks>();
/** rnk-1..rnk-3, rnk-6: the whole world's values, grades and places, computed once per Ctx */
export function computeRanks(ctx: Ctx): WorldRanks {
  const hit = worldMemo.get(ctx);
  if (hit) return hit;
  const ids = rankedStates(ctx);
  const values = new Map<StateId, Record<RankCat, number>>();
  const max = Object.fromEntries(RANK_CATS.map((c) => [c, 0])) as Record<RankCat, number>;
  for (const id of ids) {
    const v = Object.fromEntries(RANK_CATS.map((c) => [c, categoryValue(ctx, id, c)])) as Record<RankCat, number>;
    values.set(id, v);
    for (const c of RANK_CATS) max[c] = Math.max(max[c], v[c]);
  }
  // rnk-6: a commanded dependency's hard values add to its overlord's; Power grades everyone on those sums
  const subjects = new Map(ids.map((id) => [id, commandedSubjects(ctx, id).filter((x) => values.has(x))]));
  const bloc = new Map<StateId, Record<RankCat, number>>();
  const blocMax = { ...max };
  for (const id of ids) {
    const b = { ...values.get(id)! };
    for (const x of subjects.get(id)!) for (const c of BLOC_CATS) b[c] += values.get(x)![c];
    bloc.set(id, b);
    for (const c of BLOC_CATS) blocMax[c] = Math.max(blocMax[c], b[c]);
  }
  const ranks = new Map<StateId, StateRanks>();
  for (const id of ids) {
    const v = values.get(id)!;
    const note = {} as Record<RankCat, number>;
    for (const c of RANK_CATS) note[c] = grade(c, v[c], max[c]);
    const value = {} as Record<RankCat, number>;
    for (const c of RANK_CATS) value[c] = Math.round(v[c] * 1000) / 1000;
    const own = { ...note };
    const withSubjects = { ...note };
    for (const c of BLOC_CATS) {
      own[c] = grade(c, v[c], blocMax[c]);
      withSubjects[c] = grade(c, bloc.get(id)![c], blocMax[c]);
    }
    const r: StateRanks = { year: ctx.date.year, value, note, pos: {}, power: Math.round(powerOf(ctx, withSubjects) * 100) / 100, score: Math.round(scoreOf(ctx, note)) };
    const subs = subjects.get(id)!;
    if (subs.length) {
      r.ownPower = Math.round(powerOf(ctx, own) * 100) / 100;
      r.blocNote = Object.fromEntries(BLOC_CATS.map((c) => [c, withSubjects[c]]));
      r.subjects = subs;
    }
    ranks.set(id, r);
  }
  const order = (f: (id: StateId) => number) => ids.slice().sort((a, b) => f(b) - f(a) || (a < b ? -1 : 1));
  const power = order((id) => ranks.get(id)!.power);
  power.forEach((id, i) => (ranks.get(id)!.pos.power = i + 1));
  order((id) => ranks.get(id)!.score).forEach((id, i) => (ranks.get(id)!.pos.score = i + 1));
  for (const c of RANK_CATS) order((id) => values.get(id)![c]).forEach((id, i) => (ranks.get(id)!.pos[c] = i + 1));
  const out = { ids, ranks, power };
  worldMemo.set(ctx, out);
  return out;
}

const loneMemo = new WeakMap<Ctx, Map<StateId, StateRanks>>();
/** a state's ranks: those kept in January; a state born during the year is graded alone against January's largest
 *  values (no places yet); a new game, the world's computed now */
export function ranksOf(ctx: Ctx, id: StateId): StateRanks | undefined {
  const st = ctx.s.states[id];
  if (!st) return undefined;
  if (st.ranks) return st.ranks;
  const tops = ctx.s.rankTops;
  if (!tops) return computeRanks(ctx).ranks.get(id);
  let m = loneMemo.get(ctx);
  if (!m) loneMemo.set(ctx, (m = new Map()));
  const hit = m.get(id);
  if (hit) return hit;
  const value = {} as Record<RankCat, number>;
  const note = {} as Record<RankCat, number>;
  for (const c of RANK_CATS) {
    const v = categoryValue(ctx, id, c);
    const top = Math.max(v, tops[c] ?? 0);
    value[c] = Math.round(v * 1000) / 1000;
    note[c] = top <= 0 ? 0 : Math.round((ROOT.has(c) ? (100 * Math.sqrt(v)) / Math.sqrt(top) : (100 * v) / top) * 10) / 10;
  }
  const r: StateRanks = { year: ctx.date.year, value, note, pos: {}, power: Math.round(powerOf(ctx, note) * 100) / 100, score: Math.round(scoreOf(ctx, note)) };
  m.set(id, r);
  return r;
}

/** rnk-1/rnk-3: January (and the first turn of an old save) — keep the ranks and the year's line of history */
export function rankingsYearly(ctx: Ctx): void {
  worldMemo.delete(ctx);
  sphereMemo.delete(ctx);
  const w = computeRanks(ctx);
  ctx.s.worldFlags.ranks = ctx.date.year;
  // the year's largest values, against which a state born during the year is graded
  const tops: Record<string, number> = {};
  for (const id of w.ids) for (const c of RANK_CATS) tops[c] = Math.max(tops[c] ?? 0, w.ranks.get(id)!.value[c]);
  ctx.s.rankTops = tops;
  const keepNotes = ctx.bal.rankings.historyNotesTop;
  for (const id of w.ids) {
    const st = ctx.s.states[id];
    const r = w.ranks.get(id)!;
    const prev = st.ranks;
    st.ranks = { ...r, prevPos: prev ? { ...prev.pos } : undefined };
    const h = (st.rankHistory ??= []);
    if (h.some((x) => x.year === ctx.date.year)) continue;
    const line: NonNullable<typeof st.rankHistory>[number] = { year: ctx.date.year, power: r.pos.power!, score: r.score, scorePos: r.pos.score! };
    if (r.pos.power! <= keepNotes || ctx.isPlayer(id)) line.notes = RANK_CATS.map((c) => Math.round(r.note[c]));
    // 0.19.7: the place in each category, for every state (the evolution of each one on the screen)
    line.pos = RANK_CATS.map((c) => r.pos[c] ?? 0);
    h.push(line);
    if (h.length > 80) h.splice(0, h.length - 80);
  }
}
