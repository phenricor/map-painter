// The Intervention's bloc operations (spec 0.6.0 blk-13): every move of the bloc system, by decree. Each one returns
// the words for the Chronicle and a check of its own result (spec 0.5.0 bug-3), or the reason it cannot be done.
import type { Bloc, EditorOp, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { powerScore } from './rank';
import { addTreaty, endBond } from './diplomacy';
import { enterSphere, leaveSphere } from './spheres';
import { GRANT_RUNGS, grantDominion, tributeLimit } from './dominion';
import { IDENTITY_PT, KIND_PT, RUNG_PT, RUNGS, STANCE_PT, blocList, blocMembers, blocName, blocsOf, findBloc, leaveBloc, dissolveBloc, nameSuggestions, pactOf, regimeFamily, rootOverlord, rungOf, syncBlocs, validateAgenda, type Rung } from './blocs';

export type BlocEditorOp = Extract<EditorOp, { op: `bloc_${string}` } | { op: 'release_dominion' }>;
type Result = { err: string } | { diff: string; check: () => string | null };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const norm = (t: string) => t.trim().toLowerCase().replace(/["“”']/g, '');
const cleanName = (n: unknown) => String(n ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);

/** a bloc by its id, the treaty behind it, or its name */
export function resolveBloc(ctx: Ctx, ref: string): Bloc | undefined {
  const r = String(ref ?? '').trim();
  return findBloc(ctx, r) ?? blocList(ctx).find((b) => norm(blocName(ctx, b)) === norm(r));
}

function names(ctx: Ctx, ids: StateId[]): string {
  const n = ids.map((x) => ctx.stateName(x));
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n[n.length - 1]}` : (n[0] ?? '');
}

/** only a great power keeps a sphere (the monthly rule of the spheres drops the others) */
function sphereBlocked(ctx: Ctx, leader: StateId, rung: Rung): string | null {
  return rung === 'sphere' && ctx.s.states[leader]?.tier !== 'great_power' ? `só uma grande potência mantém uma esfera (${ctx.stateName(leader)} não é); escolha outro degrau` : null;
}

/** why `x` cannot be in a pact of `leader` with that identity and those members, even by decree */
function pactBlocked(ctx: Ctx, leader: StateId, identity: Bloc['identity'], x: StateId, others: StateId[]): string | null {
  const X = ctx.s.states[x];
  const L = ctx.s.states[leader];
  if (!X || !ctx.exists(x)) return `Estado inexistente (${x})`;
  if (X.tier === 'insurgent' || X.flags.native !== undefined) return `${X.name} não é um Estado soberano`;
  if (identity === 'ideological' && regimeFamily(X.government) !== regimeFamily(L.government)) return `um pacto ideológico exige o mesmo regime (${X.name} e ${L.name} diferem); mude antes o governo`;
  if (identity === 'religious' && X.stateReligion !== L.stateReligion) return `um pacto religioso exige a mesma religião (${X.name} e ${L.name} diferem)`;
  for (const m of [leader, ...others]) if (m !== x && ctx.atWarWith(x, m)) return `${X.name} está em guerra com ${ctx.stateName(m)}`;
  return null;
}

/** by decree `x` leaves the pact it is in (its leader too: the leadership passes to the strongest member, and a pact
 * left alone ends); returns the name of the pact left, for the Chronicle */
function leaveOwnPact(ctx: Ctx, x: StateId, except?: string): string | undefined {
  const p = pactOf(ctx, x);
  if (!p || p.id === except) return undefined;
  const name = blocName(ctx, p);
  if (p.leader !== x) {
    leaveBloc(ctx, p, x, 'decree');
    return name;
  }
  const rest = blocMembers(ctx, p);
  const heir = rest.slice().sort((a, b) => powerScore(ctx, b) - powerScore(ctx, a) || (a < b ? -1 : 1))[0];
  if (!heir || rest.length < (p.treatyId ? 2 : 1)) {
    dissolveBloc(ctx, p, '');
    return name;
  }
  if (p.treatyId) {
    const t = ctx.s.diplomacy.treaties.find((y) => y.id === p.treatyId);
    if (t) {
      t.members = t.members.filter((m) => m !== x);
      t.leader = heir;
    }
    ctx.treatiesChanged();
  } else p.members = rest.filter((m) => m !== heir);
  p.leader = heir;
  return name;
}

function leaveLeagues(ctx: Ctx, x: StateId, except?: string): void {
  for (const t of ctx.s.diplomacy.treaties) {
    if (t.type !== 'customs_union' || t.id === except || !t.members.includes(x)) continue;
    t.members = t.members.filter((m) => m !== x);
    if (t.leader === x) t.leader = t.members.slice().sort((a, b) => ctx.industryTotal(b) - ctx.industryTotal(a) || (a < b ? -1 : 1))[0];
  }
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((t) => t.type !== 'customs_union' || t.members.length >= 2);
  ctx.treatiesChanged();
}

/** put `x` on a rung of `leader`'s empire (out of any other) */
function placeInEmpire(ctx: Ctx, leader: StateId, x: StateId, rung: Rung): void {
  const X = ctx.s.states[x];
  if (X.overlord && (X.overlord !== leader || rung === 'sphere')) endBond(ctx, X.overlord, x);
  if (X.sphereOf && (X.sphereOf !== leader || rung !== 'sphere')) leaveSphere(ctx, x, 'switch');
  if (rung === 'sphere') {
    if (X.sphereOf !== leader) enterSphere(ctx, leader, x);
    (X.influence ??= {})[leader] = Math.max(X.influence[leader] ?? 0, ctx.bal.spheres.sphereInfluence);
  } else {
    if (X.overlord !== leader) addTreaty(ctx, 'vassalage', [leader, x]);
    X.autonomy = rung;
    X.satisfaction ??= 60;
  }
}

function removeFromEmpire(ctx: Ctx, leader: StateId, x: StateId): void {
  const X = ctx.s.states[x];
  // a subject's subject leaves through its own overlord (spec 0.6.1 imp-1)
  if (X.overlord && rootOverlord(ctx, x) === leader) endBond(ctx, X.overlord, x);
  if (X.sphereOf === leader) leaveSphere(ctx, x, 'switch');
}

const isRung = (r: unknown): r is Rung => typeof r === 'string' && (RUNGS as string[]).includes(r);

export function applyBlocOp(ctx: Ctx, op: BlocEditorOp): Result {
  if (op.op === 'release_dominion') {
    const def = ctx.content.nations.find((n) => n.id === op.nation);
    if (!def) return { err: 'Povo inexistente' };
    if (!ctx.exists(op.from)) return { err: 'Estado inexistente' };
    if (!GRANT_RUNGS.includes(op.rung)) return { err: 'Degrau inválido' };
    const sb = sphereBlocked(ctx, op.from, op.rung);
    if (sb) return { err: sb };
    const tribute = typeof op.tribute === 'number' && Number.isFinite(op.tribute) ? clamp(op.tribute, 0, 0.5) : tributeLimit(ctx, op.rung).usual;
    const r = grantDominion(ctx, op.from, op.nation, op.rung, tribute);
    if (!r.ok) return { err: r.text.replace(/\.$/, '') };
    const id = r.state!;
    return {
      diff: `${ctx.stateName(op.from)} concede a ${def.name} um Estado próprio, como ${RUNG_PT[op.rung]} no seu império`,
      check: () => (!ctx.exists(id) ? 'o Estado não nasceu' : rungOf(ctx, id) !== op.rung ? 'o degrau não confere' : null),
    };
  }
  if (op.op === 'bloc_create') {
    if (!(op.kind in KIND_PT)) return { err: 'Tipo de bloco inexistente' };
    const L = op.leader;
    if (!ctx.exists(L)) return { err: 'Líder inexistente' };
    const members = [...new Set((op.members ?? []).filter((m) => m !== L))];
    const gone = members.find((m) => !ctx.exists(m));
    if (gone) return { err: `Estado inexistente (${gone})` };
    if (!members.length) return { err: 'Um bloco precisa de ao menos um membro além do líder' };
    const name = cleanName(op.name);
    const kind = op.kind;
    if (kind === 'pact') {
      const identity = op.identity && op.identity in IDENTITY_PT ? op.identity : 'military';
      for (const m of members) {
        const why = pactBlocked(ctx, L, identity, m, members);
        if (why) return { err: why };
      }
      const left = [L, ...members].map((x) => [x, leaveOwnPact(ctx, x)] as const).filter(([, n]) => n);
      const b: Bloc = { id: ctx.uid('pc'), kind: 'pact', identity, leader: L, members, name: name || nameSuggestions(ctx, L, 'pact', identity)[0] || `Pacto de ${ctx.stateName(L)}`, founded: { ...ctx.date }, cohesion: ctx.bal.blocs.cohesionStart };
      blocList(ctx).push(b);
      const moved = left.map(([x, n]) => `${ctx.stateName(x)} deixa ${n}`).join('; ');
      return { diff: `nasce ${b.name}, pacto ${IDENTITY_PT[identity]} de ${names(ctx, [L, ...members])}${moved ? ` (${moved})` : ''}`, check: () => createCheck(ctx, 'pact', L, members) };
    }
    if (kind === 'league') {
      for (const x of [L, ...members]) leaveLeagues(ctx, x);
      const t = addTreaty(ctx, 'customs_union', [L, ...members], undefined, name || undefined, L);
      if (!t) return { err: 'A união aduaneira não se formou' };
      t.leader = L;
      syncBlocs(ctx);
      const b = blocList(ctx).find((x) => x.treatyId === t.id);
      if (b && name) b.name = name;
      return { diff: `nasce ${b ? blocName(ctx, b) : 'uma liga comercial'}, liga comercial de ${names(ctx, [L, ...members])}`, check: () => createCheck(ctx, 'league', L, members) };
    }
    const rung: Rung = ctx.s.states[L].tier === 'great_power' ? 'sphere' : 'protected';
    if (members.some((m) => m === ctx.s.states[L].overlord)) return { err: `${ctx.stateName(L)} não pode ter o próprio suserano no império` };
    for (const m of members) placeInEmpire(ctx, L, m, rung);
    syncBlocs(ctx);
    const b = blocList(ctx).find((x) => x.kind === 'empire' && x.leader === L);
    if (b && name) b.name = name;
    return { diff: `${names(ctx, members)} ${members.length > 1 ? 'entram' : 'entra'} no império de ${ctx.stateName(L)}${b ? `, ${blocName(ctx, b)},` : ''} como ${RUNG_PT[rung]}`, check: () => createCheck(ctx, 'empire', L, members) };
  }
  const b = resolveBloc(ctx, op.bloc);
  if (!b) return { err: 'Bloco inexistente' };
  const bname = blocName(ctx, b);
  let diffNote = '';
  switch (op.op) {
    case 'bloc_dissolve': {
      const members = blocMembers(ctx, b);
      if (b.kind === 'empire') {
        for (const m of members) removeFromEmpire(ctx, b.leader, m);
        syncBlocs(ctx);
      } else dissolveBloc(ctx, b, '');
      return { diff: `${bname} se desfaz${b.kind === 'empire' && members.length ? `: ${names(ctx, members)} ficam livres` : ''}`, check: () => (blocList(ctx).some((x) => x.id === b.id) ? 'o bloco ainda existe' : null) };
    }
    case 'bloc_join': {
      const x = op.state;
      if (!ctx.exists(x)) return { err: 'Estado inexistente' };
      if (x === b.leader || blocMembers(ctx, b).includes(x)) {
        if (b.kind !== 'empire' || !op.rung || rungOf(ctx, x) === op.rung) return { err: `${ctx.stateName(x)} já está em ${bname}` };
      }
      if (b.kind === 'empire') {
        const rung = op.rung ?? (ctx.s.states[b.leader].tier === 'great_power' ? 'sphere' : 'protected');
        if (!isRung(rung)) return { err: 'Degrau inválido' };
        const sb = sphereBlocked(ctx, b.leader, rung);
        if (sb) return { err: sb };
        if (ctx.s.states[b.leader].overlord === x) return { err: `${ctx.stateName(x)} é o suserano de ${ctx.stateName(b.leader)}` };
        placeInEmpire(ctx, b.leader, x, rung);
        syncBlocs(ctx);
        return { diff: `${ctx.stateName(x)} entra em ${bname} como ${RUNG_PT[rung]}`, check: () => (rungOf(ctx, x) === rung && blocsOf(ctx, x).empire?.leader === b.leader ? null : `${ctx.stateName(x)} não está no império`) };
      }
      if (b.kind === 'pact') {
        const why = pactBlocked(ctx, b.leader, b.identity, x, blocMembers(ctx, b));
        if (why) return { err: why };
        const left = leaveOwnPact(ctx, x, b.id);
        if (left) diffNote = ` (deixa ${left})`;
        if (b.treatyId) {
          const t = ctx.s.diplomacy.treaties.find((y) => y.id === b.treatyId);
          if (t && !t.members.includes(x)) t.members.push(x);
          ctx.treatiesChanged();
        } else (b.members ??= []).push(x);
      } else {
        leaveLeagues(ctx, x, b.treatyId);
        const t = ctx.s.diplomacy.treaties.find((y) => y.id === b.treatyId);
        if (!t) return { err: 'A liga não tem tratado' };
        if (!t.members.includes(x)) t.members.push(x);
        ctx.treatiesChanged();
      }
      return { diff: `${ctx.stateName(x)} entra em ${bname}${diffNote}`, check: () => (blocsOf(ctx, x)[b.kind]?.id === b.id ? null : `${ctx.stateName(x)} não está em ${bname}`) };
    }
    case 'bloc_leave': {
      const x = op.state;
      if (!blocMembers(ctx, b).includes(x)) return { err: `${ctx.stateName(x)} não é membro de ${bname}` };
      if (b.kind === 'empire') {
        removeFromEmpire(ctx, b.leader, x);
        syncBlocs(ctx);
      } else leaveBloc(ctx, b, x, 'decree');
      return { diff: `${ctx.stateName(x)} deixa ${bname}`, check: () => (blocsOf(ctx, x)[b.kind]?.id === b.id ? `${ctx.stateName(x)} ainda é membro` : null) };
    }
    case 'bloc_rename': {
      const name = cleanName(op.name);
      if (!name) return { err: 'Nome vazio' };
      b.name = name;
      const t = b.treatyId ? ctx.s.diplomacy.treaties.find((x) => x.id === b.treatyId) : undefined;
      if (t) t.name = name;
      return { diff: `${bname} passa a se chamar "${name}"`, check: () => (blocName(ctx, b) === name ? null : 'o nome não mudou') };
    }
    case 'bloc_leader': {
      const x = op.state;
      if (b.kind === 'empire') return { err: 'O líder de um império é o seu suserano; mude os súditos com bloc_join ou bloc_leave' };
      if (!blocMembers(ctx, b).includes(x)) return { err: `${ctx.stateName(x)} não é membro de ${bname}` };
      const old = b.leader;
      if (b.treatyId) {
        const t = ctx.s.diplomacy.treaties.find((y) => y.id === b.treatyId);
        if (t) t.leader = x;
      } else b.members = [...(b.members ?? []).filter((m) => m !== x), old];
      b.leader = x;
      return { diff: `${ctx.stateName(x)} passa a liderar ${bname}, no lugar de ${ctx.stateName(old)}`, check: () => (b.leader === x && blocMembers(ctx, b).includes(old) ? null : 'a liderança não mudou') };
    }
    case 'bloc_rung': {
      const x = op.state;
      if (b.kind !== 'empire') return { err: 'Degraus existem só no império' };
      if (!blocMembers(ctx, b).includes(x)) return { err: `${ctx.stateName(x)} não está em ${bname}` };
      if (!isRung(op.rung)) return { err: 'Degrau inválido' };
      const sb = sphereBlocked(ctx, b.leader, op.rung);
      if (sb) return { err: sb };
      const before = rungOf(ctx, x);
      if (before === op.rung) return { err: `${ctx.stateName(x)} já é ${RUNG_PT[op.rung]}` };
      placeInEmpire(ctx, b.leader, x, op.rung);
      syncBlocs(ctx);
      return { diff: `${ctx.stateName(x)} passa de ${RUNG_PT[before ?? 'sphere']} a ${RUNG_PT[op.rung]} em ${bname}`, check: () => (rungOf(ctx, x) === op.rung ? null : 'o degrau não mudou') };
    }
    case 'bloc_cohesion': {
      if (b.kind === 'empire') return { err: 'Um império não tem coesão: cada súdito tem a sua satisfação' };
      if (typeof op.value !== 'number' || !Number.isFinite(op.value)) return { err: 'Valor inválido' };
      const v = clamp(Math.round(op.value), 0, 100);
      b.cohesion = v;
      return { diff: `a coesão de ${bname} passa a ${v}`, check: () => (Math.round(b.cohesion ?? -1) === v ? null : 'a coesão não mudou') };
    }
    case 'bloc_agenda': {
      const v = validateAgenda(ctx, b, { stance: op.stance, targets: op.targets, rivals: op.rivals, why: op.why }, 'editor');
      if (!v.agenda) return { err: v.why ?? 'Agenda inválida' };
      b.agenda = v.agenda;
      const who = [...v.agenda.rivals, ...v.agenda.targets];
      return { diff: `${bname} adota a agenda "${STANCE_PT[v.agenda.stance]}"${who.length ? ` (${names(ctx, who)})` : ''}: ${v.agenda.why}`, check: () => (b.agenda?.stance === op.stance ? null : 'a agenda não mudou') };
    }
  }
  return { err: 'Operação desconhecida' };
}

function createCheck(ctx: Ctx, kind: Bloc['kind'], leader: StateId, members: StateId[]): string | null {
  const b = blocsOf(ctx, leader)[kind];
  if (!b || b.leader !== leader) return 'o bloco não consta';
  const missing = members.filter((m) => !blocMembers(ctx, b).includes(m));
  return missing.length ? `${names(ctx, missing)} ${missing.length > 1 ? 'não entraram' : 'não entrou'}` : null;
}
