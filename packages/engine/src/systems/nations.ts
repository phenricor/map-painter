// Formable nations (docs/03 § 5.5): cores, formation, release.
import { declareAmbition } from './ambitions';
import { alignList, aligns, ambitionsOf } from './ambitions';
import { officialName } from './identity';
import type { NationDef } from '@mp/shared';
import type { StateId, State } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { movementName } from '../rules/effects';
import { renameState, createStateFromProvinces, transferProvince, annexState } from './territory';
import { pushSystemEvent } from './events';
import { grantCb } from './diplomacy';
import { powerScore, prestigeRanking, strengthRatio } from './rank';

const coreCache = new Map<string, string[]>();

/** Provinces belonging to a nation: majority culture in nation cultures + include − exclude.
 * Computed from the 1840 map (static) so cores don't drift with assimilation. */
export function nationCores(ctx: Ctx, nationId: string): string[] {
  const hit = coreCache.get(nationId);
  if (hit) return hit;
  const def = ctx.content.nations.find((n) => n.id === nationId);
  if (!def) return [];
  const cultures = new Set(def.cultures);
  const exclude = new Set(def.exclude.map((p) => ctx.resolveProvince(p)));
  const out = new Set<string>();
  for (const p of ctx.content.provinces) if (cultures.has(p.culture) && !exclude.has(p.id)) out.add(p.id);
  for (const p of def.include) out.add(ctx.resolveProvince(p));
  const arr = [...out].filter((p) => ctx.s.provinces[p]).sort();
  coreCache.set(nationId, arr);
  return arr;
}

/** Can this nation be liberated (peace term, revolution) or only formed? A national state of one people (Hungary,
 * Poland, Bulgaria) can; multinational or exotic projects (Latin Empire, Danubian confederation, Iberia) are only
 * formed by a state that unites them. */
export function isReleasable(n: NationDef | undefined): boolean {
  return !!n && n.formable && (n.releasable === true || (n.cultures.length > 0 && n.cultures.length <= 2 && n.plausibility >= 10));
}

export function nationDef(ctx: Ctx, id: string): NationDef | undefined {
  return ctx.content.nations.find((n) => n.id === id);
}

export function unionPartners(ctx: Ctx, stateId: StateId, cultures: string[]): Set<StateId> {
  const out = new Set<StateId>();
  for (const t of ctx.s.diplomacy.treaties) {
    if (t.type !== 'customs_union' || t.leader !== stateId) continue;
    for (const m of t.members) {
      const ms = ctx.s.states[m];
      if (m === stateId || !ms || !ctx.exists(m) || ctx.isPlayer(m) || !cultures.includes(ms.primaryCulture)) continue;
      // minors follow the leader of their customs union; secondary states (Bavaria, 1871) only when close friends
      const rel = ctx.relation(stateId, m);
      if ((ms.tier === 'minor' && rel >= 40) || (ms.tier === 'secondary' && rel >= ctx.bal.progression.unionPartnerRelation && ctx.provincesOf(m).length * 2 <= ctx.provincesOf(stateId).length)) out.add(m);
    }
  }
  for (const v of ctx.s.states[stateId]?.vassals ?? []) if (ctx.exists(v) && cultures.includes(ctx.s.states[v].primaryCulture) && !ctx.isPlayer(v)) out.add(v);
  return out;
}

export function canFormNation(ctx: Ctx, stateId: StateId, nationId: string): { ok: boolean; reason: string; share: number; rival?: StateId } {
  const def = nationDef(ctx, nationId);
  const st = ctx.s.states[stateId];
  if (!def || !st || !def.formable) return { ok: false, reason: 'Nação inexistente', share: 0 };
  if (st.formedNation) return { ok: false, reason: `${st.name} já formou ${st.formedNation}`, share: 0 };
  if (ctx.exists(def.newStateId)) return { ok: false, reason: `${def.name} já existe`, share: 0 };
  const allowed = def.formableBy.length ? def.formableBy.includes(stateId) || def.cultures.includes(st.primaryCulture) : def.cultures.includes(st.primaryCulture);
  if (!allowed) return { ok: false, reason: `${st.name} não pode formar ${def.name}`, share: 0 };
  const cores = nationCores(ctx, nationId);
  if (!cores.length) return { ok: false, reason: 'Sem províncias', share: 0 };
  // unification from above: minors of the same nation in a customs union led by the state count (docs/03 § 5.5)
  const partners = unionPartners(ctx, stateId, def.cultures);
  const share = cores.filter((p) => ctx.s.provinces[p].owner === stateId || partners.has(ctx.s.provinces[p].owner)).length / cores.length;
  if (share < 0.6) return { ok: false, reason: `Controla ${Math.round(share * 100)}% das províncias de ${def.name} (precisa de 60%)`, share };
  // prestige ≥ rivals of the same culture group that also could form it
  const ranking = prestigeRanking(ctx);
  const myRank = ranking.indexOf(stateId);
  for (const other of ranking) {
    if (other === stateId) continue;
    const o = ctx.s.states[other];
    // a rival beaten in war no longer disputes the leadership (Königgrätz, 1866)
    if (ctx.s.worldFlags[`beaten:${other}:${stateId}`] !== undefined) continue;
    if (def.cultures.includes(o.primaryCulture) && ranking.indexOf(other) < myRank && o.tier === 'great_power' && share < 0.75)
      return { ok: false, reason: `${o.name} disputa a liderança de ${def.name}`, share, rival: other };
  }
  return { ok: true, reason: '', share };
}

export function formNation(ctx: Ctx, stateId: StateId, nationId: string): StateId | undefined {
  const def = nationDef(ctx, nationId);
  if (!def) return undefined;
  const st = ctx.s.states[stateId];
  const oldName = st.name;
  const newId = def.newStateId;
  // union partners join the new empire
  const joined: string[] = [];
  for (const m of unionPartners(ctx, stateId, def.cultures)) {
    joined.push(ctx.stateName(m));
    annexState(ctx, m, stateId);
  }
  renameState(ctx, stateId, newId);
  const ns = ctx.s.states[newId];
  ns.name = def.name;
  ns.adjective = def.adjective;
  ns.color = def.color;
  ns.formedNation = nationId;
  ns.flags[`former_${stateId}`] = true;
  ns.prestige += 25;
  ns.legitimacy = Math.min(100, ns.legitimacy + 10);
  if (def.government) ns.government = def.government as State['government'];
  ns.shortName = def.name;
  ns.flagKey = undefined;
  ns.flagSpec = undefined;
  if (ns.flags.renamed === undefined) ns.name = officialName(ctx, newId, ns.government);
  for (const pid of nationCores(ctx, nationId)) {
    const p = ctx.s.provinces[pid];
    if (!p.cores.includes(newId)) {
      p.cores.push(newId);
      ctx.coresChanged();
    }
  }
  // nationalist unification movements in the new state are satisfied
  for (const mid of ns.movements) {
    const m = ctx.s.movements[mid];
    if (m && (m.nation === nationId || m.goal === 'unification')) {
      m.strength = Math.max(0, m.strength - 40);
      if (m.goal === 'unification') m.dead = true;
    }
  }
  ctx.s.stats.unifications++;
  ctx.chronicle('nation.formed', [newId, stateId], `${oldName} proclama ${def.name}${joined.length ? `; ${joined.join(', ')} integram o novo Estado` : ''}.`, { nation: nationId, from: stateId }, 3);
  ctx.s.director.pendingTriggers.push({ kind: 'nation_formed', turn: ctx.turn, detail: nationId });
  return newId;
}

/** Release a nation from a state as an independent state (peace term / event). */
export function releaseNation(ctx: Ctx, from: StateId, nationId: string): StateId | undefined {
  const def = nationDef(ctx, nationId);
  if (!def) return undefined;
  const cores = nationCores(ctx, nationId).filter((p) => ctx.s.provinces[p].owner === from);
  if (!cores.length) return undefined;
  // an existing state of that nation (e.g. Greece for the Greater Greece cause) receives the lands
  const kin = ctx.liveStates().find((x) => x !== from && def.cultures.includes(ctx.s.states[x].primaryCulture) && (def.formableBy.includes(x) || ctx.s.states[x].formedNation === nationId) && !ctx.s.states[x].flags.rebel);
  if (kin) {
    for (const p of cores) transferProvince(ctx, p, kin);
    ctx.chronicle('nation.released', [kin, from], `${ctx.stateName(from)} cede a ${ctx.stateName(kin)} as terras de ${def.name}.`, { nation: nationId, from, to: kin }, 3);
    return kin;
  }
  const id = ctx.exists(def.newStateId) ? undefined : def.newStateId;
  if (!id) {
    for (const p of cores) transferProvince(ctx, p, def.newStateId);
    return def.newStateId;
  }
  const created = createStateFromProvinces(ctx, {
    id,
    name: def.name,
    adjective: def.adjective,
    color: def.color,
    provinces: cores,
    culture: def.cultures[0],
    government: (def.government ?? 'constitutional_monarchy') as State['government'],
    ideology: 'nationalist',
    from,
  });
  if (created) {
    created.formedNation = nationId;
    ctx.s.stats.dissolutions++;
    ctx.chronicle('nation.released', [id, from], `${def.name} conquista a independência de ${ctx.stateName(from)}.`, { nation: nationId, from }, 3);
    // spec 0.30.0: a newborn state wants, above all, to keep what it has (a free territorial keep over its nation)
    if (ctx.s.power && id) declareAmbition(ctx, id, 'territorial', { scale: 'nation', id: nationId }, 'keep', { freeUntil: ctx.turn + 12 * ctx.bal.power.ambition.successKeepYears, quiet: true });
  }
  return id;
}

/** A real unification: the state owns cores that in 1840 belonged to at least one other state. */
const originalOwners = new WeakMap<object, Map<string, string>>();
export function isUnification(ctx: Ctx, stateId: StateId, nationId: string): boolean {
  let original = originalOwners.get(ctx.content);
  if (!original) originalOwners.set(ctx.content, (original = new Map(ctx.content.provinces.map((p) => [p.id, p.owner]))));
  return nationCores(ctx, nationId).some((p) => ctx.s.provinces[p].owner === stateId && original.get(p) !== stateId && original.get(p) !== ctx.s.states[stateId]?.flags.renamed_from);
}

export interface UnionCond {
  key: string;
  /** who the condition is about: the unifier (the same for every kin state) or the kin state */
  of: 'me' | 'kin';
  label: string;
  have?: string;
  need?: string;
  ok: boolean;
}
export interface UnionCheck {
  conds: UnionCond[];
  /** every condition holds: the yearly plebiscite can happen */
  ready: boolean;
  /** yearly chance of the plebiscite when ready (0 otherwise) */
  chance: number;
}

/** the formable nations a unifier can lead (docs/03 § 5.5) */
function unifierNations(ctx: Ctx, x: StateId): NationDef[] {
  const X = ctx.s.states[x];
  if (!X) return [];
  return ctx.content.nations.filter((n) => n.formable && n.plausibility >= 30 && (n.formableBy.includes(x) || (!n.formableBy.length && n.cultures.includes(X.primaryCulture))) && n.cultures.includes(X.primaryCulture));
}

const r1 = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');

/**
 * Pure: every condition the yearly plebiscite of `m` joining `x` checks, with the numbers (spec 0.5.0 con-7). The
 * engine's own loop (peacefulUnification) decides with this, so what the player reads is what the engine does.
 */
export function unionConditions(ctx: Ctx, x: StateId, m: StateId): UnionCheck {
  const X = ctx.s.states[x];
  const M = ctx.s.states[m];
  const conds: UnionCond[] = [];
  const add = (c: UnionCond) => conds.push(c);
  if (!X || !M) return { conds: [{ key: 'state', of: 'kin', label: 'Estado inexistente', ok: false }], ready: false, chance: 0 };
  // the unifier
  const nats = unifierNations(ctx, x);
  add({ key: 'nation', of: 'me', label: 'uma nação a unificar', have: nats.length ? nats.map((n) => n.name).join(', ') : 'nenhuma', ok: nats.length > 0 });
  add({ key: 'tier', of: 'me', label: 'você não é potência menor', have: X.tier === 'minor' ? 'menor' : 'sim', ok: X.tier !== 'insurgent' && !X.flags.rebel && X.tier !== 'minor' });
  add({ key: 'peace', of: 'me', label: 'você em paz e sem suserano', have: ctx.atWar(x) ? 'em guerra' : X.overlord ? `vassalo de ${ctx.stateName(X.overlord)}` : 'sim', ok: !ctx.atWar(x) && !X.overlord });
  const wants = ambitionsOf(ctx, x).some((a) => a.field === 'territorial' && a.area.scale === 'nation' && nats.some((n) => n.id === a.area.id));
  const designated = nats.some((n) => n.formableBy.includes(x));
  add({ key: 'will', of: 'me', label: 'ambição de unificação ou unificador designado', have: wants ? 'ambição' : designated ? 'designado (metade da chance)' : 'não', ok: wants || designated });
  add({ key: 'year', of: 'me', label: 'a partir de 1848', have: String(ctx.date.year), need: '1848', ok: ctx.date.year >= 1848 });
  // the kin state
  const smallSecondary = M.tier === 'secondary' && ctx.provincesOf(m).length * 2 <= ctx.provincesOf(x).length && M.stability < 20;
  add({ key: 'small', of: 'kin', label: `${M.name} é potência menor (ou secundária pequena e instável)`, have: M.tier === 'minor' ? 'menor' : smallSecondary ? 'secundária instável' : M.tier === 'great_power' ? 'grande potência' : 'secundária', ok: M.tier === 'minor' || smallSecondary });
  add({ key: 'kin', of: 'kin', label: 'da mesma nação', ok: nats.some((n) => n.cultures.includes(M.primaryCulture)) });
  add({ key: 'free', of: 'kin', label: `${M.name} em paz, soberana e sem rebeldes`, have: M.flags.rebel ? 'rebelde' : ctx.atWar(m) ? 'em guerra' : M.overlord ? `vassalo de ${ctx.stateName(M.overlord)}` : 'sim', ok: !M.flags.rebel && !ctx.atWar(m) && !M.overlord });
  add({ key: 'gov', of: 'kin', label: 'governo que pode votar a união', have: M.government === 'theocracy' ? 'teocracia' : M.government === 'confederation' ? 'confederação' : 'sim', ok: M.government !== 'theocracy' && M.government !== 'confederation' });
  const rival = alignList(ctx, m).find((a) => a !== x && ctx.exists(a) && ctx.relation(m, a) > 50 && ctx.relation(m, a) > ctx.relation(m, x));
  add({ key: 'align', of: 'kin', label: 'não prefere outra potência', have: rival ? `alinhada a ${ctx.stateName(rival)}` : 'sim', ok: !rival });
  const inUnion = ctx.s.diplomacy.treaties.some((t) => t.type === 'customs_union' && t.members.includes(x) && t.members.includes(m));
  const border = ctx.neighbors(x).includes(m);
  const reach = ctx.date.year >= 1855 && ctx.reachable(x, m);
  add({ key: 'link', of: 'kin', label: 'fronteira, união aduaneira ou alcance (desde 1855)', have: border ? 'fronteira' : inUnion ? 'união aduaneira' : reach ? 'alcance' : 'nenhuma', ok: border || inUnion || reach });
  const rel = ctx.relation(x, m);
  add({ key: 'relation', of: 'kin', label: 'relações', have: String(Math.round(rel)), need: '40', ok: rel >= 40 });
  const ratio = strengthRatio(ctx, x, m);
  add({ key: 'power', of: 'kin', label: 'seu poder, em vezes o dela', have: `${r1(ratio)}×`, need: '2×', ok: ratio >= 2 });
  let national = 0;
  for (const mid of M.movements) {
    const mv = ctx.s.movements[mid];
    if (mv && !mv.dead && (mv.kind === 'nationalist' || mv.kind === 'pan_national') && (!mv.culture || mv.culture === M.primaryCulture)) national = Math.max(national, mv.strength);
  }
  // a shared customs union (the Zollverein) makes the nation feel real: a lower bar, like alignment
  const lower = aligns(ctx, m, x) || inUnion;
  add({ key: 'national', of: 'kin', label: lower ? 'sentimento nacional (com união ou alinhamento)' : 'sentimento nacional', have: String(Math.round(national)), need: lower ? '35' : '50', ok: national >= 50 || (lower && national >= 35) });
  // a hostile great power guaranteeing the minor blocks the union
  const g = ctx.s.diplomacy.treaties.find((t) => t.type === 'guarantee' && t.members[1] === m && t.members[0] !== x && ctx.relation(t.members[0], x) < 0);
  add({ key: 'guarantee', of: 'kin', label: g ? `${ctx.stateName(g.members[0])} garante ${M.name} (garantia hostil)` : 'sem garantia hostil', ok: !g });
  const ready = conds.every((c) => c.ok);
  const p = 0.03 + Math.max(0, national - 50) / 500 + (M.stability < 0 ? 0.02 : 0) + (ctx.date.year > 1860 ? 0.03 : 0) + (inUnion ? 0.03 : 0);
  const pScale = wants ? 1 : 0.5;
  return { conds, ready, chance: ready ? p * pScale * (smallSecondary ? 0.5 : 1) : 0 };
}

/** Unification "from above" (docs/03 § 5.5): minors of the same nation join a leading state by plebiscite. */
export function peacefulUnification(ctx: Ctx): void {
  const rng = ctx.rng('unify');
  for (const x of ctx.liveStates()) {
    const X = ctx.s.states[x];
    if (X.tier === 'insurgent' || X.flags.rebel || X.tier === 'minor' || ctx.atWar(x) || X.overlord) continue;
    const nats = unifierNations(ctx, x);
    if (!nats.length) continue;
    const wants = ambitionsOf(ctx, x).some((a) => a.field === 'territorial' && a.area.scale === 'nation' && nats.some((n) => n.id === a.area.id));
    // the designated unifier (Prussia, Sardinia) attracts plebiscites even without the ambition, less often
    const designated = nats.some((n) => n.formableBy.includes(x));
    if ((!wants && !designated) || ctx.date.year < 1848) continue;
    let done = 0;
    for (const m of ctx.liveStates()) {
      if (m === x || ctx.isPlayer(m) || done >= 1) continue;
      const M = ctx.s.states[m];
      // the same conditions the Rise tab lists (spec 0.5.0 con-7)
      const u = unionConditions(ctx, x, m);
      if (!u.ready) continue;
      if (!rng.chance(u.chance)) continue;
      done++;
      if (ctx.isPlayer(x)) {
        pushSystemEvent(ctx, x, {
          id: `system.union_request.${m}`,
          kind: 'opportunity',
          title: `${M.name} pede a união`,
          text: `Um plebiscito em ${M.name} aprova por ampla maioria a união com ${X.name}. Aceitar consolidará a causa nacional, mas outras potências podem ver nisso uma provocação.`,
          image: 'parliament',
          anchors: [m],
          choices: [
            { id: 'accept', label: 'Aceitar a união', effects: [['state.annex', m, x], ['state.prestige', 5], ['state.infamy', 5]] },
            { id: 'decline', label: 'Recusar por prudência', effects: [], default: true },
          ],
        });
        continue;
      }
      const leader = ctx.s.diplomacy.treaties.find((t) => t.type === 'confederation' && t.members.includes(m))?.leader;
      const name = M.name;
      annexState(ctx, m, x);
      ctx.chronicle('nation.formed', [x, m], `Plebiscito: ${name} vota pela união com ${X.name}.`, { by: x, joined: m }, 3);
      ctx.s.stats.unifications++;
      if (leader && leader !== x && ctx.exists(leader) && ctx.relation(leader, x) < 30) {
        grantCb(ctx, leader, x, 'treaty_violation', 36);
        ctx.addRelation(leader, x, -20);
      }
    }
  }
}

/** AI: form nations when possible (yearly check). Exotic nations are left to the player and the Director. */
/** Fragments of a divided nation (German and Italian minors, docs/03 § 3) always carry a unification
 * movement; when one dies (success, repression) a new one is seeded after a calm period. */
export function seedUnificationMovements(ctx: Ctx): void {
  if (ctx.date.year < 1842) return;
  for (const m of ctx.liveStates()) {
    const M = ctx.s.states[m];
    if (M.tier !== 'minor' || M.flags.rebel || M.formedNation) continue;
    const nat = ctx.content.nations.find((n) => n.formable && n.formableBy.length > 0 && !n.formableBy.includes(m) && n.cultures.includes(M.primaryCulture) && n.plausibility >= 40 && !ctx.exists(n.newStateId));
    if (!nat || !nationCores(ctx, nat.id).includes(M.capital)) continue;
    const has = M.movements.some((id) => {
      const mv = ctx.s.movements[id];
      return mv && !mv.dead && (mv.kind === 'nationalist' || mv.kind === 'pan_national') && (!mv.culture || mv.culture === M.primaryCulture);
    });
    if (has) continue;
    const key = `unimove:${m}`;
    const last = ctx.s.worldFlags[key] as number | undefined;
    if (last !== undefined && ctx.turn - last < 60) continue;
    ctx.s.worldFlags[key] = ctx.turn;
    const id = `${m}.unification_${ctx.turn}_${ctx.s.meta.nextUid++}`;
    ctx.s.movements[id] = {
      id,
      state: m,
      name: movementName('nationalist', M.primaryCulture, ctx),
      kind: 'nationalist',
      culture: M.primaryCulture,
      goal: 'unification',
      nation: nat.id,
      strength: 20,
      radicalism: 20,
      supportProvinces: ctx.provincesOf(m).slice(0, 12),
    };
    M.movements.push(id);
  }
}

/** A customs union led by a kin state feeds national feeling in its smaller members (the Zollverein effect):
 * trade, railways and a common tariff make the nation look like a fact before it is a state. */
export function customsUnionNationalism(ctx: Ctx): void {
  const gain = ctx.bal.progression.customsUnionNationalism;
  for (const t of ctx.s.diplomacy.treaties) {
    if (t.type !== 'customs_union' || !t.leader || !ctx.exists(t.leader)) continue;
    const L = ctx.s.states[t.leader];
    const nat = ctx.content.nations.find((n) => n.formable && n.cultures.includes(L.primaryCulture) && (n.formableBy.includes(t.leader!) || !n.formableBy.length) && !ctx.exists(n.newStateId));
    if (!nat) continue;
    for (const m of t.members) {
      const M = ctx.s.states[m];
      if (m === t.leader || !M || !ctx.exists(m) || M.tier === 'great_power' || !nat.cultures.includes(M.primaryCulture)) continue;
      for (const mid of M.movements) {
        const mv = ctx.s.movements[mid];
        if (mv && !mv.dead && (mv.goal === 'unification' || mv.kind === 'pan_national' || (mv.kind === 'nationalist' && mv.culture === M.primaryCulture))) mv.strength = Math.min(100, mv.strength + gain);
      }
    }
  }
}

export function nationsYearly(ctx: Ctx): void {
  seedUnificationMovements(ctx);
  customsUnionNationalism(ctx);
  peacefulUnification(ctx);
  for (const id of ctx.liveStates()) {
    if (ctx.isPlayer(id)) continue;
    const st: State = ctx.s.states[id];
    if (st.formedNation || st.tier === 'insurgent' || st.flags.rebel) continue;
    for (const n of ctx.content.nations) {
      if (!n.formable || n.plausibility < 40) continue;
      if (n.formableBy.length && !n.formableBy.includes(id)) continue;
      if (!isUnification(ctx, id, n.id)) continue;
      const r = canFormNation(ctx, id, n.id);
      if (r.ok) {
        formNation(ctx, id, n.id);
        break;
      }
    }
  }
  void sortedIds;
}
