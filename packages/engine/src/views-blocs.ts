// The blocs screen (spec 0.6.0 blk-14): the player's three slots and alliances, every bloc with its strength,
// cohesion and agenda, the empire's ladder, the peoples with a possible state and the dominion audience, founding and
// running a pact, and who comes to a war. Read-only views over the state.
import type { Bloc, BlocKind, BlocStance, GameState, PactIdentity, StateId } from '@mp/shared';
import { Ctx } from './ctx';
import { ownPowerScore, powerScore, prestigeRanking, strengthRatio } from './systems/rank';
import { autonomyOf } from './systems/spheres';
import { allyCandidates } from './systems/war';
import { callCandidates, callWill } from './systems/allies';
import { SUBJECTION_RUNGS, acceptance, diploBlocked, subjectionRung, subjectionTribute } from './systems/diplomacy';
import { positionLabel } from './systems/audience';
import {
  IDENTITY_PT,
  KIND_PT,
  RUNG_PT,
  STANCE_PT,
  blocList,
  blocMembers,
  blocName,
  blocsOf,
  cohesionParts,
  foundBlocked,
  inviteCandidates,
  joinBlocked,
  joinOutlook,
  loyaltyOf,
  nameSuggestions,
  pactEffects,
  pactOf,
  regimeFamily,
  rungOf,
  rungWeight,
  type Rung,
} from './systems/blocs';
import { GRANT_RUNGS, peopleAsks, peoplesIn, releaseOutlook, releaseStakes, tributeLimit } from './systems/dominion';

export const KIND_ICON: Record<BlocKind, string> = { empire: 'crown', pact: 'alliance', league: 'customs_union' };
export const IDENTITY_ICON: Record<PactIdentity, string> = { military: 'swords', ideological: 'government', religious: 'religion', confederation: 'confederation' };
export const STANCE_ICON: Record<BlocStance, string> = { expand: 'handshake', consolidate: 'chain', defend: 'guarantee', contain: 'target' };

export interface BlocRow {
  id: string;
  kind: BlocKind;
  kindLabel: string;
  identity?: PactIdentity;
  name: string;
  leader: StateId;
  leaderName: string;
  members: StateId[];
  strength: number;
  share: number;
  /** the player is in it (as leader or member) */
  mine: boolean;
  /** the player leads it and may name it */
  renamable: boolean;
  /** the treaty behind a league or a confederation */
  treatyId?: string;
  cohesion?: number;
  /** the AI bloc's agenda in one line: "contém o Reino Unido" */
  agenda?: { icon: string; text: string; why: string };
}

/** the agenda in a few words, with the names */
export function agendaLine(ctx: Ctx, b: Bloc): BlocRow['agenda'] {
  const a = b.agenda;
  if (!a || a.until <= ctx.turn) return undefined;
  const names = (ids: StateId[]) => {
    const n = ids.filter((x) => ctx.exists(x)).map((x) => ctx.stateName(x));
    return n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n[n.length - 1]}` : (n[0] ?? '');
  };
  const text =
    a.stance === 'contain' && a.rivals.length
      ? `contém ${names(a.rivals)}`
      : a.stance === 'expand'
        ? a.targets.length
          ? `corteja ${names(a.targets)}`
          : 'busca novos membros'
        : a.stance === 'defend'
          ? 'fecha fileiras'
          : a.stance === 'consolidate'
            ? 'se recompõe'
            : STANCE_PT[a.stance];
  return { icon: STANCE_ICON[a.stance], text, why: a.why };
}

/** Every bloc with its leader, members, strength (an empire: its leader's power with the subjects by rung; a pact or a
 * league: the leader's power and the members' own), cohesion and agenda. */
export function allBlocs(ctx: Ctx): BlocRow[] {
  const me = ctx.player;
  const rows: Omit<BlocRow, 'share'>[] = blocList(ctx).map((b) => {
    const members = blocMembers(ctx, b);
    const strength = b.kind === 'empire' ? powerScore(ctx, b.leader) : powerScore(ctx, b.leader) + members.reduce((t, m) => t + ownPowerScore(ctx, m), 0);
    return {
      id: b.id,
      kind: b.kind,
      kindLabel: b.kind === 'pact' && b.identity ? (b.identity === 'confederation' ? 'confederação · só defesa' : `pacto ${IDENTITY_PT[b.identity]}`) : KIND_PT[b.kind],
      identity: b.identity,
      name: blocName(ctx, b),
      leader: b.leader,
      leaderName: ctx.stateName(b.leader),
      members,
      strength: Math.round(strength),
      mine: b.leader === me || members.includes(me),
      renamable: b.leader === me,
      treatyId: b.treatyId,
      cohesion: b.kind === 'empire' || b.cohesion === undefined ? undefined : Math.round(b.cohesion),
      agenda: ctx.isPlayer(b.leader) ? undefined : agendaLine(ctx, b),
    };
  });
  rows.sort((a, b) => b.strength - a.strength || (a.id < b.id ? -1 : 1));
  const top = Math.max(1, ...rows.map((r) => r.strength));
  return rows.map((r) => ({ ...r, share: Math.round((r.strength / top) * 1000) / 1000 }));
}

// ------------------------------------------------------------------ the empire's ladder
const RIGHTS: Record<Rung, string[]> = {
  sphere: ['política externa própria', 'sem tributo', 'protegido por você'],
  dominion: ['política externa própria', 'chamado, pode recusar'],
  protected: ['segue a sua política', 'entra nas suas guerras'],
  protectorate: ['segue a sua política', 'entra nas suas guerras'],
  vassal: ['sem política própria', 'entra nas suas guerras'],
  company: ['companhia comercial', 'entra nas suas guerras'],
};
const LADDER: Rung[] = ['sphere', 'dominion', 'protected', 'protectorate', 'vassal', 'company'];

function ladder(ctx: Ctx, leader: StateId) {
  const b = blocList(ctx).find((x) => x.kind === 'empire' && x.leader === leader);
  const members = b ? blocMembers(ctx, b) : [];
  return LADDER.map((r) => {
    const who = members.filter((m) => rungOf(ctx, m) === r);
    const tribute = r === 'sphere' ? 0 : Math.round(tributeLimit(ctx, r).usual * 100);
    return {
      rung: r,
      label: RUNG_PT[r],
      rights: [...RIGHTS[r], ...(r === 'sphere' ? [] : [`tributo ${tribute}%`])],
      weight: Math.round(rungWeight(ctx, r) * 100),
      subjects: who.map((m) => ({ id: m, name: ctx.stateName(m), via: ctx.s.states[m].overlord && ctx.s.states[m].overlord !== leader ? ctx.stateName(ctx.s.states[m].overlord!) : undefined, satisfaction: r === 'sphere' ? undefined : Math.round(ctx.s.states[m].satisfaction ?? 60), tribute: ctx.s.states[m].tribute !== undefined ? Math.round(ctx.s.states[m].tribute! * 100) : undefined })),
    };
  }).filter((x) => x.rung !== 'company' || x.subjects.length);
}

// ------------------------------------------------------------------ the pact: running it, or founding one
function pactCard(ctx: Ctx, b: Bloc) {
  const me = ctx.player;
  const lead = b.leader === me;
  const fx = pactEffects(ctx, b);
  const coh = cohesionParts(ctx, b);
  const members = [b.leader, ...blocMembers(ctx, b)];
  return {
    id: b.id,
    name: blocName(ctx, b),
    identity: b.identity ?? 'military',
    identityLabel: IDENTITY_PT[b.identity ?? 'military'],
    kindLabel: b.identity === 'confederation' ? 'confederação · só defesa' : `pacto ${IDENTITY_PT[b.identity ?? 'military']}`,
    lead,
    leader: b.leader,
    leaderName: ctx.stateName(b.leader),
    confederation: !!b.treatyId,
    cohesion: Math.round(b.cohesion ?? coh.target),
    target: Math.round(coh.target),
    parts: Object.entries(coh.parts).map(([text, v]) => ({ text, value: Math.round(v) })),
    leaveLine: ctx.bal.blocs.cohesionLeave,
    members: members.map((m) => ({ id: m, name: ctx.stateName(m), loyalty: m === b.leader ? undefined : loyaltyOf(ctx, b, m), leader: m === b.leader })),
    gains: fx.gains,
    losses: fx.losses,
    agenda: agendaLine(ctx, b),
    invites: lead && !b.treatyId ? inviteCandidates(ctx, b).map((x) => ({ id: x, name: ctx.stateName(x), ...joinOutlook(ctx, b, x) })) : [],
    costs: { leave: `relações com ${ctx.stateName(b.leader)} −${ctx.bal.blocs.leaveRelations} · coesão −${ctx.bal.blocs.leaveCohesion}`, expel: `coesão −${ctx.bal.blocs.expelCohesion}`, dissolve: `prestígio −${ctx.bal.blocs.dissolvePrestige}` },
  };
}

function foundView(ctx: Ctx) {
  const me = ctx.player;
  const P = ctx.s.states[me];
  const rank = prestigeRanking(ctx).indexOf(me) + 1;
  const bal = ctx.bal.blocs;
  const r = rungOf(ctx, me);
  const requirements = [
    { icon: 'crown', text: `grande potência ou prestígio entre os ${bal.founderRank} maiores`, value: P.tier === 'great_power' ? 'grande potência' : `${rank}º`, ok: P.tier === 'great_power' || (rank > 0 && rank <= bal.founderRank) },
    { icon: 'chain', text: 'fora de outro pacto', value: pactOf(ctx, me) ? 'em outro' : 'livre', ok: !pactOf(ctx, me) },
    ...(r && r !== 'sphere' && r !== 'dominion' ? [{ icon: 'vassalage', text: 'política externa própria', value: RUNG_PT[r], ok: false }] : []),
  ];
  const identities = (['military', 'ideological', 'religious'] as PactIdentity[]).map((identity) => {
    const b: Bloc = { id: 'draft', kind: 'pact', identity, leader: me, members: [], founded: { ...ctx.date } };
    const fx = pactEffects(ctx, b);
    const invites = inviteCandidates(ctx, b)
      .slice(0, 8)
      .map((x) => ({ id: x, name: ctx.stateName(x), ...joinOutlook(ctx, b, x) }));
    return {
      id: identity,
      label: IDENTITY_PT[identity],
      icon: IDENTITY_ICON[identity],
      gains: fx.gains,
      losses: fx.losses.filter((l) => l !== 'sem outro pacto'),
      needs: identity === 'ideological' ? `mesmo regime (${{ autocracy: 'autocracia', constitutional: 'monarquia constitucional', republic: 'república' }[regimeFamily(P.government)]})` : identity === 'religious' ? 'mesma religião' : undefined,
      names: nameSuggestions(ctx, me, 'pact', identity),
      invites,
    };
  });
  return { blocked: foundBlocked(ctx, me), requirements, identities };
}

// ------------------------------------------------------------------ the whole screen
export function blocScreen(s: GameState) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  if (!s.states[me]) return null;
  const mine = blocsOf(ctx, me);
  const slot = (k: BlocKind) => {
    const b = mine[k];
    if (!b) return null;
    const members = blocMembers(ctx, b);
    const lead = b.leader === me;
    const role =
      k === 'empire'
        ? lead
          ? `você lidera · ${members.length} súdito${members.length === 1 ? '' : 's'}`
          : `você é ${RUNG_PT[rungOf(ctx, me) ?? 'sphere']} de ${ctx.stateName(b.leader)}`
        : `${k === 'pact' ? (b.identity === 'confederation' ? 'confederação · só defesa' : b.identity ? IDENTITY_PT[b.identity] : 'militar') : 'comercial'} · ${lead ? 'você lidera' : `liderado por ${ctx.stateName(b.leader)}`}`;
    return { id: b.id, kind: k, name: blocName(ctx, b), lead, role, others: [b.leader, ...members].filter((x) => x !== me), cohesion: b.cohesion !== undefined && k !== 'empire' ? Math.round(b.cohesion) : undefined };
  };
  const alliances = s.diplomacy.treaties
    .filter((t) => t.type === 'alliance' && t.members.includes(me))
    .flatMap((t) => t.members.filter((m) => m !== me && ctx.exists(m)).map((m) => ({ id: m, name: ctx.stateName(m), since: t.started.year })));
  const P = s.states[me];
  const leadsEmpire = mine.empire?.leader === me;
  const peoples = peoplesIn(ctx, me).map((p) => ({ ...p, asks: peopleAsks(p), asksLabel: RUNG_PT[peopleAsks(p)] }));
  const pact = mine.pact;
  return {
    slots: { empire: slot('empire'), pact: slot('pact'), league: slot('league') },
    alliances,
    all: allBlocs(ctx),
    empire: leadsEmpire || !P.overlord || P.autonomy === 'dominion' ? { name: mine.empire && leadsEmpire ? blocName(ctx, mine.empire) : `Império de ${ctx.stateName(me)}`, id: leadsEmpire ? mine.empire!.id : undefined, ladder: ladder(ctx, me), sphereOk: P.tier === 'great_power' } : null,
    peoples,
    grantRungs: GRANT_RUNGS.filter((r) => r !== 'sphere' || P.tier === 'great_power').map((r) => ({ id: r, label: RUNG_PT[r], usual: Math.round(tributeLimit(ctx, r).usual * 100), limit: Math.round(tributeLimit(ctx, r).limit * 100) })),
    pact: pact ? pactCard(ctx, pact) : null,
    found: pact ? null : foundView(ctx),
  };
}

/** the dominion audience: the chance the people accepts this offer, why, and what it brings and costs (blk-10) */
export function releaseOffer(s: GameState, nation: string, rung: Rung, tribute: number) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  return { ...releaseOutlook(ctx, me, nation, rung, tribute), ...releaseStakes(ctx, me, nation, tribute) };
}

/** who comes to the player's war against `target`, and why; and who of the player's blocs stays out (blk-6) */
export function warCalls(s: GameState, target: StateId) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  if (!ctx.exists(target) || target === me) return [];
  const called = allyCandidates(ctx, me, target, 'att');
  const rows: { id: StateId; name: string; why: string; comes: 'yes' | 'maybe' | 'no' }[] = called.map((c) => ({
    id: c.id,
    name: ctx.stateName(c.id),
    why: c.dominion ? `${c.why} · domínio: pode recusar` : c.why,
    comes: c.chance >= 1 ? 'yes' : c.chance <= 0 ? 'no' : 'maybe',
  }));
  // spec 0.15.0 ali-1: the treaty partners come only when called, if their will reaches the threshold
  for (const c of callCandidates(ctx, me, target, 'att', [target, ...rows.map((r) => r.id)])) {
    const w = callWill(ctx, c.id, me, target, 'att', c.treaty, { mine: [me], theirs: [target] });
    rows.push({ id: c.id, name: ctx.stateName(c.id), why: c.why, comes: w.joins ? 'yes' : 'no' });
  }
  const seen = new Set(rows.map((r) => r.id));
  const mine = blocsOf(ctx, me);
  for (const k of ['pact', 'league', 'empire'] as BlocKind[]) {
    const b = mine[k];
    if (!b) continue;
    for (const m of [b.leader, ...blocMembers(ctx, b)]) {
      if (m === me || m === target || seen.has(m)) continue;
      seen.add(m);
      const why =
        k === 'league'
          ? `${blocName(ctx, b)}: a liga comercial não chama à guerra`
          : k === 'pact'
            ? b.treatyId
              ? `${blocName(ctx, b)}: a confederação só defende`
              : b.identity !== 'military'
                ? `${blocName(ctx, b)}: pacto ${IDENTITY_PT[b.identity ?? 'military']} não chama à guerra`
                : `${blocName(ctx, b)}: não lutará contra ${ctx.stateName(target)}`
            : rungOf(ctx, m) === 'sphere'
              ? 'esfera: política externa própria'
              : ctx.s.states[m]?.overlord === me && autonomyOf(ctx, m) === 'dominion'
                ? 'domínio'
                : `${ctx.stateName(m)} não é chamado`;
      rows.push({ id: m, name: ctx.stateName(m), why, comes: 'no' });
    }
  }
  return rows.sort((a, b) => ({ yes: 0, maybe: 1, no: 2 })[a.comes] - ({ yes: 0, maybe: 1, no: 2 })[b.comes] || (a.name < b.name ? -1 : 1));
}

/** the bloc invitation the player received, for Alertas: gains and losses in chips (blk-14) */
export function inviteDetail(s: GameState, blocId: string) {
  const ctx = new Ctx(s);
  const b = blocList(ctx).find((x) => x.id === blocId);
  if (!b) return null;
  const fx = pactEffects(ctx, b);
  return { name: blocName(ctx, b), leader: b.leader, members: blocMembers(ctx, b), identity: b.identity ? IDENTITY_PT[b.identity] : undefined, gains: fx.gains, losses: fx.losses, blocked: joinBlocked(ctx, b, s.meta.playerState) };
}

// ------------------------------------------------------------------ spec 0.6.1: entering the empire, and the ways in
const SUBJECTION_PT: Record<string, (v: number, ctx: Ctx, me: StateId, target: StateId) => string> = {
  soberania: () => 'perda de soberania',
  relacoes: (v) => `relações (${v >= 0 ? '+' : ''}${Math.round(v * 2)})`,
  interesse: () => 'interesses em comum',
  vizinho_perigoso: () => 'vizinho perigoso',
  sua_forca: (_v, ctx, me, t) => `sua força: ${Math.round(strengthRatio(ctx, me, t) * 10) / 10}× a deles`,
  crise_financeira: () => 'tesouro em crise',
  mesma_cultura: () => 'mesma cultura',
  mesma_religiao: () => 'mesma religião',
  orgulho: () => 'orgulho (tamanho e prestígio)',
  degrau: () => 'o degrau pedido',
  tributo: (v) => (v >= 0 ? 'tributo abaixo do usual' : 'tributo acima do usual'),
  independencia: (_v, ctx, _me, t) => `independência de vocês há ${ctx.date.year - Number(ctx.s.states[t].flags.independence)} anos`,
  potencias: () => 'grandes potências que se incomodariam',
  favores: () => 'favores devidos',
  tracos: () => 'temperamento do governante',
  audiencia: () => 'audiências',
};

/** "Propor entrada no império" (imp-2): where the answer stands today, why, and what it brings and costs */
export function subjectionOffer(s: GameState, target: StateId, rung: string, tribute: number) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const T = s.states[target];
  if (!T || !ctx.exists(target) || target === me) return null;
  const params = { rung, tribute };
  const acc = acceptance(ctx, me, target, 'offer_subjection', params);
  const r = subjectionRung(params);
  const t = subjectionTribute(ctx, params);
  const reasons = Object.entries(acc.parts)
    .filter(([k, v]) => Math.round(v) !== 0 && SUBJECTION_PT[k])
    .map(([k, v]) => ({ text: SUBJECTION_PT[k](v, ctx, me, target), value: Math.round(v), good: v > 0 }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const income = Math.max(0, T.income);
  return {
    name: T.name,
    blocked: acc.impossible ? (acc.reason ?? 'Inegociável.') : null,
    S: acc.S,
    T: acc.T,
    position: positionLabel(acc.S, acc.T),
    reasons,
    rungs: SUBJECTION_RUNGS.map((x) => ({ id: x, label: RUNG_PT[x], usual: Math.round((ctx.bal.spheres.tributeByAutonomy[x] ?? 0.1) * 100) })),
    gains: [`${T.name} entra no seu império como ${RUNG_PT[r]}`, `tributo de ${Math.round(t * 100)}% da renda deles (≈ +${Math.round(income * t * 10) / 10}/mês)`, `${Math.round(rungWeight(ctx, r) * 100)}% da força deles conta no seu poder`],
    losses: [`você defende ${T.name} nas guerras dele`, ...(r === 'dominion' ? ['um domínio pode recusar o chamado às suas guerras'] : [])],
  };
}

/** imp-3: the ways to bring someone into the empire, each with whether it is open to the player */
export function empireWays(s: GameState) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const P = s.states[me];
  if (!P) return [];
  const gp = P.tier === 'great_power';
  const monarchy = /monarchy/.test(P.government);
  const ownPolicy = !P.overlord || P.autonomy === 'dominion';
  const subject = ownPolicy ? null : 'sem política externa própria';
  return [
    { id: 'offer', icon: 'vassalage', title: 'Propor entrada no império', how: 'Diplomacia › o Estado › Pedir audiência: degrau, tributo e as contrapartidas que eles pedirem.', blocked: subject },
    { id: 'dominion', icon: 'nation', title: 'Domínio negociado', how: 'Um povo com Estado possível no seu território ganha Estado próprio dentro do império (lista abaixo).', blocked: null },
    { id: 'war', icon: 'war', title: 'Pela guerra', how: 'Nos termos de paz, "Vassalizar".', blocked: subject },
    { id: 'union', icon: 'personal_union', title: 'União pessoal', how: 'Diplomacia › o Estado › Integrar › união pessoal: a mesma coroa; entra como domínio.', blocked: subject ?? (monarchy ? null : 'só entre monarquias') },
    { id: 'sphere', icon: 'sphere', title: 'Esfera de influência', how: 'Missões diplomáticas para ganhar influência, depois "Esfera de influência".', blocked: subject ?? (gp ? null : 'só grande potência') },
  ];
}

// ------------------------------------------------------------------ spec 0.6.4 blk-15: the page of one bloc
/** Every bloc opens a page of its own: who is in it and in what place, where its strength and cohesion come from,
 * its agenda and why, what it does for its members, their wars, and where the player stands with it. */
export function blocDetail(s: GameState, id: string) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const b = blocList(ctx).find((x) => x.id === id);
  if (!b || !s.states[me]) return null;
  const rows = allBlocs(ctx);
  const row = rows.find((r) => r.id === id)!;
  const members = blocMembers(ctx, b);
  const all = [b.leader, ...members];
  const own = (x: StateId) => Math.round(ownPowerScore(ctx, x));
  const leaderOwn = own(b.leader);
  const strength = {
    value: row.strength,
    share: row.share,
    rank: rows.indexOf(row) + 1,
    of: rows.length,
    parts:
      b.kind === 'empire'
        ? [
            { text: `${ctx.stateName(b.leader)}, o soberano`, value: leaderOwn },
            { text: 'os súditos, pelo degrau', value: Math.max(0, row.strength - leaderOwn) },
          ]
        : [
            { text: `${ctx.stateName(b.leader)}, o líder`, value: Math.round(row.strength - members.reduce((t, m) => t + ownPowerScore(ctx, m), 0)) },
            { text: `${members.length} membro${members.length === 1 ? '' : 's'}`, value: Math.round(members.reduce((t, m) => t + ownPowerScore(ctx, m), 0)) },
          ],
  };
  const coh = b.kind === 'empire' ? null : cohesionParts(ctx, b);
  const cohesion = coh
    ? { value: Math.round(b.cohesion ?? coh.target), target: Math.round(coh.target), leaveLine: ctx.bal.blocs.cohesionLeave, parts: Object.entries(coh.parts).map(([text, v]) => ({ text, value: Math.round(v) })) }
    : null;
  // a sphere member owes no satisfaction: its loyalty is its relation with the protector
  const loyalty = (x: StateId) => (x === b.leader ? undefined : rungOf(ctx, x) === 'sphere' ? Math.round(Math.max(0, Math.min(100, 50 + ctx.relation(x, b.leader) / 2))) : loyaltyOf(ctx, b, x));
  const person = (x: StateId) => ({ id: x, name: ctx.stateName(x), power: own(x), loyalty: loyalty(x), me: x === me });
  // the rights of a rung are written for the sovereign ("protegido por você"); another's empire reads them in the third person
  const lord = ctx.stateName(b.leader);
  const rights = (list: string[]) =>
    b.leader === me ? list : list.map((t) => t.replace('protegido por você', `protegido por ${lord}`).replace('segue a sua política', `segue a política de ${lord}`).replace('entra nas suas guerras', `entra nas guerras de ${lord}`));
  // an empire groups its subjects by rung, with the rights of each; a pact or a league lists the leader, then the members
  const groups =
    b.kind === 'empire'
      ? [
          { label: '', rights: [] as string[], members: [{ ...person(b.leader), role: 'soberano' }] },
          ...ladder(ctx, b.leader)
            .filter((r) => r.subjects.length)
            .map((r) => ({ label: r.label, rights: rights(r.rights), members: r.subjects.map((x) => ({ ...person(x.id), role: x.via ? `${r.label} · via ${x.via}` : r.label })) })),
        ]
      : [{ label: '', rights: [] as string[], members: all.map((x) => ({ ...person(x), role: x === b.leader ? 'líder' : 'membro' })) }];
  const P = s.states[me];
  const unionGain = Math.round(Math.max(0, P.income) * ctx.bal.economy.customsUnionBonus * 10) / 10;
  const fx =
    b.kind === 'pact'
      ? pactEffects(ctx, b)
      : b.kind === 'league'
        ? { gains: [`+${Math.round(ctx.bal.economy.customsUnionBonus * 100)}% de impostos e alfândega para cada membro`], losses: ['nenhuma outra união aduaneira'] }
        : { gains: ['o soberano soma a força dos súditos, pelo degrau', 'os súditos recebem a proteção do soberano'], losses: ['o soberano defende os súditos nas guerras deles', 'tributo e política externa conforme o degrau'] };
  const wars = Object.values(s.wars)
    .filter((w) => w.attackers.concat(w.defenders).some((x) => all.includes(x)))
    .sort((x, y) => (x.id < y.id ? -1 : 1))
    .map((w) => ({ id: w.id, name: w.name, attackers: w.attackers.map((x) => ctx.stateName(x)), defenders: w.defenders.map((x) => ctx.stateName(x)), mine: w.attackers.includes(me) || w.defenders.includes(me) }));
  // where the player stands
  const inIt = all.includes(me);
  let you: { text: string; manage?: 'empire' | 'pact'; join?: { target: StateId; blocked?: string; S: number; T: number; position: string; gain: string } };
  if (inIt) {
    const role = b.leader === me ? (b.kind === 'empire' ? 'soberano' : 'líder') : b.kind === 'empire' ? RUNG_PT[rungOf(ctx, me) ?? 'sphere'] : 'membro';
    you = { text: `Você está em ${row.name} como ${role}.`, manage: b.kind === 'empire' ? (b.leader === me ? 'empire' : undefined) : b.kind === 'pact' ? 'pact' : undefined };
  } else if (b.kind === 'pact') {
    const blocked = joinBlocked(ctx, b, me);
    you = { text: blocked ? `Entra-se por convite de ${ctx.stateName(b.leader)}. Hoje: ${blocked}` : `Entra-se por convite de ${ctx.stateName(b.leader)}; nada impede você de ser convidado.` };
  } else if (b.kind === 'league') {
    const blocked = diploBlocked(ctx, me, b.leader, 'join_union');
    const a = acceptance(ctx, me, b.leader, 'join_union');
    you = { text: `Pede-se a adesão a ${ctx.stateName(b.leader)}, que lidera a liga.`, join: { target: b.leader, blocked: blocked ?? (a.impossible ? a.reason : undefined), S: a.S, T: a.T, position: positionLabel(a.S, a.T), gain: `+${unionGain}/mês` } };
  } else you = { text: `Um império não recebe pedidos de entrada: ${ctx.stateName(b.leader)} traz súditos por audiência, guerra, união pessoal ou esfera.` };
  return {
    id: b.id,
    kind: b.kind,
    kindLabel: row.kindLabel,
    icon: b.kind === 'pact' && b.identity ? IDENTITY_ICON[b.identity] : KIND_ICON[b.kind],
    name: row.name,
    leader: b.leader,
    leaderName: ctx.stateName(b.leader),
    founded: b.founded.year,
    mine: inIt,
    strength,
    cohesion,
    agenda: b.agenda && b.agenda.until > ctx.turn && !ctx.isPlayer(b.leader) ? { ...agendaLine(ctx, b)!, until: b.agenda.until - ctx.turn } : null,
    groups,
    gains: fx.gains,
    losses: fx.losses,
    wars,
    you,
  };
}
