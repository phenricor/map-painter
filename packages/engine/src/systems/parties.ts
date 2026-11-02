import { warnSplit } from './internal';
// Spec 0.17.0 Parte A: living parties. A party keeps its own platform (par-1) and reviews it once a year by what
// happened to the country (par-2); its leader has a loyalty and a temper (par-3); it has a moderate and a hard wing and
// a cohesion that splits it below a line, or merges two small ones (par-4); its discipline follows the cohesion and
// each wing votes for itself (par-5); and the player's own party may refuse a bill against its platform (par-6).
// Every state with a chamber plays by these rules (ai-1); the yearly parts run in January.
import { rivalsOf } from './rivals';
import { governmentYearly } from './government';
import type { Bill, GroupType, Ideology, LawId, Party, PartyPlatform, StateId } from '@mp/shared';
import { GROUP_TYPES, LAW_IDS } from '@mp/shared';
import type { Ctx } from '../ctx';
import { idealOf, lawLevel, legalParties, newParty, partyById } from './factions';
import { lawDef, lawMax, lawMin, typeIdeal } from './lawbook';
import { groupOf } from './population';
import { strengthRatio } from './rank';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** the families on the left–right axis (parliament.ts AXIS) */
export const AXIS_POS: Record<Ideology, number> = { reactionary: 0, clerical: 1, conservative: 2, nationalist: 3, liberal: 4, radical: 5, socialist: 6 };
/** the hard wing that leaves, by family: its name in the chamber */
const HARD_PT: Record<Ideology, { adj: string; plural: string }> = {
  reactionary: { adj: 'Ultramontano', plural: 'Ultramontanos' },
  clerical: { adj: 'Integrista', plural: 'Integristas' },
  conservative: { adj: 'Ultra', plural: 'Ultras' },
  nationalist: { adj: 'Irredentista', plural: 'Irredentistas' },
  liberal: { adj: 'Exaltado', plural: 'Exaltados' },
  radical: { adj: 'Jacobino', plural: 'Jacobinos' },
  socialist: { adj: 'Revolucionário', plural: 'Revolucionários' },
};

// ------------------------------------------------------------------------------------------------ par-1 platform

/** Pure: what a party's base wants (the clout-weighted mean of its groups' ideals), before the leader and the years */
export function platformFromBase(ctx: Ctx, id: StateId, base: Partial<Record<GroupType, number>>): PartyPlatform {
  const P = ctx.s.states[id]?.politics;
  const laws: PartyPlatform['laws'] = {};
  for (const law of LAW_IDS) {
    const cur = lawLevel(ctx, id, law);
    let wsum = 0;
    let wi = 0;
    let wt = 0;
    for (const t of GROUP_TYPES) {
      const share = base[t] ?? 0;
      if (share <= 0) continue;
      const clout = P ? P.groups.filter((g) => g.type === t && !g.banned).reduce((a, g) => a + g.clout, 0) : 10;
      const w = share * Math.max(1, clout);
      const g = P?.groups.find((x) => x.type === t);
      const [ideal0, weight] = typeIdeal(t, law);
      const ideal = g ? idealOf(g, law, cur) : ideal0;
      wsum += w;
      wi += w * weight * ideal;
      wt += w * weight;
    }
    if (!wsum || wt / wsum < 0.05) continue;
    // a level, an option on the law's axis (the mean of the base, rounded)
    laws[law] = [clamp(Math.round(wi / wt), lawMin(law), lawMax(law)), r2(wt / wsum)];
  }
  const fp = laws.foreign_policy?.[0] ?? 1;
  const col = laws.colonies?.[0] ?? 1;
  void r1;
  return { laws, war: r1(clamp(fp - 1, -2, 2)), affinity: {}, colonial: r1(clamp((col - 1.5) / 1.5, -1, 1)) };
}

/** Pure: a party's platform (stored; a party from an old save reads its base's) */
export function platformOf(ctx: Ctx, id: StateId, p: Party): PartyPlatform {
  return p.platform ?? platformFromBase(ctx, id, p.base);
}

/** the hard wing's wish on a law: one level further in the party's direction, cared for more */
export function wingIdeal(law: LawId, ideal: number, hard: boolean): number {
  if (!hard) return ideal;
  const mid = (lawMin(law) + lawMax(law)) / 2;
  const dir = ideal > mid + 0.25 ? 1 : ideal < mid - 0.25 ? -1 : 0;
  return clamp(ideal + dir, lawMin(law), lawMax(law));
}

/** Pure: what a law change is worth to a party (or its hard wing), from the platform: weight × the distance gained */
export function platformValue(ctx: Ctx, id: StateId, p: Party, law: LawId, from: number, to: number, hard = false): number {
  const e = platformOf(ctx, id, p).laws[law];
  if (!e) return 0;
  const ideal = wingIdeal(law, e[0], hard);
  const w = e[1] * (hard ? ctx.bal.parties.hardWeight : 1);
  return w * (Math.abs(from - ideal) - Math.abs(to - ideal));
}

/** the war stance as the foreign-policy level a party would choose (the old idealForeign scale) */
export function warIdeal(ctx: Ctx, id: StateId, p: Party): number {
  return platformOf(ctx, id, p).war + 1;
}

/** par-1: the starting affinities, from generic data (religion, culture, rivals, lost land, the ruling family) */
function startAffinity(ctx: Ctx, id: StateId, p: Party): Partial<Record<StateId, number>> {
  const st = ctx.s.states[id];
  const a = ctx.bal.parties.affinity;
  const cands = new Set<StateId>([...ctx.neighbors(id), ...rivalsOf(ctx, id), ...Object.keys(st.revanchism ?? {})]);
  for (const x of ctx.liveStates()) if (ctx.s.states[x].tier === 'great_power') cands.add(x);
  cands.delete(id);
  const myGroup = groupOf(ctx, st.primaryCulture);
  const scores: [StateId, number][] = [];
  for (const x of [...cands].sort()) {
    const o = ctx.s.states[x];
    if (!o || o.dead || o.tier === 'insurgent' || o.flags.native !== undefined) continue;
    let v = 0;
    if (o.stateReligion === st.stateReligion) v += a.religion;
    if (myGroup && groupOf(ctx, o.primaryCulture) === myGroup) v += a.culture;
    if (o.rulingIdeology === p.ideology) v += a.family;
    if (rivalsOf(ctx, id).includes(x)) v += a.rival;
    if ((st.revanchism?.[x] ?? 0) > 0) v += a.lostLand;
    if ((p.ideology === 'conservative' || p.ideology === 'clerical' || p.ideology === 'reactionary') && o.tier === 'great_power' && o.stateReligion === st.stateReligion && o.rulingIdeology !== 'liberal' && o.rulingIdeology !== 'radical') v += a.protector / 2;
    if (Math.abs(v) >= 8) scores.push([x, clamp(v, -a.cap, a.cap)]);
  }
  scores.sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]) || (x[0] < y[0] ? -1 : 1));
  return Object.fromEntries(scores.slice(0, a.max));
}

/** par-1/par-3/par-4: a party gets its platform, wings, cohesion and leader traits once (at birth, or from an old save) */
export function ensureParty(ctx: Ctx, id: StateId, p: Party): void {
  if (p.platform && p.cohesion !== undefined) return;
  const b = ctx.bal.parties;
  const rng = ctx.rng(`parties/found/${p.id}`);
  if (!p.platform) {
    const pl = platformFromBase(ctx, id, p.base);
    // par-3: the leader bends the platform a level on two laws the party cares about, and maybe the war stance
    const cares = (Object.keys(pl.laws) as LawId[]).filter((l) => (pl.laws[l]![1] ?? 0) >= 0.4).sort();
    for (let k = 0; k < 2 && cares.length; k++) {
      const law = cares.splice(rng.int(cares.length), 1)[0];
      const e = pl.laws[law]!;
      e[0] = clamp(e[0] + (rng.chance(0.5) ? 1 : -1), lawMin(law), lawMax(law));
    }
    if (rng.chance(0.3)) pl.war = r1(clamp(pl.war + (rng.chance(0.5) ? 0.5 : -0.5), -2, 2));
    pl.affinity = startAffinity(ctx, id, p);
    pl.reviewed = ctx.turn;
    p.platform = pl;
  }
  if (p.hard === undefined) {
    const extreme = Math.abs(AXIS_POS[p.ideology] - 3) / 3;
    p.hard = r2(clamp(b.hardMin + (b.hardMax - b.hardMin) * extreme + (rng.next() - 0.5) * 0.1, 0.1, 0.6));
  }
  p.cohesion ??= b.cohesionStart;
  p.loyalty ??= Math.round(clamp(30 + rng.next() * 50 + (p.trust - 50) / 5, 0, 100));
  p.temper ??= Math.round(20 + rng.next() * 60);
}

export function ensureAllParties(ctx: Ctx, id: StateId): void {
  for (const p of ctx.s.states[id]?.politics?.parties ?? []) if (!p.banned) ensureParty(ctx, id, p);
}

// ------------------------------------------------------------------------------------------------ par-5 discipline

/** discipline of a party for the government's bills: disciplineMax × cohesion / 100 */
export function disciplineOf(ctx: Ctx, p: Party): number {
  return Math.round((ctx.bal.parties.disciplineMax * (p.cohesion ?? ctx.bal.parties.cohesionStart)) / 100);
}

/** the hard wing's seats (at least one seat in each wing, or the whole party votes as one) */
export function wingSeats(p: Party, seats: number): { moderate: number; hard: number } {
  const hard = Math.round(seats * (p.hard ?? 0));
  if (seats < 2 || hard < 1 || hard >= seats) return { moderate: seats, hard: 0 };
  return { moderate: seats - hard, hard };
}

/** par-3: the leader's term on the government's bills: a disloyal leader pulls the party away */
export function leaderTerm(ctx: Ctx, p: Party): number {
  return Math.round(((p.loyalty ?? 50) - 50) / 50 * ctx.bal.parties.leaderTerm);
}

// ------------------------------------------------------------------------------------------------ par-6 the player's party

/** Pure: the chance (0..1) that a party breaks with the government over a bill worth `value` to it */
export function breakChance(ctx: Ctx, p: Party, value: number): number {
  const b = ctx.bal.parties;
  if (value > b.warnValue) return 0;
  return clamp((-value * b.breakFactor - (p.loyalty ?? 50) / 2 + (100 - p.trust) / 4) / 100, 0, 1);
}

/** Pure: the risk a law change carries with the player's preferred party (shown before the bill opens) */
export function ruptureRisk(ctx: Ctx, id: StateId, law: LawId, to: number): { party: string; name: string; value: number; chance: number } | null {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!P?.preferred || !st.parliament?.cabinet.includes(P.preferred)) return null;
  const p = partyById(ctx, P.preferred);
  if (!p) return null;
  const from = lawLevel(ctx, id, law);
  const value = platformValue(ctx, id, p, law, from, to);
  const chance = breakChance(ctx, p, value);
  if (value > ctx.bal.parties.warnValue) return null;
  return { party: p.id, name: p.short, value: r2(value), chance: r2(chance) };
}

/** par-6: in the month of the vote the preferred party answers a bill against its platform: follow, free or break */
export function partyAnswer(ctx: Ctx, id: StateId, b: Bill): Bill['answer'] | undefined {
  const st = ctx.s.states[id];
  const P = st.politics;
  if (!P?.preferred || !b.government || !b.law || !ctx.isPlayer(id) || b.answer) return b.answer;
  const p = partyById(ctx, P.preferred);
  if (!p || !st.parliament?.cabinet.includes(p.id)) return undefined;
  if (b.forced === p.id) return (b.answer = { party: p.id, choice: 'follow' });
  const from = lawLevel(ctx, id, b.law);
  const to = b.to ?? clamp(from + (b.dir ?? 0), lawMin(b.law), lawMax(b.law));
  const value = platformValue(ctx, id, p, b.law, from, to);
  if (value > ctx.bal.parties.warnValue) return undefined;
  const chance = breakChance(ctx, p, value);
  const r = ctx.rng(`parties/answer/${b.id}`).next();
  const choice: 'follow' | 'free' | 'break' = r < chance ? 'break' : r < Math.min(1, chance * 2 + 0.15) ? 'free' : 'follow';
  b.answer = { party: p.id, choice };
  if (choice === 'break') {
    st.parliament.cabinet = st.parliament.cabinet.filter((x) => x !== p.id);
    // it will not sit in a cabinet again for a while: the chamber has to find another government
    p.outUntil = ctx.turn + ctx.bal.parties.breakMonths;
    p.trust = clamp(p.trust + ctx.bal.parties.breakTrust, 0, 100);
    ctx.chronicle('news', [id], `${st.name}: ${p.name} rompe com o governo por causa de "${b.title}" e deixa o gabinete.`, { party: p.id, bill: b.id }, 3);
    ctx.ticker(`${p.short} rompem com o governo: "${b.title}" contraria a plataforma do partido. O gabinete perde o apoio deles.`, { kind: 'state', id }, 3, true);
  } else if (choice === 'free') ctx.ticker(`${p.short} liberam a bancada em "${b.title}": cada deputado vota como quiser.`, { kind: 'state', id }, 2);
  return b.answer;
}

/** par-6: "forçar o voto" — the party follows on this bill, at a price in trust and cohesion */
export function forceVote(ctx: Ctx, id: StateId, b: Bill): { ok: boolean; text: string } {
  const P = ctx.s.states[id]?.politics;
  const p = P?.preferred ? partyById(ctx, P.preferred) : undefined;
  if (!p || !b.law || b.result) return { ok: false, text: 'Não há partido a disciplinar nesta pauta.' };
  if (b.forced === p.id) return { ok: false, text: 'O voto já foi forçado.' };
  const f = ctx.bal.parties.force;
  p.trust = clamp(p.trust + f.trust, 0, 100);
  p.cohesion = clamp((p.cohesion ?? 70) + f.cohesion, 0, 100);
  b.forced = p.id;
  return { ok: true, text: `${p.short} vão votar com o governo nesta pauta (confiança ${f.trust}, coesão ${f.cohesion}).` };
}

// ------------------------------------------------------------------------------------------------ par-4 cohesion, splits, mergers

function addHistory(ctx: Ctx, p: Party, text: string): void {
  (p.history ??= []).push({ turn: ctx.turn, text });
  if (p.history.length > 8) p.history.splice(0, p.history.length - 8);
}

export function addCohesion(ctx: Ctx, p: Party, n: number): void {
  p.cohesion = clamp(Math.round((p.cohesion ?? ctx.bal.parties.cohesionStart) + n), 0, 100);
}

/** par-4: the hard wing leaves and founds its own party, with its seats and its platform */
export function splitParty(ctx: Ctx, id: StateId, pid: string): Party | null {
  const st = ctx.s.states[id];
  const P = st.politics;
  const p = partyById(ctx, pid);
  if (!P || !p || p.banned) return null;
  const b = ctx.bal.parties.split;
  const seats = st.parliament?.seats[p.id] ?? 0;
  const ws = wingSeats(p, seats);
  const fam = HARD_PT[p.ideology];
  const np = newParty(ctx, id, { slug: `${p.id.split('.').pop()}_${fam.plural.toLowerCase()}`, name: `${p.name} ${fam.adj}`, short: fam.plural, ideology: p.ideology, color: p.color, base: { ...p.base }, trust: Math.max(0, p.trust + b.trust) });
  // the new party carries the hard wing's platform
  const pl = platformOf(ctx, id, p);
  np.platform = {
    laws: Object.fromEntries(Object.entries(pl.laws).map(([l, e]) => [l, [wingIdeal(l as LawId, e![0], true), r2(e![1] * ctx.bal.parties.hardWeight)]])) as PartyPlatform['laws'],
    war: r1(clamp(pl.war + Math.sign(pl.war) * 0.5, -2, 2)),
    affinity: { ...pl.affinity },
    colonial: pl.colonial,
    reviewed: ctx.turn,
  };
  np.cohesion = b.newCohesion;
  np.hard = b.newHard;
  np.temper = Math.min(100, (p.temper ?? 50) + 20);
  np.loyalty = Math.max(0, (p.loyalty ?? 50) - 20);
  np.splitFrom = p.id;
  if (st.parliament && ws.hard > 0) {
    st.parliament.seats[p.id] = ws.moderate;
    st.parliament.seats[np.id] = ws.hard;
  }
  np.votes = r2((p.votes ?? 0) * (p.hard ?? 0.25));
  p.votes = r2((p.votes ?? 0) - (np.votes ?? 0));
  p.cohesion = b.keepCohesion;
  p.hard = b.keepHard;
  addHistory(ctx, p, `a ala dura saiu e fundou ${np.name}`);
  addHistory(ctx, np, `nasceu da cisão de ${p.name}`);
  ctx.s.stats.partySplits = (ctx.s.stats.partySplits ?? 0) + 1;
  const inGov = st.parliament?.cabinet.includes(p.id);
  const text = `${st.name}: cisão em ${p.name}. A ala dura sai e funda ${np.name}${ws.hard ? ` com ${ws.hard} cadeiras` : ''}.`;
  ctx.chronicle('news', [id], text, { party: p.id, split: np.id }, ctx.isPlayer(id) ? (inGov ? 3 : 2) : 1);
  if (ctx.isPlayer(id)) ctx.ticker(text, { kind: 'state', id }, inGov ? 3 : 2, !!inGov);
  return np;
}

/** par-4: two small parties of one family become one, with the bigger one's name */
function mergeParties(ctx: Ctx, id: StateId, a: Party, b: Party): void {
  const st = ctx.s.states[id];
  const P = st.politics!;
  const sa = st.parliament?.seats[a.id] ?? 0;
  const sb = st.parliament?.seats[b.id] ?? 0;
  const [big, small] = sa >= sb ? [a, b] : [b, a];
  if (st.parliament) {
    st.parliament.seats[big.id] = sa + sb;
    delete st.parliament.seats[small.id];
    if (st.parliament.cabinet.includes(small.id)) st.parliament.cabinet = st.parliament.cabinet.filter((x) => x !== small.id).concat(st.parliament.cabinet.includes(big.id) ? [] : [big.id]);
    if (st.parliament.backed === small.id) st.parliament.backed = big.id;
  }
  const pb = platformOf(ctx, id, big);
  const ps = platformOf(ctx, id, small);
  const k = sa + sb ? Math.min(sa, sb) / (sa + sb) : 0.5;
  for (const law of Object.keys(ps.laws) as LawId[]) {
    const e = pb.laws[law];
    const f = ps.laws[law]!;
    pb.laws[law] = e ? [r1(e[0] * (1 - k) + f[0] * k), r2(e[1] * (1 - k) + f[1] * k)] : [f[0], r2(f[1] * k)];
  }
  big.platform = pb;
  big.cohesion = Math.min(big.cohesion ?? 70, small.cohesion ?? 70);
  big.votes = r2((big.votes ?? 0) + (small.votes ?? 0));
  P.parties = P.parties.filter((x) => x.id !== small.id);
  if (P.preferred === small.id) P.preferred = big.id;
  addHistory(ctx, big, `absorveu ${small.name}`);
  ctx.s.stats.partyMergers = (ctx.s.stats.partyMergers ?? 0) + 1;
  ctx.chronicle('news', [id], `${st.name}: ${small.name} se funde a ${big.name}.`, { party: big.id, merged: small.id }, ctx.isPlayer(id) ? 2 : 1);
}

/** par-3: a new leader, from the larger wing; redraws one or two laws of the platform */
export function changeLeader(ctx: Ctx, id: StateId, p: Party, why: string): void {
  const rng = ctx.rng(`parties/leader/${p.id}/${ctx.turn}`);
  p.loyalty = Math.round(clamp(25 + rng.next() * 55 + (p.trust - 50) / 5, 0, 100));
  p.temper = Math.round(15 + rng.next() * 70);
  p.leader = undefined;
  p.defeats = 0;
  const pl = platformOf(ctx, id, p);
  const hardLed = (p.hard ?? 0) >= 0.5;
  const laws = (Object.keys(pl.laws) as LawId[]).filter((l) => pl.laws[l]![1] >= 0.4).sort();
  const n = 1 + (rng.chance(0.5) ? 1 : 0);
  const moved: string[] = [];
  for (let k = 0; k < n && laws.length; k++) {
    const law = laws.splice(rng.int(laws.length), 1)[0];
    const e = pl.laws[law]!;
    // the hard wing's direction when it leads; otherwise a side, or the other when the first is at the end of the axis
    const first = hardLed ? Math.sign(wingIdeal(law, e[0], true) - e[0]) || 1 : rng.chance(0.5) ? 1 : -1;
    const d = [first, -first].find((x) => e[0] + x >= lawMin(law) && e[0] + x <= lawMax(law));
    if (d) {
      e[0] += d;
      moved.push(lawDef(law).name.toLowerCase());
    }
  }
  p.platform = pl;
  const text = `${p.name} troca de líder (${why})${moved.length ? `; a nova direção revê ${moved.join(' e ')}` : ''}.`;
  addHistory(ctx, p, text);
  const st = ctx.s.states[id];
  if (ctx.isPlayer(id)) ctx.ticker(`${st.name}: ${text}`, { kind: 'state', id }, st.parliament?.cabinet.includes(p.id) ? 2 : 1);
}

/** par-3/par-4: after an election, the parties that lost a third of their seats lose cohesion; two defeats in a row change the leader */
export function partiesAfterElection(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const pm = st.parliament;
  if (!pm?.previous) return;
  const c = ctx.bal.parties.cohesion;
  const top = Object.keys(pm.seats).sort((a, b) => (pm.seats[b] ?? 0) - (pm.seats[a] ?? 0) || (a < b ? -1 : 1))[0];
  for (const p of legalParties(ctx, id)) {
    const before = pm.previous[p.id] ?? 0;
    const now = pm.seats[p.id] ?? 0;
    if (before > 0 && now <= before * (1 - c.badElectionLoss)) addCohesion(ctx, p, c.badElection);
    else if (p.id === top || now > before) addCohesion(ctx, p, c.goodElection);
    p.defeats = now < before ? (p.defeats ?? 0) + 1 : 0;
    if (p.defeats >= ctx.bal.parties.leaderDefeats) changeLeader(ctx, id, p, 'duas derrotas seguidas');
  }
}

// ------------------------------------------------------------------------------------------------ par-2 yearly review

/** par-2: the year's triggers move the platform (at most 1 level a law, 2 laws a year); each change is a line */
function reviewPlatform(ctx: Ctx, id: StateId, p: Party): void {
  const st = ctx.s.states[id];
  const pl = platformOf(ctx, id, p);
  const rv = ctx.bal.parties.review;
  const af = ctx.bal.parties.affinity;
  const cab = st.parliament?.cabinet.includes(p.id) ?? false;
  const start = Object.fromEntries(Object.entries(pl.laws).map(([l, e]) => [l, e![0]])) as Partial<Record<LawId, number>>;
  const right = p.ideology === 'nationalist' || p.ideology === 'conservative' || p.ideology === 'reactionary';
  const lines: string[] = [];
  const moves = new Map<LawId, number>();
  const want = (law: LawId, d: number) => {
    if (moves.size >= rv.maxLaws && !moves.has(law)) return;
    moves.set(law, clamp((moves.get(law) ?? 0) + d, -1, 1));
  };
  const setAff = (x: StateId, d: number) => {
    const cur = pl.affinity[x] ?? 0;
    pl.affinity[x] = clamp(cur + d, -af.cap, af.cap);
  };
  // a lost war: who supported it turns away from war
  const lost = st.flags.lost_war as number | undefined;
  if (lost !== undefined && ctx.turn - lost <= 12 && cab) {
    pl.war = r1(clamp(pl.war - 1, -2, 2));
    lines.push('depois da derrota, a guerra perdeu apoio');
  }
  // a hostile neighbour much stronger than us
  if (right)
    for (const n of ctx.neighbors(id).sort()) {
      if (ctx.relation(id, n) <= rv.hostile && strengthRatio(ctx, n, id) >= rv.strongerNeighbour) {
        pl.war = r1(clamp(pl.war + 0.5, -2, 2));
        setAff(n, -15);
        lines.push(`teme ${ctx.s.states[n].name} e pede armas`);
        break;
      }
    }
  // the nation remembers who took its land
  for (const [x, v] of Object.entries(st.revanchism ?? {}).sort()) if (v > 0 && ctx.s.states[x] && (pl.affinity[x] ?? 0) > af.invaded) setAff(x, af.invaded - (pl.affinity[x] ?? 0));
  // a crisis: protection for the industry and the land; labour laws for the workers
  if (ctx.s.worldFlags.crisis_active !== undefined) {
    if ((p.base.industry ?? 0) >= 0.4 || (p.base.landed ?? 0) >= 0.4) want('tariff', 1);
    if ((p.base.workers ?? 0) >= 0.4) want('labor_laws', 1);
    if (moves.size) lines.push('a crise econômica pede proteção');
  }
  // the base's own ideals move: the platform follows, a level at a time, with a quarter's chance a year
  const fresh = platformFromBase(ctx, id, p.base);
  const frng = ctx.rng(`parties/follow/${p.id}/${ctx.turn}`);
  for (const law of Object.keys(fresh.laws).sort() as LawId[]) {
    const e = pl.laws[law];
    const f = fresh.laws[law]!;
    if (e && f[0] !== e[0] && frng.chance(ctx.bal.parties.review.follow)) want(law, Math.sign(f[0] - e[0]));
  }
  for (const [law, d] of moves) {
    const e = pl.laws[law];
    if (!e || !d) continue;
    e[0] = clamp(e[0] + d, lawMin(law), lawMax(law));
  }
  // at most one level a law in a year, whatever moved it
  for (const law of Object.keys(pl.laws) as LawId[]) {
    const s0 = start[law];
    const e = pl.laws[law]!;
    if (s0 !== undefined) e[0] = clamp(e[0], s0 - 1, s0 + 1);
  }
  // at most 4 affinities: the weakest go
  const aff = Object.entries(pl.affinity).filter(([, v]) => Math.abs(v ?? 0) >= 5).sort((x, y) => Math.abs(y[1]!) - Math.abs(x[1]!) || (x[0] < y[0] ? -1 : 1));
  pl.affinity = Object.fromEntries(aff.slice(0, af.max));
  pl.reviewed = ctx.turn;
  p.platform = pl;
  if (lines.length) {
    const text = `${p.name}: ${lines.join('; ')}.`;
    addHistory(ctx, p, lines.join('; '));
    if (ctx.isPlayer(id)) ctx.chronicle('news', [id], text, { party: p.id, platform: true }, 1);
  }
}

// ------------------------------------------------------------------------------------------------ the month

/** monthly: wear, splits, the leader's death; in January the review, the yearly cohesion, mergers and challenges */
export function partiesMonthly(ctx: Ctx): void {
  const yearly = ctx.date.month === 1;
  const b = ctx.bal.parties;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    const P = st.politics;
    if (!P || !st.parliament) continue;
    ensureAllParties(ctx, id);
    const cab = st.parliament.cabinet;
    const rng = ctx.rng(`parties/${id}`);
    for (const p of legalParties(ctx, id)) {
      if (cab.includes(p.id)) p.govSince ??= ctx.turn;
      else p.govSince = undefined;
      const leader = p.leader ? ctx.s.characters[p.leader] : undefined;
      if (leader?.died) changeLeader(ctx, id, p, `morte de ${leader.name}`);
    }
    // par-4: a party under the line may split, a month at a time
    for (const p of legalParties(ctx, id).slice()) {
      if ((p.cohesion ?? 100) < b.split.below && (st.parliament.seats[p.id] ?? 0) >= 4 && rng.chance(b.split.chance) && !warnSplit(ctx, id, p)) splitParty(ctx, id, p.id);
    }
    if (!yearly) continue;
    governmentYearly(ctx, id);
    const c = b.cohesion;
    const fams = cab.map((x) => partyById(ctx, x)?.ideology).filter((x): x is Ideology => !!x);
    for (const p of legalParties(ctx, id)) {
      const reviewedBefore = p.platform?.reviewed ?? ctx.turn;
      const before = JSON.stringify(p.platform?.laws ?? {});
      reviewPlatform(ctx, id, p);
      const changed = before !== JSON.stringify(p.platform?.laws ?? {});
      if (cab.includes(p.id)) {
        if (fams.some((f) => Math.abs(AXIS_POS[f] - AXIS_POS[p.ideology]) >= 3)) addCohesion(ctx, p, c.coalitionOpposite);
        if (p.govSince !== undefined && ctx.turn - p.govSince > c.wearAfterYears * 12) addCohesion(ctx, p, c.wear);
      } else if (!changed && ctx.turn - reviewedBefore >= 11) addCohesion(ctx, p, c.opposition);
      // par-3: an internal challenge when the party is divided
      if ((p.cohesion ?? 100) < b.leaderChallenge.below && rng.chance(b.leaderChallenge.chance)) changeLeader(ctx, id, p, 'desafio interno');
    }
    // par-4: two small parties of a family merge
    const m = b.merge;
    const legal = legalParties(ctx, id);
    for (let i = 0; i < legal.length; i++)
      for (let j = i + 1; j < legal.length; j++) {
        const x = legal[i];
        const y = legal[j];
        const sx = st.parliament.seats[x.id] ?? 0;
        const sy = st.parliament.seats[y.id] ?? 0;
        if (x.ideology === y.ideology && sx < m.eachBelow && sy < m.eachBelow && sx + sy > m.togetherAbove && P.parties.includes(x) && P.parties.includes(y) && rng.chance(m.chance)) mergeParties(ctx, id, x, y);
      }
  }
}

/** a party voter's id for its hard wing in a bill */
export const HARD_SUFFIX = '#hard';
