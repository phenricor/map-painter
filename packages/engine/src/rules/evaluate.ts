// Condition evaluator (docs/04 § 7.1). Pure reads.
import type { LawId } from '@mp/shared';
import { levelOf } from '../systems/lawbook';
import type { GameState, Government, Ideology, MovementKind, ReformId, StateId, Tier, TreatyType } from '@mp/shared';
import { compareDates, parseYearMonth, ERAS, sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { nationCores } from '../systems/nations';
import { prestigeRanking } from '../systems/rank';
import { ranksOf } from '../systems/rankings';
import { gdpGrowth, wageIndex } from '../systems/gdp';
import { overseasProvinces } from '../systems/colonize';
import { disputeBetween } from '../systems/mediation';
import { interestsOf, regionOf } from '../systems/regions';
import type { Rng } from '../rng';

export interface Bindings {
  $THIS?: string;
  $PLAYER?: string;
  $FROM?: string;
  $TARGET?: string;
  $PROVINCE?: string;
  $ANTAGONIST?: string;
  $CHARACTER?: string;
  $MOVEMENT?: string;
  $ALLY?: string;
  $RIVAL?: string;
  // spec 0.5.0 evt-2/evt-5: slots by role and by owner
  $OWN_PROVINCE?: string;
  $TARGET_PROVINCE?: string;
  $COLONY_PROVINCE?: string;
  $RULER?: string;
  $HEIR?: string;
  $MINISTER?: string;
}

export function bind(v: unknown, b: Bindings): unknown {
  if (typeof v === 'string' && v.startsWith('$')) {
    const r = (b as Record<string, string | undefined>)[v];
    return r ?? v;
  }
  return v;
}

export function resolveValue(v: unknown, ctx: Ctx, b: Bindings): number | string {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return bind(v, b) as string;
  if (Array.isArray(v) && v[0] === 'get') return getPath(String(v[1]), ctx, b);
  return NaN;
}

export function getPath(path: string, ctx: Ctx, b: Bindings): number {
  const parts = path.split('.');
  const s = ctx.s;
  if (parts[0] === 'world') {
    if (parts[1] === 'year') return s.meta.date.year;
    if (parts[1] === 'month') return s.meta.date.month;
    if (parts[1] === 'turn') return s.meta.turn;
    return NaN;
  }
  if (parts[0] === 'state') {
    const id = bind(parts[1], b) as string;
    const st = s.states[id];
    if (!st) return NaN;
    const field = parts.slice(2).join('.');
    switch (field) {
      case 'provinceCount':
        return ctx.provincesOf(id).length;
      case 'industryTotal':
        return ctx.industryTotal(id);
      case 'population':
        return ctx.population(id);
      case 'army.size':
        return st.army.size;
      case 'army.quality':
        return st.army.quality;
      case 'navy.ships':
        return st.navy.ships;
      case 'navy.quality':
        return st.navy.quality;
      case 'tech.industry':
        return st.tech.industry;
      case 'tech.military':
        return st.tech.military;
      case 'tech.naval':
        return st.tech.naval;
      case 'tech.admin':
        return st.tech.admin;
      default: {
        // spec 0.17.0 evi-8: internal politics
        const pv = politicsPath(ctx, id, field);
        if (pv !== undefined) return pv;
        const v = (st as unknown as Record<string, unknown>)[field];
        return typeof v === 'number' ? v : NaN;
      }
    }
  }
  if (parts[0] === 'province') {
    const id = ctx.resolveProvince(bind(parts[1], b) as string);
    const p = s.provinces[id];
    if (!p) return NaN;
    const v = (p as unknown as Record<string, unknown>)[parts[2]];
    return typeof v === 'number' ? v : NaN;
  }
  if (parts[0] === 'diplomacy' && parts[1] === 'relations') {
    const [a, bb] = parts[2].split(':');
    return ctx.relation(bind(a, b) as string, bind(bb, b) as string);
  }
  return NaN;
}

function politicsPath(ctx: Ctx, id: StateId, field: string): number | undefined {
  const st = ctx.s.states[id];
  const P = st.politics;
  const [head, key] = field.split('.');
  if (head === 'law') return levelOf(ctx, id, key as LawId);
  if (head === 'politics') {
    const lead = st.parliament?.cabinet[0] ? P?.parties.find((p) => p.id === st.parliament!.cabinet[0]) : undefined;
    switch (key) {
      case 'hasChamber':
        return st.parliament ? 1 : 0;
      case 'maxGrudge':
        return Math.max(0, ...(P?.groups ?? []).map((g) => g.grudge ?? 0));
      case 'threats':
        return (P?.groups ?? []).filter((g) => g.ladder).length;
      case 'leadCohesion':
        return lead?.cohesion ?? 0;
      case 'leadTrust':
        return lead?.trust ?? 0;
      case 'leadFatigue':
        return lead?.fatigue ?? 0;
      case 'leadLoyalty':
        return lead?.loyalty ?? 50;
    }
    return undefined;
  }
  if (head === 'grudge' || head === 'approval' || head === 'clout') {
    const gs = (P?.groups ?? []).filter((g) => g.type === key && !g.banned);
    if (!gs.length) return 0;
    if (head === 'clout') return gs.reduce((t, g) => t + g.clout, 0);
    return Math.max(...gs.map((g) => (head === 'grudge' ? g.grudge ?? 0 : g.approval)));
  }
  return undefined;
}

function stArg(v: unknown, b: Bindings): StateId {
  return bind(v, b) as StateId;
}

export function currentEraIndex(year: number): number {
  let idx = 0;
  ERAS.forEach((e, i) => {
    if (year >= e.year) idx = i;
  });
  return idx;
}

const ymCache = new Map<string, ReturnType<typeof parseYearMonth>>();
/** parsed "YYYY-MM" literals (conditions are re-evaluated every month) */
function ym(v: string): ReturnType<typeof parseYearMonth> {
  let d = ymCache.get(v);
  if (!d) ymCache.set(v, (d = parseYearMonth(v)));
  return d;
}

export function evaluate(c: unknown, ctx: Ctx, b: Bindings = {}, rng?: Rng): boolean {
  if (!Array.isArray(c) || c.length === 0) return false;
  const [op, ...a] = c as [string, ...unknown[]];
  const s: GameState = ctx.s;
  switch (op) {
    case 'and':
      return a.every((x) => evaluate(x, ctx, b, rng));
    case 'or':
      return a.some((x) => evaluate(x, ctx, b, rng));
    case 'not':
      return !evaluate(a[0], ctx, b, rng);
    case 'eq':
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      const x = resolveValue(a[0], ctx, b);
      const y = resolveValue(a[1], ctx, b);
      if (op === 'eq') return x === y;
      if (typeof x !== 'number' || typeof y !== 'number' || Number.isNaN(x) || Number.isNaN(y)) return false;
      return op === 'gt' ? x > y : op === 'gte' ? x >= y : op === 'lt' ? x < y : x <= y;
    }
    case 'owns': {
      const p = s.provinces[ctx.resolveProvince(bind(a[1], b) as string)];
      return !!p && p.owner === stArg(a[0], b);
    }
    case 'ownsAll': {
      const st = stArg(a[0], b);
      return (a[1] as string[]).every((pid) => s.provinces[ctx.resolveProvince(pid)]?.owner === st);
    }
    case 'ownsShare': {
      const st = stArg(a[0], b);
      const cores = nationCores(ctx, a[1] as string);
      if (cores.length === 0) return false;
      const owned = cores.filter((pid) => s.provinces[pid].owner === st).length;
      return owned / cores.length >= (a[2] as number);
    }
    case 'controls': {
      const p = s.provinces[ctx.resolveProvince(bind(a[1], b) as string)];
      return !!p && p.controller === stArg(a[0], b);
    }
    case 'religionShare': {
      const st = stArg(a[0], b);
      let tot = 0;
      let rel = 0;
      for (const pid of ctx.provincesOf(st)) {
        const p = s.provinces[pid];
        tot += p.population;
        rel += p.population * (p.religions[a[1] as string] ?? 0);
      }
      return tot > 0 && rel / tot >= (a[2] as number);
    }
    case 'provinceReligion':
      return s.provinces[ctx.resolveProvince(bind(a[0], b) as string)]?.religion === a[1];
    case 'provinceCulture':
      return s.provinces[ctx.resolveProvince(bind(a[0], b) as string)]?.culture === a[1];
    case 'stateReligion':
      return s.states[stArg(a[0], b)]?.stateReligion === a[1];
    case 'government':
      return ctx.exists(stArg(a[0], b)) && s.states[stArg(a[0], b)].government === (a[1] as Government);
    case 'rulingIdeology':
      return ctx.exists(stArg(a[0], b)) && s.states[stArg(a[0], b)].rulingIdeology === (a[1] as Ideology);
    case 'reform':
      return (s.states[stArg(a[0], b)]?.reforms[a[1] as ReformId] ?? 0) >= (a[2] as number);
    case 'flag': {
      const st = s.states[stArg(a[0], b)];
      return !!st && st.flags[a[1] as string] !== undefined;
    }
    case 'flagEq': {
      const st = s.states[stArg(a[0], b)];
      return !!st && st.flags[a[1] as string] === a[2];
    }
    case 'worldFlag':
      return s.worldFlags[a[0] as string] !== undefined;
    case 'atWar':
      return ctx.atWar(stArg(a[0], b));
    case 'atWarWith':
      return ctx.atWarWith(stArg(a[0], b), stArg(a[1], b));
    case 'atPeace':
      return ctx.exists(stArg(a[0], b)) && !ctx.atWar(stArg(a[0], b));
    case 'treaty': {
      const x = stArg(a[0], b);
      const y = stArg(a[1], b);
      const t = a[2] as TreatyType;
      if (t === 'vassalage') return s.states[y]?.overlord === x || s.states[x]?.overlord === y || ctx.hasTreaty(x, y, t);
      return ctx.hasTreaty(x, y, t);
    }
    case 'relations':
      return ctx.relation(stArg(a[0], b), stArg(a[1], b)) >= (a[2] as number);
    case 'tier':
      return ctx.exists(stArg(a[0], b)) && s.states[stArg(a[0], b)].tier === (a[1] as Tier);
    case 'prestigeRank': {
      const st = stArg(a[0], b);
      if (!ctx.exists(st)) return false;
      const rank = prestigeRanking(ctx).indexOf(st) + 1;
      return rank > 0 && rank <= (a[1] as number);
    }
    case 'rankPower':
    case 'rankCategory': {
      const st = stArg(a[0], b);
      if (!ctx.exists(st)) return false;
      const r = ranksOf(ctx, st);
      const pos = op === 'rankPower' ? r?.pos.power : r?.pos[a[1] as string];
      return pos !== undefined && pos <= (a[op === 'rankPower' ? 1 : 2] as number);
    }
    case 'gdpGrowth': {
      const st = stArg(a[0], b);
      const g = ctx.exists(st) ? gdpGrowth(ctx, st) : undefined;
      return g !== undefined && g >= (a[1] as number);
    }
    case 'wageIndex': {
      const st = stArg(a[0], b);
      return ctx.bal.features.gdp && ctx.exists(st) && wageIndex(ctx, st) >= (a[1] as number);
    }
    case 'exists':
      return ctx.exists(stArg(a[0], b));
    case 'independent': {
      const st = stArg(a[0], b);
      return ctx.exists(st) && !s.states[st].overlord;
    }
    case 'vassalOf': {
      const x = stArg(a[0], b);
      return ctx.exists(x) && s.states[x].overlord === stArg(a[1], b);
    }
    case 'formed': {
      const st = stArg(a[0 + 1], b);
      const nation = a[0] as string;
      const target = s.states[st];
      if (target && target.formedNation === nation && ctx.exists(st)) return true;
      // the state may have been renamed into the nation's new id
      const def = ctx.content.nations.find((n) => n.id === nation);
      if (def && ctx.exists(def.newStateId) && s.states[def.newStateId]?.formedNation === nation) {
        return s.states[def.newStateId].flags[`former_${st}`] !== undefined || def.newStateId === st;
      }
      return false;
    }
    case 'industryTotal':
      return ctx.industryTotal(stArg(a[0], b)) >= (a[1] as number);
    case 'avgLiteracy':
      return ctx.avgLiteracy(stArg(a[0], b)) >= (a[1] as number);
    case 'movementStrength': {
      const st = stArg(a[0], b);
      const kind = a[1] as MovementKind;
      let best = 0;
      for (const mid of s.states[st]?.movements ?? []) {
        const m = s.movements[mid];
        if (m && !m.dead && m.kind === kind) best = Math.max(best, m.strength);
      }
      return best >= (a[2] as number);
    }
    case 'movementGoal': {
      const m = s.movements[bind(a[0], b) as string];
      return !!m && !m.dead && m.goal === a[1];
    }
    case 'characterAlive': {
      const ch = s.characters[bind(a[0], b) as string];
      return !!ch && !ch.died;
    }
    case 'characterRole': {
      const ch = s.characters[bind(a[0], b) as string];
      return !!ch && !ch.died && ch.role === a[1];
    }
    case 'rulerHasTrait': {
      const st = s.states[stArg(a[0], b)];
      const r = st && s.characters[st.ruler];
      return !!r && r.traits.includes(a[1] as string);
    }
    case 'dateAfter':
      return compareDates(s.meta.date, ym(a[0] as string)) >= 0;
    case 'dateBefore':
      return compareDates(s.meta.date, ym(a[0] as string)) < 0;
    case 'colonyCount': {
      const st = stArg(a[0], b);
      let n = 0;
      for (const cid of sortedIds(s.exterior.colonies)) if (s.exterior.colonies[cid].owner === st) n++;
      // the colonies on the map: five provinces overseas count as one of the old abstract colonies
      n += Math.floor(overseasProvinces(ctx, st) / 5);
      return n >= (a[1] as number);
    }
    case 'era': {
      const idx = ERAS.findIndex((e) => e.id === a[0]);
      return currentEraIndex(s.meta.date.year) >= idx;
    }
    case 'stability':
      return (s.states[stArg(a[0], b)]?.stability ?? -999) >= (a[1] as number);
    case 'provinceCount':
      return ctx.provincesOf(stArg(a[0], b)).length >= (a[1] as number);
    case 'isPlayer':
      return ctx.isPlayer(stArg(a[0], b));
    case 'random':
      return rng ? rng.chance(a[0] as number) : false;
    // spec 0.5.0 (evt-1..evt-7)
    case 'inDispute':
      return !!disputeBetween(ctx, stArg(a[0], b), stArg(a[1], b));
    case 'borders': {
      const x = stArg(a[0], b);
      return ctx.exists(x) && ctx.neighbors(x).includes(stArg(a[1], b));
    }
    case 'provinceBorders': {
      const pid = ctx.resolveProvince(bind(a[0], b) as string);
      const st = stArg(a[1], b);
      return !!s.provinces[pid] && s.provinces[pid].owner !== st && ctx.adjacency(pid).some((n) => s.provinces[n]?.owner === st);
    }
    case 'coastal': {
      const st = stArg(a[0], b);
      return ctx.provincesOf(st).some((pid) => s.provinces[pid].port);
    }
    case 'provincePort':
      return !!s.provinces[ctx.resolveProvince(bind(a[0], b) as string)]?.port;
    case 'religiousMinority': {
      const p = s.provinces[ctx.resolveProvince(bind(a[0], b) as string)];
      return !!p && 1 - (p.religions[p.religion] ?? 0) >= (a[1] as number);
    }
    case 'sharesCulture': {
      const p = s.provinces[ctx.resolveProvince(bind(a[0], b) as string)];
      const st = s.states[stArg(a[1], b)];
      return !!p && !!st && p.culture === st.primaryCulture;
    }
    case 'characterHasTrait': {
      const ch = s.characters[bind(a[0], b) as string];
      return !!ch && !ch.died && ch.traits.includes(a[1] as string);
    }
    case 'movementSupports': {
      const m = s.movements[bind(a[0], b) as string];
      return !!m && !m.dead && m.supportProvinces.includes(ctx.resolveProvince(bind(a[1], b) as string));
    }
    case 'movementClaims': {
      const m = s.movements[bind(a[0], b) as string];
      const st = stArg(a[1], b);
      return !!m && !m.dead && !!m.culture && ctx.provincesOf(st).some((pid) => s.provinces[pid].culture === m.culture);
    }
    case 'lostWarRecently': {
      const t = s.states[stArg(a[0], b)]?.flags.lost_war;
      return typeof t === 'number' && s.meta.turn - t <= (a[1] as number);
    }
    case 'regionInterest': {
      const pid = ctx.resolveProvince(bind(a[1], b) as string);
      return !!s.provinces[pid] && interestsOf(ctx, stArg(a[0], b)).has(regionOf(ctx, pid));
    }
    case 'warScore': {
      const x = stArg(a[0], b);
      const y = stArg(a[1], b);
      for (const wid of sortedIds(s.wars)) {
        const w = s.wars[wid];
        if (w.attackers.includes(x) && w.defenders.includes(y)) return w.warScore >= (a[2] as number);
        if (w.defenders.includes(x) && w.attackers.includes(y)) return -w.warScore >= (a[2] as number);
      }
      return false;
    }
    default:
      return false;
  }
}
