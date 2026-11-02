// Territory changes: transfers, state creation/renaming/destruction. Keeps integrity invariants:
// no province without owner, no live non-insurgent state without capital.
import { markInterestDirty } from './regions';
import { gdpChanged } from './gdp';
import type { Government, Ideology, State, StateId } from '@mp/shared';
import { sortedIds, pairKey } from '@mp/shared';
import type { Ctx } from '../ctx';
import { generateCharacter } from './characters';

/** `consensual`: a sale, a cession agreed in an audience or a purchase written in the Crônica — not a conquest the
 *  powers can call a congress to revise (0.17.3) */
export function transferProvince(ctx: Ctx, pid: string, to: StateId, opts: { keepController?: boolean; consensual?: boolean } = {}): void {
  const p = ctx.s.provinces[pid];
  if (!p || p.owner === to) return;
  const from = p.owner;
  ctx.s.stats.transfers = (ctx.s.stats.transfers ?? 0) + 1;
  markInterestDirty(ctx, pid, from, to);
  gdpChanged(ctx, [from, to]);
  p.owner = to;
  if (!opts.keepController) p.controller = to;
  p.occupiedSince = undefined;
  if (p.capitalOf === from) p.capitalOf = undefined;
  if (!ctx.s.stats.provincesChangedOwner.includes(pid)) ctx.s.stats.provincesChangedOwner.push(pid);
  if (opts.consensual) delete ctx.s.worldFlags[`acq:${pid}`];
  else ctx.s.worldFlags[`acq:${pid}`] = `${ctx.turn}:${from}:${to}`;
  // investments in transferred province are lost
  const fs = ctx.s.states[from];
  if (fs) fs.investments = fs.investments.filter((i) => i.province !== pid);
  ctx.provinceMoved(pid, from, to);
  ensureCapital(ctx, from);
  ensureCapital(ctx, to);
  if (!ctx.exists(from)) onStateDestroyed(ctx, from, to);
}

export function ensureCapital(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  if (!st) return;
  const provs = ctx.provincesOf(id);
  if (!provs.length) return;
  const old = ctx.s.provinces[st.capital];
  if (old?.owner === id) {
    old.capitalOf = id;
    return;
  }
  // new capital: the most developed × populous province it still controls, its own culture first
  const score = (pid: string) => {
    const p = ctx.s.provinces[pid];
    return p.population * p.development * (p.controller === id ? 1 : 0.2) * (p.culture === st.primaryCulture ? 1.5 : 1);
  };
  const best = provs.slice().sort((a, b) => score(b) - score(a) || (a < b ? -1 : 1))[0];
  if (old && old.capitalOf === id) old.capitalOf = undefined;
  st.capital = best;
  ctx.s.provinces[best].capitalOf = id;
  delete st.flags.capital_move_to;
  // the capital was lost: the court flees, and that costs (a state just created has no old capital)
  if (old && !st.dead && st.flags.native === undefined) {
    st.stability = Math.max(-100, st.stability - 10);
    st.legitimacy = Math.max(0, st.legitimacy - 5);
    st.prestige = Math.max(0, st.prestige - 10);
    ctx.chronicle('news', [id], `Sem ${old.name}, o governo de ${st.name} se transfere para ${ctx.s.provinces[best].name}.`, { capital: best }, 2);
    if (ctx.isPlayer(id)) ctx.ticker(`Perdemos ${old.name}: a capital passa a ${ctx.s.provinces[best].name}.`, { kind: 'province', id: best }, 3, true);
  }
}

function onStateDestroyed(ctx: Ctx, id: StateId, by: StateId): void {
  const st = ctx.s.states[id];
  if (!st || st.dead) return;
  st.dead = true;
  ctx.s.stats.dissolutions++;
  // treaties involving it end
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties
    .map((t) => ({ ...t, members: t.members.filter((m) => m !== id) }))
    .filter((t) => t.members.length >= 2);
  for (const v of st.vassals) {
    const vs = ctx.s.states[v];
    if (vs) vs.overlord = undefined;
  }
  if (st.overlord) {
    const o = ctx.s.states[st.overlord];
    if (o) o.vassals = o.vassals.filter((x) => x !== id);
  }
  // wars end for it
  for (const wid of sortedIds(ctx.s.wars)) {
    const w = ctx.s.wars[wid];
    w.attackers = w.attackers.filter((x) => x !== id);
    w.defenders = w.defenders.filter((x) => x !== id);
    ctx.warsChanged();
  }
  for (const mid of st.movements) {
    const m = ctx.s.movements[mid];
    if (m) m.dead = true;
  }
  if (by !== id && st.flags.native === undefined) ctx.chronicle('nation.formed', [id, by], `${st.name} deixa de existir; suas terras passam a ${ctx.stateName(by)}.`, { id, by }, 3);
  if (ctx.isPlayer(id)) {
    ctx.s.director.pendingTriggers.push({ kind: 'player_lost_state', turn: ctx.turn, detail: by });
    continuityEvent(ctx, id, by);
  }
}

/** INVARIANT (docs/03 § 3.4, docs/06 § 3.1): losing the state is never game over. */
function continuityEvent(ctx: Ctx, lost: StateId, by: StateId): void {
  const st = ctx.s.states[lost];
  const kin = ctx
    .liveStates()
    .filter((x) => x !== by && !ctx.s.states[x].flags.rebel && ctx.s.states[x].tier !== 'insurgent')
    .sort((a, b) => {
      const sa = (ctx.s.states[a].primaryCulture === st.primaryCulture ? 50 : 0) + ctx.relation(lost, a);
      const sb = (ctx.s.states[b].primaryCulture === st.primaryCulture ? 50 : 0) + ctx.relation(lost, b);
      return sb - sa || (a < b ? -1 : 1);
    })[0];
  const ev = {
    id: 'system.continuity',
    source: 'system' as const,
    kind: 'crisis' as const,
    target: lost,
    title: 'Exílio ou abdicação',
    text: `${st.name} deixou de existir como Estado soberano: suas terras estão sob ${ctx.stateName(by)}. A história continua — e você decide de que lado dela estará.`,
    image: 'palace' as const,
    anchors: [by, kin ?? by],
    choices: [
      { id: 'successor', label: `Servir ao novo regime (${ctx.stateName(by)})`.slice(0, 60), effects: [], tooltipEffects: `Passa a jogar com ${ctx.stateName(by)}`, default: true },
      ...(kin ? [{ id: 'kin', label: `Assumir ${ctx.stateName(kin)}`.slice(0, 60), effects: [], tooltipEffects: `Passa a jogar com ${ctx.stateName(kin)}` }] : []),
      { id: 'exile', label: 'Governo no exílio: observar a história', effects: [], tooltipEffects: 'O mundo segue; a Crônica continua' },
    ],
    expiresInTurns: 6,
  };
  ctx.s.pendingEvents.push({ uid: ctx.uid('ev'), event: ev, firedTurn: ctx.turn, expiresTurn: ctx.turn + 6 });
  ctx.out.interrupts.push(ev.title);
}

/** Annex every province of `target` into `by`. */
export function annexState(ctx: Ctx, target: StateId, by: StateId): void {
  for (const pid of ctx.provincesOf(target).slice()) transferProvince(ctx, pid, by);
}

/** Rewrites every reference of `oldId` to `newId` (nation formation). */
export function renameState(ctx: Ctx, oldId: StateId, newId: StateId): void {
  const s = ctx.s;
  const st = s.states[oldId];
  if (!st || oldId === newId) return;
  const ns: State = { ...structuredClone(st), id: newId };
  s.states[newId] = ns;
  ctx.statesAdded();
  st.dead = true;
  st.flags[`renamed_to`] = newId;
  ns.flags.renamed_from = oldId;
  for (const pid of sortedIds(s.provinces)) {
    const p = s.provinces[pid];
    if (p.owner === oldId && !s.stats.provincesChangedOwner.includes(pid)) s.stats.provincesChangedOwner.push(pid);
    if (p.owner === oldId) p.owner = newId;
    if (p.controller === oldId) p.controller = newId;
    if (p.capitalOf === oldId) p.capitalOf = newId;
    p.cores = p.cores.map((c) => (c === oldId ? newId : c));
    ctx.coresChanged();
  }
  for (const cid of sortedIds(s.characters)) {
    const ch = s.characters[cid];
    if (ch.state === oldId) ch.state = newId;
    if (ch.opinionOf[oldId] !== undefined) {
      ch.opinionOf[newId] = ch.opinionOf[oldId];
      delete ch.opinionOf[oldId];
    }
  }
  for (const mid of sortedIds(s.movements)) if (s.movements[mid].state === oldId) s.movements[mid].state = newId;
  for (const t of s.diplomacy.treaties) {
    t.members = t.members.map((m) => (m === oldId ? newId : m));
    if (t.leader === oldId) t.leader = newId;
  }
  ctx.treatiesChanged();
  for (const id of sortedIds(s.states)) {
    const o = s.states[id];
    if (o.overlord === oldId) o.overlord = newId;
    o.vassals = o.vassals.map((v) => (v === oldId ? newId : v));
    if (o.sphereOf === oldId) o.sphereOf = newId;
  }
  const rel = s.diplomacy.relations;
  for (const k of Object.keys(rel).sort()) {
    const [a, b] = k.split(':');
    if (a === oldId || b === oldId) {
      const other = a === oldId ? b : a;
      rel[pairKey(newId, other)] = rel[k];
      delete rel[k];
    }
  }
  s.diplomacy.casusBelli = s.diplomacy.casusBelli.map((c) => ({ ...c, from: c.from === oldId ? newId : c.from, to: c.to === oldId ? newId : c.to }));
  for (const wid of sortedIds(s.wars)) {
    const w = s.wars[wid];
    w.attackers = w.attackers.map((x) => (x === oldId ? newId : x));
    w.defenders = w.defenders.map((x) => (x === oldId ? newId : x));
    ctx.warsChanged();
    w.leaders = w.leaders.map((x) => (x === oldId ? newId : x)) as [StateId, StateId];
    if (w.exhaustion[oldId] !== undefined) {
      w.exhaustion[newId] = w.exhaustion[oldId];
      delete w.exhaustion[oldId];
    }
    for (const t of w.theaters ?? []) {
      if (t.command.att === oldId) t.command.att = newId;
      if (t.command.def === oldId) t.command.def = newId;
      if (t.landing?.by === oldId) t.landing.by = newId;
    }
    for (const op of w.landings ?? []) if (op.by === oldId) op.by = newId;
    for (const g of w.goals) {
      if (g.by === oldId) g.by = newId;
      if (g.target === oldId) g.target = newId;
    }
  }
  // spec 0.30.0: the structures of power follow the new name (ambitions, local governments, programs, trade, league)
  const P = s.power;
  for (const a of P.ambitions) if (a.owner === oldId) a.owner = newId;
  for (const b of P.blocks) if (b.owner === oldId) b.owner = newId;
  for (const m of [P.localGov, P.programs] as Record<string, unknown>[])
    for (const k of Object.keys(m))
      if (k.startsWith(`${oldId}|`)) {
        const v = m[k] as { owner?: string };
        if (v.owner === oldId) v.owner = newId;
        m[`${newId}|${k.slice(oldId.length + 1)}`] = v;
        delete m[k];
      }
  for (const l of P.trade.levers) {
    if (l.by === oldId) l.by = newId;
    if (l.to === oldId) l.to = newId;
  }
  for (const w of P.trade.tariffWars) {
    if (w.a === oldId) w.a = newId;
    if (w.b === oldId) w.b = newId;
  }
  if (P.standing[oldId]) {
    P.standing[newId] = P.standing[oldId];
    delete P.standing[oldId];
  }
  for (const c of Object.values(s.exterior.colonies)) if (c.owner === oldId) c.owner = newId;
  if (s.meta.playerState === oldId) s.meta.playerState = newId;
  for (const m of s.diplomacy.incoming) {
    if (m.from === oldId) m.from = newId;
    if (m.to === oldId) m.to = newId;
  }
  for (const pe of s.pendingEvents) if (pe.event.target === oldId) pe.event.target = newId;
  for (const c of s.diplomacy.congresses) c.members = c.members.map((m) => (m === oldId ? newId : m));
  ctx.invalidate();
}

export function freshStateId(ctx: Ctx): StateId {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (;;) {
    const n = ctx.s.meta.nextUid++;
    const id = 'X' + letters[Math.floor(n / 26) % 26] + letters[n % 26];
    if (!ctx.s.states[id]) return id;
  }
}

export interface NewStateSpec {
  id?: StateId;
  name: string;
  adjective: string;
  color: string;
  provinces: string[];
  culture: string;
  religion?: string;
  government: Government;
  ideology: Ideology;
  from?: StateId;
  rulerName?: string;
  tier?: State['tier'];
}

export function createStateFromProvinces(ctx: Ctx, spec: NewStateSpec): State | undefined {
  const id = spec.id && !ctx.s.states[spec.id] ? spec.id : spec.id && ctx.s.states[spec.id]?.dead ? spec.id : freshStateId(ctx);
  const provs = spec.provinces.filter((p) => ctx.s.provinces[p]);
  if (!provs.length) return undefined;
  const from = spec.from ? ctx.s.states[spec.from] : undefined;
  const religion = spec.religion ?? ctx.s.provinces[provs[0]].religion;
  const ruler = generateCharacter(ctx, {
    state: id,
    role: 'ruler',
    culture: spec.culture,
    religion,
    ideology: spec.ideology,
    minAge: 35,
    maxAge: 60,
    name: spec.rulerName,
  });
  const st: State = {
    id,
    name: spec.name,
    adjective: spec.adjective,
    color: spec.color,
    tier: spec.tier ?? 'minor',
    capital: provs[0],
    primaryCulture: spec.culture,
    acceptedCultures: [],
    stateReligion: religion,
    tolerance: 40,
    government: spec.government,
    ruler: ruler.id,
    treasury: 20,
    income: 0,
    expenses: 0,
    debt: 0,
    interestRate: 0.06,
    taxLevel: 'medium',
    tariffLevel: 'medium',
    highTaxMonths: 0,
    budgetPriorities: { army: 1, navy: 0, education: 1, infrastructure: 1, industry: 1 },
    stability: 20,
    legitimacy: 50,
    prestige: 10,
    infamy: 0,
    warExhaustion: 0,
    army: { size: 0, quality: from ? from.army.quality * 0.8 : 35, generals: [], doctrine: from?.army.doctrine ?? 'linear', mobilized: false, mobilizedMonths: 0 },
    navy: { ships: 0, quality: 30, steam: false },
    tech: from ? { ...from.tech } : { industry: 1, military: 1, naval: 1, admin: 1 },
    reforms: from ? { ...from.reforms } : ({} as State['reforms']),
    rulingIdeology: spec.ideology,
    movements: [],
    colonies: [],
    vassals: [],
    flags: {},
    investments: [],
    disposition: { expand: 0.3, industrialize: 0.5, reform: 0.5, riskTolerance: 0.4 },
  };
  ctx.s.states[id] = st;
  ctx.statesAdded();
  const prevOwners = new Set<StateId>();
  for (const p of provs) {
    const prov = ctx.s.provinces[p];
    const prevOwner = prov.owner;
    prevOwners.add(prevOwner);
    prov.owner = id;
    prov.controller = id;
    if (prov.capitalOf === prevOwner) prov.capitalOf = undefined;
    if (!prov.cores.includes(id)) {
      prov.cores.push(id);
      ctx.coresChanged();
    }
    if (!ctx.s.stats.provincesChangedOwner.includes(p)) ctx.s.stats.provincesChangedOwner.push(p);
  }
  ctx.invalidate();
  // army proportional to population
  st.army.size = Math.round(Math.min(150, ctx.population(id) / 120));
  ensureCapital(ctx, id);
  // every state that gave provinces may have lost its capital, not only `spec.from`
  for (const o of [...prevOwners].sort()) if (o !== spec.from && ctx.s.states[o]) {
    ensureCapital(ctx, o);
    if (!ctx.exists(o)) onStateDestroyed(ctx, o, id);
  }
  if (spec.from) {
    ensureCapital(ctx, spec.from);
    ctx.setRelation(id, spec.from, -40);
    if (!ctx.exists(spec.from)) onStateDestroyed(ctx, spec.from, id);
  }
  return st;
}
