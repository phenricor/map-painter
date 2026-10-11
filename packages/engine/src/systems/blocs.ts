// Power blocs (spec 0.6.0): an empire (an overlord with its dependencies and sphere, on a ladder of autonomy), a pact
// between sovereigns (military, ideological or religious) and a commercial league (the customs union). One of each per
// state. The empire's members are read from overlord/autonomy/sphereOf and the league's from its treaty, so the rules
// that already run them stay where they are; a Bloc record adds the name, cohesion and the agenda. Only the pact keeps
// its own list of members.
import { commitmentAct } from './commitments';
import type { AutonomyLevel, Bloc, BlocAgenda, BlocKind, BlocRung, EditorOp, BlocStance, Government, PactIdentity, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { pushSystemEvent } from './events';
import { autonomyOf, sphereMembers } from './spheres';
import { prestigeRanking, ownPowerScore, powerScore } from './rank';
import { aiGrants } from './dominion';
import { llmEnabled } from '../director/director';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export type Rung = BlocRung;
export const RUNG_PT: Record<Rung, string> = {
  sphere: 'esfera',
  dominion: 'domínio',
  protected: 'principado protegido',
  protectorate: 'protetorado',
  vassal: 'vassalo',
  company: 'companhia',
};
/** from the lightest to the tightest (the company sits with the vassal) */
export const RUNGS: Rung[] = ['sphere', 'dominion', 'protected', 'protectorate', 'vassal'];
export const KIND_PT: Record<BlocKind, string> = { empire: 'império', pact: 'pacto', league: 'liga comercial' };
export const IDENTITY_PT: Record<PactIdentity, string> = { military: 'militar', ideological: 'ideológico', religious: 'religioso', confederation: 'confederação' };
/** the identities a pact can be founded with (a confederation is made by Integrar, from its treaty) */
export const FOUNDABLE: PactIdentity[] = ['military', 'ideological', 'religious'];
export const STANCE_PT: Record<BlocStance, string> = { expand: 'expandir', consolidate: 'consolidar', defend: 'defender', contain: 'conter' };

/** regimes that read as "the same" for an ideological pact */
export function regimeFamily(g: Government): 'autocracy' | 'constitutional' | 'republic' {
  if (g === 'absolute_monarchy' || g === 'dictatorship' || g === 'theocracy') return 'autocracy';
  if (g === 'republic' || g === 'confederation') return 'republic';
  return 'constitutional';
}
const FAMILY_PT = { autocracy: 'autocracia', constitutional: 'monarquia constitucional', republic: 'república' };

/** "austríaco" → "austríaca", "francês" → "francesa", for a feminine noun */
/** the adjective as the head of a name: "Britânico", but "da Companhia" stays lower case (spec 0.6.1 imp-1) */
function adjCap(adj: string): string {
  return /^(da|do|de|das|dos) /.test(adj) ? adj : adj.charAt(0).toUpperCase() + adj.slice(1);
}

function feminine(adj: string): string {
  if (adj.endsWith('ês')) return adj.slice(0, -2) + 'esa';
  if (adj.endsWith('o')) return adj.slice(0, -1) + 'a';
  return adj;
}

export function blocList(ctx: Ctx): Bloc[] {
  return (ctx.s.diplomacy.blocs ??= []);
}
export function blocById(ctx: Ctx, id: string): Bloc | undefined {
  return blocList(ctx).find((b) => b.id === id);
}

/** the top of `x`'s chain of overlords (spec 0.6.1 imp-1: a subject's subjects belong to the top empire) */
export function rootOverlord(ctx: Ctx, x: StateId): StateId {
  let cur = x;
  for (let i = 0; i < 8; i++) {
    const o = ctx.s.states[cur]?.overlord;
    if (!o || !ctx.exists(o) || o === x) break;
    cur = o;
  }
  return cur;
}

/** every formal subject under `leader`, its subjects' subjects included */
function subjectsUnder(ctx: Ctx, leader: StateId): StateId[] {
  const out: StateId[] = [];
  const queue = [leader];
  const seen = new Set(queue);
  while (queue.length) {
    const o = queue.shift()!;
    for (const v of ctx.s.states[o]?.vassals ?? []) {
      if (seen.has(v) || ctx.s.states[v]?.overlord !== o || !ctx.exists(v)) continue;
      seen.add(v);
      out.push(v);
      queue.push(v);
    }
  }
  return out;
}

/** the members of a bloc, its leader excluded */
export function blocMembers(ctx: Ctx, b: Bloc): StateId[] {
  if (b.kind === 'empire') {
    const L = ctx.s.states[b.leader];
    if (!L) return [];
    return [...new Set([...subjectsUnder(ctx, b.leader), ...sphereMembers(ctx, b.leader)])].sort();
  }
  if (b.treatyId) {
    const t = ctx.s.diplomacy.treaties.find((x) => x.id === b.treatyId);
    return (t?.members ?? []).filter((m) => m !== b.leader && ctx.exists(m)).sort();
  }
  return (b.members ?? []).filter((m) => m !== b.leader && ctx.exists(m)).sort();
}

/** blocMembers(ctx, b).includes(x), without building the list */
function isMember(ctx: Ctx, b: Bloc, x: StateId): boolean {
  if (x === b.leader) return false;
  if (b.kind === 'empire') {
    if (!ctx.s.states[b.leader] || !ctx.exists(x)) return false;
    if (ctx.s.states[x].sphereOf === b.leader) return true;
    // a formal subject: the chain of overlords up from x reaches the leader, each link held both ways
    let cur = x;
    const seen = new Set<StateId>([x]);
    for (;;) {
      if (!ctx.exists(cur)) return false;
      const o = ctx.s.states[cur].overlord;
      if (!o || !(ctx.s.states[o]?.vassals ?? []).includes(cur)) return false;
      if (o === b.leader) return true;
      if (seen.has(o)) return false;
      seen.add(o);
      cur = o;
    }
  }
  if (b.treatyId) {
    const t = ctx.s.diplomacy.treaties.find((y) => y.id === b.treatyId);
    return !!t?.members.includes(x) && ctx.exists(x);
  }
  return !!b.members?.includes(x) && ctx.exists(x);
}

/** the rung of a state in the empire it belongs to (undefined: not a subject) */
export function rungOf(ctx: Ctx, x: StateId): Rung | undefined {
  const X = ctx.s.states[x];
  if (!X) return undefined;
  if (X.overlord && ctx.exists(X.overlord)) return autonomyOf(ctx, x);
  if (X.sphereOf && ctx.exists(X.sphereOf)) return 'sphere';
  return undefined;
}

/** a subject's share of power counted for its overlord (spec 0.6.0 blk-3) */
export function rungWeight(ctx: Ctx, r: Rung): number {
  return ctx.bal.blocs.rungWeight[r] ?? 0;
}

/** the blocs a state is in, as leader or member, one per kind */
export function blocsOf(ctx: Ctx, x: StateId): Partial<Record<BlocKind, Bloc>> {
  const out: Partial<Record<BlocKind, Bloc>> = {};
  for (const b of blocList(ctx)) {
    if (out[b.kind]) continue;
    if (b.leader === x || isMember(ctx, b, x)) out[b.kind] = b;
  }
  // a subject belongs to its overlord's empire
  if (!out.empire) {
    const X = ctx.s.states[x];
    const o = X?.overlord ? rootOverlord(ctx, x) : X?.sphereOf;
    if (o) out.empire = blocList(ctx).find((b) => b.kind === 'empire' && b.leader === o);
  }
  return out;
}

export function pactOf(ctx: Ctx, x: StateId): Bloc | undefined {
  return blocsOf(ctx, x).pact;
}

export function blocName(ctx: Ctx, b: Bloc): string {
  if (b.kind === 'league' && b.treatyId) {
    const t = ctx.s.diplomacy.treaties.find((x) => x.id === b.treatyId);
    if (t?.name) return t.name;
    return `União aduaneira de ${ctx.stateName(b.leader)}`;
  }
  if (b.name) return b.name;
  const L = ctx.s.states[b.leader];
  const adj = L?.adjective ? adjCap(L.adjective) : undefined;
  if (b.kind === 'empire') {
    const formal = blocMembers(ctx, b).some((m) => rungOf(ctx, m) !== 'sphere');
    if (!adj) return `${formal ? 'Império' : 'Esfera'} de ${ctx.stateName(b.leader)}`;
    return formal ? `Império ${adj}` : `Esfera ${/^(da|do|de|das|dos) /.test(adj) ? adj : feminine(adj.toLowerCase())}`;
  }
  return `Pacto de ${ctx.stateName(b.leader)}`;
}

/** names of the period by kind and identity, for the founder and the AI */
export function nameSuggestions(ctx: Ctx, leader: StateId, kind: BlocKind, identity?: PactIdentity): string[] {
  const L = ctx.s.states[leader];
  const capital = L ? ctx.provinceName(L.capital) : '';
  const adj = L?.adjective ? adjCap(L.adjective) : ctx.stateName(leader);
  const used = new Set(blocList(ctx).map((b) => blocName(ctx, b)));
  let list: string[];
  if (kind === 'empire') list = [`Império ${adj}`, `Comunidade ${adj}`, `Domínios de ${ctx.stateName(leader)}`];
  else if (kind === 'league') list = [`Liga de ${capital}`, `União Comercial ${adj}`, `Zona de ${capital}`];
  else if (identity === 'ideological') {
    const fam = L ? regimeFamily(L.government) : 'constitutional';
    list = fam === 'autocracy' ? ['Santa Aliança', `Liga dos Tronos`, `Aliança de ${capital}`] : fam === 'republic' ? ['Liga das Repúblicas', `Concórdia de ${capital}`, 'União Republicana'] : ['Entente Liberal', `Concerto de ${capital}`, 'Liga Constitucional'];
  } else if (identity === 'religious') list = [`Concórdia de ${capital}`, 'Liga da Fé', `Convenção de ${capital}`];
  else list = [`Liga de ${capital}`, `Pacto de ${capital}`, `Aliança ${adj}`];
  return list.filter((n) => !used.has(n));
}

// ------------------------------------------------------------------ keeping the records in step with the world
/** One record per empire (an overlord with dependencies or a sphere), per customs union and per confederation; the
 * pacts are kept as they are. Run on load and each month (spec 0.6.0 blk-1: old saves become blocs). */
export function syncBlocs(ctx: Ctx): void {
  const list = blocList(ctx);
  const keep: Bloc[] = [];
  const has = (pred: (b: Bloc) => boolean) => list.find(pred);
  // empires
  const overlords = new Set<StateId>();
  for (const id of ctx.liveStates()) {
    const X = ctx.s.states[id];
    // only the top of a chain leads an empire (spec 0.6.1 imp-1)
    if (X.overlord && ctx.exists(X.overlord)) overlords.add(rootOverlord(ctx, id));
    if (X.sphereOf && ctx.exists(X.sphereOf)) overlords.add(X.sphereOf);
  }
  for (const o of [...overlords].sort()) keep.push(has((b) => b.kind === 'empire' && b.leader === o) ?? { id: `emp:${o}`, kind: 'empire', leader: o, founded: { ...ctx.date } });
  // leagues and confederations, from their treaties
  for (const t of ctx.s.diplomacy.treaties) {
    if (t.type !== 'customs_union' && t.type !== 'confederation') continue;
    const live = t.members.filter((m) => ctx.exists(m));
    if (live.length < 2) continue;
    const leader = t.leader && live.includes(t.leader) ? t.leader : live.slice().sort((a, b) => powerScore(ctx, b) - powerScore(ctx, a) || (a < b ? -1 : 1))[0];
    const kind: BlocKind = t.type === 'customs_union' ? 'league' : 'pact';
    const old = has((b) => b.treatyId === t.id);
    // a confederation is a pact of its own identity (spec 0.6.2 conf-2; older records said 'military')
    keep.push(old ? { ...old, leader, ...(kind === 'pact' ? { identity: 'confederation' as const } : {}) } : { id: `${kind === 'league' ? 'lg' : 'pc'}:${t.id}`, kind, leader, treatyId: t.id, identity: kind === 'pact' ? 'confederation' : undefined, name: kind === 'pact' ? t.name : undefined, founded: { ...(t.started ?? ctx.date) }, cohesion: ctx.bal.blocs.cohesionStart });
  }
  // pacts of their own: alive while the leader lives and one member remains
  for (const b of list) {
    if (b.kind !== 'pact' || b.treatyId) continue;
    if (!ctx.exists(b.leader)) {
      const heir = (b.members ?? []).filter((m) => ctx.exists(m)).sort((x, y) => powerScore(ctx, y) - powerScore(ctx, x) || (x < y ? -1 : 1))[0];
      if (!heir) continue;
      b.leader = heir;
    }
    b.members = (b.members ?? []).filter((m) => ctx.exists(m) && m !== b.leader);
    // a new pact has six months to gather its members; after that, a pact of one is no pact
    const age = ctx.date.year * 12 + ctx.date.month - (b.founded.year * 12 + b.founded.month);
    if (!b.members.length && age >= ctx.bal.blocs.foundGraceMonths) continue;
    keep.push(b);
  }
  ctx.s.diplomacy.blocs = keep;
}

// ------------------------------------------------------------------ the pact
/** why `x` cannot join pact `b` now, or null */
export function joinBlocked(ctx: Ctx, b: Bloc, x: StateId): string | null {
  const X = ctx.s.states[x];
  const L = ctx.s.states[b.leader];
  if (!X || !L || !ctx.exists(x)) return 'Estado inexistente.';
  if (b.kind !== 'pact') return 'Só se convida para um pacto.';
  if (b.leader === x || blocMembers(ctx, b).includes(x)) return `${X.name} já está em ${blocName(ctx, b)}.`;
  const other = pactOf(ctx, x);
  if (other && other.id !== b.id) return `${X.name} já está em ${blocName(ctx, other)}.`;
  const r = rungOf(ctx, x);
  if (X.overlord === b.leader) return `${X.name} já está no império de ${ctx.stateName(b.leader)}.`;
  if (X.tier === 'insurgent' || X.flags.native !== undefined) return `${X.name} não é um Estado soberano.`;
  if (r && r !== 'sphere' && r !== 'dominion' && !blocMembers(ctx, b).includes(X.overlord ?? '')) return `${X.name} não tem política externa própria (${RUNG_PT[r]} de ${ctx.stateName(X.overlord!)}).`;
  if (b.identity === 'ideological' && regimeFamily(X.government) !== regimeFamily(L.government)) return `Exige o mesmo regime: ${X.name} é ${FAMILY_PT[regimeFamily(X.government)]}, ${L.name} é ${FAMILY_PT[regimeFamily(L.government)]}.`;
  if (b.identity === 'religious' && X.stateReligion !== L.stateReligion) return `Exige a mesma religião.`;
  for (const m of [b.leader, ...blocMembers(ctx, b)]) if (ctx.atWarWith(x, m)) return `${X.name} está em guerra com ${ctx.stateName(m)}.`;
  return null;
}

/** the chance `x` accepts to join `b` today, with the reasons (spec 0.6.0 blk-11: the same reckoning as the will to
 * convene — relation, a common threat, affinity, the leader's strength, stability, the bloc's agenda) */
export function joinOutlook(ctx: Ctx, b: Bloc, x: StateId): { chance: number; reasons: { text: string; good: boolean }[]; blocked: string | null } {
  const blocked = joinBlocked(ctx, b, x);
  if (blocked) return { chance: 0, reasons: [{ text: blocked, good: false }], blocked };
  const bal = ctx.bal.blocs;
  const X = ctx.s.states[x];
  const reasons: { text: string; good: boolean }[] = [];
  const rel = ctx.relation(x, b.leader);
  let score = rel / 2;
  reasons.push({ text: `relação ${rel > 0 ? '+' : ''}${Math.round(rel)}`, good: rel > 0 });
  const myRivals = new Set(X.strategy?.contain ?? []);
  const theirs = [b.leader, ...blocMembers(ctx, b)].flatMap((m) => ctx.s.states[m]?.strategy?.contain ?? []);
  const common = theirs.find((r) => myRivals.has(r) && ctx.exists(r));
  if (common) {
    score += bal.joinCommonRival;
    reasons.push({ text: `rival comum: ${ctx.stateName(common)}`, good: true });
  }
  const ratio = ownPowerScore(ctx, b.leader) / Math.max(1, ownPowerScore(ctx, x));
  if (ratio >= 2) {
    score += Math.min(bal.joinStrength, 5 * Math.log2(ratio));
    reasons.push({ text: `${ctx.stateName(b.leader)} é ${Math.round(ratio)}× mais forte`, good: true });
  }
  if (X.stability < 0) {
    score += X.stability / 2;
    reasons.push({ text: `estabilidade ${Math.round(X.stability)}`, good: false });
  }
  if (b.agenda && b.agenda.until > ctx.turn && b.agenda.targets.includes(x)) score += bal.agendaInvite;
  if (X.sphereOf && X.sphereOf !== b.leader && !blocMembers(ctx, b).includes(X.sphereOf)) {
    score -= 15;
    reasons.push({ text: `na esfera de ${ctx.stateName(X.sphereOf)}`, good: false });
  }
  const chance = clamp(1 / (1 + Math.exp(-(score - ctx.bal.blocs.joinMidpoint) / 8)), 0, 0.98);
  return { chance: Math.round(chance * 100) / 100, reasons, blocked: null };
}

/** why `x` cannot found a pact now, or null (spec 0.6.0 blk-5: a great power, or a secondary with high prestige) */
export function foundBlocked(ctx: Ctx, x: StateId): string | null {
  const X = ctx.s.states[x];
  if (!X || !ctx.exists(x)) return 'Estado inexistente.';
  const rank = prestigeRanking(ctx).indexOf(x) + 1;
  if (X.tier !== 'great_power' && (rank <= 0 || rank > ctx.bal.blocs.founderRank)) return `Só grandes potências ou países entre os ${ctx.bal.blocs.founderRank} primeiros em Poder (você: ${rank}º).`;
  const p = pactOf(ctx, x);
  if (p) return `Já está em ${blocName(ctx, p)}.`;
  const r = rungOf(ctx, x);
  if (r && r !== 'sphere' && r !== 'dominion') return `Sem política externa própria (${RUNG_PT[r]}).`;
  return null;
}

/** a new pact with its founder alone; the invitations follow */
export function foundPact(ctx: Ctx, leader: StateId, identity: PactIdentity, name: string, invites: StateId[]): { ok: boolean; text: string; bloc?: Bloc } {
  const why = foundBlocked(ctx, leader);
  if (why) return { ok: false, text: why };
  const n = String(name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60) || nameSuggestions(ctx, leader, 'pact', identity)[0] || `Pacto de ${ctx.stateName(leader)}`;
  const b: Bloc = { id: ctx.uid('pc'), kind: 'pact', identity, leader, members: [], name: n, founded: { ...ctx.date }, cohesion: ctx.bal.blocs.cohesionStart };
  blocList(ctx).push(b);
  ctx.chronicle('treaty', [leader], `${ctx.stateName(leader)} funda ${n}, um pacto ${IDENTITY_PT[identity]}.`, { bloc: b.id }, 2);
  const sent = invites.filter((x) => x !== leader).slice(0, 8);
  for (const x of sent) inviteToBloc(ctx, b, x);
  // nobody yet: the record waits for the answers (a pact alone is dropped after `foundGraceMonths`)
  return { ok: true, text: `${n} fundado${sent.length ? `; convites enviados a ${sent.map((x) => ctx.stateName(x)).join(', ')}` : ''}.`, bloc: b };
}

/** an invitation: the AI answers by its chance, the player through an event (Alertas › Decidir) */
export function inviteToBloc(ctx: Ctx, b: Bloc, x: StateId): { ok: boolean; text: string } {
  const out = joinOutlook(ctx, b, x);
  if (out.blocked) return { ok: false, text: out.blocked };
  if (ctx.isPlayer(x) && !ctx.s.meta.observer) {
    const fx = pactEffects(ctx, b);
    pushSystemEvent(ctx, x, {
      id: 'system.bloc_invite',
      kind: 'news',
      title: `${ctx.stateName(b.leader)} convida você para ${blocName(ctx, b)}`,
      text: `${blocName(ctx, b)} é um pacto ${IDENTITY_PT[b.identity ?? 'military']} liderado por ${ctx.stateName(b.leader)}${blocMembers(ctx, b).length ? `, com ${blocMembers(ctx, b).map((m) => ctx.stateName(m)).join(', ')}` : ''}. Ganha: ${fx.gains.join(' · ')}. Perde: ${fx.losses.join(' · ')}. Recusar: relações com ${ctx.stateName(b.leader)} −${ctx.bal.blocs.refuseRelations}.`,
      image: 'palace',
      choices: [
        { id: 'join', label: `Entrar em ${blocName(ctx, b)}`, effects: [], fx: `ganha: ${fx.gains.join(', ')} · perde: ${fx.losses.join(', ')}` },
        { id: 'refuse', label: 'Recusar', effects: [['state.relations', b.leader, -ctx.bal.blocs.refuseRelations]], default: true },
      ],
      anchors: [b.id, b.leader],
      expiresInTurns: 3,
    });
    return { ok: true, text: `Convite enviado a ${ctx.stateName(x)}.` };
  }
  if (ctx.rng(`bloc-invite/${b.id}/${x}/${ctx.turn}`).chance(out.chance)) {
    joinPact(ctx, b, x);
    return { ok: true, text: `${ctx.stateName(x)} entra em ${blocName(ctx, b)}.` };
  }
  ctx.addRelation(b.leader, x, -ctx.bal.blocs.refuseRelations / 2);
  return { ok: false, text: `${ctx.stateName(x)} recusa o convite (chance era ${Math.round(out.chance * 100)}%).` };
}

export function joinPact(ctx: Ctx, b: Bloc, x: StateId): string | null {
  const why = joinBlocked(ctx, b, x);
  if (why) return why;
  if (b.treatyId) {
    const t = ctx.s.diplomacy.treaties.find((y) => y.id === b.treatyId);
    if (t && !t.members.includes(x)) t.members.push(x);
    ctx.treatiesChanged();
  } else (b.members ??= []).push(x);
  ctx.chronicle('treaty', [b.leader, x], `${ctx.stateName(x)} entra em ${blocName(ctx, b)}.`, { bloc: b.id }, 2);
  return null;
}

/** leaving (or being expelled from) a pact or a league */
export function leaveBloc(ctx: Ctx, b: Bloc, x: StateId, how: 'leave' | 'expel' | 'regime' | 'cohesion' | 'decree'): string | null {
  if (!blocMembers(ctx, b).includes(x)) return `${ctx.stateName(x)} não é membro de ${blocName(ctx, b)}.`;
  const bal = ctx.bal.blocs;
  if (b.treatyId) {
    const t = ctx.s.diplomacy.treaties.find((y) => y.id === b.treatyId);
    if (t) t.members = t.members.filter((m) => m !== x);
    ctx.treatiesChanged();
  } else b.members = (b.members ?? []).filter((m) => m !== x);
  if (how === 'leave') {
    ctx.addRelation(x, b.leader, -bal.leaveRelations);
    commitmentAct(ctx, x, 'leave_bloc', b.leader);
    b.cohesion = clamp((b.cohesion ?? 50) - bal.leaveCohesion, 0, 100);
  } else if (how === 'expel') {
    ctx.addRelation(x, b.leader, -bal.leaveRelations);
    b.cohesion = clamp((b.cohesion ?? 50) - bal.expelCohesion, 0, 100);
  }
  const words = { leave: 'deixa', expel: 'é expulso de', regime: 'muda de regime e deixa', cohesion: 'se afasta e deixa', decree: '' }[how];
  // by decree the Intervention writes its own line
  if (how !== 'decree') ctx.chronicle('treaty', [b.leader, x], `${ctx.stateName(x)} ${words} ${blocName(ctx, b)}.`, { bloc: b.id }, 2);
  return null;
}

export function dissolveBloc(ctx: Ctx, b: Bloc, why: string): void {
  const name = blocName(ctx, b);
  const members = blocMembers(ctx, b);
  if (b.kind === 'empire') return; // an empire ends with its dependencies, not by decree
  if (b.treatyId) ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((t) => t.id !== b.treatyId);
  ctx.s.diplomacy.blocs = blocList(ctx).filter((x) => x.id !== b.id);
  ctx.treatiesChanged();
  ctx.chronicle('treaty', [b.leader, ...members], `${name} se dissolve${why ? `: ${why}` : ''}.`, { bloc: b.id }, 2);
}

/** `x` leaves pact `b` quietly (the caller writes the Chronicle): a member just leaves; a leader hands the pact to its
 * strongest member, and a pact left without members ends (spec 0.6.0 blk-13, 0.6.2 conf-3) */
export function exitPact(ctx: Ctx, b: Bloc, x: StateId): void {
  if (b.leader !== x) {
    leaveBloc(ctx, b, x, 'decree');
    return;
  }
  const rest = blocMembers(ctx, b);
  const heir = rest.slice().sort((p, q) => powerScore(ctx, q) - powerScore(ctx, p) || (p < q ? -1 : 1))[0];
  if (!heir || rest.length < (b.treatyId ? 2 : 1)) {
    dissolveBloc(ctx, b, '');
    return;
  }
  if (b.treatyId) {
    const t = ctx.s.diplomacy.treaties.find((y) => y.id === b.treatyId);
    if (t) {
      t.members = t.members.filter((m) => m !== x);
      t.leader = heir;
    }
    ctx.treatiesChanged();
  } else b.members = rest.filter((m) => m !== heir);
  b.leader = heir;
}

/** a state in two pacts (a confederation and another, from saves before 0.6.2) keeps the confederation (conf-3) */
function oneConfederatePact(ctx: Ctx): void {
  const pacts = blocList(ctx).filter((b) => b.kind === 'pact');
  for (const conf of pacts.filter((b) => b.treatyId)) {
    for (const x of [conf.leader, ...blocMembers(ctx, conf)]) {
      for (const other of blocList(ctx).filter((b) => b.kind === 'pact' && !b.treatyId && (b.leader === x || blocMembers(ctx, b).includes(x)))) {
        const name = blocName(ctx, other);
        exitPact(ctx, other, x);
        ctx.chronicle('treaty', [x], `${ctx.stateName(x)} deixa ${name}: já está na ${blocName(ctx, conf)}, e um país fica num pacto só.`, { bloc: other.id }, 2);
      }
    }
  }
}

/** gains and losses of being in a pact, for the invitation and the screens */
export function pactEffects(ctx: Ctx, b: Bloc): { gains: string[]; losses: string[] } {
  const bal = ctx.bal.blocs;
  switch (b.identity) {
    case 'ideological':
      return { gains: [`legitimidade +${bal.ideologicalLegitimacy}`, `movimentos contra o regime −${Math.round(bal.ideologicalMovements * 100)}%`], losses: ['quem muda de regime sai do pacto', 'sem outro pacto'] };
    case 'confederation':
      return { gains: ['os membros se defendem uns aos outros', 'cada um mantém o seu governante'], losses: ['só chama para defender, nunca para atacar', 'sem outro pacto'] };
    case 'religious':
      return { gains: [`estabilidade +${bal.religiousStability}`, `agitação religiosa −${Math.round(bal.religiousUnrest * 100)}%`], losses: ['sem outro pacto'] };
    default:
      return { gains: ['defesa mútua', 'os membros vêm às suas guerras'], losses: ['você vai às guerras dos membros', 'sem outro pacto'] };
  }
}

// ------------------------------------------------------------------ identity effects (read by politics and war)
/** the military pact partners `x` calls to a war (or is called by): every member, not their allies */
export function pactCallers(ctx: Ctx, x: StateId, enemy?: StateId): { id: StateId; bloc: Bloc }[] {
  const b = pactOf(ctx, x);
  // a confederation keeps its own rule (defence only, from its treaty); a war between members calls nobody
  if (!b || b.identity !== 'military' || b.treatyId) return [];
  const all = [b.leader, ...blocMembers(ctx, b)];
  if (enemy && all.includes(enemy)) return [];
  return all.filter((m) => m !== x).map((id) => ({ id, bloc: b }));
}
export function ideologicalPact(ctx: Ctx, x: StateId): Bloc | undefined {
  const b = pactOf(ctx, x);
  return b?.identity === 'ideological' ? b : undefined;
}
export function religiousPact(ctx: Ctx, x: StateId): Bloc | undefined {
  const b = pactOf(ctx, x);
  return b?.identity === 'religious' ? b : undefined;
}

// ------------------------------------------------------------------ cohesion
export function cohesionParts(ctx: Ctx, b: Bloc): { parts: Record<string, number>; target: number } {
  const bal = ctx.bal.blocs;
  const parts: Record<string, number> = { base: 40 };
  const all = [b.leader, ...blocMembers(ctx, b)];
  const rivals = new Map<StateId, number>();
  for (const m of all) for (const r of ctx.s.states[m]?.strategy?.contain ?? []) if (ctx.exists(r) && !all.includes(r)) rivals.set(r, (rivals.get(r) ?? 0) + 1);
  const common = [...rivals].sort((a, c) => c[1] - a[1] || (a[0] < c[0] ? -1 : 1))[0];
  if (common && common[1] >= 2) parts[`rival em comum (${ctx.stateName(common[0])})`] = bal.cohesionCommonRival;
  const rank = prestigeRanking(ctx).indexOf(b.leader) + 1;
  if (rank > 0) parts[`prestígio do líder (${rank}º)`] = Math.round(Math.max(0, bal.cohesionLeaderPrestige * (1 - (rank - 1) / 15)));
  const L = ctx.s.states[b.leader];
  if (L && all.length > 1) {
    const same = all.filter((m) => {
      const M = ctx.s.states[m];
      return M && (regimeFamily(M.government) === regimeFamily(L.government) || M.stateReligion === L.stateReligion);
    }).length;
    parts['afinidade dos membros'] = Math.round((bal.cohesionAffinity * same) / all.length);
  }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (ctx.atWarWith(all[i], all[j])) parts[`${ctx.stateName(all[i])} e ${ctx.stateName(all[j])} em guerra`] = (parts[`${ctx.stateName(all[i])} e ${ctx.stateName(all[j])} em guerra`] ?? 0) - bal.cohesionWarBetween;
  if (L?.flags.lost_war !== undefined) parts['líder humilhado numa paz'] = -bal.cohesionHumiliated;
  const unhappy = blocMembers(ctx, b).filter((m) => ctx.relation(m, b.leader) < 0);
  if (unhappy.length) parts[`${unhappy.map((m) => ctx.stateName(m)).join(', ')} insatisfeito${unhappy.length > 1 ? 's' : ''}`] = -bal.cohesionUnhappy * unhappy.length;
  if (b.agenda && b.agenda.until > ctx.turn && (b.agenda.stance === 'consolidate' || b.agenda.stance === 'defend')) parts[`agenda: ${STANCE_PT[b.agenda.stance]}`] = b.agenda.stance === 'consolidate' ? bal.agendaConsolidate : bal.agendaDefend;
  return { parts, target: clamp(Object.values(parts).reduce((a, v) => a + v, 0), 0, 100) };
}

/** a member's loyalty to the leader, 0..100 (relation, and for a subject its satisfaction) */
export function loyaltyOf(ctx: Ctx, b: Bloc, x: StateId): number {
  if (b.kind === 'empire') return Math.round(ctx.s.states[x]?.satisfaction ?? clamp(50 + ctx.relation(x, b.leader) / 2, 0, 100));
  return Math.round(clamp(50 + ctx.relation(x, b.leader) / 2, 0, 100));
}

// ------------------------------------------------------------------ monthly
export function blocsMonthly(ctx: Ctx): void {
  syncBlocs(ctx);
  oneConfederatePact(ctx);
  const bal = ctx.bal.blocs;
  for (const b of blocList(ctx).slice()) {
    if (b.kind === 'empire') continue;
    // cohesion moves toward its target
    const t = cohesionParts(ctx, b).target;
    b.cohesion = Math.round(clamp((b.cohesion ?? bal.cohesionStart) + clamp((t - (b.cohesion ?? bal.cohesionStart)) * 0.1, -bal.cohesionStep, bal.cohesionStep), 0, 100) * 10) / 10;
    if (b.kind === 'pact') {
      // a member that changed regime leaves an ideological pact
      if (b.identity === 'ideological') {
        const L = ctx.s.states[b.leader];
        for (const m of blocMembers(ctx, b)) if (L && regimeFamily(ctx.s.states[m].government) !== regimeFamily(L.government)) leaveBloc(ctx, b, m, 'regime');
      }
      if ((b.cohesion ?? 0) <= 0) {
        dissolveBloc(ctx, b, 'a coesão chegou a zero');
        continue;
      }
      // below the line, the least loyal AI member may leave
      if ((b.cohesion ?? 0) < bal.cohesionLeave) {
        const m = blocMembers(ctx, b)
          .filter((x) => !ctx.isPlayer(x))
          .sort((x, y) => loyaltyOf(ctx, b, x) - loyaltyOf(ctx, b, y) || (x < y ? -1 : 1))[0];
        if (m && ctx.rng(`bloc-leave/${b.id}/${ctx.turn}`).chance(bal.leaveChance * (1 + (bal.cohesionLeave - (b.cohesion ?? 0)) / bal.cohesionLeave))) leaveBloc(ctx, b, m, 'cohesion');
      }
    }
    // the agenda's modifiers (spec 0.6.0 blk-12): relations drift toward targets and away from rivals
    const a = b.agenda;
    if (a && a.until > ctx.turn) {
      if (a.stance === 'expand') for (const x of a.targets) if (ctx.exists(x)) ctx.addRelation(b.leader, x, bal.agendaRelations);
      if (a.stance === 'contain') for (const r of a.rivals) if (ctx.exists(r)) for (const m of [b.leader, ...blocMembers(ctx, b)]) ctx.addRelation(m, r, -bal.agendaRelations);
    }
  }
  aiBlocs(ctx);
  aiGrants(ctx);
  blocAgendas(ctx);
}

// ------------------------------------------------------------------ the Director's agenda (blk-12)
/** blocs whose agenda the Director (or the engine) sets: every bloc the player does not lead */
function agendaBlocs(ctx: Ctx): Bloc[] {
  return blocList(ctx).filter((b) => !ctx.isPlayer(b.leader) || ctx.s.meta.autopilot);
}

/** Each January one call (`director.blocs`) asks the Director for the year's agenda of every AI bloc; offline, or
 * without an answer in `agendaWaitMonths`, the engine sets its own (the same reckoning), sealed "gerado sem IA". */
function blocAgendas(ctx: Ctx): void {
  const bal = ctx.bal.blocs;
  const pending = ctx.s.worldFlags.blocs_pending as string | undefined;
  if (pending) {
    const turn = Number(pending.split('@')[1]);
    if (ctx.turn - turn >= bal.agendaWaitMonths || turn < 0) {
      delete ctx.s.worldFlags.blocs_pending;
      fillAgendas(ctx);
    }
    return;
  }
  if (ctx.date.month !== 1) return;
  const blocs = agendaBlocs(ctx);
  if (!blocs.length) return;
  if (llmEnabled(ctx)) {
    const id = `blocs_${ctx.turn}`;
    ctx.out.llmRequests.push({ id, fn: 'director.blocs', turn: ctx.turn, payload: { briefing: blocBriefing(ctx), model: ctx.s.settings.models.director } });
    ctx.s.worldFlags.blocs_pending = `${id}@${ctx.turn}`;
  } else fillAgendas(ctx);
}

/** the engine's agenda for every AI bloc whose agenda ran out */
export function fillAgendas(ctx: Ctx): void {
  for (const b of agendaBlocs(ctx)) if (!b.agenda || b.agenda.until <= ctx.turn) b.agenda = engineAgenda(ctx, b);
}

/** what the Director reads: every AI bloc with its members, cohesion, rivals, wars and current agenda; the would-be
 * founders; the ids it may use */
export function blocBriefing(ctx: Ctx): string {
  const lines: string[] = [];
  const name = (x: StateId) => `${ctx.stateName(x)} [${x}]`;
  lines.push(`Data: ${ctx.date.month}/${ctx.date.year}. Jogador: ${name(ctx.player)} (não decida pelos blocos que ele lidera).`);
  for (const b of blocList(ctx)) {
    const members = blocMembers(ctx, b);
    const player = ctx.isPlayer(b.leader) && !ctx.s.meta.autopilot;
    const rivals = [...new Set([b.leader, ...members].flatMap((m) => ctx.s.states[m]?.strategy?.contain ?? []))].filter((r) => ctx.exists(r)).slice(0, 4);
    const wars = [b.leader, ...members].filter((m) => ctx.atWar(m)).map((m) => ctx.stateName(m));
    lines.push(
      `- ${b.id} "${blocName(ctx, b)}" (${KIND_PT[b.kind]}${b.identity ? ` ${IDENTITY_PT[b.identity]}` : ''}${player ? ', DO JOGADOR: não proponha agenda' : ''}); líder ${name(b.leader)}; membros: ${members.map((m) => (b.kind === 'empire' ? `${name(m)} ${RUNG_PT[rungOf(ctx, m) ?? 'sphere']}` : name(m))).join(', ') || 'nenhum'}${b.cohesion !== undefined ? `; coesão ${Math.round(b.cohesion)}` : ''}${rivals.length ? `; rivais: ${rivals.map(name).join(', ')}` : ''}${wars.length ? `; em guerra: ${wars.join(', ')}` : ''}${b.agenda ? `; agenda atual: ${STANCE_PT[b.agenda.stance]} (${b.agenda.why})` : ''}.`,
    );
  }
  const founders = prestigeRanking(ctx)
    .slice(0, ctx.bal.blocs.founderRank)
    .filter((x) => !ctx.isPlayer(x) && !foundBlocked(ctx, x));
  if (founders.length) lines.push(`Podem fundar um pacto: ${founders.map(name).join(', ')}.`);
  return lines.join('\n');
}

/** The Director's answer, validated and applied as modifiers (a logged action, spec 0.6.0 blk-12) */
export function intakeBlocAgendas(ctx: Ctx, requestId: string, response: unknown): { applied: number; rejected: string[] } {
  const rejected: string[] = [];
  let applied = 0;
  const pending = ctx.s.worldFlags.blocs_pending as string | undefined;
  if (pending && pending.startsWith(requestId)) delete ctx.s.worldFlags.blocs_pending;
  const r = (response ?? {}) as { agendas?: unknown[]; found?: unknown[]; dissolve?: unknown[] };
  for (const raw of Array.isArray(r.agendas) ? r.agendas.slice(0, 30) : []) {
    const a = raw as Partial<BlocAgenda> & { bloc?: string };
    const b = a.bloc ? findBloc(ctx, a.bloc) : undefined;
    if (!b) {
      rejected.push(`agenda: bloco inexistente (${String(a.bloc)})`);
      continue;
    }
    const v = validateAgenda(ctx, b, a, 'llm');
    if (!v.agenda) {
      rejected.push(`agenda de ${blocName(ctx, b)}: ${v.why}`);
      continue;
    }
    b.agenda = v.agenda;
    applied++;
  }
  for (const raw of Array.isArray(r.found) ? r.found.slice(0, 2) : []) {
    const f = raw as { identity?: PactIdentity; leader?: StateId; invites?: StateId[]; name?: string };
    if (!f.leader || !ctx.exists(f.leader) || ctx.isPlayer(f.leader)) {
      rejected.push(`fundar: líder inválido (${String(f.leader)})`);
      continue;
    }
    if (!f.identity || !FOUNDABLE.includes(f.identity)) {
      rejected.push('fundar: identidade inválida');
      continue;
    }
    const res = foundPact(ctx, f.leader, f.identity, f.name ?? '', (f.invites ?? []).filter((x) => typeof x === 'string' && ctx.exists(x)));
    if (res.ok) applied++;
    else rejected.push(`fundar (${ctx.stateName(f.leader)}): ${res.text}`);
  }
  for (const raw of Array.isArray(r.dissolve) ? r.dissolve.slice(0, 2) : []) {
    const d = raw as { bloc?: string; why?: string };
    const b = d.bloc ? findBloc(ctx, d.bloc) : undefined;
    if (!b || b.kind === 'empire' || ctx.isPlayer(b.leader) || blocMembers(ctx, b).some((m) => ctx.isPlayer(m))) {
      rejected.push(`dissolver: ${b ? 'não é um bloco que a IA possa desfazer' : 'bloco inexistente'}`);
      continue;
    }
    dissolveBloc(ctx, b, String(d.why ?? '').slice(0, 160));
    applied++;
  }
  fillAgendas(ctx);
  return { applied, rejected };
}

/** the AI's own bloc moves (spec 0.6.0 blk-11): leaders invite, founders found, unhappy members leave */
function aiBlocs(ctx: Ctx): void {
  const bal = ctx.bal.blocs;
  // invitations from AI-led pacts
  for (const b of blocList(ctx).slice()) {
    if (b.kind !== 'pact' || b.treatyId || ctx.isPlayer(b.leader)) continue;
    const expanding = !b.agenda || b.agenda.until <= ctx.turn || b.agenda.stance === 'expand';
    if (!expanding || blocMembers(ctx, b).length >= bal.maxMembers) continue;
    if (!ctx.rng(`bloc-ai-invite/${b.id}/${ctx.turn}`).chance(bal.inviteChance)) continue;
    const pool = (b.agenda?.targets.length ? b.agenda.targets : inviteCandidates(ctx, b)).filter((x) => !joinBlocked(ctx, b, x));
    const best = pool.map((x) => ({ x, c: joinOutlook(ctx, b, x).chance })).sort((p, q) => q.c - p.c || (p.x < q.x ? -1 : 1))[0];
    if (best && best.c >= 0.35) inviteToBloc(ctx, b, best.x);
  }
  // unhappy AI members of a pact leave
  for (const b of blocList(ctx).slice()) {
    if (b.kind !== 'pact') continue;
    for (const m of blocMembers(ctx, b)) {
      if (ctx.isPlayer(m)) continue;
      if (ctx.relation(m, b.leader) < bal.leaveRelationBelow && ctx.rng(`bloc-unhappy/${b.id}/${m}/${ctx.turn}`).chance(bal.leaveChance)) leaveBloc(ctx, b, m, 'leave');
    }
  }
  // AI founders: great powers and high-prestige states without a pact, with partners who would come
  if (ctx.date.month !== 7) return;
  for (const x of prestigeRanking(ctx).slice(0, bal.founderRank)) {
    if (ctx.isPlayer(x) || foundBlocked(ctx, x)) continue;
    if (!ctx.rng(`bloc-found/${x}/${ctx.date.year}`).chance(bal.foundChance)) continue;
    const X = ctx.s.states[x];
    const identity: PactIdentity = X.strategy?.contain.length ? 'military' : regimeFamily(X.government) === 'autocracy' ? 'ideological' : 'military';
    const probe: Bloc = { id: 'probe', kind: 'pact', identity, leader: x, members: [], founded: { ...ctx.date }, cohesion: bal.cohesionStart };
    const partners = inviteCandidates(ctx, probe)
      .map((y) => ({ y, c: joinOutlook(ctx, probe, y).chance }))
      .filter((p) => p.c >= bal.foundPartnerChance)
      .sort((p, q) => q.c - p.c || (p.y < q.y ? -1 : 1))
      .slice(0, 3);
    if (partners.length < 2) continue;
    foundPact(ctx, x, identity, nameSuggestions(ctx, x, 'pact', identity)[0] ?? `Pacto de ${ctx.stateName(x)}`, partners.map((p) => p.y));
  }
}

/** the states worth inviting: those that like the leader and fear what it fears */
export function inviteCandidates(ctx: Ctx, b: Bloc): StateId[] {
  return ctx
    .liveStates()
    .filter((y) => y !== b.leader && ctx.s.states[y].tier !== 'insurgent' && !ctx.s.states[y].flags.rebel && ctx.s.states[y].flags.native === undefined && ctx.relation(y, b.leader) > 20)
    .sort((p, q) => ctx.relation(q, b.leader) - ctx.relation(p, b.leader) || (p < q ? -1 : 1))
    .slice(0, 12);
}

// ------------------------------------------------------------------ the agenda (the Director's, or the engine's)
/** The engine's own agenda for a bloc: the reserve when the AI is off or does not answer (spec 0.6.0 blk-12) */
export function engineAgenda(ctx: Ctx, b: Bloc): BlocAgenda {
  const until = ctx.turn + ctx.bal.blocs.agendaMonths;
  const all = [b.leader, ...blocMembers(ctx, b)];
  const rivals = [...new Set(all.flatMap((m) => ctx.s.states[m]?.strategy?.contain ?? []))].filter((r) => ctx.exists(r) && !all.includes(r)).slice(0, 3);
  const threatened = all.some((m) => ctx.atWar(m));
  const coh = b.cohesion ?? 60;
  let stance: BlocStance;
  if (b.kind !== 'empire' && coh < 40) stance = 'consolidate';
  else if (threatened) stance = 'defend';
  else if (rivals.length) stance = 'contain';
  else stance = 'expand';
  const targets = stance === 'expand' && b.kind === 'pact' ? inviteCandidates(ctx, b).filter((x) => !joinBlocked(ctx, b, x)).slice(0, 3) : [];
  const why =
    stance === 'consolidate'
      ? `${blocName(ctx, b)} precisa se recompor antes de crescer.`
      : stance === 'defend'
        ? `${blocName(ctx, b)} fecha fileiras diante da guerra.`
        : stance === 'contain'
          ? `${blocName(ctx, b)} se volta contra ${rivals.map((r) => ctx.stateName(r)).join(' e ')}.`
          : `${blocName(ctx, b)} busca novos membros.`;
  return { stance, targets, rivals: stance === 'contain' ? rivals : [], why, until, source: 'engine' };
}

/** validate an agenda (from the LLM, the Intervention or the engine): known states, not the player's bloc */
export function validateAgenda(ctx: Ctx, b: Bloc, a: Partial<BlocAgenda>, source: BlocAgenda['source']): { agenda?: BlocAgenda; why?: string } {
  if (ctx.isPlayer(b.leader) && source === 'llm') return { why: 'o jogador decide a agenda do próprio bloco' };
  const stance = a.stance;
  if (!stance || !(stance in STANCE_PT)) return { why: 'postura inválida' };
  const all = [b.leader, ...blocMembers(ctx, b)];
  const targets = (a.targets ?? []).filter((x) => typeof x === 'string' && ctx.exists(x) && !all.includes(x)).slice(0, 4);
  const rivals = (a.rivals ?? []).filter((x) => typeof x === 'string' && ctx.exists(x) && !all.includes(x)).slice(0, 3);
  const why = String(a.why ?? '').trim().slice(0, 240) || engineAgenda(ctx, b).why;
  return { agenda: { stance, targets, rivals, why, until: ctx.turn + ctx.bal.blocs.agendaMonths, source } };
}

/** the rivals named by the "contain" agendas of the blocs `x` is in (read once per AI state per month) */
export function agendaRivals(ctx: Ctx, x: StateId): Set<StateId> {
  const out = new Set<StateId>();
  for (const b of Object.values(blocsOf(ctx, x))) if (b?.agenda && b.agenda.until > ctx.turn && b.agenda.stance === 'contain') for (const r of b.agenda.rivals) out.add(r);
  return out;
}

/** the war-will bonus a bloc's "contain" agenda gives its members against a rival (read by the AI's war choice) */
export function agendaWarBonus(ctx: Ctx, x: StateId, target: StateId): number {
  for (const b of Object.values(blocsOf(ctx, x))) {
    if (b?.agenda && b.agenda.until > ctx.turn && b.agenda.stance === 'contain' && b.agenda.rivals.includes(target)) return ctx.bal.blocs.agendaWar;
  }
  return 0;
}


// ------------------------------------------------------------------ the player's moves (logged actions)
/** a bloc by its id or by the treaty behind it */
export function findBloc(ctx: Ctx, id: string): Bloc | undefined {
  return blocById(ctx, id) ?? blocList(ctx).find((b) => b.treatyId === id);
}

export function renameAnyBloc(ctx: Ctx, by: StateId, id: string, name: string): { ok: boolean; text: string } {
  const b = findBloc(ctx, id);
  if (!b) return { ok: false, text: 'Bloco inexistente.' };
  if (b.leader !== by) return { ok: false, text: 'Só quem lidera o bloco pode dar nome a ele.' };
  const n = String(name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!n) return { ok: false, text: 'Dê um nome ao bloco.' };
  const before = blocName(ctx, b);
  b.name = n;
  const t = b.treatyId ? ctx.s.diplomacy.treaties.find((x) => x.id === b.treatyId) : undefined;
  if (t) t.name = n;
  ctx.chronicle('treaty', [b.leader, ...blocMembers(ctx, b)], `"${before}" passa a se chamar "${n}".`, { bloc: b.id }, 1);
  return { ok: true, text: `O bloco agora se chama "${n}".` };
}

export function playerBlocAction(ctx: Ctx, me: StateId, a: { type: string; bloc?: string; target?: StateId; identity?: PactIdentity; name?: string; invites?: StateId[] }): { ok: boolean; text: string } {
  const bal = ctx.bal.blocs;
  if (a.type === 'bloc.found') {
    if (!a.identity || !FOUNDABLE.includes(a.identity)) return { ok: false, text: 'Identidade inválida.' };
    const r = foundPact(ctx, me, a.identity, a.name ?? '', (a.invites ?? []).filter((x) => typeof x === 'string'));
    return { ok: r.ok, text: r.text };
  }
  const b = a.bloc ? findBloc(ctx, a.bloc) : undefined;
  if (!b) return { ok: false, text: 'Bloco inexistente.' };
  switch (a.type) {
    case 'bloc.invite': {
      if (b.leader !== me) return { ok: false, text: 'Só quem lidera convida.' };
      if (b.kind !== 'pact') return { ok: false, text: 'Convida-se para um pacto; a liga comercial recebe pela união aduaneira, o império pela esfera.' };
      return inviteToBloc(ctx, b, a.target ?? '');
    }
    case 'bloc.leave': {
      if (b.leader === me) return { ok: false, text: 'O líder não sai: dissolve o bloco.' };
      if (b.kind === 'empire') return { ok: false, text: 'Do império se sai pela independência (Diplomacia › dependências).' };
      const why = leaveBloc(ctx, b, me, 'leave');
      return why ? { ok: false, text: why } : { ok: true, text: `Você deixou ${blocName(ctx, b)} (relações com ${ctx.stateName(b.leader)} −${bal.leaveRelations}).` };
    }
    case 'bloc.expel': {
      if (b.leader !== me) return { ok: false, text: 'Só quem lidera expulsa.' };
      if (b.kind === 'empire') return { ok: false, text: 'Um súdito sai do império pela independência.' };
      const why = leaveBloc(ctx, b, a.target ?? '', 'expel');
      return why ? { ok: false, text: why } : { ok: true, text: `${ctx.stateName(a.target ?? '')} foi expulso (coesão −${bal.expelCohesion}).` };
    }
    case 'bloc.dissolve': {
      if (b.leader !== me) return { ok: false, text: 'Só quem lidera dissolve.' };
      if (b.kind === 'empire') return { ok: false, text: 'Um império se desfaz súdito a súdito.' };
      const name = blocName(ctx, b);
      dissolveBloc(ctx, b, `por decisão de ${ctx.stateName(me)}`);
      ctx.s.states[me].prestige = Math.max(0, ctx.s.states[me].prestige - bal.dissolvePrestige);
      return { ok: true, text: `${name} foi dissolvido (prestígio −${bal.dissolvePrestige}).` };
    }
  }
  return { ok: false, text: 'Ação desconhecida.' };
}
