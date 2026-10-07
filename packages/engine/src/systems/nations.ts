// Formable nations (docs/03 § 5.5): cores, formation, release.
import type { NationDef } from '@mp/shared';
import type { StateId, State } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { renameState, createStateFromProvinces, transferProvince } from './territory';
import { prestigeRanking } from './rank';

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

export function nationDef(ctx: Ctx, id: string): NationDef | undefined {
  return ctx.content.nations.find((n) => n.id === id);
}

export function canFormNation(ctx: Ctx, stateId: StateId, nationId: string): { ok: boolean; reason: string; share: number } {
  const def = nationDef(ctx, nationId);
  const st = ctx.s.states[stateId];
  if (!def || !st || !def.formable) return { ok: false, reason: 'Nação inexistente', share: 0 };
  if (st.formedNation) return { ok: false, reason: `${st.name} já formou ${st.formedNation}`, share: 0 };
  if (ctx.exists(def.newStateId)) return { ok: false, reason: `${def.name} já existe`, share: 0 };
  const allowed = def.formableBy.length ? def.formableBy.includes(stateId) || def.cultures.includes(st.primaryCulture) : def.cultures.includes(st.primaryCulture);
  if (!allowed) return { ok: false, reason: `${st.name} não pode formar ${def.name}`, share: 0 };
  const cores = nationCores(ctx, nationId);
  if (!cores.length) return { ok: false, reason: 'Sem províncias', share: 0 };
  const share = cores.filter((p) => ctx.s.provinces[p].owner === stateId).length / cores.length;
  if (share < 0.6) return { ok: false, reason: `Controla ${Math.round(share * 100)}% das províncias de ${def.name} (precisa de 60%)`, share };
  // prestige ≥ rivals of the same culture group that also could form it
  const ranking = prestigeRanking(ctx);
  const myRank = ranking.indexOf(stateId);
  for (const other of ranking) {
    if (other === stateId) continue;
    const o = ctx.s.states[other];
    if (def.cultures.includes(o.primaryCulture) && ranking.indexOf(other) < myRank && o.tier === 'great_power' && share < 0.75)
      return { ok: false, reason: `${o.name} disputa a liderança de ${def.name}`, share };
  }
  return { ok: true, reason: '', share };
}

export function formNation(ctx: Ctx, stateId: StateId, nationId: string): StateId | undefined {
  const def = nationDef(ctx, nationId);
  if (!def) return undefined;
  const st = ctx.s.states[stateId];
  const oldName = st.name;
  const newId = def.newStateId;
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
  for (const pid of nationCores(ctx, nationId)) {
    const p = ctx.s.provinces[pid];
    if (!p.cores.includes(newId)) p.cores.push(newId);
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
  ctx.chronicle('nation.formed', [newId, stateId], `${oldName} proclama ${def.name}.`, { nation: nationId, from: stateId }, 3);
  ctx.s.director.pendingTriggers.push({ kind: 'nation_formed', turn: ctx.turn, detail: nationId });
  return newId;
}

/** Release a nation from a state as an independent state (peace term / event). */
export function releaseNation(ctx: Ctx, from: StateId, nationId: string): StateId | undefined {
  const def = nationDef(ctx, nationId);
  if (!def) return undefined;
  const cores = nationCores(ctx, nationId).filter((p) => ctx.s.provinces[p].owner === from);
  if (!cores.length) return undefined;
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
  }
  return id;
}

/** A real unification: the state owns cores that in 1840 belonged to at least one other state. */
export function isUnification(ctx: Ctx, stateId: StateId, nationId: string): boolean {
  const original = new Map(ctx.content.provinces.map((p) => [p.id, p.owner]));
  return nationCores(ctx, nationId).some((p) => ctx.s.provinces[p].owner === stateId && original.get(p) !== stateId && original.get(p) !== ctx.s.states[stateId]?.flags.renamed_from);
}

/** AI: form nations when possible (yearly check). Exotic nations are left to the player and the Director. */
export function nationsYearly(ctx: Ctx): void {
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
