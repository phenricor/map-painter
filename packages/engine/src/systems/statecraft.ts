// Internal politics of spec 0.5.0 § 4: the State's moves outside the law table — recognizing a culture (pol-1),
// changing the regime off the constitution's ladder (pol-2), the ruling ideology at court (pol-3), the court's
// people (pol-9: head of government, heir, abdication) and the succession crisis as a choice. Each action checks,
// pays and says why not in one line (pt-BR); the views describe the same checks and costs from the same constants.
import type { Character, CultureId, Government, Ideology, InterestGroup, Movement, RegimeDecision, StateId } from '@mp/shared';
import { ageAt, sortedIds } from '@mp/shared';
import { Ctx } from '../ctx';
import { generateCharacter } from './characters';
import { deliverEvent, instantiate } from './events';
import { initiativesLeft, lawLevelName, spend } from './factions';
import { holdElection } from './parliament';
import { coherence, legitimacyBreakdown, movementTargetParts, revoltRule, setGovernment } from './politics';
import { cultureName } from '../rules/effects';
import { GOVERNMENT_PT, IDEOLOGY_PT } from '../rules/describe';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const sign = (n: number) => (n > 0 ? `+${n}` : `−${-n}`);
const MONARCHIES: Government[] = ['absolute_monarchy', 'constitutional_monarchy', 'parliamentary_monarchy'];
const CHAMBERED: Government[] = ['constitutional_monarchy', 'parliamentary_monarchy', 'republic', 'confederation'];
const IDEOLOGIES: Ideology[] = ['reactionary', 'clerical', 'conservative', 'nationalist', 'liberal', 'radical', 'socialist'];

type Result = { ok: boolean; text: string };
const no = (text: string): Result => ({ ok: false, text });

function groupsOf(ctx: Ctx, id: StateId, types: InterestGroup['type'][]): InterestGroup[] {
  return (ctx.s.states[id]?.politics?.groups ?? []).filter((g) => types.includes(g.type) && !g.banned);
}
function jolt(ctx: Ctx, id: StateId, types: InterestGroup['type'][], d: number): void {
  for (const g of groupsOf(ctx, id, types)) g.approval = clamp(r1(g.approval + d), -100, 100);
}
function alive(ctx: Ctx, cid?: string): Character | undefined {
  const c = cid ? ctx.s.characters[cid] : undefined;
  return c && !c.died ? c : undefined;
}

// ---------------------------------------------------------------------------------------------- pol-1 cultures

/** The minority cultures of a state that could be recognized: present in its provinces, not yet accepted. */
export function acceptableCultures(ctx: Ctx, id: StateId): CultureId[] {
  const st = ctx.s.states[id];
  if (!st) return [];
  const accepted = new Set([st.primaryCulture, ...st.acceptedCultures]);
  const out = new Set<CultureId>();
  for (const pid of ctx.provincesOf(id)) for (const [c, sh] of Object.entries(ctx.s.provinces[pid].cultures)) if (sh >= 0.05 && !accepted.has(c)) out.add(c);
  return [...out].sort();
}

/** Why a culture cannot be recognized now (null when it can). */
export function acceptBlocked(ctx: Ctx, id: StateId, culture: CultureId): string | null {
  const st = ctx.s.states[id];
  if (!st) return 'Estado inválido.';
  if (culture === st.primaryCulture || st.acceptedCultures.includes(culture)) return 'Essa cultura já é aceita.';
  if (!acceptableCultures(ctx, id).includes(culture)) return 'Essa cultura não vive nas suas províncias.';
  const P = st.politics;
  const cost = ctx.bal.internal.acceptCapital;
  if (P && P.capital < cost) return `Faltam ${Math.ceil(cost - P.capital)} de capital político (tem ${Math.floor(P.capital)}).`;
  return null;
}

/** Recognize a culture (spec 0.5.0 pol-1): capital, legitimacy, the landed and the clergy grumble; its unrest and its
 *  national movement lose their root. */
export function acceptCulture(ctx: Ctx, id: StateId, culture: CultureId): Result {
  const why = acceptBlocked(ctx, id, culture);
  if (why) return no(why);
  const st = ctx.s.states[id];
  const b = ctx.bal.internal;
  if (st.politics) {
    const err = spend(ctx, id, b.acceptCapital, false);
    if (err) return no(err);
  }
  st.acceptedCultures.push(culture);
  st.legitimacy = clamp(st.legitimacy + b.acceptLegitimacy, 0, 100);
  jolt(ctx, id, ['landed', 'clergy'], b.acceptHumor);
  const name = cultureName(ctx, culture);
  ctx.chronicle('reform', [id], `${st.name} reconhece a cultura ${name.toLowerCase()}: escolas, tribunais e jornais na língua da terra.`, { culture }, 2);
  return { ok: true, text: `Cultura reconhecida: ${name}.` };
}

// ---------------------------------------------------------------------------------------------- pol-2 regimes

export interface RegimeCheck {
  label: string;
  have?: string;
  need?: string;
  ok: boolean;
}
export interface RegimeOption {
  decision: RegimeDecision;
  target?: Government;
  title: string;
  checks: RegimeCheck[];
  gains: string[];
  losses: string[];
  /** the first check that fails, in one line */
  blocked?: string;
  /** the button's label */
  button: string;
  danger?: boolean;
}

function republicanStrength(ctx: Ctx, id: StateId): number {
  let best = 0;
  for (const mid of ctx.s.states[id].movements) {
    const m = ctx.s.movements[mid];
    if (m && !m.dead && m.goal === 'republic') best = Math.max(best, m.strength);
  }
  return Math.round(best);
}
function militaryMood(ctx: Ctx, id: StateId): number | undefined {
  const gs = groupsOf(ctx, id, ['military']);
  if (!gs.length) return undefined;
  const tot = gs.reduce((t, g) => t + g.clout, 0) || 1;
  return Math.round(gs.reduce((t, g) => t + g.approval * g.clout, 0) / tot);
}
/** the great powers with an elected government (they frown on a coup) */
function liberalPowers(ctx: Ctx, id: StateId): StateId[] {
  return ctx.liveStates().filter((x) => x !== id && ctx.s.states[x].tier === 'great_power' && ['parliamentary_monarchy', 'republic'].includes(ctx.s.states[x].government));
}

/** the common checks: capital, an action this year, the time since the last change */
function commonChecks(ctx: Ctx, id: StateId): RegimeCheck[] {
  const st = ctx.s.states[id];
  const b = ctx.bal.internal;
  const out: RegimeCheck[] = [];
  const P = st.politics;
  if (P) {
    out.push({ label: 'Capital político', have: String(Math.floor(P.capital)), need: String(b.regimeCapital), ok: P.capital >= b.regimeCapital });
    out.push({ label: 'Uma ação política este ano', have: String(initiativesLeft(ctx, id)), need: '1', ok: initiativesLeft(ctx, id) >= 1 });
  }
  const last = st.flags.regime_cd as number | undefined;
  const wait = last === undefined ? 0 : Math.max(0, b.regimeCooldown - (ctx.turn - last));
  if (wait > 0) out.push({ label: `Mudou de regime há pouco (de novo em ${wait} meses)`, ok: false });
  return out;
}

/** Pure: the regime decisions open to this state, with their checks and costs (spec 0.5.0 pol-2). */
export function regimeOptions(ctx: Ctx, id: StateId): RegimeOption[] {
  const st = ctx.s.states[id];
  if (!st || !st.politics) return [];
  const b = ctx.bal.internal;
  const out: RegimeOption[] = [];
  const mil = militaryMood(ctx, id);
  const cost = `${b.regimeCapital} de capital, 1 ação`;
  if (MONARCHIES.includes(st.government)) {
    const con = st.reforms.constitution ?? 0;
    const rep = republicanStrength(ctx, id);
    const leg = legitimacyBreakdown(ctx, id, { government: 'republic', ideology: coherence('republic', st.rulingIdeology) > 0 ? st.rulingIdeology : 'liberal' }).target;
    out.push({
      decision: 'proclaim_republic',
      title: 'Proclamar a república',
      button: 'Proclamar',
      checks: [
        { label: 'Constituição nível 2 ou mais', have: String(con), need: '2', ok: con >= 2 },
        { label: 'Movimento republicano com força 50 ou mais', have: String(rep), need: String(b.republicMovement), ok: rep >= b.republicMovement },
        { label: 'Militares não hostis', have: mil === undefined ? '—' : sign(mil), need: sign(b.republicMilitary), ok: mil === undefined || mil >= b.republicMilitary },
        ...commonChecks(ctx, id),
      ],
      gains: ['república, com câmara eleita', 'profissionais e comerciantes: humor +12', 'o movimento republicano perde a causa', `legitimidade tende a ${Math.round(leg)}`],
      losses: [cost, `legitimidade ${sign(b.republicLegitimacy)}`, 'clero e grandes proprietários: humor −15', 'o monarca deixa o trono; nasce um movimento monarquista (força 25)'],
    });
  }
  if (CHAMBERED.includes(st.government)) {
    const gps = liberalPowers(ctx, id).map((x) => ctx.stateName(x));
    out.push({
      decision: 'self_coup',
      title: 'Autogolpe',
      button: 'Dar o golpe',
      danger: true,
      checks: [{ label: 'Militares satisfeitos', have: mil === undefined ? '—' : sign(mil), need: sign(b.selfCoupMilitary), ok: mil !== undefined && mil >= b.selfCoupMilitary }, ...commonChecks(ctx, id)],
      gains: ['ditadura: sem câmara, o círculo do poder decide', 'militares: humor +10 e lugar no poder'],
      losses: [cost, `legitimidade ${sign(b.selfCoupLegitimacy)}`, 'profissionais e comerciantes: humor −20', ...(gps.length ? [`relações com ${gps.join(', ')} ${sign(b.selfCoupRelations)}`] : [])],
    });
  }
  if (st.government === 'dictatorship' || st.government === 'theocracy') {
    const loser = st.government === 'dictatorship' ? 'militares' : 'clero';
    for (const target of ['constitutional_monarchy', 'republic'] as Government[]) {
      const ideo = coherence(target, st.rulingIdeology) > 0 ? st.rulingIdeology : target === 'republic' ? 'liberal' : 'conservative';
      const leg = legitimacyBreakdown(ctx, id, { government: target, ideology: ideo }).target;
      out.push({
        decision: 'restore_constitution',
        target,
        title: `Restaurar a constituição: ${GOVERNMENT_PT[target]}`,
        button: 'Restaurar',
        checks: [{ label: `Regime atual: ${GOVERNMENT_PT[st.government]}`, ok: true }, ...commonChecks(ctx, id)],
        gains: [`${GOVERNMENT_PT[target]} com câmara eleita (eleições já)`, 'profissionais e imprensa: humor +10', `legitimidade tende a ${Math.round(leg)}`],
        losses: [cost, `${loser}: humor −15`, `estabilidade ${sign(b.restoreStability)}`],
      });
    }
  }
  for (const o of out) {
    const bad = o.checks.find((c) => !c.ok);
    if (bad) o.blocked = `Falta: ${bad.label[0].toLowerCase()}${bad.label.slice(1)}${bad.have !== undefined ? ` (hoje ${bad.have})` : ''}.`;
  }
  return out;
}

/** Take a regime decision (spec 0.5.0 pol-2): the regime changes, the costs land, the chamber is created or removed. */
export function decideRegime(ctx: Ctx, id: StateId, decision: RegimeDecision, target?: Government): Result {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!st || !P) return no('Sem vida política organizada.');
  const opt = regimeOptions(ctx, id).find((o) => o.decision === decision && (decision !== 'restore_constitution' || o.target === (target ?? 'constitutional_monarchy')));
  if (!opt) return no('Essa decisão não cabe neste regime.');
  if (opt.blocked) return no(opt.blocked);
  const b = ctx.bal.internal;
  const err = spend(ctx, id, b.regimeCapital);
  if (err) return no(err);
  st.flags.regime_cd = ctx.turn;
  if (decision === 'proclaim_republic') {
    const king = alive(ctx, st.ruler);
    const heir = alive(ctx, st.heir);
    if (heir) heir.role = 'none';
    st.heir = undefined;
    setGovernment(ctx, id, 'republic', 'proclamação da república');
    const president = generateCharacter(ctx, { state: id, role: 'ruler', culture: st.primaryCulture, religion: st.stateReligion, ideology: st.rulingIdeology, minAge: 45, maxAge: 70 });
    if (king) king.role = 'none';
    st.ruler = president.id;
    st.legitimacy = clamp(st.legitimacy + b.republicLegitimacy, 0, 100);
    jolt(ctx, id, ['clergy', 'landed'], -15);
    jolt(ctx, id, ['intelligentsia', 'capital'], 12);
    for (const mid of st.movements) {
      const m = ctx.s.movements[mid];
      if (m && !m.dead && m.goal === 'republic') m.strength = clamp(m.strength - 20, 0, 100);
    }
    const mid = `${id}.monarchists_${ctx.turn}`;
    ctx.s.movements[mid] = { id: mid, state: id, name: 'Monarquistas', kind: 'reactionary', goal: 'restoration', strength: 25, radicalism: 40, supportProvinces: ctx.provincesOf(id).slice(0, 6) };
    st.movements.push(mid);
    return { ok: true, text: `República proclamada: ${president.name} preside o governo provisório.` };
  }
  if (decision === 'self_coup') {
    setGovernment(ctx, id, 'dictatorship', 'autogolpe');
    if (coherence('dictatorship', st.rulingIdeology) < 0) st.rulingIdeology = 'nationalist';
    st.parliament = undefined;
    ctx.s.pendingEvents = ctx.s.pendingEvents.filter((pe) => !(pe.event.id === 'system.cabinet' && pe.event.target === id));
    st.legitimacy = clamp(st.legitimacy + b.selfCoupLegitimacy, 0, 100);
    jolt(ctx, id, ['intelligentsia', 'capital'], -20);
    jolt(ctx, id, ['military'], 10);
    const army = groupsOf(ctx, id, ['military']).sort((x, y) => y.clout - x.clout)[0];
    if (army) P.coup = { group: army.id, until: ctx.turn + b.coupPowerMonths };
    for (const gp of liberalPowers(ctx, id)) ctx.addRelation(id, gp, b.selfCoupRelations);
    ctx.s.stats.coups = (ctx.s.stats.coups ?? 0) + 1;
    return { ok: true, text: 'Autogolpe: a câmara está fechada e o governo decide por decreto.' };
  }
  // restore the constitution
  const to = opt.target ?? 'constitutional_monarchy';
  const from = st.government;
  setGovernment(ctx, id, to, 'constituição restaurada');
  if (coherence(to, st.rulingIdeology) < 0) st.rulingIdeology = to === 'republic' ? 'liberal' : 'conservative';
  P.coup = undefined;
  jolt(ctx, id, [from === 'theocracy' ? 'clergy' : 'military'], -15);
  jolt(ctx, id, ['intelligentsia'], 10);
  st.stability = clamp(st.stability + b.restoreStability, -100, 100);
  if (!st.parliament) holdElection(ctx, id, 'constituição restaurada', ctx.rng(`regime/${id}`));
  return { ok: true, text: `Constituição restaurada: ${GOVERNMENT_PT[to]}, com eleições.` };
}

// ---------------------------------------------------------------------------------------------- pol-3 ideology at court

/** Why the ruling ideology cannot be changed at court now. */
export function ideologyBlocked(ctx: Ctx, id: StateId, ideology?: Ideology): string | null {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!st || !P) return 'Sem vida política organizada.';
  if (st.parliament) return 'Com uma câmara, quem define a ideologia do governo é o gabinete.';
  if (ideology && !IDEOLOGIES.includes(ideology)) return 'Ideologia desconhecida.';
  if (ideology && ideology === st.rulingIdeology) return 'Essa já é a ideologia do governo.';
  const b = ctx.bal.internal;
  const last = st.flags.ideology_cd as number | undefined;
  const wait = last === undefined ? 0 : Math.max(0, b.ideologyCooldown - (ctx.turn - last));
  if (wait > 0) return `A corte mudou de rumo há pouco: de novo em ${wait} meses.`;
  if (P.capital < b.ideologyCapital) return `Faltam ${Math.ceil(b.ideologyCapital - P.capital)} de capital político (tem ${Math.floor(P.capital)}).`;
  return null;
}

export function changeIdeology(ctx: Ctx, id: StateId, ideology: Ideology): Result {
  const why = ideologyBlocked(ctx, id, ideology);
  if (why) return no(why);
  const st = ctx.s.states[id];
  const err = spend(ctx, id, ctx.bal.internal.ideologyCapital, false);
  if (err) return no(err);
  st.flags.ideology_cd = ctx.turn;
  st.rulingIdeology = ideology;
  ctx.chronicle('regime.change', [id], `${st.name}: a corte adota uma linha ${IDEOLOGY_PT[ideology]}.`, { ideology }, 2);
  return { ok: true, text: `Governo de linha ${IDEOLOGY_PT[ideology]}.` };
}

// ---------------------------------------------------------------------------------------------- pol-9 the court

/** people who could head the government or be named heir: the state's living figures, the leaders of its groups */
export function courtCandidates(ctx: Ctx, id: StateId, kind: 'hog' | 'heir'): Character[] {
  const st = ctx.s.states[id];
  if (!st) return [];
  const leaders = new Set((st.politics?.groups ?? []).map((g) => g.leader).filter(Boolean) as string[]);
  const roles = kind === 'hog' ? ['minister', 'general', 'admiral', 'foreign_minister', 'diplomat', 'head_of_government'] : ['minister', 'general', 'admiral', 'foreign_minister', 'diplomat', 'head_of_government', 'none', 'heir'];
  return sortedIds(ctx.s.characters)
    .map((c) => ctx.s.characters[c])
    .filter((c) => !c.died && c.state === id && c.id !== st.ruler && c.id !== (kind === 'hog' ? st.headOfGovernment : st.heir) && (roles.includes(c.role) || leaders.has(c.id)))
    .filter((c) => {
      const age = ageAt(c.born, ctx.date);
      return kind === 'hog' ? age >= 25 && age <= 80 : age <= 60;
    })
    .sort((a, b) => b.competence.admin + b.competence.diplo - (a.competence.admin + a.competence.diplo) || (a.id < b.id ? -1 : 1))
    .slice(0, 6);
}

export function appointBlocked(ctx: Ctx, id: StateId): string | null {
  const st = ctx.s.states[id];
  if (!st?.politics) return 'Sem vida política organizada.';
  if (st.parliament) return 'Com uma câmara, o chefe de governo vem do gabinete.';
  const cost = ctx.bal.internal.appointCapital;
  if (st.politics.capital < cost) return `Faltam ${Math.ceil(cost - st.politics.capital)} de capital político (tem ${Math.floor(st.politics.capital)}).`;
  return null;
}

/** Name the head of government at court (pol-9); without a name, a new man of the ruling line. */
export function appointHeadOfGovernment(ctx: Ctx, id: StateId, character?: string): Result {
  const why = appointBlocked(ctx, id);
  if (why) return no(why);
  const st = ctx.s.states[id];
  let c: Character | undefined;
  if (character) {
    c = courtCandidates(ctx, id, 'hog').find((x) => x.id === character);
    if (!c) return no('Essa pessoa não pode chefiar o governo.');
  }
  const err = spend(ctx, id, ctx.bal.internal.appointCapital, false);
  if (err) return no(err);
  c ??= generateCharacter(ctx, { state: id, role: 'head_of_government', culture: st.primaryCulture, religion: st.stateReligion, ideology: st.rulingIdeology, minAge: 40, maxAge: 66 });
  const old = alive(ctx, st.headOfGovernment);
  if (old && old.id !== c.id) old.role = 'minister';
  if (st.heir === c.id) st.heir = undefined;
  c.role = 'head_of_government';
  st.headOfGovernment = c.id;
  ctx.chronicle('regime.change', [id], `${st.name}: ${c.name} assume a chefia do governo, por nomeação da coroa.`, { id: c.id, cabinet: true }, 1);
  return { ok: true, text: `${c.name} chefia o governo.` };
}

export function heirBlocked(ctx: Ctx, id: StateId): string | null {
  const st = ctx.s.states[id];
  if (!st) return 'Estado inválido.';
  if (!MONARCHIES.includes(st.government)) return 'Só uma monarquia tem herdeiro.';
  const cost = ctx.bal.internal.heirCapital;
  if (st.politics && st.politics.capital < cost) return `Faltam ${Math.ceil(cost - st.politics.capital)} de capital político (tem ${Math.floor(st.politics.capital)}).`;
  return null;
}

/** Designate another heir (pol-9): bypassing the line costs capital and legitimacy. */
export function designateHeir(ctx: Ctx, id: StateId, character: string): Result {
  const why = heirBlocked(ctx, id);
  if (why) return no(why);
  const st = ctx.s.states[id];
  const c = courtCandidates(ctx, id, 'heir').find((x) => x.id === character);
  if (!c) return no('Essa pessoa não pode ser herdeira.');
  const b = ctx.bal.internal;
  if (st.politics) {
    const err = spend(ctx, id, b.heirCapital, false);
    if (err) return no(err);
  }
  const old = alive(ctx, st.heir);
  if (old) old.role = 'none';
  if (st.headOfGovernment === c.id) st.headOfGovernment = undefined;
  c.role = 'heir';
  st.heir = c.id;
  st.legitimacy = clamp(st.legitimacy + b.heirLegitimacy, 0, 100);
  ctx.chronicle('succession', [id], `${st.name}: ${c.name} é designado herdeiro do trono.`, { heir: c.id }, 2);
  return { ok: true, text: `${c.name} é o novo herdeiro.` };
}

export function abdicateBlocked(ctx: Ctx, id: StateId): string | null {
  const st = ctx.s.states[id];
  if (!st) return 'Estado inválido.';
  if (!MONARCHIES.includes(st.government)) return 'Só um monarca abdica.';
  if (!alive(ctx, st.heir)) return 'Não há herdeiro para assumir.';
  const last = st.flags.abdicated as number | undefined;
  const wait = last === undefined ? 0 : Math.max(0, ctx.bal.internal.abdicateCooldown - (ctx.turn - last));
  if (wait > 0) return `Houve uma abdicação há pouco: de novo em ${Math.ceil(wait / 12)} ano(s).`;
  return null;
}

/** What abdicating would do (the heir's competence, a regency). */
export function abdicationPreview(ctx: Ctx, id: StateId): { heir: string; age: number; regencyYears: number; legitimacyNow: number; legitimacyAfter: number } | null {
  const st = ctx.s.states[id];
  const heir = alive(ctx, st?.heir);
  if (!st || !heir) return null;
  const age = ageAt(heir.born, ctx.date);
  const regencyYears = Math.max(0, ctx.bal.internal.regencyAge - age);
  // the target with the heir on the throne (and the regency, when there is one)
  const after = legitimacyBreakdown(ctx, id, { ruler: heir.id, regency: regencyYears > 0 }).target;
  return { heir: heir.name, age, regencyYears, legitimacyNow: Math.round(legitimacyBreakdown(ctx, id).target), legitimacyAfter: Math.round(after) };
}

/** The monarch steps down for the heir (pol-9); a child heir reigns under a regency. */
export function abdicate(ctx: Ctx, id: StateId): Result {
  const why = abdicateBlocked(ctx, id);
  if (why) return no(why);
  const st = ctx.s.states[id];
  const b = ctx.bal.internal;
  const old = alive(ctx, st.ruler);
  const heir = alive(ctx, st.heir)!;
  const age = ageAt(heir.born, ctx.date);
  if (old) old.role = 'none';
  heir.role = 'ruler';
  st.ruler = heir.id;
  st.heir = undefined;
  st.flags.abdicated = ctx.turn;
  if (age < b.regencyAge) st.flags.regency_until = ctx.turn + (b.regencyAge - age) * 12;
  st.stability = clamp(st.stability + b.abdicateStability, -100, 100);
  const h = generateCharacter(ctx, { state: id, role: 'heir', culture: st.primaryCulture, religion: st.stateReligion, ideology: st.rulingIdeology, minAge: 0, maxAge: 20 });
  st.heir = h.id;
  ctx.chronicle('succession', [id], `${old?.name ?? 'O monarca'} abdica; ${heir.name} sobe ao trono de ${st.name}${age < b.regencyAge ? ', sob regência' : ''}.`, { abdication: true, next: heir.id }, 3);
  return { ok: true, text: `${heir.name} reina${age < b.regencyAge ? ` sob regência por ${b.regencyAge - age} anos` : ''}.` };
}

// ---------------------------------------------------------------------------------------------- pol-9 succession crisis

/** The player's succession crisis as a choice (pol-9): buy the pretender off, repress, or a dynastic marriage. */
export function successionCrisisEvent(ctx: Ctx, id: StateId, next: Character): void {
  const st = ctx.s.states[id];
  const b = ctx.bal.internal;
  const price = buyPrice(ctx, id);
  const partner = marriagePartner(ctx, id);
  const ev = instantiate(
    ctx,
    {
      id: 'system.succession_crisis',
      kind: 'crisis',
      title: 'Crise sucessória',
      text: `${next.name} assume o trono de ${st.name} sem herdeiro direto, e um pretendente reúne partidários. A corte espera uma resposta.`,
      image: 'court',
      anchors: [next.id],
      expiresInTurns: 3,
      choices: [
        { id: 'buy', label: 'Comprar o pretendente', effects: [] },
        { id: 'repress', label: 'Reprimir os partidários', effects: [] },
        { id: 'marriage', label: 'Casamento dinástico', effects: [], default: true },
      ],
    } as never,
    id,
    'system',
  );
  const tip: Record<string, string> = {
    buy: `tesouro −${price} · legitimidade +3 · nenhum movimento do pretendente`,
    repress: `estabilidade −5 · o movimento do pretendente nasce fraco (força ${b.crisisRepressStrength}) e radical`,
    marriage: `legitimidade +${b.crisisMarriageLegitimacy}${partner ? ` · relações com ${ctx.stateName(partner)} +${b.crisisMarriageRelations}` : ''} · 35% de nascer o movimento do pretendente (força 30)`,
  };
  for (const c of ev.choices) c.tooltipEffects = tip[c.id];
  deliverEvent(ctx, ev);
}

function buyPrice(ctx: Ctx, id: StateId): number {
  return Math.max(20, Math.round(Math.max(0, ctx.s.states[id].income) * ctx.bal.internal.crisisBuyMonths));
}
function marriagePartner(ctx: Ctx, id: StateId): StateId | undefined {
  return ctx
    .liveStates()
    .filter((x) => x !== id && MONARCHIES.includes(ctx.s.states[x].government) && ctx.s.states[x].tier !== 'insurgent' && ctx.s.states[x].flags.native === undefined)
    .sort((a, b) => ctx.relation(id, b) - ctx.relation(id, a) || (a < b ? -1 : 1))[0];
}

export function resolveSuccessionCrisis(ctx: Ctx, id: StateId, choice: string, spawnPretender: (strength: number, radicalism: number) => void): void {
  const st = ctx.s.states[id];
  if (!st) return;
  const b = ctx.bal.internal;
  if (choice === 'buy') {
    st.treasury -= buyPrice(ctx, id);
    st.legitimacy = clamp(st.legitimacy + 3, 0, 100);
    return;
  }
  if (choice === 'repress') {
    st.stability = clamp(st.stability - 5, -100, 100);
    spawnPretender(b.crisisRepressStrength, 65);
    return;
  }
  st.legitimacy = clamp(st.legitimacy + b.crisisMarriageLegitimacy, 0, 100);
  const partner = marriagePartner(ctx, id);
  if (partner) {
    ctx.addRelation(id, partner, b.crisisMarriageRelations);
    ctx.chronicle('treaty', [id, partner], `Um casamento dinástico une as casas de ${st.name} e ${ctx.stateName(partner)}.`, {}, 2);
  }
  if (ctx.rng(`succession-crisis/${id}`).chance(0.35)) spawnPretender(30, 50);
}

// ---------------------------------------------------------------------------------------------- views

/** Pure: what the movement card adds in 0.5.0 (pol-1, pol-6): the revolt rule in numbers, the way out by recognizing
 *  the culture (what it does to the target, from the engine's formula) and the autonomy law as the root. */
export function movementExtras(ctx: Ctx, id: StateId, m: Movement, isPlayer: boolean) {
  const st = ctx.s.states[id];
  const rule = revoltRule(ctx, id, m);
  const revolt = { at: rule.at, always: rule.always, stabilityBelow: rule.stabilityBelow, stability: rule.stability, unstable: rule.unstable, chance: Math.round(rule.chance * 1000) / 10, crisis: rule.crisis, crisisFactor: rule.crisisFactor, cooldown: rule.cooldown, atWar: rule.atWar, goalMet: rule.goalMet, can: rule.can, truceAfterConcession: ctx.bal.internal.concedeCooldown };
  const national = (m.kind === 'nationalist' || m.kind === 'separatist') && !!m.culture && m.culture !== st.primaryCulture;
  if (!national || !isPlayer) return { revolt };
  const b = ctx.bal.internal;
  const culture = m.culture!;
  const aut = st.reforms.regional_autonomy ?? 0;
  const autonomy = { level: aut, name: lawLevelName('regional_autonomy', aut), next: aut < 3 ? lawLevelName('regional_autonomy', aut + 1) : undefined, relief: b.autonomyRelief };
  if (st.acceptedCultures.includes(culture)) return { revolt, autonomy };
  // the target once the culture is accepted: the same formula on a copy that differs only there
  const now = movementTargetParts(ctx, id, m).target;
  const what = new Ctx({ ...ctx.s, states: { ...ctx.s.states, [id]: { ...st, acceptedCultures: [...st.acceptedCultures, culture] } } });
  const after = movementTargetParts(what, id, m).target;
  // the unrest it stops feeding in the provinces where it lives
  const per = Math.max(5, 35 - 8 * aut);
  const homes = ctx.provincesOf(id).filter((p) => (ctx.s.provinces[p].cultures[culture] ?? 0) >= 0.3);
  const unrest = homes.length ? Math.round(homes.reduce((t, p) => t + (ctx.s.provinces[p].cultures[culture] ?? 0) * per, 0) / homes.length) : 0;
  return {
    revolt,
    autonomy,
    accept: {
      culture,
      name: cultureName(ctx, culture),
      blocked: acceptBlocked(ctx, id, culture) ?? undefined,
      targetNow: Math.round(now),
      targetAfter: Math.round(after),
      unrest,
      provinces: homes.length,
      gains: [`tende a ${sign(Math.round(after - now))} (${Math.round(now)} → ${Math.round(after)})`, ...(unrest ? [`agitação ${sign(-unrest)} a prazo em ${homes.length} província${homes.length > 1 ? 's' : ''}`] : [])],
      losses: [`capital político ${b.acceptCapital}`, `legitimidade ${sign(b.acceptLegitimacy)}`, `grandes proprietários e clero: humor ${sign(b.acceptHumor)}`],
    },
  };
}

/** Pure: the court's people and moves for the player (Corte tab). */
export function courtView(ctx: Ctx, id: StateId) {
  const st = ctx.s.states[id];
  if (!st) return null;
  const b = ctx.bal.internal;
  const person = (c?: Character) => (c ? { id: c.id, name: c.name, age: ageAt(c.born, ctx.date), competence: Math.round((c.competence.admin + c.competence.diplo) / 2), traits: c.traits } : undefined);
  const monarchy = MONARCHIES.includes(st.government);
  const ideologies = st.politics && !st.parliament
    ? IDEOLOGIES.map((i) => ({ id: i, name: IDEOLOGY_PT[i], legitimacy: Math.round(legitimacyBreakdown(ctx, id, { ideology: i }).target), coherent: coherence(st.government, i) > 0, current: i === st.rulingIdeology }))
    : [];
  return {
    monarchy,
    court: !st.parliament,
    ruler: person(alive(ctx, st.ruler)),
    heir: person(alive(ctx, st.heir)),
    headOfGovernment: person(alive(ctx, st.headOfGovernment)),
    regencyLeft: Math.max(0, Number(st.flags.regency_until ?? 0) - ctx.turn),
    appoint: { cost: b.appointCapital, blocked: appointBlocked(ctx, id) ?? undefined, candidates: courtCandidates(ctx, id, 'hog').map((c) => person(c)!) },
    heirChoice: monarchy ? { cost: b.heirCapital, legitimacy: b.heirLegitimacy, blocked: heirBlocked(ctx, id) ?? undefined, candidates: courtCandidates(ctx, id, 'heir').map((c) => person(c)!) } : undefined,
    abdicate: monarchy ? { blocked: abdicateBlocked(ctx, id) ?? undefined, preview: abdicationPreview(ctx, id) ?? undefined, stability: b.abdicateStability } : undefined,
    ideology: ideologies.length ? { cost: b.ideologyCapital, blocked: ideologyBlocked(ctx, id) ?? undefined, options: ideologies } : undefined,
  };
}
