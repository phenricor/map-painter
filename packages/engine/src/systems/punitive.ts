// Spec 0.10.0 gue-1..gue-5: punitive war and punitive peace. A side may devastate the enemy land it occupies: its
// infrastructure, industry and development fall month by month, the devastator loots, and the target sinks in the
// rankings; without a justification it costs three times the infamy. Every province keeps its peak, and rebuilding up
// to it is cheaper. A peace may limit the loser for 10 to 20 years (army, navy, a demilitarized border, reparations);
// the loser may rearm in secret and be found out. Revanchism, against one state, rises with a hard peace and fades
// with time.
import type { PeaceTerm, ProvinceId, StateId, Treaty, War } from '@mp/shared';
import { addMonths } from '@mp/shared';
import type { Ctx } from '../ctx';
import { marginalRevenue, provinceProduction } from './economy';
import { interestsAtLeast, regionOf } from './regions';
import { moveOpinion, opinionOf } from './opinion';
import { rivalsOf } from './rivals';
import { ranksOf } from './rankings';
import { grantCb } from './diplomacy';
import { gdpMoney } from './gdp';
import { openScriptedCrisis } from './crises';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
export const punitiveOn = (ctx: Ctx) => !!ctx.bal.features.punitive;

// ------------------------------------------------------------------------------------------------ gue-1/gue-2

/** the enemies of `by` in war `w` */
function enemiesIn(w: War, by: StateId): StateId[] {
  return w.attackers.includes(by) ? w.defenders : w.defenders.includes(by) ? w.attackers : [];
}

/** the enemy provinces `by` occupies in `w` */
export function occupiedBy(ctx: Ctx, w: War, by: StateId): ProvinceId[] {
  const enemies = new Set(enemiesIn(w, by));
  const out: ProvinceId[] = [];
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    if (p.controller === by && enemies.has(p.owner)) out.push(pid);
  }
  return out;
}

/** gue-2: is devastating `target`'s land justified for `by` in `w`? With the reason, either way */
export function devastationJustified(ctx: Ctx, w: War, by: StateId, target: StateId): { ok: boolean; why: string } {
  if (w.defenders.includes(by) && w.attackers.includes(target)) return { ok: true, why: `${ctx.stateName(target)} declarou a guerra` };
  const theirs = w.devastated?.[target] ?? [];
  if (theirs.some((pid) => ctx.s.provinces[pid]?.owner === by)) return { ok: true, why: `retaliação: ${ctx.stateName(target)} devastou terras nossas` };
  if (ctx.s.diplomacy.casusBelli.some((c) => c.from === by && c.to === target && (c.type === 'revanche' || c.type === 'treaty_violation' || c.type === 'congress'))) return { ok: true, why: 'temos causa de revanche ou de violação de tratado' };
  if (w.goals.some((g) => g.kind === 'enforce' && g.by === by && g.target === target)) return { ok: true, why: 'a guerra impõe uma decisão de congresso' };
  return { ok: false, why: w.attackers.includes(by) ? 'sem justificativa: você declarou a guerra' : 'sem justificativa' };
}

/** the month's toll on one province under devastation: the levels that fall now (and the development lost so far) */
function monthToll(ctx: Ctx, pid: ProvinceId): { infrastructure: number; industry: number; development: number } {
  const b = ctx.bal.devastation;
  const p = ctx.s.provinces[pid];
  const months = (p.devastation?.months ?? 0) + 1;
  const dev = p.devastation?.dev ?? 0;
  return {
    infrastructure: months % b.infraEvery === 0 && p.infrastructure > 0 ? 1 : 0,
    industry: months % b.industryEvery === 0 && p.industry > 0 ? 1 : 0,
    development: months % b.devEvery === 0 && dev < b.devMaxPerWar && p.development > b.devFloor ? 1 : 0,
  };
}

/** gue-6: what one month of devastation costs and yields, for the screen (per province and in all) */
export function devastationPreview(ctx: Ctx, w: War, by: StateId, pids?: ProvinceId[]) {
  const b = ctx.bal.devastation;
  const list = (pids ?? occupiedBy(ctx, w, by)).filter((pid) => occupiedBy(ctx, w, by).includes(pid));
  const byTarget = new Map<StateId, ProvinceId[]>();
  for (const pid of list) {
    const o = ctx.s.provinces[pid].owner;
    byTarget.set(o, [...(byTarget.get(o) ?? []), pid]);
  }
  const targets = [...byTarget.entries()].map(([t, ps]) => ({ target: t, name: ctx.stateName(t), provinces: ps.length, ...devastationJustified(ctx, w, by, t) }));
  // a year at this pace: the levels that fall and their infamy
  let infamy = 0;
  for (const [t, ps] of byTarget) {
    const k = devastationJustified(ctx, w, by, t).ok ? b.justified : 1;
    for (const pid of ps) {
      const p = ctx.s.provinces[pid];
      const lv = { infrastructure: Math.min(p.infrastructure, Math.floor(12 / b.infraEvery)), industry: Math.min(p.industry, Math.floor(12 / b.industryEvery)), development: p.development > b.devFloor ? 1 : 0 };
      infamy += k * (lv.infrastructure * b.infamy.infrastructure + lv.industry * b.infamy.industry + lv.development * b.infamy.development);
    }
  }
  return { provinces: list.length, targets, infamyYear: r1(infamy), lootCap: r1(Math.max(0, ctx.s.states[by]?.income ?? 0) * b.lootCapMonths), looted: r1(w.loot?.[by] ?? 0) };
}

/** gue-1: give or withdraw the order (all the occupied land, or the provinces named) */
export function setDevastation(ctx: Ctx, by: StateId, warId: string, on: boolean, all?: boolean, provinces?: ProvinceId[]): string | null {
  if (!punitiveOn(ctx)) return 'A guerra punitiva está desligada nesta partida.';
  const w = ctx.s.wars[warId];
  if (!w || (!w.attackers.includes(by) && !w.defenders.includes(by))) return 'Você não está nessa guerra.';
  const d = (w.devastate ??= {});
  if (!on) {
    delete d[by];
    for (const pid of ctx.provinceIds()) if (ctx.s.provinces[pid].devastation?.by === by && ctx.s.provinces[pid].devastation?.war === warId) delete ctx.s.provinces[pid].devastation;
    return null;
  }
  const occ = occupiedBy(ctx, w, by);
  const named = (provinces ?? []).filter((p) => occ.includes(p));
  if (!all && !named.length) return 'Escolha províncias inimigas que você ocupa.';
  d[by] = all ? { all: true } : { provinces: named };
  return null;
}

/** monthly: the orders become ruin, loot, infamy and grudges */
export function devastationMonthly(ctx: Ctx): void {
  if (!punitiveOn(ctx)) return;
  const b = ctx.bal.devastation;
  for (const wid of Object.keys(ctx.s.wars).sort()) {
    const w = ctx.s.wars[wid];
    if (w.civil) continue;
    aiDevastation(ctx, w);
    for (const by of Object.keys(w.devastate ?? {}).sort()) {
      const order = w.devastate![by];
      const occ = occupiedBy(ctx, w, by);
      const list = order.all ? occ : (order.provinces ?? []).filter((p) => occ.includes(p));
      for (const pid of list) devastateOne(ctx, w, by, pid);
    }
  }
  // the devastation of provinces no longer held ends
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    const d = p.devastation;
    if (d && (!ctx.s.wars[d.war] || p.controller !== d.by)) delete p.devastation;
  }
  void b;
}

function devastateOne(ctx: Ctx, w: War, by: StateId, pid: ProvinceId): void {
  const b = ctx.bal.devastation;
  const p = ctx.s.provinces[pid];
  const target = p.owner;
  const first = !p.devastation || p.devastation.war !== w.id;
  if (first) {
    // gue-3: the peak before the first devastation, the level rebuilding returns to at a discount
    const pk = (p.peak ??= { industry: p.industry, infrastructure: p.infrastructure, development: p.development });
    pk.industry = Math.max(pk.industry, p.industry);
    pk.infrastructure = Math.max(pk.infrastructure, p.infrastructure);
    pk.development = Math.max(pk.development, p.development);
    p.devastation = { war: w.id, by, months: 0, dev: 0, since: ctx.turn };
    p.poverty = clamp((p.poverty ?? 0) + b.poverty, 0, 100);
    const list = ((w.devastated ??= {})[by] ??= []);
    if (!list.includes(pid)) list.push(pid);
    moveOpinion(ctx, target, b.targetOpinion, `${ctx.stateName(by)} devasta ${p.name}`);
    addRevanchism(ctx, target, by, ctx.bal.limits.revanchism.perDevastated);
  }
  const toll = monthToll(ctx, pid);
  p.devastation!.months++;
  p.devastatedAt = ctx.turn;
  const levels = toll.infrastructure + toll.industry + toll.development;
  if (!levels) return;
  const before = provinceProduction(ctx, pid);
  p.infrastructure -= toll.infrastructure;
  p.industry -= toll.industry;
  p.development -= toll.development;
  p.devastation!.dev += toll.development;
  // the works under way are lost; a railway below the line leaves the network
  const owner = ctx.s.states[target];
  if (owner) owner.investments = owner.investments.filter((i) => i.province !== pid);
  if (toll.infrastructure && p.infrastructure < b.railBelow) ctx.railChanged(target);
  // loot: months of the taxes the levels yielded, up to a cap per war
  const after = provinceProduction(ctx, pid);
  const lost = Math.max(0, marginalRevenue(ctx, target, pid, before - after));
  const cap = Math.max(0, ctx.s.states[by].income) * b.lootCapMonths;
  const had = w.loot?.[by] ?? 0;
  const take = r1(Math.max(0, Math.min(lost * b.lootMonths, cap - had)));
  if (take > 0) {
    ctx.s.states[by].treasury = r1(ctx.s.states[by].treasury + take);
    (w.loot ??= {})[by] = r1(had + take);
  }
  // gue-2: the infamy, the neighbours' and interested powers' anger, the prestige of an unjust devastation
  const just = devastationJustified(ctx, w, by, target);
  const infamy = (toll.infrastructure * b.infamy.infrastructure + toll.industry * b.infamy.industry + toll.development * b.infamy.development) * (just.ok ? b.justified : 1);
  ctx.s.states[by].infamy = clamp(ctx.s.states[by].infamy + infamy, 0, 100);
  const region = regionOf(ctx, pid);
  const angry = new Set<StateId>(ctx.neighbors(target));
  for (const x of ctx.liveStates()) if (x !== by && x !== target && interestsAtLeast(ctx, x, 'high').has(region)) angry.add(x);
  for (const x of [...angry].sort()) if (x !== by && x !== target && ctx.exists(x)) ctx.addRelation(x, by, -b.relationsPerLevel * levels);
  if (!just.ok) {
    ctx.s.states[by].prestige = Math.max(0, ctx.s.states[by].prestige - b.prestigePerLevel * levels);
    // a pacifist people will not have it
    if (opinionOf(ctx, by) < -ctx.bal.opinion.hawkish) ctx.s.states[by].legitimacy = clamp(ctx.s.states[by].legitimacy - 1, 0, 100);
  }
}

/** gue-6: the AI devastates when justified, or a declared rival close to it in Power while its infamy is low */
function aiDevastation(ctx: Ctx, w: War): void {
  const b = ctx.bal.devastation;
  for (const by of [...w.attackers, ...w.defenders]) {
    if (ctx.isPlayer(by) || w.devastate?.[by]) continue;
    const st = ctx.s.states[by];
    if (!st || !occupiedBy(ctx, w, by).length) continue;
    const enemies = enemiesIn(w, by);
    const pick = enemies.find((t) => {
      if (devastationJustified(ctx, w, by, t).ok) return true;
      if (!rivalsOf(ctx, by).includes(t) || st.infamy >= b.aiInfamyMax) return false;
      const a = ranksOf(ctx, by)?.pos.power;
      const c = ranksOf(ctx, t)?.pos.power;
      return a !== undefined && c !== undefined && Math.abs(a - c) <= b.aiRivalPlaces;
    });
    if (pick) (w.devastate ??= {})[by] = { provinces: occupiedBy(ctx, w, by).filter((pid) => ctx.s.provinces[pid].owner === pick) };
  }
}

// ------------------------------------------------------------------------------------------------ gue-3

/** January: the peak of each devastated province, and the development that grows back toward it (only provinces
 *  once devastated keep a peak; the war's devastation mark goes when the war ends) */
export function peaksYearly(ctx: Ctx): void {
  if (!punitiveOn(ctx)) return;
  const b = ctx.bal.devastation;
  const wars = new Set(Object.keys(ctx.s.wars));
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    if (p.devastation && !wars.has(p.devastation.war)) delete p.devastation;
    const pk = p.peak;
    if (!pk) continue;
    pk.industry = Math.max(pk.industry, p.industry);
    pk.infrastructure = Math.max(pk.infrastructure, p.infrastructure);
    pk.development = Math.max(pk.development, p.development);
    if (p.development < pk.development && !p.devastation && ctx.date.year % b.devRegrowYears === 0) p.development = Math.min(pk.development, p.development + 1);
  }
}

/** gue-3: works that rebuild up to the peak cost less and take less time */
export function rebuildFactor(ctx: Ctx, pid: ProvinceId, kind: string): { cost: number; time: number } {
  const p = ctx.s.provinces[pid];
  const pk = p?.peak;
  if (!punitiveOn(ctx) || !pk) return { cost: 1, time: 1 };
  const below = kind === 'industry' ? p.industry < pk.industry : kind === 'railway' ? p.infrastructure < pk.infrastructure : kind === 'port' ? p.development < pk.development : false;
  return below ? { cost: ctx.bal.devastation.rebuildCost, time: ctx.bal.devastation.rebuildTime } : { cost: 1, time: 1 };
}

// ------------------------------------------------------------------------------------------------ gue-4

const per5 = (years: number) => Math.max(0, (years - 10) / 5);

/** gue-4: the war-score cost of a limiting term */
export function limitTermCost(ctx: Ctx, t: PeaceTerm): number {
  const L = ctx.bal.limits;
  switch (t.kind) {
    case 'limit_army':
      return Math.round((L.armyCost + L.armyPer5 * (1 + per5(t.years))) * (t.share === 0.25 ? L.armyHarsh : 1));
    case 'limit_navy':
      return Math.round(L.navyCost + L.navyPer5 * (1 + per5(t.years)));
    case 'demilitarize':
      return L.demilCost + L.demilMax;
    case 'reparations':
      return Math.round(L.reparationsCost + L.reparationsPerPct * t.pct + L.reparationsPer5 * (1 + per5(t.years)));
    default:
      return 0;
  }
}

/** the limitation treaty that binds `id`, if any */
export function limitationOf(ctx: Ctx, id: StateId): Treaty | undefined {
  return ctx.s.diplomacy.treaties.find((t) => t.type === 'limitation' && t.members[0] === id);
}

/** gue-4: the army and navy caps a state lives under (undefined: none); a secret rearmament ignores them */
export function armyCap(ctx: Ctx, id: StateId): number | undefined {
  const t = limitationOf(ctx, id);
  return t?.limits?.army !== undefined && !ctx.s.states[id]?.secretRearm ? t.limits.army : undefined;
}
export function navyCap(ctx: Ctx, id: StateId): number | undefined {
  const t = limitationOf(ctx, id);
  return t?.limits?.navy !== undefined && !ctx.s.states[id]?.secretRearm ? t.limits.navy : undefined;
}
/** gue-4: no mobilization while an army limit lasts (a secret rearmament included: it would be seen) */
export function mobilizationBlocked(ctx: Ctx, id: StateId): boolean {
  return limitationOf(ctx, id)?.limits?.army !== undefined;
}

/** gue-4/gue-5: apply the limiting terms of a peace: one limitation treaty, guaranteed by the winners */
export function applyLimitTerms(ctx: Ctx, terms: PeaceTerm[], winners: StateId[], loser: StateId, armyBefore: number, navyBefore: number): void {
  const lim = terms.filter((t) => t.kind === 'limit_army' || t.kind === 'limit_navy' || t.kind === 'demilitarize' || t.kind === 'reparations');
  if (!lim.length || !ctx.exists(loser)) return;
  const L = ctx.bal.limits;
  const years = Math.max(...lim.map((t) => ('years' in t ? t.years : 10)));
  const limits: NonNullable<Treaty['limits']> = {};
  for (const t of lim) {
    if (t.kind === 'limit_army') limits.army = Math.round(armyBefore * t.share * 10) / 10;
    if (t.kind === 'limit_navy') limits.navy = Math.max(1, Math.round(navyBefore * L.navyShare));
    if (t.kind === 'demilitarize') limits.demilitarized = ctx.provincesOf(loser).filter((pid) => ctx.adjacency(pid).some((n) => winners.includes(ctx.s.provinces[n]?.owner)));
    if (t.kind === 'reparations') limits.reparations = clamp(t.pct, 1, 5);
  }
  const guarantors = winners.filter((x) => ctx.exists(x));
  const tr: Treaty = { id: ctx.uid('trt'), type: 'limitation', members: [loser, ...guarantors], started: { ...ctx.date }, expires: addMonths(ctx.date, years * 12), years, limits };
  ctx.s.diplomacy.treaties.push(tr);
  // the demilitarized border: no fortress, no barracks
  for (const pid of limits.demilitarized ?? []) {
    const p = ctx.s.provinces[pid];
    p.fortLevel = 0;
    delete p.barracks;
  }
  const st = ctx.s.states[loser];
  if (limits.army !== undefined && st.army.size > limits.army) st.army.size = limits.army;
  if (limits.navy !== undefined && st.navy.ships > limits.navy) st.navy.ships = limits.navy;
  if (limits.army !== undefined) st.army.mobilized = false;
  const R = L.revanchism;
  for (const w of guarantors) addRevanchism(ctx, loser, w, R.perLimit * lim.filter((t) => t.kind !== 'reparations').length + R.perReparationPct * (limits.reparations ?? 0));
  ctx.chronicle('news', [loser, ...guarantors], `${st.name} aceita limites por ${years} anos: ${[limits.army !== undefined ? `exército de até ${limits.army} mil` : '', limits.navy !== undefined ? `até ${limits.navy} navios` : '', limits.demilitarized?.length ? 'fronteira desmilitarizada' : '', limits.reparations ? `reparações de ${limits.reparations}% do PIB ao ano` : ''].filter(Boolean).join(', ')}.`, {}, 3);
}

/** January: reparations, the chance a secret rearmament is found out, the end of the limits */
export function limitsYearly(ctx: Ctx): void {
  if (!punitiveOn(ctx)) return;
  const L = ctx.bal.limits;
  for (const t of ctx.s.diplomacy.treaties.filter((x) => x.type === 'limitation')) {
    const [loser, ...guarantors] = t.members;
    const st = ctx.s.states[loser];
    const live = guarantors.filter((g) => ctx.exists(g));
    // it ends when no guarantor is left a great power
    if (!st || !ctx.exists(loser) || !live.some((g) => ctx.s.states[g].tier === 'great_power')) {
      ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((x) => x.id !== t.id);
      if (st) delete st.secretRearm;
      continue;
    }
    // reparations: a share of the GDP, shared by the guarantors; what is not in the treasury becomes debt
    if (t.limits?.reparations && live.length) {
      const due = r1((gdpMoney(ctx, loser) * t.limits.reparations) / 100);
      const paid = Math.min(Math.max(0, st.treasury), due);
      st.treasury = r1(st.treasury - paid);
      st.debt = r1(st.debt + (due - paid));
      for (const g of live) ctx.s.states[g].treasury = r1(ctx.s.states[g].treasury + due / live.length);
    }
    // a secret rearmament: 20% a year, +5% for each 10% above the cap
    if (st.secretRearm && t.limits && !t.limits.discovered) {
      const over = t.limits.army ? Math.max(0, st.army.size / t.limits.army - 1) : 0;
      const p = L.detectBase + L.detectPer10 * Math.floor(over * 10);
      if (ctx.rng(`rearm:${loser}:${ctx.date.year}`).chance(p)) {
        t.limits.discovered = true;
        st.infamy = clamp(st.infamy + L.violationInfamy, 0, 100);
        for (const g of live) grantCb(ctx, g, loser, 'treaty_violation', 60);
        openScriptedCrisis(ctx, 'treaty_violation', live[0], loser);
        ctx.chronicle('news', [loser, ...live], `Descoberto: ${st.name} rearma-se em segredo, violando o tratado.`, {}, 3);
      }
    }
  }
}

/** gue-4: the risk a secret rearmament runs each year (for the screen) */
export function rearmRisk(ctx: Ctx, id: StateId): number {
  const t = limitationOf(ctx, id);
  const st = ctx.s.states[id];
  if (!t?.limits || !st) return 0;
  const over = t.limits.army ? Math.max(0, st.army.size / t.limits.army - 1) : 0;
  return Math.round((ctx.bal.limits.detectBase + ctx.bal.limits.detectPer10 * Math.floor(over * 10)) * 100);
}

export function setSecretRearm(ctx: Ctx, id: StateId, on: boolean): string | null {
  const st = ctx.s.states[id];
  if (!st) return 'Estado inválido.';
  if (on && !limitationOf(ctx, id)) return 'Nenhum tratado limita o seu exército.';
  if (on) st.secretRearm = true;
  else delete st.secretRearm;
  return null;
}

// ------------------------------------------------------------------------------------------------ gue-5

export function revanchismOf(ctx: Ctx, id: StateId, against: StateId): number {
  return ctx.s.states[id]?.revanchism?.[against] ?? 0;
}

export function addRevanchism(ctx: Ctx, id: StateId, against: StateId, v: number): void {
  const st = ctx.s.states[id];
  if (!punitiveOn(ctx) || !st || id === against || !v) return;
  const r = (st.revanchism ??= {});
  r[against] = Math.round(clamp((r[against] ?? 0) + v, 0, 100));
}

/** gue-5: what a peace adds to the loser's revanchism (the screen's forecast and the peace itself) */
export function peaceRevanchism(ctx: Ctx, terms: PeaceTerm[], loser: StateId, cost: number): number {
  const R = ctx.bal.limits.revanchism;
  let v = cost >= ctx.bal.war.hardPeace ? R.hardPeace : 0;
  for (const t of terms) {
    if (t.kind === 'limit_army' || t.kind === 'limit_navy' || t.kind === 'demilitarize') v += R.perLimit;
    if (t.kind === 'reparations') v += R.perReparationPct * t.pct;
    if (t.kind === 'province' && ctx.s.provinces[t.province]?.cores.includes(loser)) v += R.perCore;
  }
  return Math.min(100, v);
}

/** January: revanchism fades (faster with good relations), pushes the opinion and the nationalists, keeps the
 *  revanche casus belli alive while it lasts above the line, and the AI rearms in secret when it burns */
export function revanchismYearly(ctx: Ctx): void {
  if (!punitiveOn(ctx)) return;
  const R = ctx.bal.limits.revanchism;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    const rv = st.revanchism;
    if (!rv) continue;
    for (const t of Object.keys(rv).sort()) {
      if (!ctx.exists(t)) {
        delete rv[t];
        continue;
      }
      const v = rv[t];
      if (v > R.cb) grantCb(ctx, id, t, 'revanche', 13);
      if (v > 0) moveOpinion(ctx, id, v * R.opinion, `revanche contra ${ctx.stateName(t)}`);
      for (const mid of st.movements) {
        const m = ctx.s.movements[mid];
        if (m && !m.dead && m.kind === 'nationalist') m.strength = clamp(m.strength + v * R.nationalist * 0.1, 0, 100);
      }
      const fade = R.decay + (ctx.relation(id, t) > 30 ? R.decayFast : 0);
      rv[t] = Math.max(0, v - fade);
      if (!rv[t]) delete rv[t];
      // the AI rearms in secret when the grudge burns and the guarantors are weaker
      const lim = limitationOf(ctx, id);
      if (!ctx.isPlayer(id) && lim && v > R.aiRearm && !st.secretRearm) {
        const mine = ranksOf(ctx, id)?.power ?? 0;
        if (lim.members.slice(1).every((g) => (ranksOf(ctx, g)?.power ?? 0) < mine)) st.secretRearm = true;
      }
    }
    if (!Object.keys(rv).length) delete st.revanchism;
  }
}

/** gue-6: the limits the AI asks when it beat a rival, or a neighbour that threatens its place in the rankings, with
 *  room to spare: the army at half for 15 years, then reparations, each only if the budget allows */
export function aiLimitTerms(ctx: Ctx, winner: StateId, loser: StateId, budget: number): PeaceTerm[] {
  if (!punitiveOn(ctx) || limitationOf(ctx, loser) || budget < ctx.bal.limits.aiMinScore) return [];
  const rival = rivalsOf(ctx, winner).includes(loser);
  const pw = ranksOf(ctx, winner)?.pos.power;
  const pl = ranksOf(ctx, loser)?.pos.power;
  const threat = ctx.neighbors(winner).includes(loser) && pw !== undefined && pl !== undefined && Math.abs(pw - pl) <= ctx.bal.devastation.aiRivalPlaces;
  if (!rival && !threat) return [];
  const out: PeaceTerm[] = [];
  let left = budget;
  for (const t of [{ kind: 'limit_army', share: 0.5, years: 15 }, { kind: 'reparations', pct: 2, years: 10 }] as PeaceTerm[]) {
    const c = limitTermCost(ctx, t);
    if (c <= left) {
      out.push(t);
      left -= c;
    }
  }
  return out;
}
