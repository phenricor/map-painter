// Interest groups, parties and the agenda (docs/03 § 3.7). Every state has interest groups (eight types, local
// identities); states with a chamber also have parties, coalitions of group types. Whoever governs (the cabinet, or
// the circle of power at court) demands laws and vetoes others; how hard a veto binds depends on the regime. The
// player is the State: laws pass by bills (systems/bills.ts), deals with leaders, bans; no political capital.
import { noteDrift } from './review';
import { hegemonOf, hegemonyFxOf, hegemonyParts } from './subgroups';
import { addGrudge, grudgeFxOf, grudgeOnLaw, ladderSteps } from './grudge';
import { demandOutcome, governmentAsks } from './government';
import { fatigueFactor } from './government';
import { ensureParty, partiesAfterElection, platformValue, warIdeal } from './parties';
import { economicMood } from './markets';
import { effectiveOpinion } from './opinion';
import type { Government, GroupType, Ideology, InterestGroup, LawId, MovementKind, Party, PoliticalPledge, PoliticsState, ReformId, StateId } from '@mp/shared';
import { GROUP_TYPES, LAW_IDS } from '@mp/shared';
import type { Ctx } from '../ctx';
import { generateCharacter } from './characters';
import { deliverEvent, instantiate } from './events';
import { applyReformChange, setGovernment } from './politics';
import { reformName } from '../rules/effects';
import { pressLean } from './press';
import { ensureLaws, lawDef, lawLock, stateFx, lawMax, lawMin, lawOptionName, levelOf, missingRequirement, TARIFF_LEVELS, typeIdeal } from './lawbook';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

// ---------------------------------------------------------------------------------------------- tables

export const GROUP_TYPE_PT: Record<GroupType, string> = {
  landed: 'Elite rural',
  clergy: 'Clero',
  military: 'Militares',
  capital: 'Comerciantes e banqueiros',
  industry: 'Industriais',
  intelligentsia: 'Profissionais e imprensa',
  peasantry: 'Povo do campo',
  workers: 'Operários',
};

/** spec 0.17.0 Parte J: the laws' names and options come from content/laws.json */
export const LAW_PT: Record<LawId, string> = Object.fromEntries(LAW_IDS.map((l) => [l, lawDef(l).name])) as Record<LawId, string>;
export function lawLevelName(law: LawId, level: number): string {
  // 0.17.2: a group's ideal is the subgroups' weighted mean (2.2): the name is the nearest option's
  return lawOptionName(law, Math.max(lawMin(law), Math.min(lawMax(law), Math.round(level))));
}


/** share of each type that can vote, by suffrage level (docs/03 § 3.7.3) [AJUSTÁVEL] */
const ELECTORATE: Record<GroupType, number>[] = [
  { landed: 1, clergy: 0.6, military: 0.4, capital: 0.9, industry: 0.6, intelligentsia: 0.35, peasantry: 0, workers: 0 },
  { landed: 1, clergy: 0.8, military: 0.6, capital: 1, industry: 0.9, intelligentsia: 0.8, peasantry: 0.12, workers: 0.05 },
  { landed: 1, clergy: 1, military: 0.8, capital: 1, industry: 1, intelligentsia: 1, peasantry: 0.35, workers: 0.45 },
  { landed: 1, clergy: 1, military: 1, capital: 1, industry: 1, intelligentsia: 1, peasantry: 1, workers: 1 },
];

/** a party family's default base, generic name and colour */
const FAMILY: Record<Ideology, { base: Partial<Record<GroupType, number>>; name: string; short: string; color: string }> = {
  reactionary: { base: { landed: 0.7, clergy: 0.6, military: 0.4 }, name: 'Partido Legitimista', short: 'Legitimistas', color: '#5b4a6e' },
  clerical: { base: { clergy: 0.9, peasantry: 0.5, landed: 0.3 }, name: 'Partido Católico', short: 'Católicos', color: '#c9a02e' },
  conservative: { base: { landed: 0.6, capital: 0.5, military: 0.5, clergy: 0.4 }, name: 'Partido Conservador', short: 'Conservadores', color: '#3d5a8a' },
  nationalist: { base: { military: 0.6, intelligentsia: 0.3, industry: 0.3, peasantry: 0.2 }, name: 'Partido Nacional', short: 'Nacionais', color: '#7a4b2a' },
  liberal: { base: { capital: 0.6, industry: 0.6, intelligentsia: 0.6 }, name: 'Partido Liberal', short: 'Liberais', color: '#c8902c' },
  radical: { base: { intelligentsia: 0.6, workers: 0.5, peasantry: 0.4 }, name: 'Partido Radical', short: 'Radicais', color: '#b03a2e' },
  socialist: { base: { workers: 0.9, intelligentsia: 0.3 }, name: 'Partido Socialista', short: 'Socialistas', color: '#d0453a' },
};
/** spec 0.12.0 ord-4.5: the groups an ideology stands on (its usual party base) */
export const ideologyBase = (i: Ideology): Partial<Record<GroupType, number>> => FAMILY[i]?.base ?? {};
/** the family of a party born to represent a group type */
const BORN_FAMILY: Record<GroupType, Ideology> = { landed: 'reactionary', clergy: 'clerical', military: 'nationalist', capital: 'liberal', industry: 'liberal', intelligentsia: 'radical', peasantry: 'radical', workers: 'socialist' };
/** the movement a furious group pushes */
export const PRESSES: Partial<Record<GroupType, MovementKind>> = { intelligentsia: 'liberal', workers: 'socialist', clergy: 'clerical', landed: 'reactionary', military: 'reactionary' };

const CLERGY_PT: Record<string, string> = {
  catholic: 'Clero católico',
  protestant: 'Clero protestante',
  orthodox: 'Clero ortodoxo',
  sunni: 'Ulemás',
  shia: 'Ulemás xiitas',
  buddhist: 'Monges budistas',
  hindu: 'Brâmanes',
  jewish: 'Rabinos',
};
const GENERIC_PT: Record<GroupType, string> = {
  landed: 'Grandes proprietários de terra',
  clergy: 'Clero',
  military: 'Oficiais do Exército',
  capital: 'Comerciantes e banqueiros',
  industry: 'Industriais',
  intelligentsia: 'Profissionais liberais e imprensa',
  peasantry: 'Camponeses',
  workers: 'Operários',
};

// ---------------------------------------------------------------------------------------------- basics

export { lawMax, lawMin };
export function lawLevel(ctx: Ctx, id: StateId, law: LawId): number {
  return levelOf(ctx, id, law);
}
export function lawName(law: LawId): string {
  return LAW_PT[law] ?? law;
}
/** the level of a law a group wants, and how much it cares (0..2.5) */
export function lawIdeal(g: InterestGroup, law: LawId): number {
  return idealOf(g, law);
}
export function lawWeight(g: InterestGroup, law: LawId): number {
  return weightOf(g, law);
}
/** the level a group wants; a settled law (abolition) is wanted where it stands once reached (`cur`, the level in force) */
export function idealOf(g: InterestGroup, law: LawId, cur?: number): number {
  // spec 0.17.0 sub-1: an identity's own ideals first, then the subgroups' weighted mean, then the type's
  const ideal = g.ideals?.[law] ?? g.factionIdeals?.[law] ?? typeIdeal(g.type, law)[0];
  const settled = lawDef(law).settled;
  return settled !== undefined && cur !== undefined && cur >= settled ? Math.max(ideal, cur) : ideal;
}
function weightOf(g: InterestGroup, law: LawId): number {
  return typeIdeal(g.type, law)[1];
}
/** how much a group likes a law at a level (0 = ideal, negative = worse); `cur` is the level in force */
function lawScore(g: InterestGroup, law: LawId, level: number, cur?: number): number {
  return -weightOf(g, law) * Math.abs(level - idealOf(g, law, cur));
}

export function politicsOf(ctx: Ctx, id: StateId): PoliticsState | undefined {
  return ctx.s.states[id]?.politics;
}
export function groupById(ctx: Ctx, gid: string): InterestGroup | undefined {
  return ctx.s.states[gid.split('.')[0]]?.politics?.groups.find((g) => g.id === gid);
}
export function partyById(ctx: Ctx, pid: string): Party | undefined {
  return ctx.s.states[pid.split('.')[0]]?.politics?.parties.find((p) => p.id === pid);
}
export function legalParties(ctx: Ctx, id: StateId): Party[] {
  return (ctx.s.states[id]?.politics?.parties ?? []).filter((p) => !p.banned);
}
/** short label of a party id, for chamber lines */
export function partyLabel(ctx: Ctx, pid: string): string {
  return partyById(ctx, pid)?.short ?? pid.split('.').slice(1).join('.');
}
export function partyFamily(ctx: Ctx, pid: string): Ideology | undefined {
  return partyById(ctx, pid)?.ideology;
}

/** politics only for real polities (no native lands, no insurgents) */
function hasPolitics(ctx: Ctx, id: StateId): boolean {
  const st = ctx.s.states[id];
  return !!st && !st.dead && st.tier !== 'insurgent' && st.flags.native === undefined;
}

// ---------------------------------------------------------------------------------------------- influence

/** Pure: the share of power (0..100) each type would hold now, from the economy (docs/03 § 3.7.2). */
export function cloutTargets(ctx: Ctx, id: StateId): Record<GroupType, number> {
  const st = ctx.s.states[id];
  const provs = ctx.provincesOf(id);
  const lit = ctx.avgLiteracy(id);
  const ind = clamp(ctx.industryTotal(id) / Math.max(1, provs.length * 3), 0, 1);
  const dev = ctx.avgDevelopment(id);
  const ports = provs.filter((p) => ctx.s.provinces[p].port).length;
  const y = clamp((ctx.date.year - 1840) / 60, 0, 1);
  const serf = st.reforms.serfdom_abolition ?? 0;
  // the faithful of the state religion (the pulpit's reach)
  let pop = 0;
  let faithful = 0;
  for (const p of provs) {
    const pr = ctx.s.provinces[p];
    pop += pr.population;
    faithful += pr.population * (pr.religions[st.stateReligion] ?? 0);
  }
  const relShare = pop ? faithful / pop : 1;
  const raw: Record<GroupType, number> = {
    landed: 30 * (1 - 0.6 * ind) * (1 - 0.5 * lit) + (serf === 0 ? 12 : serf === 1 ? 6 : 0),
    clergy: Math.max(3, 6 + 8 * relShare + (100 - st.tolerance) / 10 + (st.government === 'theocracy' ? 25 : 0) - 1.5 * (st.reforms.religious_tolerance ?? 0)),
    military: 6 + (st.government === 'dictatorship' ? 20 : 0) + (ctx.atWar(id) ? 5 : 0) + 2 * (st.reforms.conscription ?? 1) + (st.tier === 'great_power' ? 3 : 0),
    capital: 4 + dev / 2.5 + Math.min(6, ports / 4) + (st.tariffLevel === 'low' ? 3 : 0),
    industry: 1 + 14 * ind,
    intelligentsia: 2 + 30 * lit,
    peasantry: 30 * (1 - lit) * (1 - 0.6 * ind),
    workers: 16 * ind * (0.3 + y),
  };
  const tot = GROUP_TYPES.reduce((t, k) => t + raw[k], 0) || 1;
  return Object.fromEntries(GROUP_TYPES.map((k) => [k, (raw[k] * 100) / tot])) as Record<GroupType, number>;
}

/** Move each group toward its type's share (rate 1 = jump there). Groups of one type split it; a declining one loses ground. */
function updateClout(ctx: Ctx, id: StateId, rate: number): void {
  const P = ctx.s.states[id].politics!;
  const target = cloutTargets(ctx, id);
  for (const t of GROUP_TYPES) {
    const gs = P.groups.filter((g) => g.type === t);
    if (!gs.length) continue;
    const cur = gs.reduce((a, g) => a + g.clout, 0);
    // a declining identity hands ground to the others of its type (30%/year)
    const live = gs.filter((g) => !g.declining);
    if (live.length && rate < 1)
      for (const g of gs.filter((x) => x.declining)) {
        const moved = g.clout * 0.3 * rate * 4;
        g.clout -= moved;
        for (const o of live) o.clout += moved / live.length;
      }
    const banned = gs.every((g) => g.banned) ? 0.8 : 1;
    const want = target[t] * banned;
    const next = cur + (want - cur) * rate;
    for (const g of gs) g.clout = cur > 0 ? (g.clout / cur) * next : next / gs.length;
  }
  // repression and bans shrink a group; then shares are renormalized to 100
  for (const g of P.groups) {
    if (g.banned) g.clout *= 1 - 0.2 * rate * 4;
    if (g.repressedUntil && g.repressedUntil > ctx.turn) g.clout *= 0.85 ** rate;
  }
  const tot = P.groups.reduce((a, g) => a + g.clout, 0) || 1;
  for (const g of P.groups) g.clout = r1((g.clout * 100) / tot);
}

// ---------------------------------------------------------------------------------------------- approval

/** Pure: where a group's approval is heading, and why (docs/03 § 3.7.2). */
export function approvalTarget(ctx: Ctx, id: StateId, g: InterestGroup, gov: Governors = governors(ctx, id), levels?: Record<LawId, number>): { value: number; parts: Record<string, number> } {
  const st = ctx.s.states[id];
  const P = st.politics!;
  const b = ctx.bal.factions;
  // laws: weighted distance to the ideal, normalized
  let wsum = 0;
  let miss = 0;
  for (const law of LAW_IDS) {
    const w = weightOf(g, law);
    wsum += w;
    const lv = levels ? levels[law] : lawLevel(ctx, id, law);
    miss += (w * Math.min(3, Math.abs(lv - idealOf(g, law, lv)))) / 3;
  }
  const parts: Record<string, number> = { base: b.approvalBase, leis: -b.approvalLaws * (wsum ? miss / wsum : 0) };
  const bp = st.budgetPriorities;
  const budget =
    g.type === 'military' ? 4 * (bp.army - 1) :
    g.type === 'intelligentsia' ? 4 * (bp.education - 1) :
    g.type === 'clergy' ? -2 * (bp.education - 1) :
    g.type === 'industry' ? 2 * (bp.industry - 1) + 2 * (bp.infrastructure - 1) :
    g.type === 'capital' ? 2 * (bp.infrastructure - 1) + 2 * (bp.navy - 1) :
    0;
  if (budget) parts.orcamento = budget;
  if (st.taxLevel === 'high' && g.type !== 'military') parts.impostos = -8;
  // spec 0.17.0 sub-2: feudal lords in hegemony weigh on the peasants
  if (g.type === 'peasantry') for (const h of hegemonyParts(ctx, id)) if (h.key === 'peasantApproval') parts[h.text] = h.value;
  if (ctx.atWar(id)) {
    if (g.type === 'military') parts.guerra = 5;
    if (g.type === 'peasantry' && (st.reforms.conscription ?? 1) >= 2) parts.guerra = -8;
  }
  if (representedGroup(gov, g)) {
    parts.governo = 10;
    // spec 0.17.0 ran-2: the intellectuals' manifestos
    const man = grudgeFxOf(ctx, id, 'baseApproval');
    if (man) parts.manifestos = man;
    // spec 0.16.0 est-1: the groups in power follow the people's esteem for the ruler
    if (st.court) parts.coroa = (st.court.esteem - 50) / ctx.bal.court.groupDiv;
  }
  // spec 0.10.0 pib-10: prices, wages, trade and the tariff, at most ± moodCap together
  const eco = economicMood(ctx, id, g.type);
  const tot = Object.values(eco).reduce((a, v) => a + v, 0);
  const k = Math.abs(tot) > ctx.bal.markets.moodCap ? ctx.bal.markets.moodCap / Math.abs(tot) : 1;
  for (const [key, v] of Object.entries(eco)) parts[key] = v * k;
  for (const m of P.mods ?? []) if (m.group === g.id && m.until > ctx.turn) parts[m.why] = (parts[m.why] ?? 0) + m.value;
  if (g.banned) parts.banido = -40;
  const value = clamp(Object.values(parts).reduce((a, v) => a + v, 0), -100, 100);
  return { value, parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, r1(v)])) };
}

/** a group sits in power: a cabinet party leans on it (base ≥ 0.4), or it is in the circle of power */
function representedGroup(gov: Governors, g: InterestGroup): boolean {
  if (gov.kind === 'court') return gov.groups.some((x) => x.id === g.id);
  return gov.parties.some((p) => (p.base[g.type] ?? 0) >= 0.4);
}

/** Pure: extra target strength a furious group gives to movements of a kind (docs/03 § 3.7.2). */
export function groupPressure(ctx: Ctx, id: StateId, kind: MovementKind): number {
  const P = ctx.s.states[id]?.politics;
  if (!P) return 0;
  let out = 0;
  for (const g of P.groups) {
    if (PRESSES[g.type] !== kind || g.approval >= -30 || g.clout < 8) continue;
    out += ((-g.approval - 30) / 70) * (g.clout / 4) * (g.banned ? 2 : 1);
  }
  return Math.min(25, out);
}
/** Pure: extra province unrest from a furious peasantry. */
export function peasantPressure(ctx: Ctx, id: StateId): number {
  const g = ctx.s.states[id]?.politics?.groups.find((x) => x.type === 'peasantry' && x.approval < -30 && x.clout >= 8);
  return g ? Math.min(10, ((-g.approval - 30) / 70) * (g.clout / 3)) : 0;
}

// ---------------------------------------------------------------------------------------------- who governs

export type Governors = { kind: 'cabinet'; parties: Party[] } | { kind: 'court'; groups: InterestGroup[] };

/** Pure: the cabinet's parties, or the circle of power at court (largest groups up to half the power, at most 3). */
export function governors(ctx: Ctx, id: StateId): Governors {
  const st = ctx.s.states[id];
  const P = st.politics;
  if (st.parliament && P) {
    const parties = st.parliament.cabinet.map((pid) => P.parties.find((p) => p.id === pid)).filter((p): p is Party => !!p && !p.banned);
    return { kind: 'cabinet', parties };
  }
  const groups: InterestGroup[] = [];
  let sum = 0;
  // those who seized power in a coup sit in the circle first (spec 0.5.0 pol-7)
  const coup = P?.coup && P.coup.until > ctx.turn ? P.groups.find((g) => g.id === P.coup!.group && !g.banned) : undefined;
  if (coup) {
    groups.push(coup);
    sum += coup.clout;
  }
  // the people of the fields and the factories have no seat at court
  for (const g of (P?.groups ?? []).filter((x) => !x.banned && x.type !== 'peasantry' && x.type !== 'workers' && x !== coup).sort((a, b) => b.clout - a.clout || (a.id < b.id ? -1 : 1))) {
    if (groups.length >= 3 || sum >= 50) break;
    groups.push(g);
    sum += g.clout;
  }
  return { kind: 'court', groups };
}

/** how hard a veto binds, by regime (docs/03 § 3.7.4) [INVARIANTE] */
export function vetoMode(gov: Government): 'hard' | 'decree' | 'court' {
  if (gov === 'parliamentary_monarchy' || gov === 'republic' || gov === 'confederation') return 'hard';
  if (gov === 'constitutional_monarchy') return 'decree';
  return 'court';
}

/** Pure: what a law change is worth to a party (its base, weighted by base × clout) or a set of groups (by clout). */
export function changeValue(ctx: Ctx, id: StateId, who: Party | InterestGroup[], law: LawId, from: number, to: number): number {
  const P = ctx.s.states[id]?.politics;
  if (!P) return 0;
  let tot = 0;
  let wsum = 0;
  const add = (g: InterestGroup, w: number) => {
    if (w <= 0 || g.banned) return;
    tot += w * (lawScore(g, law, to, from) - lawScore(g, law, from, from));
    wsum += w;
  };
  // spec 0.17.0 par-1: a party votes its stored platform, not its groups' mood of the day
  if (!Array.isArray(who)) return platformValue(ctx, id, who, law, from, to);
  for (const g of who) add(g, g.clout);
  return wsum ? tot / wsum : 0;
}
function idealForeign(ctx: Ctx, id: StateId, who: Party | InterestGroup[]): number {
  const P = ctx.s.states[id].politics!;
  let tot = 0;
  let wsum = 0;
  const add = (g: InterestGroup, w: number) => {
    if (w <= 0 || g.banned) return;
    tot += w * weightOf(g, 'foreign_policy') * idealOf(g, 'foreign_policy');
    wsum += w * weightOf(g, 'foreign_policy');
  };
  // spec 0.17.0 par-1: a party's war stance is its platform's
  if (!Array.isArray(who)) return warIdeal(ctx, id, who);
  for (const g of who) add(g, g.clout);
  return wsum ? tot / wsum : 1;
}

export function pledged(P: PoliticsState, by: string, law: LawId | 'war', dir: 1 | -1, turn: number): boolean {
  return P.pledges.some((x) => x.by === by && x.law === law && x.dir === dir && x.until > turn);
}

export interface Veto {
  by: string;
  name: string;
}
/** Pure: who in power vetoes this law change (docs/03 § 3.7.4), if anyone. */
export function lawVeto(ctx: Ctx, id: StateId, law: LawId, dir: 1 | -1, target?: number): Veto | null {
  const P = ctx.s.states[id]?.politics;
  if (!P) return null;
  const from = lawLevel(ctx, id, law);
  const to = target ?? from + dir;
  if (to < lawMin(law) || to > lawMax(law)) return null;
  const limit = ctx.bal.factions.veto;
  const gov = governors(ctx, id);
  if (gov.kind === 'cabinet') {
    for (const p of gov.parties) if (!pledged(P, p.id, law, dir, ctx.turn) && changeValue(ctx, id, p, law, from, to) <= limit) return { by: p.id, name: p.short };
    return null;
  }
  if (!gov.groups.length || gov.groups.every((g) => pledged(P, g.id, law, dir, ctx.turn))) return null;
  if (changeValue(ctx, id, gov.groups, law, from, to) <= limit) return { by: gov.groups[0].id, name: gov.groups.length > 1 ? 'o círculo do poder' : gov.groups[0].name };
  return null;
}
/** Pure: who in power vetoes an offensive war. The neutrality law is not a veto: it forbids. */
export function warVeto(ctx: Ctx, id: StateId): Veto | null {
  const P = ctx.s.states[id]?.politics;
  if (!P) return null;
  const gov = governors(ctx, id);
  if (gov.kind === 'cabinet') {
    // spec 0.17.0 gov-2: the leading party needs a war stance of 0 or more; a partner vetoes at −0,5 or less
    for (const [i, p] of gov.parties.entries()) if (!pledged(P, p.id, 'war', 1, ctx.turn) && (i === 0 ? idealForeign(ctx, id, p) < 1 : idealForeign(ctx, id, p) <= 0.5)) return { by: p.id, name: p.short };
    return null;
  }
  if (!gov.groups.length || gov.groups.some((g) => pledged(P, g.id, 'war', 1, ctx.turn))) return null;
  return idealForeign(ctx, id, gov.groups) <= 0.5 ? { by: gov.groups[0].id, name: gov.groups[0].name } : null;
}
/** Why an offensive war is impossible now (neutrality law, or a hard veto), if it is. */
export function warBlocked(ctx: Ctx, id: StateId): string | null {
  const st = ctx.s.states[id];
  if (!st?.politics) return null;
  const lock = lawLock(ctx, id, undefined, 'declare_war');
  if (lock) return `${lock.text.replace(/\.$/, '')}: declarar guerra está proibido; mude a política externa antes.`;
  const v = warVeto(ctx, id);
  if (!v) return null;
  const mode = vetoMode(st.government);
  if (mode === 'hard') return `${v.name} veta uma guerra de agressão; troque o governo ou negocie.`;
  return `${v.name} veta uma guerra de agressão; decrete (Poder do Estado) ou negocie.`;
}

// ---------------------------------------------------------------------------------------------- the player's means

/**
 * spec 0.11.0 cap-1: there is no political capital and no yearly count of initiatives. Laws pass by bills; every
 * other gesture costs something concrete (legitimacy, stability, mood, trust) and has its own wait, so it cannot be
 * repeated at once. Returns the months left, 0 when it can be done.
 */
export function waitLeft(ctx: Ctx, id: StateId, key: string, months: number): number {
  const last = ctx.s.states[id]?.flags[`wait:${key}`] as number | undefined;
  return last === undefined ? 0 : Math.max(0, months - (ctx.turn - last));
}
export function markWait(ctx: Ctx, id: StateId, key: string): void {
  const st = ctx.s.states[id];
  if (st) st.flags[`wait:${key}`] = ctx.turn;
}
export function waitText(n: number): string {
  return `de novo em ${n} ${n === 1 ? 'mês' : 'meses'}`;
}

// ---------------------------------------------------------------------------------------------- laws

export interface LawVote {
  yes: number;
  no: number;
  passes: boolean;
  parties: { id: string; name: string; seats: number; vote: 'yes' | 'no'; why: string }[];
}
/** Pure: how the chamber votes a law change (deterministic: cabinet, gainers and pledged parties vote yes). */
export function lawVote(ctx: Ctx, id: StateId, law: LawId, dir: 1 | -1): LawVote | null {
  const st = ctx.s.states[id];
  const p = st?.parliament;
  const P = st?.politics;
  if (!p || !P) return null;
  const from = lawLevel(ctx, id, law);
  const to = from + dir;
  let yes = 0;
  const parties: LawVote['parties'] = [];
  for (const party of P.parties) {
    const seats = p.seats[party.id] ?? 0;
    if (!seats || party.banned) continue;
    const inCab = p.cabinet.includes(party.id);
    const promised = pledged(P, party.id, law, dir, ctx.turn);
    const v = changeValue(ctx, id, party, law, from, to);
    const y = promised || inCab || v > 0.05;
    if (y) yes += seats;
    parties.push({ id: party.id, name: party.short, seats, vote: y ? 'yes' : 'no', why: promised ? 'compromisso' : inCab ? 'governo' : v > 0.05 ? 'a base ganha' : 'a base perde' });
  }
  return { yes, no: 100 - yes, passes: yes > 50, parties };
}

/** Set a law to a level (any path: vote, decree, editor, Director). Reforms go through the reform machinery. */
export function setLaw(ctx: Ctx, id: StateId, law: LawId, level: number, how?: string): void {
  const st = ctx.s.states[id];
  if (!st) return;
  const to = clamp(Math.round(level), lawMin(law), lawMax(law));
  const from = lawLevel(ctx, id, law);
  if (to === from) return;
  if (law === 'tariff') {
    st.tariffLevel = TARIFF_LEVELS[to];
    ctx.chronicle('reform', [id], `${st.name}: tarifa ${lawLevelName('tariff', to)}${how ? ` (${how})` : ''}.`, { law, level: to }, ctx.isPlayer(id) ? 2 : 1);
    lawMoved(ctx, id, law, from, to);
    return;
  }
  const dir = to > from ? 1 : -1;
  for (let l = from; l !== to; l += dir) applyReformChange(ctx, id, law, dir, how);
}

/** After a law moved: every group reacts at once; demands, promises and pledges on it are settled. */
export function lawMoved(ctx: Ctx, id: StateId, law: LawId, from: number, to: number): void {
  if (from !== to) ctx.s.stats.lawChanges = (ctx.s.stats.lawChanges ?? 0) + 1;
  const P = ctx.s.states[id]?.politics;
  if (!P || from === to) return;
  for (const g of P.groups) g.approval = clamp(r1(g.approval + (lawScore(g, law, to, from) - lawScore(g, law, from, from)) * ctx.bal.factions.lawJolt), -100, 100);
  // spec 0.17.0 ran-1: betrayals are remembered, concessions forgive
  grudgeOnLaw(ctx, id, law, from, to, lawName(law));
  const dir = (to > from ? 1 : -1) as 1 | -1;
  if (P.demand && P.demand.law === law && P.demand.dir === dir) {
    const who = partyById(ctx, P.demand.by) ?? groupById(ctx, P.demand.by);
    if (who && 'trust' in who) demandOutcome(ctx, id, who.id, true);
    for (const g of baseGroups(ctx, id, P.demand.by)) g.approval = clamp(g.approval + 8, -100, 100);
    if (ctx.isPlayer(id) && who) ctx.ticker(`${'short' in who ? who.short : who.name} comemora: a exigência foi cumprida.`, { kind: 'state', id }, 1);
    P.demand = undefined;
    P.demandAfter = ctx.turn + 12;
  }
  for (const pr of P.promises.filter((x) => x.law === law && x.dir === dir)) {
    const who = partyById(ctx, pr.to) ?? groupById(ctx, pr.to);
    if (who && 'trust' in who) who.trust = clamp(who.trust + 10, 0, 100);
    // spec 0.17.0 neg-3: a kept word restores the credibility
    if (who) who.credibility = Math.min(3, wordOf(who) + 1);
  }
  P.promises = P.promises.filter((x) => !(x.law === law && x.dir === dir));
  P.pledges = P.pledges.filter((x) => !(x.law === law && x.dir === dir));
}

/** spec 0.17.0 neg-3: the government's credibility with a party or a group (0..3, starts at 3) */
export function wordOf(x: { credibility?: number }): number {
  return x.credibility ?? 3;
}

/** the groups a party or a group id stands for */
export function baseGroups(ctx: Ctx, id: StateId, who: string): InterestGroup[] {
  const P = ctx.s.states[id].politics!;
  const party = P.parties.find((p) => p.id === who);
  if (party) return P.groups.filter((g) => (party.base[g.type] ?? 0) >= 0.4);
  return P.groups.filter((g) => g.id === who);
}

/** Player: force a vetoed law change or an offensive war, at the regime's price (docs/03 § 3.7.4). */
export function decree(ctx: Ctx, id: StateId, law: LawId | 'war', dir: 1 | -1): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!P) return { ok: false, text: 'Sem vida política organizada.' };
  const mode = vetoMode(st.government);
  if (mode === 'hard') return { ok: false, text: 'Num regime parlamentar o Estado não decreta contra o governo: troque o governo pelas urnas ou negocie.' };
  // spec 0.11.0 pau-6: a law is imposed at the end of its bill; only the vetoed war is decreed on its own
  if (law !== 'war' && ctx.isPlayer(id)) return { ok: false, text: 'Uma lei passa por pauta: abra a pauta e, se ela cair, imponha-a por decreto no fim.' };
  const veto = law === 'war' ? warVeto(ctx, id) : lawVeto(ctx, id, law, dir);
  if (!veto) return { ok: false, text: 'Não há veto a contornar: proponha normalmente.' };
  const party = partyById(ctx, veto.by);
  const fb = ctx.bal.factions;
  st.legitimacy = clamp(st.legitimacy + fb.warDecreeLegitimacy, 0, 100);
  if (mode === 'decree') {
    if (party) party.trust = clamp(party.trust - 20, 0, 100);
    for (const g of baseGroups(ctx, id, veto.by)) g.approval = clamp(g.approval - 10, -100, 100);
  } else {
    for (const g of governors(ctx, id).kind === 'court' ? (governors(ctx, id) as { groups: InterestGroup[] }).groups : []) g.approval = clamp(g.approval + fb.warDecreeMood, -100, 100);
  }
  ctx.s.stats.decrees = (ctx.s.stats.decrees ?? 0) + 1;
  if (law === 'war') {
    P.pledges.push({ by: veto.by, law: 'war', dir: 1, until: ctx.turn + 2 });
    ctx.chronicle('regime.change', [id], `${st.name}: o Estado passa por cima de ${veto.name} e autoriza a guerra.`, { decree: 'war' }, 2);
    return { ok: true, text: 'Decreto: a guerra está autorizada neste mês.' };
  }
  const to = lawLevel(ctx, id, law) + dir;
  setLaw(ctx, id, law, to, `por decreto, contra o veto de ${veto.name}`);
  return { ok: true, text: `Decreto: ${lawName(law)} → ${lawLevelName(law, to)}.` };
}

/** Player: set (or clear, with target null) a law on the State's agenda (docs/03 § 3.7.9). Free: it only orients. */
export function setAgenda(ctx: Ctx, id: StateId, law: LawId, target: number | null): { ok: boolean; text: string } {
  const P = ctx.s.states[id]?.politics;
  if (!P) return { ok: false, text: 'Sem vida política organizada.' };
  if (!LAW_IDS.includes(law)) return { ok: false, text: 'Lei desconhecida.' };
  const list = (P.agenda ?? []).filter((x) => x.law !== law);
  if (target === null) {
    P.agenda = list.length ? list : undefined;
    return { ok: true, text: `${lawName(law)} sai da agenda.` };
  }
  const t = clamp(Math.round(target), lawMin(law), lawMax(law));
  if (list.length >= 3) return { ok: false, text: 'A agenda já tem três leis; tire uma antes.' };
  P.agenda = [...list, { law, target: t }];
  return { ok: true, text: `Agenda: ${lawName(law).toLowerCase()} → ${lawLevelName(law, t)}.` };
}

// ---------------------------------------------------------------------------------------------- deals

export interface DealItem {
  id: string;
  label: string;
  /** asks: what it costs them; offers: what it is worth to them */
  points: number;
  invalid?: string;
}
export interface DealMenu {
  who: { id: string; kind: 'party' | 'group'; name: string; leader?: string; trust: number; credibility?: number };
  asks: DealItem[];
  offers: DealItem[];
  /** asks are paid at cost × factor (low trust makes everything dearer) */
  factor: number;
  /** the factor before the leader's mood, and the mood's share of it (spec 0.5.0 pol-11), when it counts */
  baseFactor?: number;
  mood?: { key: string; pct: number };
}

/** The validated mood of the leader (the LLM's answer, checked against the enum) moves the price of a deal once per
 *  audience: the multiplier on the factor, or 1 without the AI or with an unknown mood (spec 0.5.0 pol-11). */
export function moodMultiplier(ctx: Ctx, mood?: string): number {
  if (!mood || ctx.s.worldFlags.llm_available === undefined) return 1;
  const table = ctx.bal.internal.moodPrice as Record<string, number>;
  const v = Object.prototype.hasOwnProperty.call(table, mood) ? table[mood] : 0;
  return 1 + clamp(v, -0.15, 0.15);
}

function lawChanges(ctx: Ctx, id: StateId): { law: LawId; dir: 1 | -1; to: number }[] {
  const out: { law: LawId; dir: 1 | -1; to: number }[] = [];
  for (const law of LAW_IDS)
    for (const dir of [1, -1] as const) {
      const to = lawLevel(ctx, id, law) + dir;
      // an option whose requirement is not met (a year, another law) cannot be asked or promised
      if (to >= lawMin(law) && to <= lawMax(law) && !missingRequirement(ctx, id, law, to)) out.push({ law, dir, to });
    }
  return out;
}

/** Pure: what can be asked of and offered to a party or a group leader (docs/03 § 3.7.6). */
export function dealMenu(ctx: Ctx, id: StateId, with_: { party?: string; group?: string }, mood?: string): DealMenu | null {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!P) return null;
  const party = with_.party ? P.parties.find((p) => p.id === with_.party) : undefined;
  const group = with_.group ? P.groups.find((g) => g.id === with_.group) : undefined;
  if (!party && !group) return null;
  const subject: Party | InterestGroup[] = party ?? [group!];
  const trust = party ? party.trust : clamp(50 + group!.approval / 2, 0, 100);
  const inGov = party ? !!st.parliament?.cabinet.includes(party.id) : governors(ctx, id).kind === 'court' && (governors(ctx, id) as { groups: InterestGroup[] }).groups.some((g) => g.id === group!.id);
  const asks: DealItem[] = [];
  for (const c of lawChanges(ctx, id)) {
    const v = changeValue(ctx, id, subject, c.law, c.to - c.dir, c.to);
    const cost = Math.round(Math.max(0.4, -v) * 22);
    const label = `${lawName(c.law)} → ${lawLevelName(c.law, c.to)}`;
    if (inGov) {
      const veto = c.law && (party ? changeValue(ctx, id, party, c.law, c.to - c.dir, c.to) <= ctx.bal.factions.veto : lawVeto(ctx, id, c.law, c.dir));
      if (veto) asks.push({ id: `unveto:${c.law}:${c.dir}`, label: `Retirar o veto: ${label}`, points: cost });
    } else if (party && v <= 0.05 && st.parliament?.seats[party.id]) asks.push({ id: `vote:${c.law}:${c.dir}`, label: `Votar a favor: ${label}`, points: cost });
  }
  const fv = idealForeign(ctx, id, subject);
  if (inGov && fv <= 0.5) asks.push({ id: 'unveto:war', label: 'Retirar o veto a uma guerra de agressão', points: 20 });
  if (party && st.parliament && !inGov && !party.banned) asks.push({ id: 'join', label: 'Entrar no gabinete como parceiro', points: Math.round(18 - party.trust / 10) });
  asks.push({ id: 'calm', label: party ? 'Acalmar a base (movimentos −10)' : 'Acalmar os ânimos (movimentos −10)', points: 10 });
  const offers: DealItem[] = [];
  if (party && st.parliament) {
    offers.push(inGov ? { id: 'post', label: 'Uma pasta no gabinete', points: 0, invalid: 'já está no gabinete' } : { id: 'post', label: 'Uma pasta no gabinete', points: 16 });
    offers.push(st.parliament.backed ? { id: 'official', label: 'Candidatos oficiais na próxima eleição', points: 0, invalid: 'já há candidatos oficiais' } : { id: 'official', label: 'Candidatos oficiais na próxima eleição', points: 14 });
  }
  offers.push({ id: 'budget', label: 'Orçamento voltado à base, por 2 anos', points: 12 });
  const subsidy = Math.max(5, Math.round(Math.max(0, st.income) * 3));
  offers.push(st.treasury >= subsidy ? { id: 'subsidy', label: `Subsídio de ${subsidy}`, points: 10 } : { id: 'subsidy', label: `Subsídio de ${subsidy}`, points: 0, invalid: 'o tesouro não cobre' });
  // spec 0.17.0 neg-3: a promise is worth less for every word the government broke with them
  const cred = wordOf(party ?? group!);
  const credK = Math.pow(ctx.bal.deals.promiseLoss, 3 - cred);
  for (const c of lawChanges(ctx, id)) {
    const v = changeValue(ctx, id, subject, c.law, c.to - c.dir, c.to);
    if (v > 0.3) offers.push({ id: `promise:${c.law}:${c.dir}`, label: `Prometer em 2 anos: ${lawName(c.law)} → ${lawLevelName(c.law, c.to)}`, points: Math.round(v * 18 * credK) });
  }
  // spec 0.17.0 neg-1: concessions now, a trade of votes
  const dl = ctx.bal.deals;
  if (group?.repressedUntil && group.repressedUntil > ctx.turn) offers.push({ id: 'amnesty', label: 'Anistia: fim da repressão', points: dl.amnesty });
  for (const m of dl.regionalMonths) {
    const cost = Math.max(3, Math.round(Math.max(0, st.income) * m));
    offers.push(st.treasury >= cost ? { id: `regional:${m}`, label: `Verba regional de ${cost} (${m} ${m === 1 ? 'mês' : 'meses'} de receita)`, points: Math.round(dl.regionalPerMonth * m) } : { id: `regional:${m}`, label: `Verba regional de ${cost}`, points: 0, invalid: 'o tesouro não cobre' });
  }
  if (party && st.parliament?.seats[party.id]) offers.push({ id: 'swap', label: 'A bancada do governo vota a próxima pauta deles', points: dl.swap });
  if (party && st.parliament?.cabinet.includes(party.id) && st.parliament.cabinet[0] !== party.id) offers.push({ id: 'head', label: `${party.short} à frente do gabinete`, points: dl.head });
  for (const o of P.parties) {
    if (o.id === party?.id || o.banned) continue;
    const rival = party && Math.abs(AXIS_INDEX[o.ideology] - AXIS_INDEX[party.ideology]) >= 2;
    offers.push({ id: `sacrifice:${o.id}`, label: `Sacrificar ${o.short}: tirá-los da sua graça${st.parliament?.cabinet.includes(o.id) ? ' e do gabinete' : ''}`, points: rival ? 15 : 10 });
  }
  for (const o of P.groups) {
    if (o.id === group?.id || o.banned || (party && (party.base[o.type] ?? 0) >= 0.4)) continue;
    offers.push({ id: `sacrifice:${o.id}`, label: `Sacrificar ${o.name}`, points: 8 });
  }
  const leader = party?.leader ?? group?.leader;
  return {
    who: { id: (party ?? group)!.id, kind: party ? 'party' : 'group', name: party ? party.name : group!.name, leader: leader ? ctx.s.characters[leader]?.name : undefined, trust: Math.round(trust), credibility: cred },
    asks,
    offers,
    ...dealFactor(ctx, trust, mood),
  };
}
function dealFactor(ctx: Ctx, trust: number, mood?: string): Pick<DealMenu, 'factor' | 'baseFactor' | 'mood'> {
  const base = r1(1.35 - trust / 100);
  const k = moodMultiplier(ctx, mood);
  if (k === 1) return { factor: base };
  return { factor: Math.round(base * k * 100) / 100, baseFactor: base, mood: { key: mood!, pct: Math.round((k - 1) * 100) } };
}
const AXIS_INDEX: Record<Ideology, number> = { reactionary: 0, clerical: 1, conservative: 2, nationalist: 3, liberal: 4, radical: 5, socialist: 6 };

/** Pure: does the deal close? */
export function dealCheck(ctx: Ctx, id: StateId, a: { party?: string; group?: string; ask: string; asks?: string[]; offers: string[]; mood?: string }): { ok: boolean; offered: number; needed: number; invalid?: string; neededBase?: number; parts?: Record<string, number>; suggest?: string } {
  const m = dealMenu(ctx, id, a, a.mood);
  if (!m) return { ok: false, offered: 0, needed: 0, invalid: 'Interlocutor inexistente.' };
  const askIds = [...new Set([a.ask, ...(a.asks ?? [])].filter(Boolean))];
  const asks = askIds.map((x) => m.asks.find((y) => y.id === x));
  if (!asks.length || asks.some((x) => !x)) return { ok: false, offered: 0, needed: 0, invalid: 'Esse pedido não está na mesa.' };
  // spec 0.17.0 neg-2: at most 3 offers
  const offerIds = [...new Set(a.offers)];
  if (offerIds.length > ctx.bal.deals.maxOffers) return { ok: false, offered: 0, needed: 0, invalid: `No máximo ${ctx.bal.deals.maxOffers} ofertas num acordo.` };
  let offered = 0;
  for (const oid of offerIds) {
    const o = m.offers.find((x) => x.id === oid);
    if (!o) return { ok: false, offered, needed: 0, invalid: 'Essa oferta não está na mesa.' };
    if (o.invalid) return { ok: false, offered, needed: 0, invalid: `${o.label}: ${o.invalid}.` };
    offered += o.points;
  }
  const askPoints = asks.reduce((t, x) => t + x!.points, 0);
  // spec 0.17.0 neg-2: the leader (a dogmatic one weighs the platform more) and the context (in the cabinet)
  const P = ctx.s.states[id].politics!;
  const party = a.party ? P.parties.find((p) => p.id === a.party) : undefined;
  const leaderK = party ? 1 + ((party.temper ?? 50) - 50) / 250 : 1;
  const inGov = !!party && !!ctx.s.states[id].parliament?.cabinet.includes(party.id);
  const ctxK = inGov ? 1 - ctx.bal.deals.cabinetDiscount : 1;
  const needed = Math.round(askPoints * m.factor * leaderK * ctxK);
  const neededBase = m.baseFactor !== undefined ? Math.round(askPoints * m.baseFactor * leaderK * ctxK) : undefined;
  const parts: Record<string, number> = { ofertas: offered, pedidos: -Math.round(askPoints) };
  const trustPart = Math.round(askPoints * (1 - m.factor));
  if (trustPart) parts['confiança'] = trustPart;
  const leaderPart = Math.round(askPoints * m.factor * (1 - leaderK));
  if (leaderPart) parts['líder'] = leaderPart;
  const ctxPart = Math.round(askPoints * m.factor * leaderK * (1 - ctxK));
  if (ctxPart) parts['no gabinete'] = ctxPart;
  // the suggestion: the cheapest offer not on the table that closes the gap
  let suggest: string | undefined;
  if (offered < needed && offerIds.length < ctx.bal.deals.maxOffers) {
    const gap = needed - offered;
    const s = m.offers.filter((o) => !o.invalid && !offerIds.includes(o.id) && o.points >= gap).sort((x, y) => x.points - y.points || (x.id < y.id ? -1 : 1))[0];
    if (s) suggest = s.id;
  }
  return { ok: offered >= needed, offered, needed, parts, ...(suggest ? { suggest } : {}), ...(neededBase !== undefined ? { neededBase } : {}) };
}

/** Player: close a deal with a leader (5 capital and one initiative, only when it closes: spec 0.5.0 pol-10). */
export function applyDeal(ctx: Ctx, id: StateId, a: { party?: string; group?: string; ask: string; asks?: string[]; offers: string[]; summary?: string; mood?: string }): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!P) return { ok: false, text: 'Sem vida política organizada.' };
  const chk = dealCheck(ctx, id, a);
  if (chk.invalid) return { ok: false, text: chk.invalid };
  const party = a.party ? P.parties.find((p) => p.id === a.party) : undefined;
  const group = a.group ? P.groups.find((g) => g.id === a.group) : undefined;
  const who = (party ?? group)!;
  const name = party ? party.short : group!.name;
  // a certain refusal costs nothing and does not start the wait
  if (!chk.ok) return { ok: false, text: `${name} recusa: ofereceu ${chk.offered}, pediam ${chk.needed}. Faltam ${chk.needed - chk.offered}.` };
  // spec 0.11.0 cap-1: one deal with the same leader every few months
  const wait = waitLeft(ctx, id, `deal:${who.id}`, ctx.bal.factions.waits.deal);
  if (wait > 0 && ctx.isPlayer(id)) return { ok: false, text: `Já houve acordo com ${name} há pouco; ${waitText(wait)}.` };
  markWait(ctx, id, `deal:${who.id}`);
  const until = ctx.turn + 24;
  for (const askId of [...new Set([a.ask, ...(a.asks ?? [])].filter(Boolean))]) {
    const [kind, law, dirS] = askId.split(':');
    const dir = Number(dirS) === -1 ? -1 : 1;
    if (kind === 'vote' || kind === 'unveto') P.pledges.push({ by: who.id, law: (law ?? 'war') as LawId | 'war', dir: dir as 1 | -1, until } satisfies PoliticalPledge);
    if (kind === 'join' && party && st.parliament && !st.parliament.cabinet.includes(party.id)) st.parliament.cabinet.push(party.id);
    if (kind === 'calm') {
      for (const g of baseGroups(ctx, id, who.id)) addMod(ctx, id, g.id, 10, 24, 'acordo');
      for (const mid of st.movements) {
        const mv = ctx.s.movements[mid];
        if (mv && !mv.dead && baseGroups(ctx, id, who.id).some((g) => PRESSES[g.type] === mv.kind)) mv.strength = clamp(mv.strength - 10, 0, 100);
      }
    }
  }
  for (const oid of [...new Set(a.offers)].slice(0, ctx.bal.deals.maxOffers)) {
    const [ok, olaw, odir] = oid.split(':');
    // spec 0.17.0 neg-1: the concessions and the trade
    if (ok === 'amnesty' && group) {
      group.repressedUntil = undefined;
      group.grudge = clamp((group.grudge ?? 0) - ctx.bal.deals.amnestyGrudge, 0, 100);
    }
    if (ok === 'regional') {
      st.treasury -= Math.max(3, Math.round(Math.max(0, st.income) * Number(olaw)));
      for (const g of baseGroups(ctx, id, who.id)) addMod(ctx, id, g.id, 4 + Number(olaw), 24, 'verba regional');
    }
    if (ok === 'swap' && party) (P.swaps ??= {})[party.id] = until;
    if (ok === 'head' && party && st.parliament) st.parliament.cabinet = [party.id, ...st.parliament.cabinet.filter((x) => x !== party.id)];
    if (ok === 'post' && party && st.parliament && !st.parliament.cabinet.includes(party.id)) st.parliament.cabinet.push(party.id);
    if (ok === 'official' && party && st.parliament) st.parliament.backed = party.id;
    if (ok === 'budget') {
      const t = baseGroups(ctx, id, who.id)[0]?.type;
      const bp = st.budgetPriorities;
      if (t === 'military') bp.army = 2;
      else if (t === 'intelligentsia' || t === 'workers') bp.education = 2;
      else if (t === 'industry') bp.industry = 2;
      else if (t === 'capital' || t === 'landed') bp.infrastructure = 2;
      for (const g of baseGroups(ctx, id, who.id)) addMod(ctx, id, g.id, 6, 24, 'orçamento prometido');
    }
    if (ok === 'subsidy') {
      st.treasury -= Math.max(5, Math.round(Math.max(0, st.income) * 3));
      for (const g of baseGroups(ctx, id, who.id)) addMod(ctx, id, g.id, 8, 24, 'subsídio');
    }
    if (ok === 'promise') P.promises.push({ to: who.id, law: olaw as LawId, dir: (Number(odir) === -1 ? -1 : 1) as 1 | -1, until });
    if (ok === 'sacrifice') {
      const tgt = olaw;
      const op = P.parties.find((p) => p.id === tgt);
      const og = P.groups.find((g) => g.id === tgt);
      if (op) {
        op.trust = clamp(op.trust - 25, 0, 100);
        if (st.parliament) st.parliament.cabinet = st.parliament.cabinet.filter((x) => x !== op.id);
      }
      if (og) addMod(ctx, id, og.id, -20, 24, 'sacrificado');
    }
  }
  if (st.parliament?.cabinet.length) st.rulingIdeology = partyFamily(ctx, st.parliament.cabinet[0]) ?? st.rulingIdeology;
  if (party) party.trust = clamp(party.trust + 6, 0, 100);
  else group!.approval = clamp(group!.approval + 4, -100, 100);
  const leader = party?.leader ?? group?.leader;
  const text = `Acordo com ${leader ? ctx.s.characters[leader]?.name ?? name : name} (${name})${a.summary ? `: ${a.summary.slice(0, 160)}` : ''}.`;
  ctx.chronicle('news', [id], `${st.name}: ${text}`, { deal: a.ask, offers: a.offers }, 1);
  return { ok: true, text };
}

function addMod(ctx: Ctx, id: StateId, group: string, value: number, months: number, why: string): void {
  const P = ctx.s.states[id].politics!;
  (P.mods ??= []).push({ group, value, until: ctx.turn + months, why });
}

/** Pure: what the LLM needs to play a party or group leader in an internal audience (docs/03 § 3.7.6). */
function ladderName(t: InterestGroup['type'], step: number): string {
  return ladderSteps(t)[step - 1]?.name ?? `degrau ${step}`;
}

export function politicsAudienceContext(ctx: Ctx, id: StateId, w: { party?: string; group?: string }) {
  const st = ctx.s.states[id];
  const P = st?.politics;
  const m = dealMenu(ctx, id, w);
  if (!st || !P || !m) return null;
  const party = w.party ? P.parties.find((p) => p.id === w.party) : undefined;
  const group = w.group ? P.groups.find((g) => g.id === w.group) : undefined;
  const leaderId = party?.leader ?? group?.leader;
  const ch = leaderId ? ctx.s.characters[leaderId] : undefined;
  const subject: Party | InterestGroup[] = party ?? [group!];
  // what they want most: the law changes worth most to them
  const wants = lawChanges(ctx, id)
    .map((c) => ({ c, v: changeValue(ctx, id, subject, c.law, c.to - c.dir, c.to) }))
    .filter((x) => Math.abs(x.v) >= 0.3)
    .sort((a, b) => b.v - a.v);
  const fmt = (x: { c: { law: LawId; to: number }; v: number }) => `${lawName(x.c.law).toLowerCase()} → ${lawLevelName(x.c.law, x.c.to)}`;
  const gov = governors(ctx, id);
  // the name the player sees (views-politics: the hegemonic subgroup's, or the type's when divided) and the leader's
  // loyalty and temper (a group's from its hegemonic subgroup, else its first)
  const heg = group ? hegemonOf(group) : undefined;
  const title = group ? (heg ? heg.name : (group.factions?.length ?? 0) > 1 ? GROUP_TYPE_PT[group.type] : group.name) : undefined;
  const lead = party ? (party.loyalty !== undefined && party.temper !== undefined ? { loyalty: party.loyalty, temper: party.temper } : undefined) : (heg ?? group?.factions?.[0]);
  return {
    date: ctx.dateText(),
    year: ctx.date.year,
    stateName: st.name,
    government: st.government,
    mode: vetoMode(st.government),
    who: m.who,
    kind: party ? 'party' : 'group',
    family: party?.ideology,
    seats: party ? st.parliament?.seats[party.id] ?? 0 : undefined,
    clout: group ? Math.round(group.clout) : undefined,
    approval: group ? Math.round(group.approval) : undefined,
    base: party ? P.groups.filter((g) => (party.base[g.type] ?? 0) >= 0.4).map((g) => `${g.name} (aprovação ${Math.round(g.approval)})`) : [],
    inPower: gov.kind === 'cabinet' ? gov.parties.some((p) => p.id === party?.id) : gov.groups.some((g) => g.id === group?.id),
    governs: gov.kind === 'cabinet' ? gov.parties.map((p) => p.short) : gov.groups.map((g) => g.name),
    wants: wants.slice(0, 4).map(fmt),
    hates: wants.slice(-3).filter((x) => x.v < 0).reverse().map(fmt),
    promisesOwed: P.promises.filter((x) => x.to === m.who.id).map((x) => `${lawName(x.law).toLowerCase()} até ${x.until - ctx.turn} meses`),
    // spec 0.17.0 ia-2: the grudge and its dated lines, the open threat; a party's cohesion and its base's grudge
    grudge: group ? Math.round(group.grudge ?? 0) : undefined,
    grievances: (group ? group.grievances ?? [] : P.groups.filter((g) => party && (party.base[g.type] ?? 0) >= 0.4).flatMap((g) => (g.grievances ?? []).map((x) => ({ ...x, text: `${g.name}: ${x.text}` }))))
      .slice(-5)
      .map((x) => `${x.text} (+${Math.round(x.value)})`),
    threat: group?.ladder ? `${group.ladder.phase === 'threat' ? 'ameaça' : 'em ação'}: ${ladderName(group.type, group.ladder.step)}` : undefined,
    cohesion: party ? Math.round(party.cohesion ?? 0) : undefined,
    title: title && title !== group?.name ? title : undefined,
    leaderTemper: lead ? { loyalty: Math.round(lead.loyalty), temper: Math.round(lead.temper) } : undefined,
    character: ch ? { id: ch.id, name: ch.name, traits: ch.traits, persona: ch.persona, memory: ch.memory.slice(-6).map((x) => x.summary) } : undefined,
    menu: { asks: m.asks.map((a) => ({ id: a.id, label: a.label, points: a.points })), offers: m.offers.filter((o) => !o.invalid).map((o) => ({ id: o.id, label: o.label, points: o.points })), factor: m.factor },
    model: ctx.s.settings.models.audience,
  };
}

// ---------------------------------------------------------------------------------------------- bans and repression

/** Player (or editor): ban or legalize a party or a group (docs/03 § 3.7.7). */
export function setBanned(ctx: Ctx, id: StateId, t: { party?: string; group?: string }, ban: boolean, free = false): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!P) return { ok: false, text: 'Sem vida política organizada.' };
  const party = t.party ? P.parties.find((p) => p.id === t.party) : undefined;
  const group = t.group ? P.groups.find((g) => g.id === t.group) : undefined;
  const target = party ?? group;
  if (!target) return { ok: false, text: 'Não encontrado.' };
  if (!!target.banned === ban) return { ok: false, text: ban ? 'Já está banido.' : 'Já está na legalidade.' };
  if (!free) {
    // spec 0.11.0 cap-1: no political capital; the same target waits a year between a ban and a pardon
    const wait = waitLeft(ctx, id, `ban:${target.id}`, ctx.bal.factions.waits.ban);
    if (wait > 0) return { ok: false, text: `A decisão sobre ${party ? party.short : group!.name} é recente; ${waitText(wait)}.` };
    markWait(ctx, id, `ban:${target.id}`);
    if (!ban) st.legitimacy = clamp(st.legitimacy + ctx.bal.factions.unbanLegitimacy, 0, 100);
  }
  target.banned = ban || undefined;
  const name = party ? party.name : group!.name;
  if (!ban) {
    ctx.chronicle('reform', [id], `${st.name}: ${name} volta à legalidade.`, {}, 1);
    return { ok: true, text: `${name} volta à legalidade.` };
  }
  if (!free) {
    const press = st.reforms.press_freedom ?? 0;
    st.legitimacy = clamp(st.legitimacy - (group ? 10 : press >= 2 ? 14 : press === 1 ? 8 : 4), 0, 100);
    st.stability = clamp(st.stability - 5, -100, 100);
  }
  if (party) {
    for (const g of baseGroups(ctx, id, party.id)) g.approval = clamp(g.approval - 15, -100, 100);
    const kind = FAMILY_MOVEMENT[party.ideology];
    for (const mid of st.movements) {
      const m = ctx.s.movements[mid];
      if (m && !m.dead && m.kind === kind) {
        m.strength = clamp(m.strength + 15, 0, 100);
        m.radicalism = clamp(m.radicalism + 15, 0, 100);
      }
    }
    if (st.parliament) {
      // its seats are shared out among the others in proportion
      const freed = st.parliament.seats[party.id] ?? 0;
      delete st.parliament.seats[party.id];
      st.parliament.cabinet = st.parliament.cabinet.filter((x) => x !== party.id);
      if (st.parliament.backed === party.id) st.parliament.backed = undefined;
      redistribute(st.parliament.seats, freed);
    }
    ctx.s.stats.partiesBanned = (ctx.s.stats.partiesBanned ?? 0) + 1;
  } else {
    group!.approval = -60;
    addGrudge(ctx, group!, ctx.bal.grudge.banned, 'proibição');
    if (group!.type === 'clergy') st.tolerance = clamp(st.tolerance - 10, 0, 100);
  }
  ctx.chronicle('regime.change', [id], `${st.name} põe ${name} fora da lei.`, { banned: target.id }, 2);
  if (ctx.isPlayer(id)) ctx.s.director.pendingTriggers.push({ kind: 'politics_shift', turn: ctx.turn, detail: `ban:${target.id}` });
  return { ok: true, text: `${name} está fora da lei.` };
}
export const FAMILY_MOVEMENT: Record<Ideology, MovementKind> = { reactionary: 'reactionary', clerical: 'clerical', conservative: 'reactionary', nationalist: 'nationalist', liberal: 'liberal', radical: 'liberal', socialist: 'socialist' };

function redistribute(seats: Partial<Record<string, number>>, freed: number): void {
  const keys = Object.keys(seats).filter((k) => (seats[k] ?? 0) > 0).sort();
  const tot = keys.reduce((t, k) => t + (seats[k] ?? 0), 0);
  if (!keys.length || !tot) return;
  let left = freed;
  for (const k of keys) {
    const add = Math.floor((freed * (seats[k] ?? 0)) / tot);
    seats[k] = (seats[k] ?? 0) + add;
    left -= add;
  }
  const big = keys.slice().sort((a, b) => (seats[b] ?? 0) - (seats[a] ?? 0) || (a < b ? -1 : 1));
  for (let i = 0; left > 0; i++, left--) seats[big[i % big.length]] = (seats[big[i % big.length]] ?? 0) + 1;
}

/** Player: repress a group for a while (docs/03 § 3.7.7). */
export function repressGroup(ctx: Ctx, id: StateId, gid: string): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  const g = st?.politics?.groups.find((x) => x.id === gid);
  if (!g) return { ok: false, text: 'Grupo inexistente.' };
  // no second repression on top of the first (spec 0.5.0 pol-12)
  if (g.repressedUntil && g.repressedUntil > ctx.turn) return { ok: false, text: `${g.name} já estão reprimidos (faltam ${g.repressedUntil - ctx.turn} meses).` };
  g.repressedUntil = ctx.turn + 36;
  addMod(ctx, id, g.id, -25, 36, 'repressão');
  g.approval = clamp(g.approval - 25, -100, 100);
  st.stability = clamp(st.stability - 4, -100, 100);
  st.legitimacy = clamp(st.legitimacy - 3, 0, 100);
  for (const mid of st.movements) {
    const m = ctx.s.movements[mid];
    if (m && !m.dead && PRESSES[g.type] === m.kind) m.strength = clamp(m.strength - 15, 0, 100);
  }
  ctx.chronicle('revolt', [id], `${st.name} reprime ${g.name.toLowerCase()}.`, { group: g.id }, 1);
  // spec 0.17.0 ran-1: repression is remembered
  addGrudge(ctx, g, ctx.bal.grudge.repressed, 'repressão');
  return { ok: true, text: `${g.name}: repressão por três anos.` };
}

/** Player: lift a group's repression early (spec 0.5.0 pol-12): a little capital, and their humor rises. */
export function unrepressGroup(ctx: Ctx, id: StateId, gid: string): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  const P = st?.politics;
  const g = P?.groups.find((x) => x.id === gid);
  if (!P || !g) return { ok: false, text: 'Grupo inexistente.' };
  if (!g.repressedUntil || g.repressedUntil <= ctx.turn) return { ok: false, text: `${g.name} não estão reprimidos.` };
  const b = ctx.bal.internal;
  g.repressedUntil = undefined;
  P.mods = (P.mods ?? []).filter((m) => !(m.group === g.id && m.why === 'repressão'));
  g.approval = clamp(r1(g.approval + b.unrepressHumor), -100, 100);
  ctx.chronicle('reform', [id], `${st.name} suspende a repressão contra ${g.name.toLowerCase()}.`, { group: g.id }, 1);
  return { ok: true, text: `${g.name}: repressão suspensa.` };
}

// ---------------------------------------------------------------------------------------------- setup

function groupName(ctx: Ctx, id: StateId, t: GroupType): string {
  const over = ctx.content.politics.groups[id]?.[t];
  if (over) return over;
  if (t === 'clergy') return CLERGY_PT[ctx.s.states[id].stateReligion] ?? 'Clero';
  return GENERIC_PT[t];
}

/** a new party, with a unique id in the state */
export function newParty(ctx: Ctx, id: StateId, spec: { slug?: string; name?: string; short?: string; ideology: Ideology; color?: string; base?: Partial<Record<GroupType, number>>; trust?: number }): Party {
  const P = ctx.s.states[id].politics!;
  const fam = FAMILY[spec.ideology];
  const relig = ctx.s.states[id].stateReligion;
  const genericName = spec.ideology === 'clerical' && relig !== 'catholic' ? 'Partido Confessional' : fam.name;
  let slug = (spec.slug ?? spec.ideology).toLowerCase().replace(/[^a-z0-9_]/g, '_');
  if (P.parties.some((p) => p.id === `${id}.${slug}`)) slug = `${slug}_${(P.serial = (P.serial ?? 0) + 1)}`;
  const p: Party = {
    id: `${id}.${slug}`,
    name: spec.name ?? genericName,
    short: spec.short ?? (spec.name ? spec.name.replace(/^Partido /, '') : spec.ideology === 'clerical' && relig !== 'catholic' ? 'Confessionais' : fam.short),
    ideology: spec.ideology,
    color: spec.color ?? fam.color,
    base: { ...(spec.base ?? fam.base) },
    trust: spec.trust ?? 50,
    founded: ctx.turn,
  };
  P.parties.push(p);
  // spec 0.17.0 par-1: the platform, the wings, the cohesion and the leader's traits, kept from now on
  ensureParty(ctx, id, p);
  return p;
}

/** Create the politics of a state: groups at their economic weight, parties from the chamber (or the content). */
export function initPolitics(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  if (!hasPolitics(ctx, id) || st.politics) return;
  st.reforms.foreign_policy ??= ctx.content.politics.laws[id]?.foreign_policy ?? (st.tier === 'great_power' ? 2 : 1);
  st.reforms.conscription ??= ctx.content.politics.laws[id]?.conscription ?? 1;
  const P: PoliticsState = { groups: [], parties: [], pledges: [], promises: [], religion: st.stateReligion };
  st.politics = P;
  for (const t of GROUP_TYPES) P.groups.push({ id: `${id}.${t}`, type: t, name: groupName(ctx, id, t), clout: 0, approval: 0, since: ctx.turn });
  updateClout(ctx, id, 1);
  if (st.parliament) adoptChamber(ctx, id);
  for (const g of P.groups) g.approval = r1(approvalTarget(ctx, id, g).value);
}

/** Parties for an existing chamber whose seats are keyed by ideology (a new chamber, or a save before v5). */
export function adoptChamber(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const P = st.politics;
  const p = st.parliament;
  if (!P || !p) return;
  const content = ctx.content.politics.parties[id] ?? [];
  const map: Record<string, string> = {};
  const keys = Object.keys(p.seats).filter((k) => !k.includes('.'));
  for (const k of keys) {
    const def = content.find((c) => c.id === k);
    const party = P.parties.find((x) => x.id === `${id}.${k}`) ?? newParty(ctx, id, def ? { slug: def.id, name: def.name, short: def.short, ideology: def.ideology as Ideology, color: def.color, base: def.base as Partial<Record<GroupType, number>> } : { ideology: k as Ideology });
    map[k] = party.id;
  }
  const rekey = (o?: Partial<Record<string, number>>) => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [map[k] ?? k, v])) : o);
  p.seats = rekey(p.seats)!;
  p.previous = rekey(p.previous);
  p.cabinet = p.cabinet.map((k) => map[k] ?? k);
  if (p.backed) p.backed = map[p.backed] ?? p.backed;
}

export function initAllPolitics(ctx: Ctx): void {
  for (const id of ctx.liveStates()) initPolitics(ctx, id);
}

/** Leaders exist for the player's groups and parties (others get one when the player meets them). */
export function ensureLeaders(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!P) return;
  const alive = (c?: string) => !!c && !!ctx.s.characters[c] && !ctx.s.characters[c].died;
  for (const party of P.parties) {
    if (party.banned || alive(party.leader)) continue;
    party.leader = generateCharacter(ctx, { state: id, role: 'minister', culture: st.primaryCulture, religion: st.stateReligion, ideology: party.ideology, minAge: 38, maxAge: 66 }).id;
  }
  for (const g of P.groups) {
    if (alive(g.leader)) continue;
    const ideology: Ideology = g.type === 'clergy' ? 'clerical' : g.type === 'landed' ? 'conservative' : g.type === 'military' ? 'nationalist' : g.type === 'workers' ? 'socialist' : g.type === 'peasantry' ? 'radical' : 'liberal';
    g.leader = generateCharacter(ctx, { state: id, role: g.type === 'clergy' ? 'cleric' : g.type === 'military' ? 'general' : g.type === 'industry' ? 'industrialist' : 'none', culture: st.primaryCulture, religion: st.stateReligion, ideology, minAge: 35, maxAge: 70 }).id;
  }
}

// ---------------------------------------------------------------------------------------------- elections

/** share of a group type that votes at a suffrage level (docs/03 § 3.7.3) */
export function electorateShare(suffrage: number, t: GroupType, lit: number): number {
  const lvl = clamp(Math.round(suffrage), 0, 3);
  const el = ELECTORATE[lvl][t];
  return lvl === 2 && (t === 'peasantry' || t === 'workers') ? Math.max(el, lit) : el;
}

/** Pure: how a group's votes would split among the legal parties (shares summing to 1): its weight in each party's
 *  base, warmed or cooled for the cabinet parties by the group's approval (docs/03 § 3.7.3). */
export function groupSympathy(ctx: Ctx, id: StateId, g: InterestGroup): Record<string, number> {
  const st = ctx.s.states[id];
  const cab = st.parliament?.cabinet ?? [];
  const w: Record<string, number> = {};
  let tot = 0;
  for (const p of legalParties(ctx, id)) {
    // spec 0.16.0 jor-4: a year of the party's newspaper pulls the group toward it
    let a = (p.base[g.type] ?? 0) + 0.01 + pressLean(ctx, id, p.id, g.type);
    if (cab.includes(p.id)) a *= 1 + g.approval / 160;
    w[p.id] = Math.max(0.005, a);
    tot += w[p.id];
  }
  for (const k of Object.keys(w)) w[k] /= tot || 1;
  return w;
}

/** Pure: expected vote shares by party now, from the groups and the suffrage (docs/03 § 3.7.3), with reasons. */
export function partyVotes(ctx: Ctx, id: StateId): { shares: Record<string, number>; why: Record<string, string[]> } {
  const st = ctx.s.states[id];
  const P = st.politics!;
  const parties = P.parties.filter((p) => !p.banned);
  const suffrage = clamp(st.reforms.suffrage ?? 0, 0, 3);
  const lit = ctx.avgLiteracy(id);
  const votes: Record<string, number> = Object.fromEntries(parties.map((p) => [p.id, 0]));
  const why: Record<string, string[]> = Object.fromEntries(parties.map((p) => [p.id, []]));
  const cab = st.parliament?.cabinet ?? [];
  for (const g of P.groups) {
    if (g.banned) continue;
    const el = electorateShare(suffrage, g.type, lit);
    const voters = g.clout * el * (g.repressedUntil && g.repressedUntil > ctx.turn ? 0.3 : 1);
    if (voters <= 0) continue;
    const w = groupSympathy(ctx, id, g);
    for (const p of parties) {
      const v = voters * w[p.id];
      votes[p.id] += v;
      if (v >= 3) why[p.id].push(`${g.name.toLowerCase()} (${Math.round(v)})`);
    }
  }
  // the government's record, official candidates, movements (docs/03 § 3.6)
  const crisis = ctx.s.worldFlags.crisis_active !== undefined;
  const lost = st.flags.lost_war !== undefined;
  // spec 0.16.0 est-1: in a republic the president's esteem counts for the government's parties
  const esteem = st.government === 'republic' && st.court ? ctx.bal.court.electionK * (st.court.esteem - 50) : 0;
  const f = clamp(1 + st.stability / 200 - st.warExhaustion / 250 - (crisis ? 0.15 : 0) - (lost ? 0.1 : 0) + esteem, 0.6, 1.4);
  for (const pid of cab) if (votes[pid] !== undefined) {
    votes[pid] *= f;
    why[pid].push(f >= 1 ? `no governo, com o país em ordem (×${f.toFixed(2).replace('.', ',')})` : `no governo, desgastado (×${f.toFixed(2).replace('.', ',')})`);
    // spec 0.17.0 gov-4: years at the head of the cabinet wear the leading party
    const lp = partyById(ctx, pid);
    const ff = lp && pid === cab[0] ? fatigueFactor(ctx, lp) : 1;
    if (ff < 1) {
      votes[pid] *= ff;
      why[pid].push(`${lp!.fatigue} anos à frente do governo (×${ff.toFixed(2).replace('.', ',')})`);
    }
  }
  // spec 0.10.0 opi-3: the government gains when the people's mood matches its policy (at war with a belligerent
  // people, at peace with a pacifist one), and the nationalists gain with a belligerent people
  const e = effectiveOpinion(ctx, id) / 100;
  if (Math.abs(e) >= 0.05) {
    const g = ctx.atWar(id) ? 1 + 0.15 * e : 1 - 0.1 * Math.max(0, e);
    for (const pid of cab) if (votes[pid] !== undefined && Math.abs(g - 1) >= 0.01) {
      votes[pid] *= g;
      why[pid].push(`${g > 1 ? 'a opinião apoia' : 'a opinião cobra'} a política do governo (×${g.toFixed(2).replace('.', ',')})`);
    }
    if (e > 0) for (const p of parties) if (p.ideology === 'nationalist' && !cab.includes(p.id)) {
      votes[p.id] *= 1 + 0.2 * e;
      why[p.id].push('opinião belicosa');
    }
  }
  // spec 0.17.0 ran-2: the industry finances the opposition
  const opp = grudgeFxOf(ctx, id, 'oppositionVotes');
  if (opp) for (const p of parties) if (!cab.includes(p.id)) {
    votes[p.id] *= 1 + opp / 100;
    why[p.id].push(`financiados pelos industriais (+${opp}%)`);
  }
  const backed = st.parliament?.backed;
  if (backed && votes[backed] !== undefined) {
    votes[backed] *= ctx.bal.parliament.backBoost;
    why[backed].push('candidatos oficiais do governo');
  }
  for (const mid of st.movements) {
    const m = ctx.s.movements[mid];
    if (!m || m.dead || m.strength < 5) continue;
    const fam: Ideology | undefined = m.kind === 'liberal' ? (m.goal === 'republic' ? 'radical' : 'liberal') : m.kind === 'socialist' ? 'socialist' : m.kind === 'reactionary' ? 'reactionary' : m.kind === 'clerical' ? 'clerical' : m.kind === 'nationalist' || m.kind === 'pan_national' ? 'nationalist' : undefined;
    const p = fam && parties.find((x) => x.ideology === fam);
    if (!p) continue;
    votes[p.id] += m.strength * 0.15;
    why[p.id].push(`${m.name} (força ${Math.round(m.strength)})`);
  }
  const tot = Object.values(votes).reduce((a, v) => a + v, 0) || 1;
  return { shares: Object.fromEntries(Object.entries(votes).map(([k, v]) => [k, v / tot])), why };
}

/** After an election: weak parties fade (two elections under the threshold). */
export function afterElection(ctx: Ctx, id: StateId, shares: Record<string, number>): void {
  const st = ctx.s.states[id];
  const P = st.politics;
  if (!P) return;
  for (const p of P.parties.slice()) {
    if (p.banned) continue;
    p.votes = shares[p.id] ?? 0;
    p.weakElections = p.votes < ctx.bal.factions.partySurvival ? (p.weakElections ?? 0) + 1 : 0;
    if (p.weakElections >= 2 && P.parties.filter((x) => !x.banned).length > 2) dissolveParty(ctx, id, p.id, 'duas eleições sem eleitores');
  }
  // spec 0.17.0 par-3/par-4: lost seats cost cohesion; two defeats in a row change the leader
  partiesAfterElection(ctx, id);
}

export function dissolveParty(ctx: Ctx, id: StateId, pid: string, why: string): void {
  const st = ctx.s.states[id];
  const P = st.politics;
  const p = P?.parties.find((x) => x.id === pid);
  if (!P || !p) return;
  P.parties = P.parties.filter((x) => x.id !== pid);
  if (st.parliament) {
    const freed = st.parliament.seats[pid] ?? 0;
    delete st.parliament.seats[pid];
    st.parliament.cabinet = st.parliament.cabinet.filter((x) => x !== pid);
    if (st.parliament.backed === pid) st.parliament.backed = undefined;
    redistribute(st.parliament.seats, freed);
  }
  if (P.preferred === pid) P.preferred = undefined;
  ctx.s.stats.partiesDissolved = (ctx.s.stats.partiesDissolved ?? 0) + 1;
  ctx.chronicle('news', [id], `${st.name}: ${p.name} se dissolve (${why}).`, { party: pid }, ctx.isPlayer(id) ? 2 : 1);
}

/** Yearly: a furious, unrepresented group type founds its party (docs/03 § 3.7.3). */
function partyBirths(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const P = st.politics!;
  if (!st.parliament || Math.max(st.reforms.association ?? 0, st.reforms.press_freedom ?? 0) < 1) return;
  const legal = P.parties.filter((p) => !p.banned);
  if (legal.length >= 7) return;
  const b = ctx.bal.factions;
  const byType = new Map<GroupType, { clout: number; approval: number }>();
  for (const g of P.groups) {
    if (g.banned) continue;
    const cur = byType.get(g.type) ?? { clout: 0, approval: 0 };
    cur.approval = (cur.approval * cur.clout + g.approval * g.clout) / Math.max(0.001, cur.clout + g.clout);
    cur.clout += g.clout;
    byType.set(g.type, cur);
  }
  for (const t of GROUP_TYPES) {
    const x = byType.get(t);
    if (!x || x.clout < b.birthClout || x.approval > b.birthApproval) continue;
    if (Math.max(0, ...legal.map((p) => p.base[t] ?? 0)) >= 0.35) continue;
    let fam = BORN_FAMILY[t];
    // republicans in a monarchy, an agrarian party for the countryside
    const monarchy = st.government.includes('monarchy');
    const name = t === 'intelligentsia' && monarchy ? 'Partido Republicano' : t === 'peasantry' ? 'Partido Agrário' : t === 'industry' ? 'Partido Industrial' : t === 'capital' ? 'Partido do Comércio' : undefined;
    if (legal.some((p) => p.ideology === fam && !name)) fam = fam === 'radical' ? 'socialist' : fam;
    const base: Partial<Record<GroupType, number>> = { ...FAMILY[fam].base, [t]: 0.8 };
    const p = newParty(ctx, id, { slug: name ? name.replace(/^Partido /, '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') : fam, name, ideology: fam, base, trust: 45 });
    if (st.parliament) st.parliament.seats[p.id] = 0;
    ctx.s.stats.partiesFounded = (ctx.s.stats.partiesFounded ?? 0) + 1;
    ctx.chronicle('news', [id], `${st.name}: nasce o ${p.name}, voz de ${groupName(ctx, id, t).toLowerCase()}.`, { party: p.id }, ctx.isPlayer(id) ? 2 : 1);
    if (ctx.isPlayer(id)) {
      ctx.ticker(`Nasce o ${p.name}.`, { kind: 'state', id }, 2);
      ctx.s.director.pendingTriggers.push({ kind: 'politics_shift', turn: ctx.turn, detail: `party:${p.id}` });
    }
    return; // one a year
  }
}

// ---------------------------------------------------------------------------------------------- the agenda (player)

function newDemand(ctx: Ctx, id: StateId): void {
  const P = ctx.s.states[id].politics!;
  const gov = governors(ctx, id);
  const who: Party | InterestGroup[] | undefined = gov.kind === 'cabinet' ? gov.parties[0] : gov.groups.length ? [gov.groups[0]] : undefined;
  if (!who) return;
  let best: { law: LawId; dir: 1 | -1; v: number } | null = null;
  const st = ctx.s.states[id];
  for (const c of lawChanges(ctx, id)) {
    // 0.17.2: not a law whose bill just failed (it waits the bill's cooldown)
    const failed = st.flags[`bill_cd:law:${c.law}`] as number | undefined;
    if (failed !== undefined && ctx.turn - failed < ctx.bal.politics.bills.cooldown) continue;
    const v = changeValue(ctx, id, who, c.law, c.to - c.dir, c.to);
    if (v > ctx.bal.factions.demandMin && (!best || v > best.v)) best = { law: c.law, dir: c.dir, v };
  }
  if (!best) return;
  const by = Array.isArray(who) ? who[0].id : who.id;
  // spec 0.17.0 gov-3: 24 months
  const months = ctx.bal.government.demandMonths;
  P.demand = { by, law: best.law, dir: best.dir, until: ctx.turn + months };
  const name = Array.isArray(who) ? who[0].name : who.short;
  ctx.ticker(`${name} exige: ${lawName(best.law).toLowerCase()} → ${lawLevelName(best.law, lawLevel(ctx, id, best.law) + best.dir)} (prazo de ${months / 12} anos).`, { kind: 'state', id }, 2);
}

function agendaMonthly(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const P = st.politics!;
  // the demand: renewed when the governors change, due at its deadline
  if (P.demand) {
    const gov = governors(ctx, id);
    const still = gov.kind === 'cabinet' ? gov.parties.some((p) => p.id === P.demand!.by) : gov.groups.some((g) => g.id === P.demand!.by);
    if (!still) P.demand = undefined;
    else if (ctx.turn >= P.demand.until) {
      const who = partyById(ctx, P.demand.by);
      // spec 0.17.0 gov-3: trust, cohesion and the base's grudge
      if (who) demandOutcome(ctx, id, who.id, false);
      for (const g of baseGroups(ctx, id, P.demand.by)) g.approval = clamp(g.approval - 8, -100, 100);
      const name = who?.short ?? groupById(ctx, P.demand.by)?.name ?? '';
      ctx.chronicle('news', [id], `${name} perde a paciência: a exigência não foi atendida.`, {}, 2);
      // a junior partner leaves the cabinet
      if (st.parliament && who && st.parliament.cabinet[0] !== who.id && st.parliament.cabinet.includes(who.id)) {
        st.parliament.cabinet = st.parliament.cabinet.filter((x) => x !== who.id);
        ctx.ticker(`${who.short} deixa o gabinete.`, { kind: 'state', id }, 2, true);
      }
      P.demand = undefined;
      P.demandAfter = ctx.turn + 12;
    }
  }
  if (!P.demand && ctx.turn >= (P.demandAfter ?? 0)) newDemand(ctx, id);
  // spec 0.17.0 gov-3: the leading party's other demands, and its threat to leave
  governmentAsks(ctx, id);
  // broken promises and lapsed pledges
  for (const pr of P.promises.filter((x) => x.until <= ctx.turn)) {
    const who = partyById(ctx, pr.to);
    const dl = ctx.bal.deals;
    // spec 0.17.0 neg-3: trust, cohesion, the base's grudge, and the credibility of the next promises
    if (who) {
      who.trust = clamp(who.trust + dl.brokenTrust, 0, 100);
      who.cohesion = clamp((who.cohesion ?? 70) + dl.brokenCohesion, 0, 100);
    }
    const target = who ?? groupById(ctx, pr.to);
    if (target) target.credibility = Math.max(0, wordOf(target) - 1);
    for (const g of baseGroups(ctx, id, pr.to)) {
      g.approval = clamp(g.approval - 10, -100, 100);
      g.grudge = clamp((g.grudge ?? 0) + dl.brokenGrudge, 0, 100);
    }
    const name = who?.short ?? groupById(ctx, pr.to)?.name ?? pr.to;
    ctx.chronicle('news', [id], `${name} acusa o Estado de faltar à palavra: ${lawName(pr.law).toLowerCase()} não veio.`, { promise: pr.law }, 2);
  }
  P.promises = P.promises.filter((x) => x.until > ctx.turn);
  P.pledges = P.pledges.filter((x) => x.until > ctx.turn);
  P.mods = (P.mods ?? []).filter((m) => m.until > ctx.turn);
  ensureLeaders(ctx, id);
}

// ---------------------------------------------------------------------------------------------- conspiracies

/** the groups that plot at court (spec 0.5.0 pol-7: the clergy too) */
export const CONSPIRATORS: GroupType[] = ['military', 'landed', 'clergy'];

/** Pure: how close a group is to conspiring (spec 0.5.0 pol-7), shown on its card within `conspiracyWarn` points of
 *  the line. Null when it is far from it or the regime has no court to plot in. */
export function conspiracyRisk(ctx: Ctx, id: StateId, g: InterestGroup): { approvalAt: number; cloutAt: number; chance: number; gap: number; cloutGap: number; ready: boolean } | null {
  const st = ctx.s.states[id];
  if (!st || st.parliament || vetoMode(st.government) !== 'court' || g.banned || !CONSPIRATORS.includes(g.type)) return null;
  const b = ctx.bal.factions;
  const w = ctx.bal.internal.conspiracyWarn;
  if (g.approval >= b.conspiracyApproval + w || g.clout < b.conspiracyClout - w / 2) return null;
  const gap = Math.max(0, Math.ceil(g.approval - b.conspiracyApproval));
  const cloutGap = Math.max(0, Math.ceil(b.conspiracyClout - g.clout));
  return { approvalAt: b.conspiracyApproval, cloutAt: b.conspiracyClout, chance: b.conspiracyChance, gap, cloutGap, ready: g.approval < b.conspiracyApproval && g.clout >= b.conspiracyClout };
}

/** the law a group would take to stand down: its most wanted one-step change */
function conspiracyConcession(ctx: Ctx, id: StateId, g: InterestGroup): { law: LawId; dir: 1 | -1; to: number } | null {
  let best: { law: LawId; dir: 1 | -1; to: number; v: number } | null = null;
  for (const c of lawChanges(ctx, id)) {
    const v = changeValue(ctx, id, [g], c.law, c.to - c.dir, c.to);
    if (v > 0 && (!best || v > best.v)) best = { ...c, v };
  }
  return best ? { law: best.law, dir: best.dir, to: best.to } : null;
}

/** the chance a conspiracy ignored becomes a coup: the base, × the hegemonic subgroup's coup risk (sub-2, as in
 *  grudge.ts pronunciamento) */
function coupChanceOf(ctx: Ctx, id: StateId): number {
  return clamp(ctx.bal.internal.coupChance * (1 + hegemonyFxOf(ctx, id, 'coupRisk') / 100), 0, 0.95);
}

/** what a coup by this group would do */
function coupText(g: InterestGroup): string {
  return g.type === 'military' ? 'viraria ditadura militar' : `${g.name.toLowerCase()} assumiriam o círculo do poder`;
}

/** Pure: the three answers to a conspiracy, each with what it does (spec 0.5.0 pol-7). */
export function conspiracyChoices(ctx: Ctx, id: StateId, g: InterestGroup): { id: 'concede' | 'purge' | 'ignore'; label: string; fx: string }[] {
  const c = conspiracyConcession(ctx, id, g);
  const pct = Math.round(coupChanceOf(ctx, id) * 100);
  return [
    { id: 'concede', label: 'Ceder no que mais querem', fx: `${c ? `lei: ${lawName(c.law).toLowerCase()} → ${lawLevelName(c.law, c.to)} · ` : ''}legitimidade −4 · ${g.name.toLowerCase()}: humor +20 por 2 anos` },
    { id: 'purge', label: 'Expurgar os conspiradores', fx: `estabilidade −10${g.type === 'military' ? ' · qualidade do exército −10' : ''} · ${g.name.toLowerCase()}: força −30%, humor −30 por 3 anos, rancor +${ctx.bal.grudge.purged}` },
    { id: 'ignore', label: 'Ignorar', fx: `${pct}% de golpe: ${coupText(g)}, estabilidade −20, legitimidade −15 · senão, nada` },
  ];
}

function conspiracies(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const P = st.politics!;
  if (st.parliament || vetoMode(st.government) !== 'court') return;
  const b = ctx.bal.factions;
  const g = P.groups.find((x) => CONSPIRATORS.includes(x.type) && !x.banned && x.approval < b.conspiracyApproval && x.clout >= b.conspiracyClout);
  if (!g || st.flags.conspiracy_cd !== undefined && (st.flags.conspiracy_cd as number) > ctx.turn) return;
  if (!ctx.rng(`conspiracy/${id}`).chance(b.conspiracyChance)) return;
  st.flags.conspiracy_cd = ctx.turn + 24;
  if (ctx.isPlayer(id) && !ctx.s.meta.autopilot) {
    const choices = conspiracyChoices(ctx, id, g);
    const ev = instantiate(
      ctx,
      {
        id: 'system.conspiracy',
        kind: 'crisis',
        title: `${g.name} conspiram`,
        text: `${g.name} (influência ${Math.round(g.clout)}, aprovação ${Math.round(g.approval)}) tramam contra o governo. Ceder pode bastar; expurgar custa caro; ignorar é apostar.`,
        image: 'palace',
        anchors: [g.id],
        expiresInTurns: 3,
        choices: choices.map((c) => ({ id: c.id, label: c.label, effects: [], default: c.id === 'ignore' })),
      } as never,
      id,
      'system',
    );
    for (const c of ev.choices) c.tooltipEffects = choices.find((x) => x.id === c.id)?.fx;
    deliverEvent(ctx, ev);
    return;
  }
  resolveConspiracy(ctx, id, g.id, aiConspiracyChoice(ctx, id, g));
}

/** The AI answers a conspiracy by a weighted draw (spec 0.5.0 pol-8): concede, purge or ignore. */
export function aiConspiracyChoice(ctx: Ctx, id: StateId, g: InterestGroup): 'concede' | 'purge' | 'ignore' {
  const w = ctx.bal.internal.aiConspiracy;
  const canConcede = !!conspiracyConcession(ctx, id, g);
  const items: { id: 'concede' | 'purge' | 'ignore'; w: number }[] = [
    { id: 'concede', w: canConcede ? w.concede : 0 },
    { id: 'purge', w: w.purge },
    { id: 'ignore', w: w.ignore },
  ];
  return ctx.rng(`conspiracy-ai/${id}`).weighted(items, (x) => x.w)?.id ?? 'ignore';
}

/** The answer to a conspiracy (player event, or the AI's draw). */
export function resolveConspiracy(ctx: Ctx, id: StateId, gid: string, choice: string): void {
  const st = ctx.s.states[id];
  const P = st?.politics;
  const g = P?.groups.find((x) => x.id === gid);
  if (!st || !P || !g) return;
  if (choice === 'concede') {
    const best = conspiracyConcession(ctx, id, g);
    if (best) setLaw(ctx, id, best.law, best.to, `concessão a ${g.name.toLowerCase()}`);
    st.legitimacy = clamp(st.legitimacy + ctx.bal.factions.concedeLegitimacy, 0, 100);
    addMod(ctx, id, g.id, 20, 24, 'concessão');
    return;
  }
  if (choice === 'purge') {
    addGrudge(ctx, g, ctx.bal.grudge.purged, 'expurgo depois da conspiração');
    g.clout = r1(g.clout * 0.7);
    addMod(ctx, id, g.id, -30, 36, 'expurgo');
    st.stability = clamp(st.stability - 10, -100, 100);
    if (g.type === 'military') st.army.quality = clamp(st.army.quality - 10, 5, 100);
    ctx.chronicle('revolt', [id], `${st.name} expurga ${g.name.toLowerCase()}.`, { group: g.id }, 2);
    return;
  }
  if (ctx.rng(`coup/${id}`).chance(coupChanceOf(ctx, id))) {
    ctx.s.stats.coups = (ctx.s.stats.coups ?? 0) + 1;
    ctx.s.stats.conspiracyCoups = (ctx.s.stats.conspiracyCoups ?? 0) + 1;
    st.stability = clamp(st.stability - 20, -100, 100);
    st.legitimacy = clamp(st.legitimacy - 15, 0, 100);
    // spec 0.6.3: what the coup deposed, for a counter-revolution to restore
    st.flags.deposed_government = st.government;
    st.flags.deposed_ideology = st.rulingIdeology;
    st.flags.deposed_turn = ctx.turn;
    ctx.chronicle('regime.change', [id], `Golpe em ${st.name}: ${g.name.toLowerCase()} tomam as rédeas.`, { coup: g.id }, 3);
    if (g.type === 'military' && st.government !== 'dictatorship') setGovernment(ctx, id, 'dictatorship', 'golpe militar');
    // the plotters sit in the circle of power, and the government speaks their language (pol-7)
    P.coup = { group: g.id, until: ctx.turn + ctx.bal.internal.coupPowerMonths };
    if (g.type === 'clergy') st.rulingIdeology = 'clerical';
    else if (g.type === 'landed') st.rulingIdeology = st.government === 'absolute_monarchy' ? 'reactionary' : 'conservative';
    addMod(ctx, id, g.id, 30, 24, 'no poder');
  }
}

// ---------------------------------------------------------------------------------------------- transformations (Director, Intervention)

/** A group takes a new identity (docs/03 § 3.7.8): a new name and wants; the type stays. */
export function transformGroup(ctx: Ctx, gid: string, spec: { name?: string; ideals?: Partial<Record<LawId, number>>; declining?: boolean }): boolean {
  const id = gid.split('.')[0];
  const st = ctx.s.states[id];
  const g = st?.politics?.groups.find((x) => x.id === gid);
  if (!st || !g) return false;
  const old = g.name;
  if (spec.name) g.name = spec.name.slice(0, 60);
  if (spec.ideals) g.ideals = { ...(g.ideals ?? {}), ...cleanIdeals(spec.ideals) };
  if (spec.declining !== undefined) g.declining = spec.declining || undefined;
  g.since = ctx.turn;
  if (g.type === 'clergy') st.politics!.religion = st.stateReligion;
  if (g.leader && spec.name && spec.name !== old) g.leader = undefined;
  ctx.chronicle('news', [id], spec.name && spec.name !== old ? `${st.name}: ${old} dão lugar a ${g.name}.` : `${st.name}: ${g.name} mudam de rumo.`, { group: gid }, ctx.isPlayer(id) ? 2 : 1);
  return true;
}

/** A new group of the same type rises and takes a share of its influence; the old identity declines. */
export function splitGroup(ctx: Ctx, gid: string, spec: { name: string; share: number; ideals?: Partial<Record<LawId, number>>; approval?: number }): string | null {
  const id = gid.split('.')[0];
  const st = ctx.s.states[id];
  const P = st?.politics;
  const g = P?.groups.find((x) => x.id === gid);
  if (!st || !P || !g) return null;
  const share = clamp(spec.share, 0.1, 0.6);
  let n = 2;
  while (P.groups.some((x) => x.id === `${id}.${g.type}_${n}`)) n++;
  const ng: InterestGroup = { id: `${id}.${g.type}_${n}`, type: g.type, name: spec.name.slice(0, 60), clout: r1(g.clout * share), approval: spec.approval ?? g.approval, ideals: spec.ideals ? cleanIdeals(spec.ideals) : g.ideals ? { ...g.ideals } : undefined, since: ctx.turn };
  g.clout = r1(g.clout * (1 - share));
  g.declining = true;
  P.groups.push(ng);
  ctx.chronicle('news', [id], `${st.name}: surgem ${ng.name}, enquanto ${g.name} perdem terreno.`, { group: ng.id, from: gid }, ctx.isPlayer(id) ? 2 : 1);
  return ng.id;
}

function cleanIdeals(ideals: Partial<Record<LawId, number>>): Partial<Record<LawId, number>> {
  const out: Partial<Record<LawId, number>> = {};
  for (const [k, v] of Object.entries(ideals)) if (LAW_IDS.includes(k as LawId) && typeof v === 'number') out[k as LawId] = clamp(Math.round(v), lawMin(k as LawId), lawMax(k as LawId));
  return out;
}

/** shift a group's share of power by n points (the others give way in proportion) */
export function shiftClout(ctx: Ctx, gid: string, n: number): void {
  const P = ctx.s.states[gid.split('.')[0]]?.politics;
  const g = P?.groups.find((x) => x.id === gid);
  if (!P || !g) return;
  const d = clamp(n, -g.clout, 100 - g.clout);
  const others = P.groups.filter((x) => x !== g);
  const ot = others.reduce((a, x) => a + x.clout, 0) || 1;
  g.clout = r1(g.clout + d);
  for (const o of others) o.clout = r1(Math.max(0, o.clout - (d * o.clout) / ot));
}

// ---------------------------------------------------------------------------------------------- signals for the Director

/** Pure: what is changing under the surface of the player's politics (the Director decides what it becomes). */
export function politicsSignals(ctx: Ctx, id: StateId): string[] {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!P) return [];
  const out: string[] = [];
  const old = (P.cloutHistory ?? []).find((h) => ctx.turn - h.turn >= 108);
  if (old)
    for (const t of GROUP_TYPES) {
      const now = P.groups.filter((g) => g.type === t).reduce((a, g) => a + g.clout, 0);
      const d = now - (old.byType[t] ?? now);
      if (Math.abs(d) >= 8) out.push(`${GROUP_TYPE_PT[t]} ${d > 0 ? 'ganharam' : 'perderam'} ${Math.round(Math.abs(d))} pontos de influência em 10 anos`);
    }
  if (P.religion && P.religion !== st.stateReligion) out.push(`a religião de Estado mudou (agora ${st.stateReligion}), mas o clero ainda é o de ${P.religion}`);
  if ((st.reforms.serfdom_abolition ?? 0) >= 2 && P.groups.some((g) => g.type === 'landed' && !g.declining && g.since < ctx.turn - 120)) out.push('a servidão (ou escravidão) acabou e a velha elite rural ainda é a mesma');
  const longWar = ctx.warsOf(id).find((w) => ctx.turn - w.startTurn >= 30);
  if (longWar) out.push(`guerra longa (${longWar.name}): os militares mudam`);
  for (const g of P.groups.filter((x) => x.banned)) out.push(`${g.name} estão banidos`);
  return out;
}

// ---------------------------------------------------------------------------------------------- monthly

export function factionsMonthly(ctx: Ctx): void {
  const yearly = ctx.date.month === 1;
  // spec 0.17.0 Parte J: a save from before the law groups takes their starting options once
  if (ctx.turn === 0 || yearly) ensureLaws(ctx);
  for (const id of ctx.liveStates()) {
    if (!hasPolitics(ctx, id)) continue;
    const st = ctx.s.states[id];
    if (!st.politics) initPolitics(ctx, id);
    const P = st.politics!;
    if (st.parliament && Object.keys(st.parliament.seats).some((k) => !k.includes('.'))) adoptChamber(ctx, id);
    if (yearly) {
      updateClout(ctx, id, ctx.bal.factions.cloutRate);
      if (ctx.isPlayer(id)) {
        const hist = (P.cloutHistory ??= []);
        if (!hist.length || ctx.turn - hist[hist.length - 1].turn >= 60) {
          hist.push({ turn: ctx.turn, byType: Object.fromEntries(GROUP_TYPES.map((t) => [t, r1(P.groups.filter((g) => g.type === t).reduce((a, g) => a + g.clout, 0))])) });
          if (hist.length > 4) hist.shift();
        }
        const sig = politicsSignals(ctx, id);
        if (sig.length) ctx.s.director.pendingTriggers.push({ kind: 'politics_shift', turn: ctx.turn, detail: sig[0] });
      }
      partyBirths(ctx, id);
      // spec 0.17.0 leg-1: the foreign policy's yearly prestige, and the neighbours' unease with an expansionist law
      const lfx = stateFx(ctx, id);
      if (lfx.prestige) st.prestige = Math.max(0, st.prestige + lfx.prestige);
      if (lfx.neighbors) for (const n of ctx.neighbors(id)) ctx.addRelation(id, n, lfx.neighbors);
    }
    const rate = ctx.bal.factions.approvalRate;
    const gov = governors(ctx, id);
    const levels = Object.fromEntries(LAW_IDS.map((l) => [l, lawLevel(ctx, id, l)])) as Record<LawId, number>;
    for (const g of P.groups) {
      const t = approvalTarget(ctx, id, g, gov, levels);
      const before = g.approval;
      g.approval = r1(g.approval + (t.value - g.approval) * rate);
      if (ctx.isPlayer(id)) noteDrift(ctx, `grp:${g.id}`, g.approval - before, t.parts);
    }
    if (ctx.isPlayer(id)) {
      agendaMonthly(ctx, id);
      // the preferred party warms to the Crown, slowly (spec 0.5.0 pol-4)
      const pref = yearly && P.preferred ? P.parties.find((p) => p.id === P.preferred && !p.banned) : undefined;
      if (pref) pref.trust = clamp(pref.trust + ctx.bal.internal.preferredTrust, 0, 100);
    }
    if (P.coup && P.coup.until <= ctx.turn) P.coup = undefined;
    conspiracies(ctx, id);
  }
}
