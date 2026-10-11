// Save format, migrations and replay (docs/01 § 3, § 5). Saves are plain JSON { state }.
import { defaultPopulationLaws, seedPoverty } from '../systems/population';
import { ensureCabinets } from '../systems/cabinet';
import { dedupeNames } from '../systems/characters';
import { syncBlocs } from '../systems/blocs';
import type { GameState } from '@mp/shared';
import { createInitialState, SAVE_VERSION } from './create';
import { shortNameOf } from '../systems/identity';
import { stepInPlace } from '../tick';
import { applyEditorOp } from '../systems/editor';
import { Ctx } from '../ctx';
import { hashState } from './hash';
import { rebuildFronts } from '../systems/war';
import { initAllPolitics } from '../systems/factions';

export interface SaveFile {
  format: 'map-painter-save';
  version: number;
  savedAt?: string; // set by the host, never by the engine
  state: GameState;
}

type Migration = (s: Record<string, unknown>) => Record<string, unknown>;
/** migrate_vN_to_vN+1 — a save from an earlier version always opens. */
const MIGRATIONS: Record<number, Migration> = {
  // 0 → 1: pre-release saves without audiences/stats
  0: (s) => ({
    ...s,
    audiences: (s as { audiences?: unknown }).audiences ?? { used: {}, yearlyDelta: {}, lastTurn: {}, sOffsets: {} },
    meta: { ...(s.meta as object), version: 1 },
  }),
  // 1 → 2: campaign memory
  1: (s) => ({
    ...s,
    memory: (s as { memory?: unknown }).memory ?? { notes: [], seq: 0 },
    meta: { ...(s.meta as object), version: 2 },
  }),
  // 2 → 3: the world map (docs/11 § 9.3)
  2: (s) => toWorld(s as unknown as GameState) as unknown as Record<string, unknown>,
  // 3 → 4: unique province names and irregular cuts (docs/DECISIONS "Nomes únicos e bordas orgânicas")
  3: (s) => refreshMap(s as unknown as GameState) as unknown as Record<string, unknown>,
  // 4 → 5: interest groups, parties as entities, the new laws (docs/03 § 3.7); chambers keep their seats
  4: (s) => {
    const g = s as unknown as GameState;
    const ctx = new Ctx(g);
    initAllPolitics(ctx);
    g.meta.version = 5;
    return g as unknown as Record<string, unknown>;
  },
  // 5 → 6: short names (docs/03 § 3.8); flags come from the content
  5: (s) => {
    const g = s as unknown as GameState;
    const ctx = new Ctx(g);
    for (const id of Object.keys(g.states).sort()) g.states[id].shortName ??= shortNameOf(ctx, id, g.states[id].name);
    g.meta.version = 6;
    return g as unknown as Record<string, unknown>;
  },
};

/**
 * The map was rebuilt (names, shapes, a few pieces merged): every province takes its name and geometry from the
 * content; a province id the map no longer has moves to its alias (the piece now in its place), or is dropped when
 * that piece is already there; ids the map gained come from a fresh start; war fronts are rebuilt.
 */
function refreshMap(s: GameState): GameState {
  const fresh = createInitialState({
    seed: s.meta.seed,
    playerState: s.meta.log0Player ?? s.meta.playerState,
    settings: s.meta.createSettings,
    observer: s.meta.observer,
    gameName: s.meta.gameName,
  });
  const ctx = new Ctx(fresh);
  const rename = new Map<string, string>();
  for (const pid of Object.keys(s.provinces)) {
    if (fresh.provinces[pid]) continue;
    const to = ctx.resolveProvince(pid);
    if (to !== pid && fresh.provinces[to] && !s.provinces[to] && ![...rename.values()].includes(to)) rename.set(pid, to);
  }
  const re = (pid: string) => rename.get(pid) ?? pid;
  for (const [from, to] of rename) {
    s.provinces[to] = { ...s.provinces[from], id: to };
    delete s.provinces[from];
  }
  for (const pid of Object.keys(s.provinces)) if (!fresh.provinces[pid]) delete s.provinces[pid];
  for (const pid of Object.keys(fresh.provinces)) {
    const f = fresh.provinces[pid];
    const p = s.provinces[pid];
    if (!p) {
      s.provinces[pid] = f;
      continue;
    }
    p.name = f.name;
    p.modernName = f.modernName;
    p.area = f.area;
    p.centroid = f.centroid;
    p.seaZone = f.seaZone;
    p.port = f.port;
    if (!s.states[p.owner]) {
      p.owner = f.owner;
      p.controller = f.owner;
    }
  }
  for (const id of Object.keys(s.states)) {
    const st = s.states[id];
    st.capital = re(st.capital);
    st.investments = st.investments.filter((i) => s.provinces[(i.province = re(i.province))]);
    if (st.offers) st.offers = st.offers.filter((o) => (o.provinces = o.provinces.map(re)).every((pid) => s.provinces[pid]));
  }
  for (const m of Object.values(s.movements)) m.supportProvinces = m.supportProvinces.map(re).filter((pid) => s.provinces[pid]);
  if (s.exterior.colonizations) s.exterior.colonizations = s.exterior.colonizations.map((c) => ({ ...c, province: re(c.province) })).filter((c) => s.provinces[c.province]);
  for (const k of Object.keys(s.worldFlags)) {
    if (!k.startsWith('acq:')) continue;
    const pid = re(k.slice(4));
    const v = s.worldFlags[k];
    delete s.worldFlags[k];
    if (s.provinces[pid]) s.worldFlags[`acq:${pid}`] = v;
  }
  // every live state still owns a capital
  const owned = new Map<string, string[]>();
  for (const pid of Object.keys(s.provinces).sort()) {
    const o = s.provinces[pid].owner;
    if (!owned.has(o)) owned.set(o, []);
    owned.get(o)!.push(pid);
  }
  for (const id of Object.keys(s.states)) {
    const st = s.states[id];
    const mine = owned.get(id) ?? [];
    if (s.provinces[st.capital]?.owner === id || !mine.length) continue;
    st.capital = mine.slice().sort((a, b) => s.provinces[b].population - s.provinces[a].population || (a < b ? -1 : 1))[0];
    s.provinces[st.capital].capitalOf = id;
  }
  // fronts list provinces: rebuild them on the new map
  const now = new Ctx(s);
  for (const w of Object.values(s.wars)) rebuildFronts(now, w);
  s.meta = { ...s.meta, version: 4 };
  return s;
}

/**
 * A Europe-only save (≤ 0.1.7) enters the world map: the game's Europe is kept as it is; the rest of the world comes
 * from a fresh 1840 start with the same seed (its states, rulers, colonies on the map, natives). Provinces the new
 * map no longer has are dropped (their owners keep a capital); the abstract Exterior ends, its colonies now being
 * provinces of their 1840 owners.
 */
function toWorld(old: GameState): GameState {
  const fresh = createInitialState({
    seed: old.meta.seed,
    playerState: old.meta.log0Player ?? old.meta.playerState,
    settings: old.meta.createSettings,
    observer: old.meta.observer,
    gameName: old.meta.gameName,
  });
  const s = old;
  // provinces: geometry-derived fields from the new map; drop the ones it no longer has; add the rest of the world
  for (const pid of Object.keys(s.provinces)) {
    const f = fresh.provinces[pid];
    if (!f) {
      delete s.provinces[pid];
      continue;
    }
    const p = s.provinces[pid];
    p.seaZone = f.seaZone;
    p.port = f.port;
    p.area = f.area;
    p.centroid = f.centroid;
  }
  const newStates = new Set(Object.keys(fresh.states).filter((id) => !s.states[id]));
  for (const pid of Object.keys(fresh.provinces)) if (!s.provinces[pid]) s.provinces[pid] = fresh.provinces[pid];
  // provinces whose 1840 owner is a state the save does not have any more go to their fresh owner only if new
  for (const pid of Object.keys(s.provinces)) {
    const p = s.provinces[pid];
    if (!s.states[p.owner] && !newStates.has(p.owner)) {
      p.owner = fresh.provinces[pid].owner;
      p.controller = p.owner;
    }
  }
  for (const id of newStates) {
    s.states[id] = fresh.states[id];
    if (fresh.ambitions.ai[id]) s.ambitions.ai[id] = fresh.ambitions.ai[id];
    const o = fresh.states[id].overlord;
    if (o && s.states[o] && !s.states[o].vassals.includes(id)) s.states[o].vassals.push(id);
  }
  for (const cid of Object.keys(fresh.characters)) if (!s.characters[cid]) s.characters[cid] = fresh.characters[cid];
  for (const mid of Object.keys(fresh.movements)) if (!s.movements[mid] && newStates.has(fresh.movements[mid].state)) s.movements[mid] = fresh.movements[mid];
  for (const [k, v] of Object.entries(fresh.diplomacy.relations)) if (s.diplomacy.relations[k] === undefined && k.split(':').some((x) => newStates.has(x))) s.diplomacy.relations[k] = v;
  s.diplomacy.treaties.push(...fresh.diplomacy.treaties.filter((t) => t.members.some((m) => newStates.has(m)) && t.members.every((m) => s.states[m])));
  s.diplomacy.concert.areas = { ...(fresh.diplomacy.concert.areas ?? {}), ...(s.diplomacy.concert.areas ?? {}) };
  // the abstract Exterior ends
  s.exterior = { colonies: {}, powers: {}, scramble: s.exterior?.scramble ?? false, colonizations: [] };
  for (const id of Object.keys(s.states)) s.states[id].colonies = [];
  // every live state still owns a capital (the most populous province it has left)
  const owned = new Map<string, string[]>();
  for (const pid of Object.keys(s.provinces).sort()) {
    const o = s.provinces[pid].owner;
    if (!owned.has(o)) owned.set(o, []);
    owned.get(o)!.push(pid);
  }
  for (const id of Object.keys(s.states)) {
    const st = s.states[id];
    st.investments = st.investments.filter((i) => s.provinces[i.province]);
    if (st.offers) st.offers = st.offers.filter((o) => o.provinces.every((pid) => s.provinces[pid]));
    const mine = owned.get(id) ?? [];
    if (s.provinces[st.capital]?.owner === id || !mine.length) continue;
    st.capital = mine.slice().sort((a, b) => s.provinces[b].population - s.provinces[a].population || (a < b ? -1 : 1))[0];
    s.provinces[st.capital].capitalOf = id;
  }
  s.meta = { ...s.meta, version: 3 };
  return s;
}

export function serialize(state: GameState): SaveFile {
  return { format: 'map-painter-save', version: SAVE_VERSION, state };
}

export function deserialize(file: unknown): GameState {
  const f = file as Partial<SaveFile> & { state?: Record<string, unknown> };
  if (!f || typeof f !== 'object' || !f.state) throw new Error('Arquivo de save inválido');
  let s = f.state as Record<string, unknown>;
  let v = Number((s.meta as { version?: number })?.version ?? 0);
  while (v < SAVE_VERSION) {
    const m = MIGRATIONS[v];
    if (!m) throw new Error(`Sem migração da versão ${v}`);
    s = m(s);
    v++;
  }
  // spec 0.6.0 blk-1: a 0.5.x save opens with its empires, leagues and confederations as blocs
  const g = s as unknown as GameState;
  if (!g.diplomacy.blocs) syncBlocs(new Ctx(g));
  // spec 0.8.0 gab-1: a 0.7.x save opens with its cabinets, the portfolios set from the switches it had
  if (!g.meta.observer && g.states[g.meta.playerState] && !g.states[g.meta.playerState].cabinet) {
    const ctx = new Ctx(g);
    ensureCabinets(ctx);
    // spec 0.8.0 ret-1: the historical women, for their portraits
    for (const d of ctx.content.characters) if (d.sex && g.characters[d.id] && !g.characters[d.id].sex) g.characters[d.id].sex = d.sex;
  }
  // 0.8.1: two living people with one name (a generated name equal to another's) — the generated one is renamed
  dedupeNames(new Ctx(g));
  // spec 0.9.0: a 0.8.x save opens with the population laws and each province's poverty
  if (Object.values(g.states).some((x) => !x.dead && x.reforms.immigration === undefined) || Object.values(g.provinces).some((p) => p.poverty === undefined)) {
    const ctx = new Ctx(g);
    defaultPopulationLaws(ctx);
    seedPoverty(ctx);
  }
  // spec 0.11.0 cap-1: political capital and the yearly initiatives are gone; a 0.10.x save drops them
  for (const st of Object.values(g.states)) {
    const P = st.politics as (typeof st.politics & { capital?: unknown; initiatives?: unknown }) | undefined;
    if (P) {
      delete P.capital;
      delete P.initiatives;
    }
  }
  return g;
}

/** Rebuilds a game from seed + log (docs/01 § 3 Replay) and returns the reconstructed state. */
export function replay(save: GameState): GameState {
  const s = createInitialState({
    seed: save.meta.seed,
    playerState: save.meta.log0Player ?? save.meta.playerState,
    settings: save.meta.createSettings,
    observer: save.meta.observer,
    gameName: save.meta.gameName,
  });
  const byTurn = new Map<number, GameState['log']>();
  for (const e of save.log) {
    if (!byTurn.has(e.turn)) byTurn.set(e.turn, []);
    byTurn.get(e.turn)!.push(e);
  }
  while (s.meta.turn < save.meta.turn) {
    const entries = byTurn.get(s.meta.turn) ?? [];
    for (const e of entries.filter((x) => x.kind === 'editor')) {
      if (e.kind === 'editor') {
        applyEditorOp(new Ctx(s), e.op);
        s.log.push(e);
      }
    }
    const actions = entries.filter((x) => x.kind === 'player').map((x) => (x.kind === 'player' ? x.action : (null as never)));
    stepInPlace(s, actions);
  }
  return s;
}

export function verifyReplay(save: GameState): { ok: boolean; expected: string; got: string } {
  const r = replay(save);
  const expected = hashState(save);
  const got = hashState(r);
  return { ok: expected === got, expected, got };
}
