// Parliaments, elections and cabinets (docs/03 § 3.6). Constitutional and parliamentary states elect a 100-seat
// chamber; parties are the ideologies. The governing coalition sets the ruling ideology, reforms need votes, minority
// cabinets may fall, and the crown (constitutional monarchy) may dismiss one. The player chooses who governs when no
// party has a majority — or lets it run by itself (settings.autoPolitics).
import type { Government, Ideology, Parliament, ReformId, StateId } from '@mp/shared';
import { IDEOLOGIES } from '@mp/shared';
import type { Ctx } from '../ctx';
import type { Rng } from '../rng';
import { pushSystemEvent } from './events';
import { generateCharacter } from './characters';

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

function seatsOf(p: Parliament, parties: Ideology[]): number {
  return parties.reduce((t, x) => t + (p.seats[x] ?? 0), 0);
}
export function cabinetSeats(p: Parliament): number {
  return seatsOf(p, p.cabinet);
}

// ---------------------------------------------------------------------------------------------- the vote

export interface VoteShares {
  shares: Record<Ideology, number>;
  /** why each party gets what it gets (pt-BR, for the UI) */
  why: Record<Ideology, string[]>;
}

/** Pure: expected vote shares (0..1) of each party at an election now, before chance. */
export function voteShares(ctx: Ctx, id: StateId): VoteShares {
  const st = ctx.s.states[id];
  const year = ctx.date.year;
  const suffrage = st.reforms.suffrage ?? 0;
  const lit = ctx.avgLiteracy(id);
  const provs = ctx.provincesOf(id);
  const ind = clamp(ctx.industryTotal(id) / Math.max(1, provs.length * 3), 0, 1);
  const w: Record<Ideology, number> = { reactionary: 8, clerical: 10, conservative: 30, nationalist: 6, liberal: 30, radical: 6, socialist: 0 };
  const why = Object.fromEntries(IDEOLOGIES.map((i) => [i, [] as string[]])) as Record<Ideology, string[]>;
  if (suffrage === 0) {
    w.conservative += 6;
    why.conservative.push('voto censitário: só os proprietários votam');
  } else {
    w.radical += 5 * suffrage;
    w.clerical += 4 * suffrage;
    why.radical.push(`sufrágio nível ${suffrage}`);
    why.clerical.push(`sufrágio nível ${suffrage}: o voto do campo`);
  }
  w.liberal *= 0.7 + 0.8 * lit;
  why.liberal.push(`alfabetização ${Math.round(lit * 100)}%`);
  if (year >= 1848 && ind > 0) {
    const soc = ind * (6 + 8 * suffrage) * clamp((year - 1840) / 40, 0.2, 1.2);
    w.socialist += soc;
    if (soc >= 1) why.socialist.push('operários da indústria');
  }
  // movements become votes
  const PARTY_OF: Partial<Record<string, Ideology>> = { liberal: 'liberal', socialist: 'socialist', reactionary: 'reactionary', clerical: 'clerical', nationalist: 'nationalist', pan_national: 'nationalist' };
  for (const mid of st.movements) {
    const m = ctx.s.movements[mid];
    if (!m || m.dead) continue;
    const party = m.kind === 'liberal' && m.goal === 'republic' ? 'radical' : PARTY_OF[m.kind];
    if (!party || m.strength < 5) continue;
    w[party] += m.strength * 0.2;
    why[party].push(`${m.name} (força ${Math.round(m.strength)})`);
  }
  // the record of the government
  const p = st.parliament;
  if (p?.cabinet.length) {
    const crisis = ctx.s.worldFlags.crisis_active !== undefined;
    const lost = st.flags.lost_war !== undefined;
    const f = clamp(1 + st.stability / 200 - st.warExhaustion / 250 - (crisis ? 0.15 : 0) - (lost ? 0.1 : 0), 0.6, 1.4);
    for (const party of p.cabinet) {
      w[party] *= f;
      why[party].push(f >= 1 ? `no governo, com o país em ordem (×${f.toFixed(2).replace('.', ',')})` : `no governo, desgastado (×${f.toFixed(2).replace('.', ',')})`);
    }
  }
  if (p?.backed) {
    w[p.backed] *= ctx.bal.parliament.backBoost;
    why[p.backed].push('candidatos oficiais do governo');
  }
  const total = IDEOLOGIES.reduce((t, i) => t + Math.max(0, w[i]), 0) || 1;
  const shares = Object.fromEntries(IDEOLOGIES.map((i) => [i, Math.max(0, w[i]) / total])) as Record<Ideology, number>;
  return { shares, why };
}

/** 100 seats by largest remainder. Single-member districts reward the big parties: seats ∝ votes^k. */
function toSeats(shares: Record<Ideology, number>, k: number): Partial<Record<Ideology, number>> {
  const pow = AXIS.map((i) => Math.pow(Math.max(0, shares[i]), k));
  const sum = pow.reduce((t, v) => t + v, 0) || 1;
  const raw = AXIS.map((i, n) => ({ i, v: (pow[n] / sum) * 100 }));
  const seats = raw.map((x) => ({ i: x.i, n: Math.floor(x.v), r: x.v - Math.floor(x.v) }));
  let left = 100 - seats.reduce((t, x) => t + x.n, 0);
  for (const x of seats.slice().sort((a, b) => b.r - a.r || AXIS.indexOf(a.i) - AXIS.indexOf(b.i))) {
    if (left <= 0) break;
    x.n++;
    left--;
  }
  const out: Partial<Record<Ideology, number>> = {};
  for (const x of seats) if (x.n > 0) out[x.i] = x.n;
  return out;
}

// ---------------------------------------------------------------------------------------------- cabinets

export interface CoalitionOption {
  parties: Ideology[];
  seats: number;
  majority: boolean;
}

/**
 * Pure: who could govern. Minimal winning coalitions contiguous on the left–right axis (removing a party at either end
 * loses the majority), the largest party's first, fewest partners and narrowest majority first; then minority cabinets
 * of the two largest parties.
 */
export function coalitionOptions(p: Parliament): CoalitionOption[] {
  const present = AXIS.filter((i) => (p.seats[i] ?? 0) > 0);
  const largest = present.slice().sort((a, b) => (p.seats[b] ?? 0) - (p.seats[a] ?? 0) || AXIS.indexOf(a) - AXIS.indexOf(b));
  const out: CoalitionOption[] = [];
  for (let a = 0; a < present.length; a++)
    for (let b = a; b < present.length; b++) {
      const win = present.slice(a, b + 1);
      const n = seatsOf(p, win);
      if (n <= 50) continue;
      if (win.length > 1 && (seatsOf(p, win.slice(1)) > 50 || seatsOf(p, win.slice(0, -1)) > 50)) continue;
      // the leader is the biggest party of the coalition
      const lead = win.slice().sort((x, y) => (p.seats[y] ?? 0) - (p.seats[x] ?? 0) || AXIS.indexOf(x) - AXIS.indexOf(y));
      out.push({ parties: lead, seats: n, majority: true });
    }
  // the largest party's coalitions first; then the fewest partners and the narrowest majority (no seat to spare)
  out.sort((x, y) => Number(y.parties.includes(largest[0])) - Number(x.parties.includes(largest[0])) || x.parties.length - y.parties.length || x.seats - y.seats || AXIS.indexOf(x.parties[0]) - AXIS.indexOf(y.parties[0]));
  for (const party of largest.slice(0, 2)) if (!out.some((o) => o.parties.length === 1 && o.parties[0] === party)) out.push({ parties: [party], seats: p.seats[party] ?? 0, majority: (p.seats[party] ?? 0) > 50 });
  return out.slice(0, 5);
}

export function cabinetName(parties: Ideology[]): string {
  return parties.map((x) => PARTY_PT[x]).join(' + ');
}

/** Install a cabinet: ruling ideology, a new head of government when the leading party changes. */
export function formCabinet(ctx: Ctx, id: StateId, parties: Ideology[], reason: string, quiet = false): void {
  const st = ctx.s.states[id];
  const p = st.parliament;
  if (!p || !parties.length) return;
  const leaderChanged = p.cabinet[0] !== parties[0];
  p.cabinet = parties.slice();
  p.pending = undefined;
  st.rulingIdeology = parties[0];
  if (leaderChanged && !quiet) {
    const old = st.headOfGovernment ? ctx.s.characters[st.headOfGovernment] : undefined;
    const hog = generateCharacter(ctx, { state: id, role: 'head_of_government', culture: st.primaryCulture, religion: st.stateReligion, ideology: parties[0], minAge: 40, maxAge: 68 });
    if (old && !old.died) old.role = 'minister';
    st.headOfGovernment = hog.id;
  }
  if (!quiet) {
    const n = cabinetSeats(p);
    const text = `${st.name}: novo gabinete ${cabinetName(parties)} (${n} de 100 cadeiras${n > 50 ? '' : ', minoria'}), ${reason}.`;
    if (ctx.isPlayer(id) || st.tier === 'great_power') ctx.chronicle('regime.change', [id], text, { cabinet: parties }, ctx.isPlayer(id) ? 2 : 1);
    if (ctx.isPlayer(id)) ctx.ticker(text, { kind: 'state', id }, 2);
  }
}

/** Remove any open "who governs" choice of the player. */
function clearFormationEvent(ctx: Ctx, id: StateId): void {
  ctx.s.pendingEvents = ctx.s.pendingEvents.filter((pe) => !(pe.event.id === 'system.cabinet' && pe.event.target === id));
}

/** The chamber needs a government: by itself (AI, autopilot, a party with a majority) or by the player's choice. */
function needGovernment(ctx: Ctx, id: StateId, reason: string, initial = false): void {
  const st = ctx.s.states[id];
  const p = st.parliament!;
  const opts = coalitionOptions(p);
  const ownMajority = opts.find((o) => o.parties.length === 1 && o.majority);
  const playerChooses = ctx.isPlayer(id) && !ctx.s.settings.autoPolitics && !initial && !ownMajority;
  if (!playerChooses) {
    // at the start the historical government stays if it can (the ruling ideology in the content)
    const keep = initial ? opts.find((o) => o.parties.includes(st.rulingIdeology)) : undefined;
    const pick = ownMajority ?? keep ?? opts[0];
    if (pick) formCabinet(ctx, id, keep && initial ? [st.rulingIdeology, ...keep.parties.filter((x) => x !== st.rulingIdeology)] : pick.parties, reason, initial);
    return;
  }
  p.pending = true;
  clearFormationEvent(ctx, id);
  const seats = AXIS.filter((i) => p.seats[i]).map((i) => `${PARTY_PT[i]} ${p.seats[i]}`).join(', ');
  pushSystemEvent(ctx, id, {
    id: 'system.cabinet',
    kind: 'twist',
    title: 'Quem forma o governo?',
    text: `${reason[0].toUpperCase()}${reason.slice(1)}. A câmara: ${seats}. Nenhum partido tem maioria sozinho. Cabe a você chamar quem forma o gabinete; uma minoria governa, mas cai com facilidade.`,
    image: 'parliament',
    expiresInTurns: ctx.bal.parliament.formationExpiry,
    choices: opts.map((o, i) => ({ id: `c:${o.parties.join('+')}`, label: `${cabinetName(o.parties)} (${o.seats} cadeiras${o.majority ? '' : ', minoria'})`, effects: [], default: i === 0 })),
  });
}

/** Hold an election now. */
export function holdElection(ctx: Ctx, id: StateId, reason: string, rng: Rng, initial = false): void {
  const st = ctx.s.states[id];
  const b = ctx.bal.parliament;
  const p: Parliament = st.parliament ?? { seats: {}, cabinet: [], lastElection: ctx.turn, nextElection: ctx.turn };
  st.parliament = p;
  const vs = voteShares(ctx, id);
  const shares = { ...vs.shares };
  // the starting chamber leans to the government in office (history), then chance
  if (initial) shares[st.rulingIdeology] += 0.1;
  for (const i of AXIS) shares[i] *= rng.range(0.85, 1.15);
  const total = AXIS.reduce((t, i) => t + shares[i], 0) || 1;
  for (const i of AXIS) shares[i] /= total;
  if (!initial) p.previous = { ...p.seats };
  p.seats = toSeats(shares, b.seatExponent);
  p.lastElection = ctx.turn;
  const interval = (b.interval as Record<string, number>)[st.government] ?? 48;
  p.nextElection = ctx.turn + (initial ? 1 + rng.int(interval) : interval);
  p.backed = undefined;
  // a cabinet party that lost every seat leaves the government
  p.cabinet = p.cabinet.filter((x) => (p.seats[x] ?? 0) > 0);
  if (!initial) {
    const top = AXIS.filter((i) => p.seats[i]).sort((a, c) => (p.seats[c] ?? 0) - (p.seats[a] ?? 0))[0];
    const text = `Eleições em ${st.name}: ${AXIS.filter((i) => p.seats[i]).map((i) => `${PARTY_PT[i]} ${p.seats[i]}`).join(', ')}. ${top ? `${PARTY_PT[top]} à frente.` : ''}`;
    if (ctx.isPlayer(id) || st.tier === 'great_power') ctx.chronicle('news', [id], text, { election: true, seats: p.seats }, ctx.isPlayer(id) ? 2 : 1);
    if (ctx.isPlayer(id)) {
      ctx.ticker(text, { kind: 'state', id }, 2, true);
      ctx.s.director.pendingTriggers.push({ kind: 'election', turn: ctx.turn, detail: top });
    }
  }
  // the old cabinet stays if it is still the natural majority of the new chamber
  if (!initial && p.cabinet.length && cabinetSeats(p) > 50) {
    const first = coalitionOptions(p)[0];
    if (first?.majority && first.parties.slice().sort().join('+') === p.cabinet.slice().sort().join('+')) return;
  }
  needGovernment(ctx, id, initial ? 'primeira legislatura' : 'depois das eleições', initial);
}

/** Every state with a constitution gets a chamber at the start (and when its regime becomes constitutional). */
export function initParliaments(ctx: Ctx): void {
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (hasParliament(st.government) && !st.parliament && st.tier !== 'insurgent') holdElection(ctx, id, '', ctx.rng(`parliament-init/${id}`), true);
  }
}

/** Monthly: chambers come and go with regimes; elections when due; minority cabinets may fall. */
export function parliamentMonthly(ctx: Ctx): void {
  const b = ctx.bal.parliament;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent') continue;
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
    // a minority cabinet (or one in a deep crisis) may lose a vote of confidence
    const minority = cabinetSeats(p) <= 50;
    const fall = (minority ? b.minorityFall : 0) + (st.stability < -40 ? b.unstableFall : 0);
    if (fall > 0 && rng.chance(fall)) {
      const old = cabinetName(p.cabinet);
      if (ctx.isPlayer(id)) ctx.ticker(`O gabinete ${old} perde a confiança da câmara e cai.`, { kind: 'state', id }, 2, true);
      p.cabinet = [];
      needGovernment(ctx, id, `o gabinete ${old} caiu`);
    }
  }
}

/** Player: early elections. */
export function dissolveParliament(ctx: Ctx, id: StateId): string | null {
  const st = ctx.s.states[id];
  const p = st.parliament;
  if (!p) return 'Não há parlamento.';
  const wait = ctx.bal.parliament.dissolveAfterMonths - (ctx.turn - p.lastElection);
  if (wait > 0) return `A câmara foi eleita há pouco: espere mais ${wait} mês(es).`;
  if (p.pending) return 'Escolha primeiro quem forma o governo.';
  st.stability = clamp(st.stability + ctx.bal.parliament.dissolveStability, -100, 100);
  holdElection(ctx, id, 'eleições antecipadas', ctx.rng(`parliament-dissolve/${id}`));
  return null;
}

/** Player: name a cabinet (when a choice is open, or — in a constitutional monarchy — by dismissing the current one). */
export function chooseCabinet(ctx: Ctx, id: StateId, parties: Ideology[]): string | null {
  const st = ctx.s.states[id];
  const p = st.parliament;
  if (!p) return 'Não há parlamento.';
  const key = parties.join('+');
  const opt = coalitionOptions(p).find((o) => o.parties.join('+') === key);
  if (!opt) return 'Esse gabinete não tem como se formar com esta câmara.';
  if (!p.pending) {
    if (st.government !== 'constitutional_monarchy') return 'Num regime parlamentar, só a câmara derruba o gabinete; convoque eleições.';
    if (p.cabinet.join('+') === key) return 'Esse já é o gabinete.';
    const wait = ctx.bal.parliament.dismissCooldownMonths - (ctx.turn - (p.lastDismissal ?? -999));
    if (wait > 0) return `A coroa trocou de gabinete há pouco: espere mais ${wait} mês(es).`;
    p.lastDismissal = ctx.turn;
    st.stability = clamp(st.stability + ctx.bal.parliament.dismissStability, -100, 100);
  }
  clearFormationEvent(ctx, id);
  formCabinet(ctx, id, opt.parties, p.pending ? 'chamado pela coroa' : 'nomeado pela coroa');
  return null;
}

/** Player: official candidates for one party at the next election (money and legitimacy). */
export function backParty(ctx: Ctx, id: StateId, party: Ideology): string | null {
  const st = ctx.s.states[id];
  const p = st.parliament;
  if (!p) return 'Não há parlamento.';
  if (p.backed) return `Já há candidatos oficiais (${PARTY_PT[p.backed]}) para a próxima eleição.`;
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
  const parties = choiceId.slice(2).split('+') as Ideology[];
  const p = ctx.s.states[id]?.parliament;
  if (!p) return;
  const opt = coalitionOptions(p).find((o) => o.parties.join('+') === parties.join('+')) ?? coalitionOptions(p)[0];
  if (opt) formCabinet(ctx, id, opt.parties, 'chamado pela chefia de Estado');
}

// ---------------------------------------------------------------------------------------------- votes on reforms

/** How each party stands on a liberal reform (+1 for, −1 against); revoking flips it. */
function stance(party: Ideology, reform: ReformId): number {
  const base: Record<Ideology, number> = { reactionary: -1, clerical: -0.5, conservative: -0.5, nationalist: 0, liberal: 1, radical: 1, socialist: 1 };
  const over: Partial<Record<ReformId, Partial<Record<Ideology, number>>>> = {
    suffrage: { liberal: 0.5, clerical: 0, nationalist: 0.5, conservative: -1 },
    labor_laws: { liberal: -0.5, radical: 0.5, socialist: 1, clerical: 0.5, conservative: 0, nationalist: 0, reactionary: -0.5 },
    public_education: { clerical: -1, conservative: 0, nationalist: 0.5 },
    religious_tolerance: { clerical: -1, reactionary: -1, nationalist: -0.5, conservative: -0.5 },
    regional_autonomy: { nationalist: -1, liberal: 0, radical: 0.5, conservative: -0.5, clerical: 0.5, reactionary: 0, socialist: 0 },
    serfdom_abolition: { conservative: 0, nationalist: 0.5, clerical: 0 },
    constitution: { nationalist: 0.5 },
  };
  return over[reform]?.[party] ?? base[party];
}

export interface ReformVote {
  yes: number;
  no: number;
  parties: { party: Ideology; name: string; seats: number; vote: 'yes' | 'no' | 'split' }[];
  chance: number;
}

/** Pure: how the chamber would vote a reform the government proposes (cabinet parties follow the whip unless strongly against). */
export function reformVote(ctx: Ctx, id: StateId, reform: ReformId, dir: 1 | -1): ReformVote | null {
  const p = ctx.s.states[id]?.parliament;
  if (!p) return null;
  let yes = 0;
  let no = 0;
  const parties: ReformVote['parties'] = [];
  for (const party of AXIS) {
    const seats = p.seats[party] ?? 0;
    if (!seats) continue;
    const s = stance(party, reform) * dir;
    const vote: 'yes' | 'no' | 'split' = s > 0 || (p.cabinet.includes(party) && s >= -0.5) ? 'yes' : s < 0 ? 'no' : 'split';
    if (vote === 'yes') yes += seats;
    else if (vote === 'no') no += seats;
    else {
      yes += seats / 2;
      no += seats / 2;
    }
    parties.push({ party, name: PARTY_PT[party], seats, vote });
  }
  const chance = clamp(0.5 + (yes - 50) / 14, 0.05, 0.95);
  return { yes: Math.round(yes), no: Math.round(no), parties, chance };
}

/** Movements whose party governs are channelled into politics. */
export function represented(st: { parliament?: Parliament }, kind: string, goal?: string): boolean {
  const c = st.parliament?.cabinet ?? [];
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
