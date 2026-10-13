// Spec 0.17.0 Parte D (evi-1 to evi-6): the engine's internal events — the motion of no confidence, the partner's
// blackmail, the announced split, the group that acts, the attempt on a minister and the minister's scandal.
// The player decides them as events; the AI decides them by a fixed rule.
import type { Character, LawId, Ministry, Party, StateId } from '@mp/shared';
import { MINISTRIES } from '@mp/shared';
import type { Ctx } from '../ctx';
import { pushSystemEvent } from './events';
import { askText } from './government';
import { groupById, lawLevel, legalParties, partyById, setLaw } from './factions';
import { cabinetName, cabinetSeats, needGovernment } from './parliament';
import { addCohesion, platformOf, splitParty, wingIdeal, wingSeats } from './parties';
import { addGrudge, defuse, defuseOptions, ladderSteps } from './grudge';
import { generateCharacter, killCharacter } from './characters';
import { candidatesFor, ensureCabinet, hasCabinet } from './cabinet';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const MINISTRY_PT: Record<Ministry, string> = { war: 'Guerra', interior: 'Interior', navy: 'Marinha', finance: 'Finanças', foreign: 'Estrangeiros' };

function count(ctx: Ctx, key: 'motions' | 'attempts' | 'ministerScandals' | 'internalEvents'): void {
  ctx.s.stats[key] = (ctx.s.stats[key] ?? 0) + 1;
}

// ------------------------------------------------------------------------------------------------ evi-1 the motion

export interface MotionRow {
  party: string;
  name: string;
  wing?: 'hard';
  seats: number;
  vote: 'yes' | 'no';
}
export interface MotionForecast {
  yes: number;
  no: number;
  passes: boolean;
  rows: MotionRow[];
}

/** Pure: how the chamber would vote a motion of no confidence now, by party and wing. The opposition votes for it; the
 *  cabinet against, except a hard wing that no longer trusts the government (cohesion under the break line). */
export function motionForecast(ctx: Ctx, id: StateId): MotionForecast | null {
  const par = ctx.s.states[id]?.parliament;
  if (!par || !par.cabinet.length) return null;
  const rows: MotionRow[] = [];
  for (const p of legalParties(ctx, id)) {
    const seats = par.seats[p.id] ?? 0;
    if (!seats) continue;
    if (!par.cabinet.includes(p.id)) {
      rows.push({ party: p.id, name: p.short, seats, vote: 'yes' });
      continue;
    }
    const ws = wingSeats(p, seats);
    const rebel = (p.cohesion ?? 100) < ctx.bal.parties.split.below + 15 || p.trust < ctx.bal.government.leaveTrust;
    rows.push({ party: p.id, name: p.short, seats: ws.moderate, vote: 'no' });
    if (ws.hard) rows.push({ party: p.id, name: p.short, wing: 'hard', seats: ws.hard, vote: rebel ? 'yes' : 'no' });
  }
  const yes = rows.filter((r) => r.vote === 'yes').reduce((a, r) => a + r.seats, 0);
  const no = rows.filter((r) => r.vote === 'no').reduce((a, r) => a + r.seats, 0);
  return { yes, no, passes: yes > no, rows };
}

function forecastText(f: MotionForecast): string {
  const by = f.rows.map((r) => `${r.name}${r.wing ? ' (ala dura)' : ''} ${r.seats} ${r.vote === 'yes' ? 'a favor' : 'contra'}`).join('; ');
  return `Votação prevista: ${f.yes} a favor, ${f.no} contra — a moção ${f.passes ? 'passa e o gabinete cai' : 'cai e o gabinete fica'}. ${by}.`;
}

/** evi-1: open the motion (the player's event, or the AI's rule) */
export function openMotion(ctx: Ctx, id: StateId, why: string): void {
  const st = ctx.s.states[id];
  const P = st.politics;
  const par = st.parliament;
  const b = ctx.bal.internalEvents;
  if (!P || !par || par.pending || !par.cabinet.length) return;
  if (P.motionAt !== undefined && ctx.turn - P.motionAt < b.motionCooldown) return;
  if ((P.crownUntil ?? -1) > ctx.turn) return;
  if (ctx.s.pendingEvents.some((pe) => pe.event.id === 'system.no_confidence' && pe.event.target === id)) return;
  P.motionAt = ctx.turn;
  P.failed = [];
  count(ctx, 'motions');
  const f = motionForecast(ctx, id)!;
  if (!ctx.isPlayer(id) || ctx.s.settings.autoPolitics) {
    resolveMotion(ctx, id, f.passes && st.government === 'constitutional_monarchy' && st.legitimacy > 60 ? 'crown' : 'face');
    return;
  }
  count(ctx, 'internalEvents');
  const choices = [
    { id: 'face', label: 'Enfrentar a votação', effects: [], default: true, fx: f.passes ? 'o gabinete cai' : 'o gabinete fica' },
    { id: 'recompose', label: 'Recompor o gabinete', effects: [], fx: 'abre a escolha de coalizão' },
    { id: 'dissolve', label: 'Dissolver a câmara', effects: [], fx: `eleição em ${b.dissolveMonths} meses; legitimidade ${b.dissolveLegitimacy}` },
  ];
  if (st.government === 'constitutional_monarchy') choices.push({ id: 'crown', label: 'Governo da Coroa', effects: [], fx: `gabinete minoritário por ${b.crownMonths} meses; legitimidade ${b.crownLegitimacy}` });
  pushSystemEvent(ctx, id, {
    id: 'system.no_confidence',
    kind: 'crisis',
    title: 'Moção de desconfiança',
    text: `A oposição apresenta uma moção de desconfiança contra o gabinete ${cabinetName(ctx, par.cabinet)}: ${why}. ${forecastText(f)}`,
    image: 'parliament',
    expiresInTurns: 3,
    choices,
  });
}

export function resolveMotion(ctx: Ctx, id: StateId, choice: string): void {
  const st = ctx.s.states[id];
  const par = st.parliament;
  const P = st.politics;
  const b = ctx.bal.internalEvents;
  if (!par || !P) return;
  if (choice === 'dissolve') {
    par.nextElection = Math.min(par.nextElection, ctx.turn + b.dissolveMonths);
    st.legitimacy = clamp(st.legitimacy + b.dissolveLegitimacy, 0, 100);
    if (ctx.isPlayer(id)) ctx.ticker(`A câmara é dissolvida: eleições em ${b.dissolveMonths} meses.`, { kind: 'state', id }, 2);
    return;
  }
  if (choice === 'crown' && st.government === 'constitutional_monarchy') {
    P.crownUntil = ctx.turn + b.crownMonths;
    st.legitimacy = clamp(st.legitimacy + b.crownLegitimacy, 0, 100);
    ctx.chronicle('regime.change', [id], `${st.name}: a Coroa mantém o gabinete contra a câmara por ${b.crownMonths} meses.`, {}, ctx.isPlayer(id) ? 2 : 1);
    return;
  }
  if (choice === 'recompose') {
    const old = cabinetName(ctx, par.cabinet);
    par.cabinet = [];
    needGovernment(ctx, id, `o gabinete ${old} é recomposto diante da moção`);
    return;
  }
  const f = motionForecast(ctx, id);
  if (!f?.passes) {
    for (const pid of par.cabinet) {
      const p = partyById(ctx, pid);
      if (p) addCohesion(ctx, p, 3);
    }
    if (ctx.isPlayer(id)) ctx.ticker(`A moção de desconfiança cai: ${f?.no ?? 0} contra ${f?.yes ?? 0}. O gabinete fica.`, { kind: 'state', id }, 2);
    return;
  }
  const old = cabinetName(ctx, par.cabinet);
  par.cabinet = [];
  ctx.chronicle('regime.change', [id], `${st.name}: a câmara aprova a moção de desconfiança, ${f.yes} a ${f.no}; cai o gabinete ${old}.`, {}, ctx.isPlayer(id) ? 3 : 1);
  needGovernment(ctx, id, `a moção de desconfiança derrubou o gabinete ${old}`);
}

/** evi-1: the triggers — the cabinet lost its majority, or two government bills failed within the window */
function motionsMonthly(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const par = st.parliament;
  const P = st.politics;
  if (!par || !P) return;
  const b = ctx.bal.internalEvents;
  if (par.pending || !par.cabinet.length) {
    P.majority = undefined;
    return;
  }
  const has = cabinetSeats(par) > 50;
  const lost = P.majority === true && !has;
  P.majority = has;
  P.failed = (P.failed ?? []).filter((t) => ctx.turn - t < b.failedWindow);
  if (lost) openMotion(ctx, id, 'o gabinete perdeu a maioria');
  else if (P.failed.length >= b.failedBills) openMotion(ctx, id, `${P.failed.length} pautas do governo caíram em ${b.failedWindow} meses`);
}

/** bills.ts: a government bill fell (evi-1 counts them) */
export function governmentBillFailed(ctx: Ctx, id: StateId): void {
  const P = ctx.s.states[id]?.politics;
  if (P) (P.failed ??= []).push(ctx.turn);
}

// ------------------------------------------------------------------------------------------------ evi-2 blackmail

function freeMinistry(ctx: Ctx, id: StateId, pid: string): Ministry | undefined {
  const cab = ctx.s.states[id].cabinet;
  if (!cab) return undefined;
  const order: Ministry[] = ['interior', 'finance', 'navy', 'foreign', 'war'];
  return order.find((m) => MINISTRIES.includes(m) && cab.ministers[m] && ctx.s.characters[cab.ministers[m]]?.party !== pid);
}

/** government.ts: a partner threatens to leave — the player answers it as an event */
export function onLeaveThreat(ctx: Ctx, id: StateId, p: Party): void {
  if (!ctx.isPlayer(id) || ctx.s.settings.autoPolitics) return;
  const b = ctx.bal.internalEvents;
  const P = ctx.s.states[id].politics!;
  const asks = (P.asks ?? []).filter((a) => a.by === p.id);
  const m = hasCabinet(ctx, id) ? freeMinistry(ctx, id, p.id) : undefined;
  count(ctx, 'internalEvents');
  const choices = [
    { id: 'meet', label: 'Atender à exigência agora', effects: [], fx: asks.length ? `${asks.filter((a) => a.kind === 'budget').map((a) => askText(ctx, a)).join(', ') || 'mais 12 meses de prazo'}; confiança +${b.meetTrust}` : `confiança +${b.meetTrust}` },
    ...(m ? [{ id: `ministry:${m}`, label: `Oferecer a pasta de ${MINISTRY_PT[m]}`, effects: [], fx: `um ministro de ${p.short} assume; confiança +${b.ministryTrust}` }] : []),
    { id: 'leave', label: 'Deixar sair', effects: [], default: true, fx: `${p.short} saem do gabinete agora` },
  ];
  pushSystemEvent(ctx, id, {
    id: 'system.partner_blackmail',
    kind: 'twist',
    title: `${p.short} ameaçam sair`,
    text: `${p.name} ameaçam deixar o gabinete: as exigências venceram e a confiança acabou. Sem eles, ${cabinetName(ctx, ctx.s.states[id].parliament!.cabinet.filter((x) => x !== p.id)) || 'o governo'} pode ficar em minoria.`,
    image: 'parliament',
    expiresInTurns: 3,
    anchors: [p.id],
    choices,
  });
}

export function resolveBlackmail(ctx: Ctx, id: StateId, pid: string, choice: string): void {
  const st = ctx.s.states[id];
  const P = st.politics;
  const p = partyById(ctx, pid);
  const b = ctx.bal.internalEvents;
  if (!P || !p || !st.parliament) return;
  if (choice === 'leave') {
    st.parliament.cabinet = st.parliament.cabinet.filter((x) => x !== p.id);
    P.leaveThreat = undefined;
    p.missed = 0;
    ctx.chronicle('news', [id], `${st.name}: ${p.name} deixam o gabinete.`, { party: p.id }, 2);
    return;
  }
  P.leaveThreat = undefined;
  p.missed = 0;
  if (choice === 'meet') {
    for (const a of (P.asks ?? []).filter((x) => x.by === p.id)) {
      if (a.kind === 'budget' && a.key) (st.budgetPriorities as unknown as Record<string, number>)[a.key] = 2;
      else a.until = Math.max(a.until, ctx.turn + 12);
    }
    P.asks = (P.asks ?? []).filter((x) => !(x.by === p.id && x.kind === 'budget'));
    p.trust = clamp(p.trust + b.meetTrust, 0, 100);
    return;
  }
  if (choice.startsWith('ministry:')) {
    const m = choice.slice(9) as Ministry;
    const cab = st.cabinet;
    if (!cab) return;
    const old = ctx.s.characters[cab.ministers[m]];
    if (old && !old.died) old.role = 'minister';
    const c = generateCharacter(ctx, { state: id, role: `minister_${m}` as Character['role'], culture: st.primaryCulture, religion: st.stateReligion, ideology: p.ideology, minAge: 38, maxAge: 66 });
    c.party = p.id;
    c.loyalty = ctx.bal.cabinet.loyaltyStart;
    cab.ministers[m] = c.id;
    if (m === 'foreign') st.foreignMinister = c.id;
    p.trust = clamp(p.trust + b.ministryTrust, 0, 100);
    if (ctx.isPlayer(id)) ctx.ticker(`${c.name}, de ${p.short}, assume a pasta de ${MINISTRY_PT[m]}${old ? ` no lugar de ${old.name}` : ''}.`, { kind: 'state', id }, 2);
  }
}

// ------------------------------------------------------------------------------------------------ evi-3 the split

/** parties.ts, before the government party splits: the player gets a month's warning; true = do not split now */
export function warnSplit(ctx: Ctx, id: StateId, p: Party): boolean {
  const st = ctx.s.states[id];
  const P = st.politics!;
  if (!ctx.isPlayer(id) || ctx.s.settings.autoPolitics || st.parliament?.cabinet[0] !== p.id) return false;
  const at = P.splitWarned?.[p.id];
  if (at !== undefined) return ctx.s.pendingEvents.some((pe) => pe.event.id === 'system.split_warning' && pe.event.anchors[0] === p.id);
  (P.splitWarned ??= {})[p.id] = ctx.turn;
  const b = ctx.bal.internalEvents;
  const ws = wingSeats(p, st.parliament?.seats[p.id] ?? 0);
  count(ctx, 'internalEvents');
  pushSystemEvent(ctx, id, {
    id: 'system.split_warning',
    kind: 'twist',
    title: `${p.short} à beira da cisão`,
    text: `A ala dura de ${p.name} (${ws.hard} cadeiras) anuncia que sai do partido se nada mudar. O governo pode tomar partido antes do congresso.`,
    image: 'parliament',
    expiresInTurns: 3,
    anchors: [p.id],
    choices: [
      { id: 'hard', label: 'Apoiar a ala dura', effects: [], fx: `sem cisão; a plataforma do partido vira a da ala dura; coesão ${b.hardCohesion}` },
      { id: 'moderate', label: 'Apoiar a ala moderada', effects: [], fx: `a cisão acontece; o partido fica coeso (+${b.moderateCohesion})` },
      { id: 'neutral', label: 'Ficar neutro', effects: [], default: true, fx: 'a cisão acontece pela regra' },
    ],
  });
  return true;
}

export function resolveSplit(ctx: Ctx, id: StateId, pid: string, choice: string): void {
  const P = ctx.s.states[id]?.politics;
  const p = partyById(ctx, pid);
  if (!P || !p || p.banned) return;
  if (P.splitWarned) delete P.splitWarned[pid];
  const b = ctx.bal.internalEvents;
  if (choice === 'hard') {
    const pl = platformOf(ctx, id, p);
    p.platform = {
      ...pl,
      laws: Object.fromEntries(Object.entries(pl.laws).map(([l, e]) => [l, [wingIdeal(l as LawId, e![0], true), e![1]]])) as typeof pl.laws,
      war: clamp(Math.round((pl.war + Math.sign(pl.war) * 0.5) * 10) / 10, -2, 2),
    };
    p.cohesion = b.hardCohesion;
    if (ctx.isPlayer(id)) ctx.ticker(`${p.short} adotam a plataforma da ala dura; a cisão é evitada.`, { kind: 'state', id }, 2);
    return;
  }
  splitParty(ctx, id, pid);
  if (choice === 'moderate') addCohesion(ctx, p, b.moderateCohesion);
}

// ------------------------------------------------------------------------------------------------ evi-4 the action

/** grudge.ts: a group carries out a step-2 or step-3 threat — the player answers with ran-3's options, priced */
export function onGroupAction(ctx: Ctx, id: StateId, gid: string, step: number): void {
  if (!ctx.isPlayer(id) || step < 2) return;
  const g = groupById(ctx, gid);
  if (!g) return;
  const s = ladderSteps(g.type)[step - 1];
  const opts = defuseOptions(ctx, id, gid).filter((o) => !o.blocked);
  count(ctx, 'internalEvents');
  pushSystemEvent(ctx, id, {
    id: 'system.group_action',
    kind: 'crisis',
    title: `${g.name}: ${s?.name ?? 'ação'}`,
    text: `${g.name} cumprem a ameaça: ${s?.name ?? 'a ação'} começa. O rancor está em ${Math.round(g.grudge ?? 0)}; ${(g.grievances ?? []).slice(-2).map((x) => x.text).join('; ') || 'as queixas se acumulam'}.`,
    image: g.type === 'military' ? 'battle' : g.type === 'peasantry' || g.type === 'landed' ? 'countryside' : g.type === 'workers' || g.type === 'industry' ? 'factory' : 'street',
    expiresInTurns: 3,
    anchors: [gid],
    choices: [...opts.map((o) => ({ id: o.id, label: o.label, effects: [], fx: o.fx })), { id: 'endure', label: 'Aguentar', effects: [], default: true, fx: 'a ação segue enquanto o rancor durar' }],
  });
}

export function resolveGroupAction(ctx: Ctx, id: StateId, gid: string, choice: string): void {
  if (choice === 'concede' || choice === 'buy' || choice === 'repress') {
    const r = defuse(ctx, id, gid, choice);
    if (ctx.isPlayer(id)) ctx.ticker(r.text, { kind: 'state', id }, 2);
  }
}

// ------------------------------------------------------------------------------------------------ evi-5 the attempt

function radicalMovement(ctx: Ctx, id: StateId) {
  const b = ctx.bal.internalEvents;
  return ctx.s.states[id].movements
    .map((m) => ctx.s.movements[m])
    .filter((m) => m && !m.dead && m.strength >= b.attemptMovement && m.radicalism >= 50)
    .sort((a, b2) => b2.strength - a.strength || (a.id < b2.id ? -1 : 1))[0];
}

/** evi-5: the conditions hold this month (a strong radical movement and an angry group) */
export function attemptPossible(ctx: Ctx, id: StateId): boolean {
  const P = ctx.s.states[id]?.politics;
  return !!P && !!radicalMovement(ctx, id) && P.groups.some((g) => !g.banned && (g.grudge ?? 0) >= ctx.bal.internalEvents.attemptGrudge);
}

export function attempt(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const b = ctx.bal.internalEvents;
  const cab = st.cabinet;
  const targets = [st.headOfGovernment, ...(cab ? MINISTRIES.map((m) => cab.ministers[m]) : [])].filter((c): c is string => !!c && !!ctx.s.characters[c] && !ctx.s.characters[c].died);
  if (!targets.length) return;
  const rng = ctx.rng(`crisis/attempt/${id}`);
  const cid = targets[rng.int(targets.length)];
  const c = ctx.s.characters[cid];
  const died = rng.chance(b.attemptDeath);
  count(ctx, 'attempts');
  const what = `${c.name}${cid === st.headOfGovernment ? ', chefe do governo,' : ', ministro,'} ${died ? 'é morto' : 'escapa ferido'} num atentado`;
  if (died) killCharacter(ctx, cid, 'assassinado');
  st.stability = clamp(st.stability - 5, -100, 100);
  ctx.chronicle('revolt', [id], `${st.name}: ${what}.`, { attempt: cid, died }, ctx.isPlayer(id) ? 3 : 1);
  if (!ctx.isPlayer(id) || ctx.s.settings.autoPolitics) {
    resolveAttempt(ctx, id, st.parliament ? 'trial' : 'exception');
    return;
  }
  count(ctx, 'internalEvents');
  pushSystemEvent(ctx, id, {
    id: 'system.attempt',
    kind: 'crisis',
    title: 'Atentado político',
    text: `${what[0].toUpperCase()}${what.slice(1)}. A polícia fala em conspiração; a imprensa pede ordem, e os radicais, que não se culpe um movimento inteiro.`,
    image: 'street',
    expiresInTurns: 3,
    choices: [
      { id: 'exception', label: 'Leis de exceção', effects: [], fx: `imprensa −1; associação −1; repressão automática por ${b.exceptionMonths} meses; rancor dos intelectuais +${b.exceptionGrudge}` },
      { id: 'trial', label: 'Julgamento exemplar', effects: [], default: true, fx: 'legitimidade +3; o movimento radical perde força' },
      { id: 'amnesty', label: 'Anistia', effects: [], fx: 'legitimidade −3; o movimento fica menos radical; rancor do grupo mais irado −15' },
    ],
  });
}

export function resolveAttempt(ctx: Ctx, id: StateId, choice: string): void {
  const st = ctx.s.states[id];
  const P = st.politics;
  const b = ctx.bal.internalEvents;
  const m = radicalMovement(ctx, id);
  if (choice === 'exception') {
    setLaw(ctx, id, 'press_freedom', lawLevel(ctx, id, 'press_freedom') - 1, 'leis de exceção');
    setLaw(ctx, id, 'association', lawLevel(ctx, id, 'association') - 1, 'leis de exceção');
    if (P) {
      P.exceptionUntil = ctx.turn + b.exceptionMonths;
      for (const g of P.groups) if (!g.banned && g.type === 'intelligentsia') addGrudge(ctx, g, b.exceptionGrudge, 'as leis de exceção');
    }
    return;
  }
  if (choice === 'amnesty') {
    st.legitimacy = clamp(st.legitimacy - 3, 0, 100);
    if (m) m.radicalism = clamp(m.radicalism - 10, 0, 100);
    const angry = P?.groups.filter((g) => !g.banned).sort((x, y) => (y.grudge ?? 0) - (x.grudge ?? 0) || (x.id < y.id ? -1 : 1))[0];
    if (angry) angry.grudge = clamp((angry.grudge ?? 0) - 15, 0, 100);
    return;
  }
  st.legitimacy = clamp(st.legitimacy + 3, 0, 100);
  if (m) m.strength = clamp(m.strength - 5, 0, 100);
}

// ------------------------------------------------------------------------------------------------ evi-6 the scandal

export function scandal(ctx: Ctx, id: StateId, m: Ministry): void {
  const st = ctx.s.states[id];
  const cid = st.cabinet?.ministers[m];
  const c = cid ? ctx.s.characters[cid] : undefined;
  if (!c || c.died) return;
  const b = ctx.bal.internalEvents;
  count(ctx, 'ministerScandals');
  if (!ctx.isPlayer(id) || ctx.s.settings.autoPolitics) {
    resolveScandalMinister(ctx, id, m, 'dismiss');
    return;
  }
  const party = c.party ? partyById(ctx, c.party) : undefined;
  const cost = Math.max(5, Math.round(Math.max(0, st.income) * b.hushCost));
  count(ctx, 'internalEvents');
  pushSystemEvent(ctx, id, {
    id: 'system.minister_scandal',
    kind: 'complication',
    title: `Escândalo na pasta de ${MINISTRY_PT[m]}`,
    text: `Um jornal da oposição publica cartas de ${c.name}, ministro de ${MINISTRY_PT[m]}${party ? ` (${party.short})` : ''}: cargos vendidos e contratos para amigos. A câmara quer explicações.`,
    image: 'parliament',
    expiresInTurns: 3,
    anchors: [c.id, m],
    choices: [
      { id: 'dismiss', label: 'Demitir', effects: [], default: true, fx: `um novo ministro; confiança de ${party?.short ?? 'seu partido'} ${b.dismissTrust}` },
      { id: 'hush', label: `Abafar (${cost})`, effects: [], fx: `${Math.round(b.hushExposed * 100)}% de chance de vazar: legitimidade −8` },
      { id: 'defend', label: 'Defender o ministro', effects: [], fx: `legitimidade ${b.defendLegitimacy}; a oposição ganha votos` },
    ],
  });
}

export function resolveScandalMinister(ctx: Ctx, id: StateId, m: Ministry, choice: string): void {
  const st = ctx.s.states[id];
  const cab = st.cabinet;
  const b = ctx.bal.internalEvents;
  const c = cab ? ctx.s.characters[cab.ministers[m]] : undefined;
  if (!cab || !c) return;
  if (choice === 'hush') {
    st.treasury -= Math.max(5, Math.round(Math.max(0, st.income) * b.hushCost));
    if (ctx.rng(`internal/hush/${id}/${c.id}`).chance(b.hushExposed)) {
      st.legitimacy = clamp(st.legitimacy - 8, 0, 100);
      if (ctx.isPlayer(id)) ctx.ticker(`O abafa vaza: ${c.name} e o governo saem manchados.`, { kind: 'state', id }, 3, true);
    }
    return;
  }
  if (choice === 'defend') {
    st.legitimacy = clamp(st.legitimacy + b.defendLegitimacy, 0, 100);
    const cabParties = st.parliament?.cabinet ?? [];
    const opp = legalParties(ctx, id)
      .filter((p) => !cabParties.includes(p.id))
      .sort((x, y) => (st.parliament?.seats[y.id] ?? 0) - (st.parliament?.seats[x.id] ?? 0) || (x.id < y.id ? -1 : 1))[0];
    if (opp) opp.votes = Math.round(((opp.votes ?? 0) + b.defendOpposition) * 100) / 100;
    return;
  }
  // dismiss: his party resents it; the ministry is filled again
  if (c.party) {
    const p = partyById(ctx, c.party);
    if (p) p.trust = clamp(p.trust + b.dismissTrust, 0, 100);
  }
  c.role = 'minister';
  // the best other candidate takes the ministry (never the one just dismissed)
  const next = candidatesFor(ctx, id, m, 4).find((x) => x.id !== c.id);
  if (next) {
    cab.ministers[m] = next.id;
    next.loyalty = ctx.bal.cabinet.loyaltyStart;
  } else {
    delete (cab.ministers as Partial<Record<Ministry, string>>)[m];
    ensureCabinet(ctx, id);
    if (cab.ministers[m] === c.id) {
      const nc = generateCharacter(ctx, { state: id, role: `minister_${m}` as Character['role'], culture: st.primaryCulture, religion: st.stateReligion, ideology: st.rulingIdeology, minAge: 38, maxAge: 66 });
      nc.loyalty = ctx.bal.cabinet.loyaltyStart;
      cab.ministers[m] = nc.id;
    }
  }
  if (m === 'foreign') st.foreignMinister = cab.ministers[m];
  if (ctx.isPlayer(id)) ctx.ticker(`${c.name} deixa a pasta de ${MINISTRY_PT[m]}.`, { kind: 'state', id }, 2);
}

// ------------------------------------------------------------------------------------------------ the month

export function internalMonthly(ctx: Ctx): void {
  const b = ctx.bal.internalEvents;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (!st.politics) continue;
    motionsMonthly(ctx, id);
    if (attemptPossible(ctx, id) && ctx.rng(`internal/attempt/${id}`).chance(b.attemptChance)) attempt(ctx, id);
    // evi-6: a year's chance per corrupt or ambitious minister, drawn monthly
    const cab = st.cabinet;
    if (!cab) continue;
    const rng = ctx.rng(`internal/scandal/${id}`);
    for (const m of MINISTRIES) {
      const c = ctx.s.characters[cab.ministers[m]];
      if (!c || c.died || !(c.traits.includes('deceitful') || c.traits.includes('ambitious'))) continue;
      if (rng.chance(b.scandalChance / 12)) {
        scandal(ctx, id, m);
        break;
      }
    }
  }
}
