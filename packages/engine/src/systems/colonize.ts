// Colonization of native lands (docs/11 § 9.2). Stateless native land (the X** states, flags.native) is not a war
// target: a state establishes a colony there, one province at a time, if it reaches it (by land or by sea), has
// interest in the region and has the technology the terrain asks for: the coast needs ocean sailing, the tropical
// interior quinine, equatorial land tropical medicine (its coast quinine). It costs treasury, takes 12 to 36 months
// and the natives resist. The new colony starts poor and restless and becomes a core only after 25 years.
import { ambitionsOf } from './ambitions';
import { lawFxOf, lawLock } from './lawbook';
import { commitmentAct } from './commitments';
import type { Colonization, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { interestsAtLeast, interestsOf, regionOf, regionName } from './regions';
import { reachZones } from './naval';
import { hasTech } from './research';
import { transferProvince } from './territory';

function hashIdx(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
  return h;
}

const regionDefs = new WeakMap<object, Map<string, string>>();
/** the concert area of a region of interest: since 0.14.0 a continent is its own area */
export function regionDef(ctx: Ctx, rid: string): { area: string } {
  let m = regionDefs.get(ctx.content);
  if (!m) {
    m = new Map(ctx.content.regions.map((r) => [r.id, r.area ?? r.id]));
    regionDefs.set(ctx.content, m);
  }
  return { area: m.get(rid) ?? 'europe' };
}

const latCache = new WeakMap<object, Map<string, number>>();
/** spec 0.14.0 geo-1: a province's climate by its latitude (tropical: attrition and the emigrant's climate; equatorial:
 *  fever) and its concert area (its continent) */
export function provinceDef(ctx: Ctx, pid: string): { tropical: boolean; equatorial: boolean; area: string } {
  let m = latCache.get(ctx.content);
  if (!m) latCache.set(ctx.content, (m = new Map(ctx.content.provinces.filter((p) => p.lonlat).map((p) => [p.id, p.lonlat![1]]))));
  const lat = Math.abs(m.get(pid) ?? 45);
  const g = ctx.bal.geography;
  return { tropical: lat < g.tropicalLat, equatorial: lat < g.equatorialLat, area: regionDef(ctx, regionOf(ctx, pid)).area };
}

export function isNativeLand(ctx: Ctx, pid: string): boolean {
  const o = ctx.s.provinces[pid]?.owner;
  return !!o && ctx.s.states[o]?.flags.native !== undefined;
}

/** concert area of a state's home (its capital's region) */
export function homeArea(ctx: Ctx, id: StateId): string {
  const st = ctx.s.states[id];
  return st ? provinceDef(ctx, st.capital).area : 'europe';
}

/** provinces held outside the state's home area: its colonial empire on the map */
export function overseasProvinces(ctx: Ctx, id: StateId): number {
  const home = homeArea(ctx, id);
  let n = 0;
  for (const pid of ctx.provincesOf(id)) if (provinceDef(ctx, pid).area !== home) n++;
  return n;
}

/** the technology the terrain asks for, by province (null: none) */
export function colonyTech(ctx: Ctx, pid: string): { tech: string; label: string } | null {
  const p = ctx.s.provinces[pid];
  const r = provinceDef(ctx, pid);
  const coast = !!p?.seaZone;
  if (r.equatorial) return coast ? { tech: 'quinine', label: 'Quinino' } : { tech: 'tropical_medicine', label: 'Medicina tropical' };
  if (r.tropical && !coast) return { tech: 'quinine', label: 'Quinino' };
  if (coast) return { tech: 'ocean_sail', label: 'Navegação oceânica' };
  return null;
}

export function colonyMonths(ctx: Ctx, id: StateId, pid: string): number {
  const b = ctx.bal.colonize;
  const p = ctx.s.provinces[pid];
  const r = provinceDef(ctx, pid);
  const base = r.equatorial ? (hasTech(ctx, id, 'tropical_medicine') ? b.monthsEquatorialMedicine : b.monthsEquatorial) : p?.seaZone ? b.monthsCoast : b.monthsInterior;
  // river steamers open the interior (docs/11 § 9.2)
  // spec 0.17.0 leg-1: the colonies law
  return Math.round(base * (!p?.seaZone && hasTech(ctx, id, 'river_steamer') ? b.riverFactor : 1) * Math.max(0.3, 1 - lawFxOf(ctx, id, 'colonize') / 100));
}

export function colonyCost(ctx: Ctx, pid: string): number {
  const p = ctx.s.provinces[pid];
  const b = ctx.bal.colonize;
  return Math.round(b.cost + b.costPerDev * (p?.development ?? 1) + b.costPerThousand * Math.min(2000, p?.population ?? 0));
}

export function colonizations(ctx: Ctx): Colonization[] {
  return (ctx.s.exterior.colonizations ??= []);
}

function maxColonies(ctx: Ctx, id: StateId): number {
  const t = ctx.s.states[id]?.tier;
  const b = ctx.bal.colonize;
  // the scramble (docs/03 § 9) makes every great power hurry
  return t === 'great_power' ? b.maxGreat + (ctx.s.exterior.scramble ? 2 : 0) : t === 'secondary' ? b.maxSecondary : b.maxMinor;
}

/** reaches the province: next to its own land, or its coast is within naval reach (dependencies: by land only) */
function reaches(ctx: Ctx, id: StateId, pid: string): boolean {
  for (const n of ctx.adjacency(pid)) if (ctx.s.provinces[n]?.owner === id) return true;
  if (ctx.s.states[id]?.overlord || ctx.s.states[id]?.sphereOf) return false;
  // only great powers colonize overseas beyond their own continent
  if (ctx.s.states[id]?.tier !== 'great_power' && provinceDef(ctx, pid).area !== homeArea(ctx, id)) return false;
  const z = ctx.s.provinces[pid]?.seaZone;
  return !!z && reachZones(ctx, id).has(z);
}

/** why `id` cannot colonize `pid` now, or null */
export function colonizeBlocked(ctx: Ctx, id: StateId, pid: string, checkMoney = true): string | null {
  const st = ctx.s.states[id];
  const p = ctx.s.provinces[pid];
  if (!st || !p || st.dead) return 'Província inválida.';
  if (!isNativeLand(ctx, pid)) return 'Só terras nativas sem Estado podem ser colonizadas.';
  if (st.tier === 'insurgent' || st.flags.rebel || st.flags.native !== undefined) return 'Este Estado não coloniza.';
  if (st.flags.isolated !== undefined) return 'Um país fechado não funda colônias.';
  // spec 0.17.0 leg-5: the colonies law
  const lock = lawLock(ctx, id, undefined, 'colonize', { port: !!p.seaZone });
  if (lock) return lock.text;
  const busy = colonizations(ctx).find((c) => c.province === pid);
  if (busy) return busy.state === id ? 'A colônia já está sendo estabelecida.' : `${ctx.stateName(busy.state)} já coloniza esta terra.`;
  if (!interestsAtLeast(ctx, id, 'low').has(regionOf(ctx, pid))) return `Sem interesse em ${regionName(ctx, regionOf(ctx, pid))}.`;
  if (!reaches(ctx, id, pid)) return 'Fora de alcance: precisa de fronteira por terra ou de alcance naval até a costa (dependências só por terra; além do próprio continente, só grandes potências).';
  const need = colonyTech(ctx, pid);
  if (need && !hasTech(ctx, id, need.tech)) return `Exige a tecnologia ${need.label}.`;
  const mine = colonizations(ctx).filter((c) => c.state === id).length;
  if (mine >= maxColonies(ctx, id)) return `No máximo ${maxColonies(ctx, id)} colônia(s) em curso ao mesmo tempo.`;
  if (checkMoney && st.treasury < colonyCost(ctx, pid)) return `Exige ${colonyCost(ctx, pid)} no tesouro.`;
  return null;
}

/** starts a colony; returns an error text or null */
export function startColony(ctx: Ctx, id: StateId, pid: string): string | null {
  const why = colonizeBlocked(ctx, id, pid);
  if (why) return why;
  const st = ctx.s.states[id];
  const cost = colonyCost(ctx, pid);
  st.treasury -= cost;
  colonizations(ctx).push({ state: id, province: pid, start: ctx.turn, until: ctx.turn + colonyMonths(ctx, id, pid), cost });
  ctx.chronicle('colony', [id], `${st.name} começa a estabelecer uma colônia em ${ctx.provinceName(pid)}.`, { province: pid }, 1);
  commitmentAct(ctx, id, 'colonize', regionOf(ctx, pid));
  return null;
}

export function abandonColony(ctx: Ctx, id: StateId, pid: string): boolean {
  const list = colonizations(ctx);
  const i = list.findIndex((c) => c.state === id && c.province === pid);
  if (i < 0) return false;
  list.splice(i, 1);
  ctx.s.states[id].prestige = Math.max(0, ctx.s.states[id].prestige - 2);
  return true;
}

/** monthly chance that the natives rise against a colony in progress */
export function resistChance(ctx: Ctx, c: Colonization): number {
  const p = ctx.s.provinces[c.province];
  const b = ctx.bal.colonize;
  const pop = Math.max(0.3, Math.min(2, (p?.population ?? 0) / 300));
  const arms = hasTech(ctx, c.state, 'breech_loader') ? 0.6 : 1;
  const r = provinceDef(ctx, c.province);
  // before tropical medicine, fever kills the settlers of equatorial land ("the white man's grave")
  const fever = r.equatorial ? (hasTech(ctx, c.state, 'tropical_medicine') ? 1 : b.fever) : 1;
  return b.resist * pop * arms * fever;
}

function complete(ctx: Ctx, c: Colonization): void {
  const st = ctx.s.states[c.state];
  const p = ctx.s.provinces[c.province];
  const b = ctx.bal.colonize;
  const region = regionOf(ctx, c.province);
  transferProvince(ctx, c.province, c.state);
  p.cores = p.cores.filter((x) => ctx.s.states[x]?.flags.native === undefined);
  p.unrest = Math.max(p.unrest, b.startUnrest);
  p.colonizedAt = ctx.turn;
  st.prestige += 2;
  st.infamy = Math.min(100, st.infamy + b.infamy);
  // small regional infamy: only the powers with interest in the region resent it (docs/11 § 9.2)
  for (const x of ctx.horizon(c.state)) {
    if (x === c.state || !ctx.exists(x)) continue;
    const X = ctx.s.states[x];
    if (X.tier !== 'great_power' || !interestsOf(ctx, x).has(region)) continue;
    ctx.addRelation(c.state, x, -b.relations);
  }
  ctx.chronicle('colony', [c.state], `${st.name} estabelece a colônia de ${p.name} (${regionName(ctx, region)}).`, { province: c.province }, 2);
  if (ctx.isPlayer(c.state)) ctx.ticker(`Colônia estabelecida em ${p.name}.`, { kind: 'province', id: c.province }, 2);
}

/** Monthly: progress, native resistance, completion; yearly cores; AI colonizers. */
export function colonizeMonthly(ctx: Ctx): void {
  const list = colonizations(ctx);
  if (list.length) {
    const rng = ctx.rng('colonize');
    const keep: Colonization[] = [];
    for (const c of list) {
      const st = ctx.s.states[c.state];
      if (!st || !ctx.exists(c.state) || !isNativeLand(ctx, c.province)) continue;
      if (rng.chance(resistChance(ctx, c))) {
        if (rng.chance(ctx.bal.colonize.failShare)) {
          ctx.chronicle('colony', [c.state], `Os nativos de ${ctx.provinceName(c.province)} expulsam os colonos de ${st.name}.`, { province: c.province }, 1);
          if (ctx.isPlayer(c.state)) ctx.ticker(`A colônia em ${ctx.provinceName(c.province)} foi destruída pelos nativos.`, { kind: 'province', id: c.province }, 2);
          st.prestige = Math.max(0, st.prestige - 3);
          continue;
        }
        c.until += 6;
        if (ctx.isPlayer(c.state)) ctx.ticker(`Resistência nativa em ${ctx.provinceName(c.province)}: a colônia atrasa seis meses.`, { kind: 'province', id: c.province }, 1);
      }
      if (ctx.turn >= c.until) complete(ctx, c);
      else keep.push(c);
    }
    ctx.s.exterior.colonizations = keep;
  }
  if (ctx.date.month === 1) coresYearly(ctx);
  aiColonize(ctx);
}

function coresYearly(ctx: Ctx): void {
  const years = ctx.bal.colonize.coreYears * 12;
  for (const pid in ctx.s.provinces) {
    const p = ctx.s.provinces[pid];
    if (p.colonizedAt === undefined || ctx.turn - p.colonizedAt < years) continue;
    if (!p.cores.includes(p.owner)) p.cores.push(p.owner);
    p.colonizedAt = undefined;
  }
}

/** candidate native provinces for `id`, best first (development, people, a land border) */
export function colonyTargets(ctx: Ctx, id: StateId, limit = 8): string[] {
  const out: { pid: string; score: number }[] = [];
  const interests = interestsAtLeast(ctx, id, 'low');
  for (const x of nativeStates(ctx)) {
    for (const pid of ctx.provincesOf(x)) {
      if (!interests.has(regionOf(ctx, pid))) continue;
      if (colonizeBlocked(ctx, id, pid, false)) continue;
      const p = ctx.s.provinces[pid];
      let border = 0;
      for (const n of ctx.adjacency(pid)) if (ctx.s.provinces[n]?.owner === id) border = 3;
      out.push({ pid, score: p.development * 2 + p.population / 300 + border + (p.port ? 1 : 0) });
    }
  }
  return out.sort((a, b) => b.score - a.score || (a.pid < b.pid ? -1 : 1)).slice(0, limit).map((x) => x.pid);
}

// ------------------------------------------------------------------ the Colonies tab (spec 0.5.0 con-10)
/** risk of a colony in progress in four steps, from the monthly chance the natives rise; the word names the danger */
export function colonyRisk(ctx: Ctx, c: Colonization): { level: number; label: string; chance: number } {
  const p = resistChance(ctx, c);
  const level = p < 0.01 ? 1 : p < 0.025 ? 2 : p < 0.05 ? 3 : 4;
  const r = provinceDef(ctx, c.province);
  const fever = r.equatorial && !hasTech(ctx, c.state, 'tropical_medicine');
  return { level, label: fever ? 'febre' : 'nativos', chance: p };
}

/** a short reason for a blocked target tile */
function shortReason(why: string): string {
  if (why.startsWith('Fora de alcance')) return 'fora do alcance';
  if (why.startsWith('Exige a tecnologia')) return why.replace('Exige a tecnologia ', 'exige ').replace(/\.$/, '');
  if (why.startsWith('Exige ')) return 'falta tesouro';
  if (why.startsWith('No máximo')) return 'colônias demais em curso';
  if (why.startsWith('Sem interesse')) return 'sem interesse no continente';
  return why.replace(/\.$/, '');
}

export interface ColonyCandidate {
  pid: string;
  cost: number;
  months: number;
  /** full reason (null: can colonize now) */
  blocked: string | null;
  /** the reason in a few words, for the tile */
  short: string | null;
}

/** Targets for the Colonies tab: the best `colonyTargets` (blocked only by money or by colonies in progress), then
 * the nearest blocked native lands in the regions of interest, each with the reason in one line. */
export function colonyCandidates(ctx: Ctx, id: StateId, limit = 6): ColonyCandidate[] {
  const out: ColonyCandidate[] = [];
  const open = colonyTargets(ctx, id, limit);
  for (const pid of open) {
    const why = colonizeBlocked(ctx, id, pid);
    out.push({ pid, cost: colonyCost(ctx, pid), months: colonyMonths(ctx, id, pid), blocked: why, short: why ? shortReason(why) : null });
  }
  const interests = interestsAtLeast(ctx, id, 'low');
  const seen = new Set(open);
  const blocked: { pid: string; why: string; score: number }[] = [];
  for (const x of nativeStates(ctx)) {
    for (const pid of ctx.provincesOf(x)) {
      if (seen.has(pid) || !interests.has(regionOf(ctx, pid))) continue;
      const why = colonizeBlocked(ctx, id, pid, false);
      if (!why || why.includes('já está sendo')) continue;
      const p = ctx.s.provinces[pid];
      blocked.push({ pid, why, score: p.development * 2 + p.population / 300 + (p.port ? 1 : 0) });
    }
  }
  blocked.sort((a, b) => b.score - a.score || (a.pid < b.pid ? -1 : 1));
  for (const b of blocked.slice(0, Math.max(2, limit - out.length))) out.push({ pid: b.pid, cost: colonyCost(ctx, b.pid), months: colonyMonths(ctx, id, b.pid), blocked: b.why, short: shortReason(b.why) });
  return out;
}

function nativeStates(ctx: Ctx): StateId[] {
  return ctx.liveStates().filter((x) => ctx.s.states[x].flags.native !== undefined);
}

function aiColonize(ctx: Ctx): void {
  const every = ctx.bal.colonize.aiEveryMonths;
  for (const id of ctx.liveStates()) {
    if ((ctx.turn + hashIdx(id)) % every !== 0) continue;
    if (ctx.isPlayer(id) && !ctx.s.meta.autopilot) continue;
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent' || st.flags.rebel || st.flags.native !== undefined || st.flags.tribal !== undefined) continue;
    if (st.flags.isolated !== undefined || ctx.atWar(id) || st.treasury <= 0) continue;
    if (colonizations(ctx).filter((c) => c.state === id).length >= maxColonies(ctx, id)) continue;
    const colonialAmb = ambitionsOf(ctx, id).some((a) => a.field === 'colonial');
    const eager = colonialAmb || st.flags.manifest_destiny !== undefined || (ctx.s.exterior.scramble && st.tier === 'great_power') ? 0.85 : st.tier === 'great_power' ? 0.6 : 0.4;
    if (!ctx.rng(`colonize-ai/${id}`).chance(eager)) continue;
    // fever: without tropical medicine only a colonial ambition risks equatorial land
    const fever = !hasTech(ctx, id, 'tropical_medicine') && !colonialAmb;
    for (const pid of colonyTargets(ctx, id, 6)) {
      if (fever && provinceDef(ctx, pid).equatorial) continue;
      // keep a reserve: never more than half the treasury on one colony
      if (colonyCost(ctx, pid) * 2 > st.treasury) continue;
      if (!startColony(ctx, id, pid)) break;
    }
  }
}
