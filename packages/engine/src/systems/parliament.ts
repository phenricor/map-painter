// Parliaments, elections and cabinets (docs/03 § 3.6). Constitutional and parliamentary states elect a 100-seat
// chamber; parties are entities with a base of interest groups (docs/03 § 3.7.3), each in one ideological family. The governing coalition sets the ruling ideology, reforms need votes, minority
// cabinets may fall, and the crown (constitutional monarchy) may dismiss one. The player chooses who governs when no
// party has a majority — or lets it run by itself (settings.autoPolitics).
import type { Government, Ideology, Parliament, ReformId, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import type { Rng } from '../rng';
import { pushSystemEvent } from './events';
import { generateCharacter } from './characters';
import { afterElection, initPolitics, lawVote, legalParties, newParty, partyById, partyFamily, partyLabel, partyVotes } from './factions';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export const PARTY_PT: Record<Ideology, string> = {
  reactionary: 'Reacionários',
  clerical: 'Clericais',
  conservative: 'Conservadores',
  nationalist: 'Nacionalistas',
  liberal: 'Liberais',
  radical: 'Radicais',
  socialist: 'Socialistas',
};
/** left–right axis: coalitions are contiguous on it */
export const AXIS: Ideology[] = ['reactionary', 'clerical', 'conservative', 'nationalist', 'liberal', 'radical', 'socialist'];

export function hasParliament(gov: Government): boolean {
  return gov === 'constitutional_monarchy' || gov === 'parliamentary_monarchy' || gov === 'republic' || gov === 'confederation';
}

function seatsOf(p: Parliament, parties: string[]): number {
  return parties.reduce((t, x) => t + (p.seats[x] ?? 0), 0);
}
export function cabinetSeats(p: Parliament): number {
  return seatsOf(p, p.cabinet);
}

// ---------------------------------------------------------------------------------------------- the vote

export interface VoteShares {
  /** by party id */
  shares: Record<string, number>;
  /** why each party gets what it gets (pt-BR, for the UI) */
  why: Record<string, string[]>;
}

/** Pure: expected vote shares (0..1) of each party at an election now, before chance (docs/03 § 3.7.3). */
export function voteShares(ctx: Ctx, id: StateId): VoteShares {
  if (!ctx.s.states[id]?.politics) return { shares: {}, why: {} };
  return partyVotes(ctx, id);
}

/** parties of a chamber in left–right order */
function axisOrder(ctx: Ctx, ids: string[]): string[] {
  return ids.slice().sort((a, b) => AXIS.indexOf(partyFamily(ctx, a) ?? 'liberal') - AXIS.indexOf(partyFamily(ctx, b) ?? 'liberal') || (a < b ? -1 : 1));
}

/** 100 seats by largest remainder. Single-member districts reward the big parties: seats ∝ votes^k. */
export function toSeats(ctx: Ctx, shares: Record<string, number>, k: number): Partial<Record<string, number>> {
  const ids = axisOrder(ctx, Object.keys(shares));
  const pow = ids.map((i) => Math.pow(Math.max(0, shares[i]), k));
  const sum = pow.reduce((t, v) => t + v, 0) || 1;
  const seats = ids.map((i, n) => {
    const v = (pow[n] / sum) * 100;
    return { i, n: Math.floor(v), r: v - Math.floor(v) };
  });
  let left = 100 - seats.reduce((t, x) => t + x.n, 0);
  for (const x of seats.slice().sort((a, b) => b.r - a.r || ids.indexOf(a.i) - ids.indexOf(b.i))) {
    if (left <= 0) break;
    x.n++;
    left--;
  }
  const out: Partial<Record<string, number>> = {};
  for (const x of seats) if (x.n > 0) out[x.i] = x.n;
  return out;
}

// ---------------------------------------------------------------------------------------------- cabinets

export interface CoalitionOption {
  parties: string[];
  seats: number;
  majority: boolean;
}

/**
 * Pure: who could govern. Minimal winning coalitions contiguous on the left–right axis (removing a party at either end
 * loses the majority), the largest party's first, fewest partners and narrowest majority first; then minority cabinets
 * of the two largest parties.
 */
export function coalitionOptions(ctx: Ctx, id: StateId): CoalitionOption[] {
  const p = ctx.s.states[id]?.parliament;
  if (!p) return [];
  // spec 0.17.0 par-6: a party that broke with the government stays out of any cabinet for a while
  const seated = Object.keys(p.seats).filter((i) => (p.seats[i] ?? 0) > 0);
  const willing = seated.filter((i) => !((partyById(ctx, i)?.outUntil ?? 0) > ctx.turn));
  const present = axisOrder(ctx, willing.length ? willing : seated);
  const largest = present.slice().sort((a, b) => (p.seats[b] ?? 0) - (p.seats[a] ?? 0) || present.indexOf(a) - present.indexOf(b));
  const out: CoalitionOption[] = [];
  for (let a = 0; a < present.length; a++)
    for (let b = a; b < present.length; b++) {
      const win = present.slice(a, b + 1);
      const n = seatsOf(p, win);
      if (n <= 50) continue;
      if (win.length > 1 && (seatsOf(p, win.slice(1)) > 50 || seatsOf(p, win.slice(0, -1)) > 50)) continue;
      // the leader is the biggest party of the coalition
      const lead = win.slice().sort((x, y) => (p.seats[y] ?? 0) - (p.seats[x] ?? 0) || present.indexOf(x) - present.indexOf(y));
      out.push({ parties: lead, seats: n, majority: true });
    }
  // the largest party's coalitions first; then the fewest partners and the narrowest majority (no seat to spare)
  out.sort((x, y) => Number(y.parties.includes(largest[0])) - Number(x.parties.includes(largest[0])) || x.parties.length - y.parties.length || x.seats - y.seats || present.indexOf(x.parties[0]) - present.indexOf(y.parties[0]));
  for (const party of largest.slice(0, 2)) if (!out.some((o) => o.parties.length === 1 && o.parties[0] === party)) out.push({ parties: [party], seats: p.seats[party] ?? 0, majority: (p.seats[party] ?? 0) > 50 });
  return out.slice(0, 5);
}

export function cabinetName(ctx: Ctx, parties: string[]): string {
  return parties.map((x) => partyLabel(ctx, x)).join(' + ');
}

/** Install a cabinet: ruling ideology, a new head of government when the leading party changes. */
export function formCabinet(ctx: Ctx, id: StateId, parties: string[], reason: string, quiet = false): void {
  const st = ctx.s.states[id];
  const p = st.parliament;
  if (!p || !parties.length) return;
  const leaderChanged = p.cabinet[0] !== parties[0];
  p.cabinet = parties.slice();
  p.pending = undefined;
  const fam = partyFamily(ctx, parties[0]) ?? st.rulingIdeology;
  st.rulingIdeology = fam;
  if (leaderChanged && !quiet) {
    const old = st.headOfGovernment ? ctx.s.characters[st.headOfGovernment] : undefined;
    const lead = partyById(ctx, parties[0]);
    const leader = lead?.leader ? ctx.s.characters[lead.leader] : undefined;
    const hog = leader && !leader.died ? leader : generateCharacter(ctx, { state: id, role: 'head_of_government', culture: st.primaryCulture, religion: st.stateReligion, ideology: fam, minAge: 40, maxAge: 68 });
    hog.role = 'head_of_government';
    if (old && !old.died && old.id !== hog.id) old.role = 'minister';
    st.headOfGovernment = hog.id;
  }
  if (!quiet) {
    const n = cabinetSeats(p);
    const text = `${st.name}: novo gabinete ${cabinetName(ctx, parties)} (${n} de 100 cadeiras${n > 50 ? '' : ', minoria'}), ${reason}.`;
    if (ctx.isPlayer(id) || st.tier === 'great_power') ctx.chronicle('regime.change', [id], text, { cabinet: parties }, ctx.isPlayer(id) ? 2 : 1);
    if (ctx.isPlayer(id)) ctx.ticker(text, { kind: 'state', id }, 2);
  }
}

/** Remove any open "who governs" choice of the player. */
function clearFormationEvent(ctx: Ctx, id: StateId): void {
  ctx.s.pendingEvents = ctx.s.pendingEvents.filter((pe) => !(pe.event.id === 'system.cabinet' && pe.event.target === id));
}

/** The chamber needs a government: by itself (AI, autopilot, a party with a majority) or by the player's choice. */
export function needGovernment(ctx: Ctx, id: StateId, reason: string, initial = false): void {
  const st = ctx.s.states[id];
  const p = st.parliament!;
  const opts = coalitionOptions(ctx, id);
  const ownMajority = opts.find((o) => o.parties.length === 1 && o.majority);
  // the player's preferred party is the default when it can govern (spec 0.5.0 pol-4)
  const preferred = !initial && ctx.isPlayer(id) ? preferredOption(ctx, id, opts) : undefined;
  const playerChooses = ctx.isPlayer(id) && !ctx.s.settings.autoPolitics && !initial && !ownMajority && !preferred;
  if (!playerChooses) {
    // at the start the historical government stays if it can (the ruling ideology in the content)
    const ruling = legalParties(ctx, id).find((x) => x.ideology === st.rulingIdeology)?.id;
    const keep = initial && ruling ? opts.find((o) => o.parties.includes(ruling)) : undefined;
    const pick = ownMajority ?? preferred ?? keep ?? opts[0];
    if (pick) formCabinet(ctx, id, keep && initial && ruling ? [ruling, ...keep.parties.filter((x) => x !== ruling)] : pick.parties, reason, initial);
    return;
  }
  p.pending = true;
  clearFormationEvent(ctx, id);
  const seats = axisOrder(ctx, Object.keys(p.seats).filter((i) => p.seats[i])).map((i) => `${partyLabel(ctx, i)} ${p.seats[i]}`).join(', ');
  pushSystemEvent(ctx, id, {
    id: 'system.cabinet',
    kind: 'twist',
    title: 'Quem forma o governo?',
    text: `${reason[0].toUpperCase()}${reason.slice(1)}. A câmara: ${seats}. Nenhum partido tem maioria sozinho. Cabe a você chamar quem forma o gabinete; uma minoria governa, mas cai com facilidade.`,
    image: 'parliament',
    expiresInTurns: ctx.bal.parliament.formationExpiry,
    choices: opts.map((o, i) => ({ id: `c:${o.parties.join('+')}`, label: `${cabinetName(ctx, o.parties)} (${o.seats} cadeiras${o.majority ? '' : ', minoria'})`, effects: [], default: i === Math.max(0, opts.findIndex((x) => !!st.politics?.preferred && x.parties.includes(st.politics.preferred))) })),
  });
}

/** Pure: the cabinet the player's preferred party can form with a majority (it leads or joins), if any. */
export function preferredOption(ctx: Ctx, id: StateId, opts: CoalitionOption[] = coalitionOptions(ctx, id)): CoalitionOption | undefined {
  const pref = ctx.s.states[id]?.politics?.preferred;
  if (!pref || partyById(ctx, pref)?.banned) return undefined;
  return opts.find((o) => o.majority && o.parties[0] === pref) ?? opts.find((o) => o.majority && o.parties.includes(pref));
}

/** The parties a new chamber starts with: the content's historical ones, or the two great families plus the strong movements. */
function seedParties(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const P = st.politics;
  if (!P || P.parties.some((x) => !x.banned)) return;
  const defs = ctx.content.politics.parties[id];
  if (defs?.length) {
    for (const d of defs) newParty(ctx, id, { slug: d.id, name: d.name, short: d.short, ideology: d.ideology as Ideology, color: d.color, base: d.base as never });
    return;
  }
  const fams = new Set<Ideology>(['conservative', 'liberal', st.rulingIdeology]);
  for (const mid of st.movements) {
    const m = ctx.s.movements[mid];
    if (!m || m.dead || m.strength < 12) continue;
    if (m.kind === 'socialist') fams.add('socialist');
    if (m.kind === 'reactionary') fams.add('reactionary');
    if (m.kind === 'clerical') fams.add('clerical');
    if (m.kind === 'nationalist' || m.kind === 'pan_national') fams.add('nationalist');
    if (m.kind === 'liberal' && m.goal === 'republic') fams.add('radical');
  }
  for (const f of AXIS.filter((x) => fams.has(x))) newParty(ctx, id, { ideology: f });
}

/** Hold an election now. */
export function holdElection(ctx: Ctx, id: StateId, reason: string, rng: Rng, initial = false): void {
  const st = ctx.s.states[id];
  const b = ctx.bal.parliament;
  const p: Parliament = st.parliament ?? { seats: {}, cabinet: [], lastElection: ctx.turn, nextElection: ctx.turn };
  st.parliament = p;
  if (!st.politics) initPolitics(ctx, id);
  seedParties(ctx, id);
  const vs = voteShares(ctx, id);
  const shares = { ...vs.shares };
  const ids = axisOrder(ctx, Object.keys(shares));
  // the starting chamber leans to the government in office (history), then chance
  if (initial) {
    const ruling = ids.find((x) => partyFamily(ctx, x) === st.rulingIdeology);
    if (ruling) shares[ruling] += 0.1;
  }
  for (const i of ids) shares[i] *= rng.range(0.85, 1.15);
  const total = ids.reduce((t, i) => t + shares[i], 0) || 1;
  for (const i of ids) shares[i] /= total;
  if (!initial) p.previous = { ...p.seats };
  p.seats = toSeats(ctx, shares, b.seatExponent);
  p.lastElection = ctx.turn;
  const interval = (b.interval as Record<string, number>)[st.government] ?? 48;
  p.nextElection = ctx.turn + (initial ? 1 + rng.int(interval) : interval);
  p.backed = undefined;
  // a cabinet party that lost every seat leaves the government
  p.cabinet = p.cabinet.filter((x) => (p.seats[x] ?? 0) > 0);
  if (!initial) {
    const top = Object.keys(p.seats).sort((a, c) => (p.seats[c] ?? 0) - (p.seats[a] ?? 0) || (a < c ? -1 : 1))[0];
    const text = `Eleições em ${st.name}: ${axisOrder(ctx, Object.keys(p.seats)).map((i) => `${partyLabel(ctx, i)} ${p.seats[i]}`).join(', ')}. ${top ? `${partyLabel(ctx, top)} à frente.` : ''}`;
    if (ctx.isPlayer(id) || st.tier === 'great_power') ctx.chronicle('news', [id], text, { election: true, seats: p.seats }, ctx.isPlayer(id) ? 2 : 1);
    if (ctx.isPlayer(id)) {
      ctx.ticker(text, { kind: 'state', id }, 2, true);
      ctx.s.director.pendingTriggers.push({ kind: 'election', turn: ctx.turn, detail: top });
    }
    afterElection(ctx, id, shares);
  }
  // the old cabinet stays if it is still the natural majority of the new chamber
  if (!initial && p.cabinet.length && cabinetSeats(p) > 50) {
    const first = coalitionOptions(ctx, id)[0];
    if (first?.majority && first.parties.slice().sort().join('+') === p.cabinet.slice().sort().join('+')) return;
  }
  needGovernment(ctx, id, initial ? 'primeira legislatura' : 'depois das eleições', initial);
}

/** Every state with a constitution gets a chamber at the start (and when its regime becomes constitutional). */
export function initParliaments(ctx: Ctx): void {
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (hasParliament(st.government) && !st.parliament && st.tier !== 'insurgent' && st.flags.native === undefined) holdElection(ctx, id, '', ctx.rng(`parliament-init/${id}`), true);
  }
}

/** Monthly: chambers come and go with regimes; elections when due; minority cabinets may fall. */
export function parliamentMonthly(ctx: Ctx): void {
  const b = ctx.bal.parliament;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent' || st.flags.native !== undefined) continue;
    if (!hasParliament(st.government)) {
      if (st.parliament) {
        st.parliament = undefined;
        clearFormationEvent(ctx, id);
      }
      continue;
    }
    const rng = ctx.rng(`parliament/${id}`);
    if (!st.parliament) {
      // a new constitution: first elections
      holdElection(ctx, id, 'nova constituição', rng, false);
      continue;
    }
    const p = st.parliament;
    if (p.pending) {
      // the player's choice is open; if the event was lost (old save), decide
      if (!ctx.s.pendingEvents.some((pe) => pe.event.id === 'system.cabinet' && pe.event.target === id)) needGovernment(ctx, id, 'governo provisório', true);
      continue;
    }
    if (ctx.turn >= p.nextElection) {
      holdElection(ctx, id, 'eleições regulares', rng);
      continue;
    }
    if (!p.cabinet.length) {
      needGovernment(ctx, id, 'o gabinete se desfez');
      continue;
    }
    // a minority cabinet (or one in a deep crisis) may lose a vote of confidence
    const minority = cabinetSeats(p) <= 50 && !((st.politics?.crownUntil ?? -1) > ctx.turn);
    const fall = (minority ? b.minorityFall : 0) + (st.stability < -40 ? b.unstableFall : 0);
    if (fall > 0 && rng.chance(fall)) {
      const old = cabinetName(ctx, p.cabinet);
      if (ctx.isPlayer(id)) ctx.ticker(`O gabinete ${old} perde a confiança da câmara e cai.`, { kind: 'state', id }, 2, true);
      p.cabinet = [];
      needGovernment(ctx, id, `o gabinete ${old} caiu`);
    }
  }
}

/** Player: early elections (spec 0.11.0 cap-1: stability and legitimacy, no political capital). */
export function dissolveParliament(ctx: Ctx, id: StateId): string | null {
  const st = ctx.s.states[id];
  const p = st.parliament;
  if (!p) return 'Não há parlamento.';
  const wait = ctx.bal.parliament.dissolveAfterMonths - (ctx.turn - p.lastElection);
  if (wait > 0) return `A câmara foi eleita há pouco: espere mais ${wait} mês(es).`;
  if (p.pending) return 'Escolha primeiro quem forma o governo.';
  st.legitimacy = clamp(st.legitimacy + ctx.bal.factions.dissolveLegitimacy, 0, 100);
  st.stability = clamp(st.stability + ctx.bal.parliament.dissolveStability, -100, 100);
  holdElection(ctx, id, 'eleições antecipadas', ctx.rng(`parliament-dissolve/${id}`));
  return null;
}

/** Player: name a cabinet (when a choice is open, or — in a constitutional monarchy — by dismissing the current one). */
export function chooseCabinet(ctx: Ctx, id: StateId, parties: string[]): string | null {
  const st = ctx.s.states[id];
  const p = st.parliament;
  if (!p) return 'Não há parlamento.';
  const key = parties.join('+');
  const opt = coalitionOptions(ctx, id).find((o) => o.parties.join('+') === key);
  if (!opt) return 'Esse gabinete não tem como se formar com esta câmara.';
  if (!p.pending) {
    if (st.government !== 'constitutional_monarchy') return 'Num regime parlamentar, só a câmara derruba o gabinete; convoque eleições.';
    if (p.cabinet.join('+') === key) return 'Esse já é o gabinete.';
    const wait = ctx.bal.parliament.dismissCooldownMonths - (ctx.turn - (p.lastDismissal ?? -999));
    if (wait > 0) return `A coroa trocou de gabinete há pouco: espere mais ${wait} mês(es).`;
    st.legitimacy = clamp(st.legitimacy + ctx.bal.factions.cabinetLegitimacy, 0, 100);
    p.lastDismissal = ctx.turn;
    st.stability = clamp(st.stability + ctx.bal.parliament.dismissStability, -100, 100);
    for (const old of p.cabinet) {
      const party = partyById(ctx, old);
      if (party && !opt.parties.includes(old)) party.trust = clamp(party.trust + ctx.bal.factions.cabinetLeavingTrust, 0, 100);
    }
  }
  clearFormationEvent(ctx, id);
  formCabinet(ctx, id, opt.parties, p.pending ? 'chamado pela coroa' : 'nomeado pela coroa');
  return null;
}

/** Player: official candidates for one party at the next election (money and legitimacy). */
export function backParty(ctx: Ctx, id: StateId, party: string): string | null {
  const st = ctx.s.states[id];
  const p = st.parliament;
  if (!p) return 'Não há parlamento.';
  if (!partyById(ctx, party) || partyById(ctx, party)!.banned) return 'Partido inexistente ou banido.';
  if (p.backed) return `Já há candidatos oficiais (${partyLabel(ctx, p.backed)}) para a próxima eleição.`;
  const cost = backCost(ctx, id);
  if (st.treasury < cost) return `Custa ${cost}; o tesouro não cobre.`;
  st.treasury -= cost;
  p.backed = party;
  const b = ctx.bal.parliament.backLegitimacy;
  st.legitimacy = clamp(st.legitimacy + (st.government === 'constitutional_monarchy' ? b.constitutional : b.parliamentary), 0, 100);
  return null;
}

export function backCost(ctx: Ctx, id: StateId): number {
  return Math.max(5, Math.round(Math.max(0, ctx.s.states[id].income) * ctx.bal.parliament.backMonthsOfIncome));
}

/** Resolve the player's "who governs" event. */
export function resolveCabinetEvent(ctx: Ctx, id: StateId, choiceId: string): void {
  if (!choiceId.startsWith('c:')) return;
  const parties = choiceId.slice(2).split('+');
  const p = ctx.s.states[id]?.parliament;
  if (!p) return;
  const opts = coalitionOptions(ctx, id);
  const opt = opts.find((o) => o.parties.join('+') === parties.join('+')) ?? opts[0];
  if (opt) formCabinet(ctx, id, opt.parties, 'chamado pela chefia de Estado');
}

// ---------------------------------------------------------------------------------------------- votes on reforms

export interface ReformVote {
  yes: number;
  no: number;
  parties: { party: string; name: string; seats: number; vote: 'yes' | 'no' | 'split' }[];
  chance: number;
}

/** Pure: how the chamber would vote a reform the government proposes (the AI's chance; the player's vote is lawVote). */
export function reformVote(ctx: Ctx, id: StateId, reform: ReformId, dir: 1 | -1): ReformVote | null {
  const v = lawVote(ctx, id, reform, dir);
  if (!v) return null;
  const chance = clamp(0.5 + (v.yes - 50) / 14, 0.05, 0.95);
  return { yes: v.yes, no: v.no, parties: v.parties.map((x) => ({ party: x.id, name: x.name, seats: x.seats, vote: x.vote })), chance };
}

/** Movements whose party governs are channelled into politics. */
export function represented(st: { parliament?: Parliament; politics?: { parties: { id: string; ideology: Ideology }[] } }, kind: string, goal?: string): boolean {
  const c = (st.parliament?.cabinet ?? []).map((pid) => st.politics?.parties.find((x) => x.id === pid)?.ideology).filter((x): x is Ideology => !!x);
  if (kind === 'liberal') return goal === 'republic' ? c.includes('radical') : c.includes('liberal') || c.includes('radical');
  if (kind === 'socialist') return c.includes('socialist');
  if (kind === 'reactionary') return c.includes('reactionary');
  if (kind === 'clerical') return c.includes('clerical');
  if (kind === 'nationalist' || kind === 'pan_national') return c.includes('nationalist');
  return false;
}

/** Stability from the cabinet's footing in the chamber. */
export function parliamentStability(ctx: Ctx, id: StateId): number {
  const p = ctx.s.states[id]?.parliament;
  if (!p) return 0;
  const b = ctx.bal.parliament.stability;
  if (p.pending) return b.minority;
  const n = cabinetSeats(p);
  return n >= 60 ? b.strong : n > 50 ? b.majority : b.minority;
}
