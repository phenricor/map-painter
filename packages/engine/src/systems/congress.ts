// Concert of Europe and congresses (docs/03 § 5.4, docs/05 § 4) — menu version, no LLM required.
import type { Congress, CongressGuarantee, CongressProposal, DiploPlay, EffectExpr, StateId, War } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { applyEffects } from '../rules/effects';
import { concludePeace, desiredTerms, describeTerms, joinWar, sideOf } from './war';
import { regionOf } from './regions';
import { pushSystemEvent } from './events';
import { congressTemplates, proposeTemplate } from './congress-floor';
import { grantCb } from './diplomacy';

// ------------------------------------------------------------------ concert areas and cohesion
/** concert area of a region (regions.json `area`; Europe and the Near East form the European concert) */
export function areaOfRegion(ctx: Ctx, region: string): string {
  return ctx.content.regions.find((r) => r.id === region)?.area ?? 'europe';
}
export function areaOfState(ctx: Ctx, id: StateId): string {
  const cap = ctx.s.states[id]?.capital;
  return cap ? areaOfRegion(ctx, regionOf(ctx, cap)) : 'europe';
}
export const AREA_PT: Record<string, string> = { europe: 'Europa', americas: 'Américas', asia: 'Ásia', africa: 'África' };

/** cohesion of the powers in an area, 0..100: how much they still police the peace together */
export function cohesionOf(ctx: Ctx, area: string): number {
  const c = ctx.s.diplomacy.concert;
  return area === 'europe' ? c.cohesion : c.areas?.[area] ?? ctx.bal.congress.cohesionElsewhere;
}
export function addCohesion(ctx: Ctx, area: string, d: number): void {
  const c = ctx.s.diplomacy.concert;
  const v = clamp(Math.round((cohesionOf(ctx, area) + d) * 10) / 10, 0, 100);
  if (area === 'europe') {
    c.cohesion = v;
    c.active = v >= 30;
  } else (c.areas ??= {})[area] = v;
}

const ownersCache = new WeakMap<Ctx, Map<string, Set<StateId>>>();
/** states holding land in an area (built once per turn) */
function holdersOf(ctx: Ctx, area: string): Set<StateId> {
  let m = ownersCache.get(ctx);
  if (!m) {
    m = new Map();
    for (const pid of ctx.provinceIds()) {
      const a = areaOfRegion(ctx, regionOf(ctx, pid));
      if (!m.has(a)) m.set(a, new Set());
      m.get(a)!.add(ctx.s.provinces[pid].owner);
    }
    ownersCache.set(ctx, m);
  }
  return m.get(area) ?? new Set();
}

/** A vassal has no delegation: its overlord speaks for it (spec 0.5.0 vas-3). */
function seatOf(ctx: Ctx, id: StateId): StateId {
  const o = ctx.s.states[id]?.overlord;
  return o && ctx.exists(o) ? o : id;
}

/** seats: the great powers, the secondary powers that hold land in the area, and the parties themselves (a vassal
 * through its overlord) */
export function congressMembers(ctx: Ctx, area: string, parties: StateId[]): StateId[] {
  const out = new Set<StateId>(ctx.s.diplomacy.concert.members.filter((g) => ctx.exists(g)).map((g) => seatOf(ctx, g)));
  for (const x of holdersOf(ctx, area)) {
    const st = ctx.s.states[x];
    if (st && ctx.exists(x) && (st.tier === 'secondary' || st.tier === 'great_power') && !st.overlord && !st.flags.rebel) out.add(x);
  }
  for (const p of parties) if (ctx.exists(p) && ctx.s.states[p]?.tier !== 'insurgent') out.add(seatOf(ctx, p));
  return [...out].sort();
}

/** A delegation's weight in the vote: its prestige, plus the share of each vassal of it that the congress would
 * have seated (a party or the subject), whose seat it takes (spec 0.5.0 vas-3). */
export function delegationWeight(ctx: Ctx, m: StateId, c?: Pick<Congress, 'parties' | 'subject'>): number {
  const st = ctx.s.states[m];
  if (!st) return 0;
  let w = Math.max(5, st.prestige);
  const folded = new Set([...(c?.parties ?? []), ...(c?.subject ? [c.subject] : [])]);
  for (const v of folded) if (v !== m && ctx.s.states[v]?.overlord === m && ctx.exists(v)) w += Math.max(5, ctx.s.states[v].prestige) * ctx.bal.bonds.vassalPowerShare;
  return w;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const CITIES = ['Londres', 'Viena', 'Paris', 'Berlim', 'São Petersburgo', 'Constantinopla', 'Bruxelas', 'Haia', 'Genebra'];
function cityFor(ctx: Ctx, by: StateId): string {
  const cap = ctx.s.states[by]?.capital;
  const name = cap ? ctx.provinceName(cap) : '';
  return CITIES.includes(name) ? name : name || 'Viena';
}

export interface CongressSpec {
  topic: string;
  members: StateId[];
  convokedBy: StateId;
  kind: Congress['kind'];
  subject?: StateId;
  warId?: string;
  /** states the settlement would protect (guarantee) */
  parties?: StateId[];
  area?: string;
  refound?: boolean;
  /** kind 'union': the consented annexation under question (spec 0.5.0 con-6) */
  union?: Congress['union'];
}

export function convokeCongress(ctx: Ctx, spec: CongressSpec): Congress | undefined {
  const area = spec.area ?? areaOfState(ctx, spec.subject ?? spec.parties?.[0] ?? spec.convokedBy);
  const members = congressMembers(ctx, area, [...spec.members, ...(spec.parties ?? []), ...(spec.subject ? [spec.subject] : [])]);
  if (members.length < 2) return undefined;
  if (ctx.s.diplomacy.congresses.some((c) => c.status === 'open' && c.kind === spec.kind && c.subject === spec.subject && c.topic === spec.topic)) return undefined;
  const rng = ctx.rng(`congress/${spec.topic}`);
  const c: Congress = {
    id: ctx.uid('cg'),
    topic: spec.topic,
    city: cityFor(ctx, spec.convokedBy),
    convokedBy: spec.convokedBy,
    members,
    round: 1,
    rounds: 2 + rng.int(3),
    started: { ...ctx.date },
    status: 'open',
    kind: spec.kind,
    subject: spec.subject,
    proposals: [],
    warId: spec.warId,
    area,
    parties: spec.parties?.filter((p) => ctx.exists(p)).sort(),
    ...(spec.refound ? { refound: true } : {}),
    ...(spec.union ? { union: spec.union } : {}),
  };
  c.proposals = defaultProposals(ctx, c);
  ctx.s.diplomacy.congresses.push(c);
  ctx.s.stats.congresses++;
  ctx.chronicle('congress', members, `${ctx.stateName(spec.convokedBy)} convoca um congresso em ${c.city}: "${spec.topic}". Delegações de ${members.map((m) => ctx.stateName(m)).join(', ')}.`, { congress: c.id }, 3);
  if (members.includes(ctx.player) && !ctx.s.meta.observer) {
    ctx.out.interrupts.push(`Congresso de ${c.city}`);
    ctx.s.director.pendingTriggers.push({ kind: 'congress', turn: ctx.turn, detail: c.id });
    // the opening: who sits, what is on the table, what is at stake for the concert
    pushSystemEvent(ctx, ctx.player, {
      id: 'system.congress_open',
      kind: 'news',
      title: `Abre-se o Congresso de ${c.city}`,
      text: `Sob a presidência de ${ctx.stateName(spec.convokedBy)}, as delegações de ${members.map((m) => ctx.stateName(m)).join(', ')} se reúnem em ${c.city} para tratar de "${spec.topic}". Na mesa: ${c.proposals.map((p) => p.description).join('; ')}. A decisão sai em ${c.rounds} meses, por maioria ponderada pelo prestígio; votos se negociam nos corredores (painel do congresso), e a delegação pode ser retirada a qualquer momento.${c.parties?.length ? ' O acordo adotado será garantido pelas potências por dez anos.' : ''} Coesão do concerto: ${Math.round(cohesionOf(ctx, area))}.`,
      image: 'palace',
      choices: [{ id: 'attend', label: 'Enviar a delegação', effects: [], default: true }],
      anchors: [c.id],
      expiresInTurns: 3,
    });
  }
  return c;
}

/** land a state took from other states in the last ten years and does not yet hold as a core (a colony founded on
 * native land is not a conquest: nobody can ask for it back) */
export function recentAcquisitions(ctx: Ctx, subject: StateId): { pid: string; from: StateId }[] {
  const out: { pid: string; from: StateId }[] = [];
  for (const k of Object.keys(ctx.s.worldFlags).sort()) {
    if (!k.startsWith('acq:')) continue;
    const pid = k.slice(4);
    const [turnS, from, to] = String(ctx.s.worldFlags[k]).split(':');
    if (to !== subject || ctx.turn - Number(turnS) > 120) continue;
    const p = ctx.s.provinces[pid];
    if (p && p.owner === subject && !p.cores.includes(subject) && ctx.exists(from) && from !== subject && ctx.s.states[from].flags.native === undefined) out.push({ pid, from });
  }
  return out;
}

function defaultProposals(ctx: Ctx, c: Congress): CongressProposal[] {
  const props: CongressProposal[] = [];
  const add = (by: StateId, description: string, effects: EffectExpr[], just = false, motion = false) => props.push({ id: `${c.id}_p${props.length + 1}`, by, description, effects, votes: {}, just, motion: motion || undefined });
  if (c.kind === 'union' && c.subject && c.union) {
    // one question on a consented annexation (spec 0.5.0 con-6): condemn it, or the union stands recognized
    const b = ctx.bal.concertPaths;
    add(c.convokedBy, `Condenar a anexação de ${c.union.joined} por ${ctx.stateName(c.subject)}: ${ctx.stateName(c.subject)} perde ${b.unionCondemnPrestige} de prestígio e as potências que protestaram guardam o direito de agir (${b.unionCbMonths} meses)`, [
      ['as', c.subject, ['state.prestige', -b.unionCondemnPrestige]] as EffectExpr,
      ['chronicle.note', `O Congresso de ${c.city} condena a anexação de ${c.union.joined}.`],
    ], true, true);
  } else if (c.kind === 'settlement' && c.subject) {
    // one question: revise the treaty, or let it stand (docs/DECISIONS "Congressos de revisão: uma pergunta")
    const acq = recentAcquisitions(ctx, c.subject).filter((a) => c.parties?.includes(a.from));
    const by = c.convokedBy !== c.subject ? c.convokedBy : acq[0]?.from ?? c.convokedBy;
    if (acq.length)
      add(by, `Rever o tratado: ${ctx.stateName(c.subject)} devolve ${acq.map((a) => ctx.provinceName(a.pid)).join(', ')}, e a nova fronteira fica garantida`, [
        ...acq.map((a) => ['province.transfer', a.pid, a.from] as EffectExpr),
        ['as', c.subject, ['state.infamy', -20], ['state.prestige', -8]] as EffectExpr,
      ], true, true);
    else add(c.subject, `As potências reconhecem o tratado de paz e o colocam sob sua garantia`, [['chronicle.note', `O Congresso de ${c.city} sanciona a paz e a garante.`]], true, true);
  } else if (c.kind === 'infamy' && c.subject) {
    const acq = recentAcquisitions(ctx, c.subject);
    if (acq.length)
      add(c.convokedBy, `${ctx.stateName(c.subject)} restitui ${acq.map((a) => ctx.provinceName(a.pid)).join(', ')}`, [
        ...acq.map((a) => ['province.transfer', a.pid, a.from] as EffectExpr),
        ['as', c.subject, ['state.infamy', -30], ['state.prestige', -10]] as EffectExpr,
      ], true, true);
    else add(c.convokedBy, `${ctx.stateName(c.subject)} se compromete com a moderação diante das potências`, [['as', c.subject, ['state.infamy', -20], ['state.prestige', -3]] as EffectExpr], true, true);
  } else if (c.kind === 'war' && c.warId && ctx.s.wars[c.warId]) {
    const w = ctx.s.wars[c.warId];
    add(c.convokedBy, `Paz branca na ${w.name.toLowerCase()}`, [['chronicle.note', `O Congresso de ${c.city} impõe a paz branca.`]], true);
    const side = w.warScore >= 0 ? 'att' : 'def';
    const terms = desiredTerms(ctx, w, side, Math.max(10, Math.abs(w.warScore) * 0.7));
    // concessions to the victim restore the balance; concessions to the aggressor reward the war
    add(side === 'att' ? w.leaders[0] : w.leaders[1], `Paz com concessões: ${describeTerms(ctx, terms)}`, [['chronicle.note', `O Congresso de ${c.city} sanciona concessões.`]], side === 'def');
    (props[1] as CongressProposal & { terms?: unknown }).terms = terms;
  } else if (c.kind === 'oriental_crisis') {
    add('GBR', 'A Síria, a Palestina e Creta voltam à Porta; o Egito fica hereditário para Muhammad Ali', [
      ['province.transfer', 'PROV_DAMASCUS', 'OTT'],
      ['province.transfer', 'PROV_ALEPPO', 'OTT'],
      ['province.transfer', 'PROV_BEIRUT', 'OTT'],
      ['province.transfer', 'PROV_ACRE', 'OTT'],
      ['province.transfer', 'PROV_JERUSALEM', 'OTT'],
      ['province.transfer', 'PROV_CRETE', 'OTT'],
      ['as', 'EGY', ['state.prestige', -15]],
      ['as', 'OTT', ['state.prestige', 10]],
    ]);
    add('FRA', 'O Egito conserva a Síria em troca de reconhecer a suserania otomana', [['as', 'EGY', ['state.prestige', 10]], ['as', 'OTT', ['state.prestige', -10], ['state.stability', -5]]]);
  } else if (c.refound) {
    // re-found the concert: consult before acting, respect the treaties (spec 0.4.2 § 3)
    add(c.convokedBy, 'Reafirmar o concerto: as potências voltam a se consultar antes de agir e a respeitar os tratados', [['chronicle.note', `Em ${c.city}, as potências reafirmam o concerto.`]], true, true);
  } else {
    // spec 0.5.0 usr-1: the generic proposal is only the re-founding of the concert. A congress with substance (a war,
    // a treaty under revision) is convoked as such; a script that gathers the powers on a question of its own gets
    // this one motion, which does what it says: the concert is reaffirmed (cohesion if it passes) and nothing else
    add(c.convokedBy, `Reafirmar o concerto diante de "${c.topic}": as potências voltam a se consultar antes de agir e a respeitar os tratados`, [['chronicle.note', `Em ${c.city}, diante de "${c.topic}", as potências reafirmam o concerto.`]], true, true);
  }
  // resolve ids via aliases (oriental proposal uses key places)
  for (const p of props) {
    p.effects = p.effects.map((e) => (e[0] === 'province.transfer' ? (['province.transfer', ctx.resolveProvince(String(e[1])), e[2]] as EffectExpr) : e)).filter((e) => e[0] !== 'province.transfer' || ctx.s.provinces[String(e[1])]);
  }
  return props;
}

/** a delegation backs one proposal: its other support and pledges are withdrawn (the proposals are alternatives) */
function backOnly(c: Congress, member: StateId, p: CongressProposal): void {
  for (const o of c.proposals) {
    if (o === p) continue;
    if (o.votes[member] === 'yes') o.votes[member] = 'abstain';
    if (c.pledged) delete c.pledged[`${member}/${o.id}`];
  }
  p.votes[member] = 'yes';
}

/** AI votes: interests by relations with subject/proposer and ambition containment. The proposals on the table are
 * alternatives, so a delegation backs at most one: its favourite (or the one it pledged), and abstains or votes
 * against the rest. */
export function aiVotes(ctx: Ctx, c: Congress, member: StateId): void {
  const pledged = c.proposals.find((p) => c.pledged?.[`${member}/${p.id}`] && p.votes[member] === 'yes');
  const scored = c.proposals.map((p) => ({ p, u: voteUtility(ctx, c, member, p) }));
  const fav = pledged ?? scored.filter((x) => x.u > 5).sort((a, b) => b.u - a.u || (a.p.id < b.p.id ? -1 : 1))[0]?.p;
  for (const { p, u } of scored) {
    if (c.pledged?.[`${member}/${p.id}`]) continue;
    p.votes[member] = p === fav ? 'yes' : u < -5 ? 'no' : 'abstain';
  }
}

/** how much a member likes a proposal (>5 yes, <−5 no) */
export function voteUtility(ctx: Ctx, c: Congress, member: StateId, p: CongressProposal): number {
  if (member === p.by) return 99;
  const st = ctx.s.states[member];
  const relBy = ctx.relation(member, p.by);
  let u = relBy / 3;
  if (c.subject) {
    const relS = ctx.relation(member, c.subject);
    const harmsSubject = c.kind === 'union' || p.effects.some((e) => e[0] === 'province.transfer') || p.description.includes('restitui');
    if (member === c.subject) return harmsSubject ? -99 : 99;
    u += harmsSubject ? -relS / 2 + (st.strategy?.contain.includes(c.subject) ? 25 : 0) : relS / 3;
    if (harmsSubject && p.effects.some((e) => e[0] === 'province.transfer' && e[2] === member)) u += 50;
  }
  if (c.kind === 'oriental_crisis') {
    const toOtt = p.effects.some((e) => e[0] === 'province.transfer');
    const egy = ctx.relation(member, 'EGY');
    const ott = ctx.relation(member, 'OTT');
    u += toOtt ? (ott - egy) / 2 + (member === 'FRA' ? -20 : 15) : (egy - ott) / 2;
    if (member === 'OTT') return toOtt ? 99 : -99;
    if (member === 'EGY') return toOtt ? -99 : 99;
  }
  if (c.kind === 'war' && c.warId) {
    const w = ctx.s.wars[c.warId];
    if (w) {
      const onAtt = w.attackers.includes(member);
      const onDef = w.defenders.includes(member);
      const favorsAtt = w.warScore >= 0;
      if (p.id.endsWith('_p1')) u += onAtt && favorsAtt ? -20 : 10;
      else u += (onAtt && favorsAtt) || (onDef && !favorsAtt) ? 30 : onAtt || onDef ? -30 : 0;
    }
  }
  // a cohesive concert leans toward settling and toward justice: the states that suffered get a hearing
  const coh = cohesionOf(ctx, c.area ?? 'europe');
  if (c.refound) {
    // re-founding is not judged by how divided the concert already is: who is at peace wants the order back,
    // who is fighting (above all the convener) does not
    u += ctx.atWar(member) ? -12 : 10;
    if (ctx.atWarWith(member, p.by)) u -= 30;
  } else {
    u += (coh - 50) / 10;
    if (member !== p.by) u += p.just ? coh / 8 : -coh / 16;
  }
  const rng = ctx.rng(`vote/${c.id}/${member}/${p.id}`);
  u += rng.range(-8, 8);
  return u;
}

/** con-2: the prestige-weighted count of one proposal, the same for the final tally and the forecast. The author's
 * vote counts (yes, unless it said otherwise); a great power voting no while close to the subject (relation > 60)
 * vetoes it (the subject itself never does). */
export function tallyProposal(ctx: Ctx, c: Congress, p: CongressProposal): { yes: number; no: number; margin: number; veto: boolean; vetoBy: StateId[] } {
  let yes = 0;
  let no = 0;
  const vetoBy: StateId[] = [];
  for (const m of c.members) {
    if (!ctx.exists(m)) continue;
    // vassals' weight goes to their overlord (spec 0.5.0 vas-3)
    const w = delegationWeight(ctx, m, c);
    const v = p.votes[m] ?? (m === p.by ? 'yes' : 'abstain');
    if (v === 'yes') yes += w;
    if (v === 'no') {
      no += w;
      // the judged party's own no is an ordinary vote, never a veto (spec 0.5.0 bug-2: its relation to itself is 100)
      if (ctx.s.states[m].tier === 'great_power' && c.subject && m !== c.subject && ctx.relation(m, c.subject) > 60) vetoBy.push(m);
    }
  }
  return { yes, no, margin: yes - no, veto: vetoBy.length > 0, vetoBy };
}

/** con-2: what the congress decides with the votes as they stand: a single question passes on a majority without
 * veto; among alternatives, the widest margin without veto wins. */
export function congressOutcome(ctx: Ctx, c: Congress): { best?: CongressProposal; motion?: CongressProposal } {
  const motion = c.proposals.length === 1 && c.proposals[0].motion ? c.proposals[0] : undefined;
  let best: CongressProposal | undefined;
  if (motion) {
    const t = tallyProposal(ctx, c, motion);
    if (t.margin > 0 && !t.veto) best = motion;
  } else {
    let bestMargin = 0;
    for (const p of c.proposals) {
      const t = tallyProposal(ctx, c, p);
      if (!t.veto && t.margin > bestMargin) {
        best = p;
        bestMargin = t.margin;
      }
    }
  }
  return { best, motion };
}

export function congressMonthly(ctx: Ctx): void {
  for (const c of ctx.s.diplomacy.congresses) {
    if (c.status !== 'open') continue;
    if (c.started && ctx.turn === 0) continue;
    // members vote each round (AI); player votes and pledged votes stay as cast
    for (const m of c.members) if (!ctx.isPlayer(m)) aiVotes(ctx, c, m);
    aiLobbying(ctx, c);
    if (c.round < c.rounds) {
      c.round++;
      continue;
    }
    // final tally: prestige-weighted majority without protector veto (the same count the forecast shows, con-2)
    const b = ctx.bal.congress;
    const { best, motion } = congressOutcome(ctx, c);
    if (c.kind === 'union' && c.union && c.subject) {
      unionOutcome(ctx, c, best);
      ctx.s.diplomacy.concert.active = ctx.s.diplomacy.concert.cohesion >= 30;
      continue;
    }
    if (best) {
      c.status = 'succeeded';
      ctx.s.stats.congressesSucceeded++;
      applyEffects(best.effects, ctx, c.convokedBy, { $THIS: c.convokedBy }, { source: 'congress', label: c.topic });
      // land moved by the concert's own decision is settled, not a conquest to revise
      for (const e of best.effects) if (e[0] === 'province.transfer') delete ctx.s.worldFlags[`acq:${String(e[1])}`];
      if (c.kind === 'war' && c.warId && ctx.s.wars[c.warId]) {
        const w = ctx.s.wars[c.warId];
        const terms = (best as CongressProposal & { terms?: unknown }).terms as never;
        // a player's template names who receives the terms (con-1); the default ones go to the side ahead
        const side = (best as CongressProposal & { termsSide?: 'att' | 'def' }).termsSide ?? (w.warScore >= 0 ? 'att' : 'def');
        if (terms) concludePeace(ctx, w, terms, side);
        else concludePeace(ctx, w, [{ kind: 'white_peace' }], 'none');
        ctx.s.stats.congressPeace = (ctx.s.stats.congressPeace ?? 0) + 1;
      }
      // a just settlement knits the concert; one that rewards the aggressor teaches that war pays
      const area = c.area ?? 'europe';
      if (c.refound) {
        addCohesion(ctx, area, cohesionOf(ctx, area) < b.minCohesion ? b.refoundGainLow : b.refoundGain);
        const host = ctx.s.states[c.convokedBy];
        if (host && ctx.exists(c.convokedBy)) host.prestige += b.refoundPrestige;
      } else addCohesion(ctx, area, best.just ? b.cohesionJust : -b.cohesionUnjust);
      // diplomatic success is prestige too: the author of the adopted settlement and the host city's convener
      const author = ctx.s.states[best.by];
      if (author && ctx.exists(best.by)) author.prestige += ctx.bal.progression.congressProposal;
      const host = ctx.s.states[c.convokedBy];
      if (host && c.convokedBy !== best.by && ctx.exists(c.convokedBy)) host.prestige += Math.round(ctx.bal.progression.congressProposal / 2);
      ctx.chronicle('congress', c.members, `O Congresso de ${c.city} chega a um acordo: ${best.description}.`, { congress: c.id, proposal: best.id }, 3);
      // the powers guarantee what they adopted (docs/DECISIONS "Congressos")
      if (c.parties?.length && (c.kind === 'war' || c.kind === 'settlement' || c.kind === 'infamy')) guarantee(ctx, c);
      // what was not given back is now recognized: the question leaves the table
      if ((c.kind === 'settlement' || c.kind === 'infamy') && c.subject) for (const a of recentAcquisitions(ctx, c.subject)) delete ctx.s.worldFlags[`acq:${a.pid}`];
      closeEvent(ctx, c, `O congresso adota: ${best.description}.`);
    } else if (motion && (c.kind === 'settlement' || c.kind === 'infamy') && c.subject) {
      // the revision did not carry: the treaty stands, recognized and guaranteed — a decision, not a failure
      c.status = 'succeeded';
      ctx.s.stats.congressesSucceeded++;
      for (const a of recentAcquisitions(ctx, c.subject)) delete ctx.s.worldFlags[`acq:${a.pid}`];
      addCohesion(ctx, c.area ?? 'europe', b.cohesionDecided);
      if (c.parties?.length) guarantee(ctx, c);
      // say why (bug-2): the veto, or the count
      const t = tallyProposal(ctx, c, motion);
      const why = t.veto ? `Vetado por ${t.vetoBy.map((m) => ctx.stateName(m)).join(', ')}.` : `${Math.round(t.yes)} pela revisão × ${Math.round(t.no)} pelo tratado.`;
      const text = `O tratado de ${ctx.stateName(c.subject)} é mantido: as potências o reconhecem e o garantem. ${why}`;
      ctx.chronicle('congress', c.members, `O Congresso de ${c.city} não revê o tratado. ${text}`, { congress: c.id }, 3);
      closeEvent(ctx, c, text);
    } else if (motion) {
      // a joint declaration that did not carry: no common line, a small blow to the concert (a failed re-founding
      // costs only what its convener paid)
      c.status = 'failed';
      if (!c.refound) addCohesion(ctx, c.area ?? 'europe', -b.cohesionRejected);
      ctx.chronicle('congress', c.members, `O Congresso de ${c.city} não chega a uma posição comum sobre "${c.topic}".`, { congress: c.id }, 2);
      closeEvent(ctx, c, 'A declaração não reuniu maioria; cada potência mantém liberdade de ação.');
    } else {
      c.status = 'failed';
      addCohesion(ctx, c.area ?? 'europe', -b.cohesionFail);
      ctx.chronicle('congress', c.members, `O Congresso de ${c.city} fracassa sem acordo sobre "${c.topic}".`, { congress: c.id }, 2);
      closeEvent(ctx, c, 'Nenhuma proposta reuniu maioria; cada potência volta livre, e o concerto sai enfraquecido.');
    }
    ctx.s.diplomacy.concert.active = ctx.s.diplomacy.concert.cohesion >= 30;
  }
  settlementRequests(ctx);
  mediation(ctx);
  if (ctx.date.month === 12) cohesionYearly(ctx);
  if (ctx.date.month === 3) concertRevisions(ctx);
  ctx.s.diplomacy.congresses = ctx.s.diplomacy.congresses.slice(-30);
  infamyCongresses(ctx);
}

/** INVARIANT (docs/03 § 5.3): infamy > 75 → congress within ≤ 6 months; never automatic war. */
function infamyCongresses(ctx: Ctx): void {
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    const key = `infamy75:${id}`;
    const over = st.infamy > ctx.bal.diplomacy.infamyCongress;
    // once infamy crosses the threshold the congress is due even if decay brings it back under meanwhile
    if (!over && ctx.s.worldFlags[key] === undefined) continue;
    if (ctx.s.worldFlags[key] === undefined) ctx.s.worldFlags[key] = ctx.turn;
    const since = ctx.turn - (ctx.s.worldFlags[key] as number);
    const last = ctx.s.worldFlags[`infamyCongress:${id}`] as number | undefined;
    if (ctx.s.diplomacy.congresses.some((c) => c.kind === 'infamy' && c.subject === id && c.status === 'open') || (last !== undefined && ctx.turn - last < 24)) {
      if (!over) delete ctx.s.worldFlags[key];
      continue;
    }
    const rng = ctx.rng(`infcong/${id}`);
    if (since >= 5 || rng.chance(0.35)) {
      const gps = ctx.s.diplomacy.concert.members.filter((g) => g !== id && ctx.exists(g));
      const by = gps.sort((a, b) => ctx.relation(a, id) - ctx.relation(b, id) || (a < b ? -1 : 1))[0];
      if (by) {
        const victims = [...new Set(recentAcquisitions(ctx, id).map((a) => a.from))];
        convokeCongress(ctx, { topic: `A agressividade de ${st.name}`, members: [...gps, id], convokedBy: by, kind: 'infamy', subject: id, parties: victims.length ? [id, ...victims] : undefined });
        ctx.s.worldFlags[`infamyCongress:${id}`] = ctx.turn;
        if (!over) delete ctx.s.worldFlags[key];
      }
    }
  }
}

export function playerVote(ctx: Ctx, congressId: string, proposalId: string, vote: 'yes' | 'no' | 'abstain'): void {
  const c = ctx.s.diplomacy.congresses.find((x) => x.id === congressId);
  const p = c?.proposals.find((x) => x.id === proposalId);
  if (!c || !p || !c.members.includes(ctx.player)) return;
  // alternatives: backing one withdraws the support given to another
  if (vote === 'yes') for (const o of c.proposals) if (o !== p && o.votes[ctx.player] === 'yes') o.votes[ctx.player] = 'abstain';
  p.votes[ctx.player] = vote;
}

/** con-1: a free-form proposal is accepted only when it is one of the engine's templates for this congress (the
 * effects are the engine's, validated); "Apresentar proposta" sends the template id (congress.template). */
export function playerPropose(ctx: Ctx, congressId: string, description: string, effects: EffectExpr[]): { ok: boolean; text: string } {
  const c = ctx.s.diplomacy.congresses.find((x) => x.id === congressId);
  if (!c || c.status !== 'open' || !c.members.includes(ctx.player)) return { ok: false, text: 'Congresso inexistente, encerrado ou sem assento.' };
  const t = congressTemplates(ctx, c).find((x) => x.description === description && JSON.stringify(x.effects) === JSON.stringify(effects));
  if (!t) return { ok: false, text: 'Proposta inválida: use um dos modelos do motor (Apresentar proposta).' };
  return proposeTemplate(ctx, congressId, t.id);
}

export function playerWithdraw(ctx: Ctx, congressId: string): void {
  const c = ctx.s.diplomacy.congresses.find((x) => x.id === congressId);
  if (!c) return;
  c.members = c.members.filter((m) => m !== ctx.player);
  const st = ctx.s.states[ctx.player];
  st.prestige = Math.max(0, st.prestige - 10);
  ctx.chronicle('congress', [ctx.player], `${st.name} retira-se do Congresso de ${c.city}.`, { congress: c.id }, 2);
}

void sortedIds;

// ------------------------------------------------------------------ ceremony
function closeEvent(ctx: Ctx, c: Congress, outcome: string): void {
  if (!c.members.includes(ctx.player) || ctx.s.meta.observer) return;
  pushSystemEvent(ctx, ctx.player, {
    id: 'system.congress_close',
    kind: 'news',
    title: `Encerra-se o Congresso de ${c.city}`,
    text: `${outcome} Coesão do concerto: ${Math.round(cohesionOf(ctx, c.area ?? 'europe'))}.`,
    image: 'palace',
    choices: [{ id: 'ok', label: 'Entendido', effects: [], default: true }],
    anchors: [c.id],
    expiresInTurns: 3,
  });
}

// ------------------------------------------------------------------ votes in the corridors
/** each round, the authors of proposals court an undecided delegation they get on with; it costs them a favour */
function aiLobbying(ctx: Ctx, c: Congress): void {
  // the state whose treaty is on the table works the corridors against the revision
  const motion = c.proposals.length === 1 && c.proposals[0].motion ? c.proposals[0] : undefined;
  if (motion && c.subject && !ctx.isPlayer(c.subject) && ctx.exists(c.subject) && motion.by !== c.subject) {
    const target = c.members.filter((m) => m !== c.subject && m !== motion.by && !ctx.isPlayer(m) && motion.votes[m] === 'abstain' && !c.pledged?.[`${m}/${motion.id}`] && ctx.relation(c.subject!, m) > 25).sort((a, b) => ctx.relation(c.subject!, b) - ctx.relation(c.subject!, a) || (a < b ? -1 : 1))[0];
    if (target && ctx.rng(`lobby-no/${c.id}/${c.round}`).chance(0.5)) {
      motion.votes[target] = 'no';
      (c.pledged ??= {})[`${target}/${motion.id}`] = c.subject;
      const fav = ctx.s.diplomacy.favors;
      fav[`${c.subject}>${target}`] = (fav[`${c.subject}>${target}`] ?? 0) + 1;
    }
  }
  for (const p of c.proposals) {
    if (ctx.isPlayer(p.by) || !ctx.exists(p.by)) continue;
    const target = c.members.filter((m) => m !== p.by && !ctx.isPlayer(m) && p.votes[m] === 'abstain' && !c.pledged?.[`${m}/${p.id}`] && ctx.relation(p.by, m) > 25).sort((a, b) => ctx.relation(p.by, b) - ctx.relation(p.by, a) || (a < b ? -1 : 1))[0];
    if (!target || !ctx.rng(`lobby/${c.id}/${p.id}/${c.round}`).chance(0.5)) continue;
    backOnly(c, target, p);
    (c.pledged ??= {})[`${target}/${p.id}`] = p.by;
    const fav = ctx.s.diplomacy.favors;
    fav[`${p.by}>${target}`] = (fav[`${p.by}>${target}`] ?? 0) + 1;
  }
}

/** con-3: would this delegation take this offer today? The same formula lobbyVote applies (so "aceitaria" accepts). */
export function lobbyOffer(ctx: Ctx, c: Congress, target: StateId, p: CongressProposal, side: 'yes' | 'no', offer: 'favor' | 'subsidy'): { accepts: boolean; price: number; reason?: string; hard?: boolean } {
  const me = ctx.player;
  const price = lobbyPrice(ctx, c, target, p, side);
  const rel = ctx.relation(me, target);
  const bonus = offer === 'subsidy' ? 25 : rel > -10 ? 15 : 0;
  const accepts = !price.refuses && price.utility + bonus + rel / 5 > 5;
  if (accepts && offer === 'subsidy' && (ctx.s.states[me]?.treasury ?? 0) < price.subsidy) return { accepts: false, price: price.subsidy, reason: `Tesouro insuficiente (${price.subsidy}).` };
  if (accepts) return { accepts, price: price.subsidy };
  let reason: string;
  if (target === c.subject) reason = 'É a parte julgada: não muda de lado.';
  else if (target === p.by) reason = 'É o autor da proposta.';
  else {
    const harms = p.effects.some((e) => e[0] === 'province.transfer') || p.description.includes('restitui');
    const protects = c.subject && harms && side === 'yes' && ctx.relation(target, c.subject) > 40;
    reason = protects ? `Não muda de lado: a proposta prejudica ${ctx.stateName(c.subject!)}, que ele protege.` : price.refuses ? 'Não muda de lado: votar assim fere os seus interesses.' : `Recusaria ${offer === 'subsidy' ? 'o subsídio' : 'o favor'}: não basta para mudar o voto.`;
  }
  return { accepts: false, price: price.subsidy, reason, hard: price.refuses };
}

/** the price a delegation asks for its vote: money now, or a favour owed */
export function lobbyPrice(ctx: Ctx, c: Congress, member: StateId, p: CongressProposal, side: 'yes' | 'no' = 'yes'): { subsidy: number; refuses: boolean; utility: number } {
  const u = voteUtility(ctx, c, member, p) * (side === 'yes' ? 1 : -1);
  const income = Math.max(1, ctx.s.states[member]?.income ?? 1);
  return { subsidy: Math.round(Math.max(10, income * 3)), refuses: u < -25 || member === c.subject || member === p.by, utility: Math.round(u) };
}
/** Player: buy a delegation's vote — it pledges to vote as asked (the player's own vote by default), never the other way. */
export function lobbyVote(ctx: Ctx, congressId: string, proposalId: string, target: StateId, offer: 'favor' | 'subsidy', vote?: 'yes' | 'no'): { ok: boolean; text: string } {
  const me = ctx.player;
  const c = ctx.s.diplomacy.congresses.find((x) => x.id === congressId && x.status === 'open');
  const p = c?.proposals.find((x) => x.id === proposalId);
  if (!c || !p || !c.members.includes(me)) return { ok: false, text: 'Congresso inexistente ou sem assento.' };
  if (!c.members.includes(target) || target === me || ctx.isPlayer(target)) return { ok: false, text: 'Essa delegação não está no congresso.' };
  const mine = p.votes[me];
  const side: 'yes' | 'no' = vote ?? (mine === 'no' ? 'no' : 'yes');
  if (p.votes[target] === side) return { ok: false, text: `${ctx.stateName(target)} já vota assim.` };
  if (c.pledged?.[`${target}/${p.id}`]) return { ok: false, text: `${ctx.stateName(target)} já empenhou o voto.` };
  const price = lobbyPrice(ctx, c, target, p, side);
  const st = ctx.s.states[me];
  if (offer === 'subsidy' && st.treasury < price.subsidy) return { ok: false, text: `Tesouro insuficiente (${price.subsidy}).` };
  if (!lobbyOffer(ctx, c, target, p, side, offer).accepts) {
    ctx.addRelation(me, target, -2);
    return { ok: false, text: `${ctx.stateName(target)} recusa: votar assim fere os seus interesses.` };
  }
  if (offer === 'subsidy') {
    st.treasury -= price.subsidy;
    ctx.s.states[target].treasury += price.subsidy;
  } else {
    const fav = ctx.s.diplomacy.favors;
    fav[`${me}>${target}`] = (fav[`${me}>${target}`] ?? 0) + 1;
    // the delegation will call the favour in (spec 0.5.0 con-4)
    (ctx.s.diplomacy.favorDebts ??= []).push({ debtor: me, creditor: target, turn: ctx.turn, city: c.city });
  }
  if (side === 'yes') backOnly(c, target, p);
  else p.votes[target] = 'no';
  (c.pledged ??= {})[`${target}/${p.id}`] = me;
  ctx.addRelation(me, target, 3);
  const how = side === 'yes' ? (p.motion ? 'a favor' : 'por essa proposta') : 'contra';
  return { ok: true, text: `${ctx.stateName(target)} votará ${how}${offer === 'subsidy' ? ` (custou ${price.subsidy})` : '; ficamos devendo um favor'}.` };
}

// ------------------------------------------------------------------ requests and settlements
/** the player asks for a congress on a running war (mediation) or on a recent peace (settlement) */
export function requestCongress(ctx: Ctx, by: StateId, opts: { warId?: string; subject?: StateId }): { ok: boolean; text: string } {
  if (opts.warId) {
    const w = ctx.s.wars[opts.warId];
    if (!w) return { ok: false, text: 'Guerra inexistente.' };
    if (w.civil) return { ok: false, text: 'Guerras civis não vão a congresso.' };
    const area = areaOfState(ctx, w.leaders[1]);
    if (cohesionOf(ctx, area) < ctx.bal.congress.minCohesion) return { ok: false, text: `O concerto está dividido demais para se reunir (coesão ${Math.round(cohesionOf(ctx, area))}).` };
    if (ctx.s.diplomacy.congresses.some((c) => c.status === 'open' && c.warId === w.id)) return { ok: false, text: 'Já há um congresso sobre essa guerra.' };
    const parties = [...w.attackers, ...w.defenders];
    const c = convokeCongress(ctx, { topic: `A paz na ${w.name.toLowerCase()}`, members: parties, convokedBy: by, kind: 'war', warId: w.id, parties, area });
    return c ? { ok: true, text: `Congresso convocado em ${c.city}.` } : { ok: false, text: 'Não foi possível reunir as potências.' };
  }
  const subject = opts.subject;
  if (!subject || !ctx.exists(subject)) return { ok: false, text: 'Estado inexistente.' };
  const acq = recentAcquisitions(ctx, subject).filter((a) => a.from !== subject);
  if (!acq.length) return { ok: false, text: `${ctx.stateName(subject)} não tomou terras recentemente.` };
  const area = areaOfState(ctx, subject);
  if (cohesionOf(ctx, area) < ctx.bal.congress.minCohesion) return { ok: false, text: `O concerto está dividido demais para se reunir (coesão ${Math.round(cohesionOf(ctx, area))}).` };
  if (ctx.s.diplomacy.congresses.some((c) => c.status === 'open' && c.subject === subject)) return { ok: false, text: 'Já há um congresso sobre isso.' };
  const wait = revisionWait(ctx, subject);
  if (wait > 0) return { ok: false, text: `Um congresso fracassou sobre isso há pouco; nova revisão em ${wait} mês(es).` };
  const parties = [subject, ...new Set(acq.map((a) => a.from))];
  const c = convokeCongress(ctx, { topic: `O tratado imposto por ${ctx.stateName(subject)}`, members: parties, convokedBy: by, kind: 'settlement', subject, parties, area });
  return c ? { ok: true, text: `Congresso convocado em ${c.city}.` } : { ok: false, text: 'Não foi possível reunir as potências.' };
}

/** months before a failed revision of a state's conquests can be called again */
export function revisionWait(ctx: Ctx, subject: StateId): number {
  const t = ctx.s.worldFlags[`revision:${subject}`];
  return typeof t === 'number' ? Math.max(0, ctx.bal.congress.revisionCooldown - (ctx.turn - t)) : 0;
}

/** each spring, a great power of the area may bring to the concert a conquest nobody took up (post-Napoleonic order) */
function concertRevisions(ctx: Ctx): void {
  for (const subject of ctx.liveStates()) {
    const acq = recentAcquisitions(ctx, subject).filter((a) => a.from !== subject);
    if (!acq.length || ctx.s.diplomacy.congresses.some((c) => c.status === 'open' && c.subject === subject)) continue;
    const area = areaOfState(ctx, subject);
    if (cohesionOf(ctx, area) < ctx.bal.congress.minCohesion) continue;
    const losers = new Set(acq.map((a) => a.from));
    const caller = ctx.s.diplomacy.concert.members
      .filter((g) => g !== subject && !losers.has(g) && ctx.exists(g) && !ctx.isPlayer(g) && areaOfState(ctx, g) === area && (ctx.relation(g, subject) < 40 || (ctx.s.states[g].strategy?.contain.includes(subject) ?? false)))
      .sort((a, b) => ctx.relation(a, subject) - ctx.relation(b, subject) || (a < b ? -1 : 1))[0];
    if (!caller || !ctx.rng(`concert-rev/${subject}/${ctx.date.year}`).chance(concertWill(ctx, area) * ctx.bal.congress.revisionChance)) continue;
    requestCongress(ctx, caller, { subject });
  }
}

/** after a peace that moved land, a great power that dislikes the winner may call a settlement congress */
function settlementRequests(ctx: Ctx): void {
  for (const k of Object.keys(ctx.s.worldFlags).sort()) {
    if (!k.startsWith('settle:')) continue;
    const winner = k.slice(7);
    const t = Number(ctx.s.worldFlags[k]);
    delete ctx.s.worldFlags[k];
    if (ctx.turn - t > 6 || !ctx.exists(winner)) continue;
    const area = areaOfState(ctx, winner);
    if (cohesionOf(ctx, area) < ctx.bal.congress.minCohesion) continue;
    const losers = new Set(recentAcquisitions(ctx, winner).map((a) => a.from));
    const caller = ctx.s.diplomacy.concert.members.filter((g) => g !== winner && !losers.has(g) && ctx.exists(g) && !ctx.isPlayer(g) && (ctx.relation(g, winner) < 35 || [...losers].some((l) => ctx.allies(g).includes(l)))).sort((a, b) => ctx.relation(a, winner) - ctx.relation(b, winner) || (a < b ? -1 : 1))[0];
    if (!caller || !ctx.rng(`settle/${winner}/${t}`).chance(concertWill(ctx, area))) continue;
    requestCongress(ctx, caller, { subject: winner });
  }
}

// ------------------------------------------------------------------ guarantees
function guarantee(ctx: Ctx, c: Congress): void {
  const bound = [...new Set([...(c.parties ?? []), ...(c.subject ? [c.subject] : [])])].sort();
  const g: CongressGuarantee = {
    id: ctx.uid('gu'),
    congress: c.id,
    city: c.city,
    area: c.area ?? 'europe',
    parties: (c.parties ?? []).slice(),
    bound,
    guarantors: c.members.filter((m) => !bound.includes(m)),
    until: ctx.turn + ctx.bal.congress.guaranteeMonths,
  };
  (ctx.s.diplomacy.guarantees ??= []).push(g);
  ctx.chronicle('congress', c.members, `As potências reunidas em ${c.city} garantem o acordo por ${Math.round(ctx.bal.congress.guaranteeMonths / 12)} anos: quem o romper terá o concerto contra si.`, { congress: c.id }, 3);
}

/** active guarantees that protect `target` from `attacker` */
export function guaranteesAgainst(ctx: Ctx, attacker: StateId, target: StateId): CongressGuarantee[] {
  return (ctx.s.diplomacy.guarantees ?? []).filter((g) => !g.broken && g.until > ctx.turn && g.bound.includes(attacker) && g.parties.includes(target) && attacker !== target);
}

/** chance an AI guarantor honours the guarantee: the concert's cohesion, warmed or cooled by relations */
export function honourChance(ctx: Ctx, g: CongressGuarantee, guarantor: StateId, attacker: StateId, target: StateId): number {
  return clamp(cohesionOf(ctx, g.area) / 100 + (ctx.relation(guarantor, target) - ctx.relation(guarantor, attacker)) / 300, 0.05, 0.95);
}

/** expected power a guarantee adds to the defence (AI war estimates) */
export function guaranteeShield(ctx: Ctx, attacker: StateId, target: StateId, power: (id: StateId) => number): number {
  let s = 0;
  const seen = new Set<StateId>();
  for (const g of guaranteesAgainst(ctx, attacker, target))
    for (const x of g.guarantors) if (!seen.has(x) && ctx.exists(x) && !ctx.allies(x).includes(attacker)) {
      seen.add(x);
      s += power(x) * honourChance(ctx, g, x, attacker, target);
    }
  return s;
}

/**
 * An aggression (war or diplomatic play) against a guaranteed party: the guarantee is broken, the guarantors are
 * summoned. The AI comes by the concert's cohesion; the player is asked. Honoured, the concert grows; betrayed,
 * it breaks down (the 1930s).
 */
export function onAggression(ctx: Ctx, attacker: StateId, target: StateId, w?: War, play?: DiploPlay): void {
  for (const g of guaranteesAgainst(ctx, attacker, target)) {
    const honored: StateId[] = [];
    const refused: StateId[] = [];
    for (const x of g.guarantors.slice().sort()) {
      if (!ctx.exists(x) || x === attacker || ctx.allies(x).includes(attacker) || ctx.s.states[x].tier === 'insurgent') continue;
      if (w && sideOf(w, x)) continue;
      if (play && (play.att.includes(x) || play.def.includes(x))) continue;
      if (ctx.isPlayer(x) && !ctx.s.meta.observer) {
        // a demand breaks the guarantee too: the player guarantor is called (spec 0.5.0 con-5)
        if (!w && play)
          pushSystemEvent(ctx, x, {
            id: 'system.congress_guarantee',
            kind: 'crisis',
            title: 'Garantia rompida',
            text: `${ctx.stateName(attacker)} exige de ${ctx.stateName(target)} ${play.demand}. ${ctx.stateName(target)} está protegido pelo acordo do Congresso de ${g.city}, que garantimos. Honrar a palavra é entrar na disputa ao lado de ${ctx.stateName(target)}; lavar as mãos custa prestígio e enfraquece o concerto.`,
            image: 'palace',
            choices: [
              { id: 'honor', label: `Honrar: ficar ao lado de ${ctx.stateName(target)} na exigência`, effects: [] },
              { id: 'decline', label: 'Lavar as mãos', effects: [['state.prestige', -ctx.bal.concertPaths.guaranteePlayPrestige]], default: true },
            ],
            anchors: [play.id, target, g.id],
            expiresInTurns: Math.max(1, play.deadlineTurn - ctx.turn),
          });
        if (w)
          pushSystemEvent(ctx, x, {
            id: 'system.congress_guarantee',
            kind: 'crisis',
            title: `${ctx.stateName(attacker)} rompe a garantia de ${g.city}`,
            text: `${ctx.stateName(attacker)} atacou ${ctx.stateName(target)}, protegido pelo acordo do Congresso de ${g.city}, que garantimos. As potências esperam que honremos a palavra dada.`,
            image: 'battle',
            choices: [
              { id: 'honor', label: 'Honrar a garantia', effects: [['state.prestige', 5]] },
              { id: 'decline', label: 'Lavar as mãos', effects: [['state.prestige', -10]], default: true },
            ],
            anchors: [w.id, target, g.id],
          });
        continue;
      }
      if (ctx.rng(`guarantee/${g.id}/${x}`).chance(honourChance(ctx, g, x, attacker, target))) {
        honored.push(x);
        if (w) joinWar(ctx, w.id, x, sideOf(w, target) ?? 'def', 'garantia do congresso');
        else if (play && !play.def.includes(x)) play.def.push(x);
      } else refused.push(x);
    }
    g.broken = { by: attacker, turn: ctx.turn, honored, refused };
    const st = ctx.s.states[attacker];
    st.infamy = clamp(st.infamy + 15, 0, 100);
    const total = honored.length + refused.length;
    addCohesion(ctx, g.area, total && honored.length * 2 >= total ? 3 : -10);
    ctx.chronicle('congress', [attacker, target, ...honored], `${ctx.stateName(attacker)} rompe a garantia do Congresso de ${g.city}.${honored.length ? ` ${honored.map((x) => ctx.stateName(x)).join(', ')} acodem a ${ctx.stateName(target)}.` : ' Nenhuma potência acode.'}`, { guarantee: g.id }, 3);
  }
}

/** event hook: the player honours a guarantee broken by a demand: they take the target's side of the play */
export function honourGuaranteePlay(ctx: Ctx, playId: string, guaranteeId: string): boolean {
  const play = (ctx.s.diplomacy.plays ?? []).find((p) => p.id === playId && p.status === 'open');
  if (!play) return false;
  if (!play.def.includes(ctx.player)) play.def.push(ctx.player);
  if (!play.decided.includes(ctx.player)) play.decided.push(ctx.player);
  ctx.addRelation(ctx.player, play.target, 5);
  const g = ctx.s.diplomacy.guarantees?.find((x) => x.id === guaranteeId);
  if (g?.broken && !g.broken.honored.includes(ctx.player)) g.broken.honored.push(ctx.player);
  ctx.chronicle('congress', [ctx.player, play.target, play.by], `${ctx.stateName(ctx.player)} honra a garantia de ${g?.city ?? 'congresso'} e fica ao lado de ${ctx.stateName(play.target)} diante de ${ctx.stateName(play.by)}.`, { play: play.id }, 2);
  return true;
}

/** event hook: the player honours a guarantee */
export function honourGuarantee(ctx: Ctx, warId: string, target: StateId, guaranteeId: string): void {
  const w = ctx.s.wars[warId];
  if (!w || sideOf(w, ctx.player)) return;
  joinWar(ctx, warId, ctx.player, sideOf(w, target) ?? 'def', 'garantia do congresso');
  const g = ctx.s.diplomacy.guarantees?.find((x) => x.id === guaranteeId);
  if (g?.broken) g.broken.honored.push(ctx.player);
}

// ------------------------------------------------------------------ the union question (spec 0.5.0 con-6)
/**
 * The congress on a consented annexation decides. Condemned: the annexer loses prestige and the protesting powers keep
 * (or gain) a casus belli. Not condemned: the union stands recognized and guaranteed — the protests are withdrawn
 * (their casus belli lapse) and at most the infamy the integration itself generated is forgiven, never more.
 */
function unionOutcome(ctx: Ctx, c: Congress, condemned: CongressProposal | undefined): void {
  const u = c.union!;
  const subject = c.subject!;
  const b = ctx.bal.concertPaths;
  const area = c.area ?? 'europe';
  c.status = 'succeeded';
  ctx.s.stats.congressesSucceeded++;
  addCohesion(ctx, area, ctx.bal.congress.cohesionDecided);
  let text: string;
  if (condemned && ctx.exists(subject)) {
    applyEffects(condemned.effects, ctx, c.convokedBy, { $THIS: c.convokedBy }, { source: 'congress', label: c.topic });
    for (const x of u.objectors) if (ctx.exists(x) && x !== subject) grantCb(ctx, x, subject, 'treaty_violation', b.unionCbMonths);
    text = `As potências condenam a anexação de ${u.joined} por ${ctx.stateName(subject)}: prestígio −${b.unionCondemnPrestige}, e quem protestou guarda o direito de agir.`;
  } else {
    const st = ctx.s.states[subject];
    if (st) st.infamy = Math.max(Math.min(st.infamy, u.infamyBefore), st.infamy - u.infamyAdded);
    ctx.s.diplomacy.casusBelli = ctx.s.diplomacy.casusBelli.filter((cb) => !(cb.to === subject && cb.type === 'treaty_violation' && u.objectors.includes(cb.from)));
    text = `As potências reconhecem a união de ${u.joined} a ${ctx.stateName(subject)} e a põem sob garantia: os protestos são retirados.`;
  }
  ctx.chronicle('congress', c.members, `Congresso de ${c.city}: ${text}`, { congress: c.id }, 3);
  closeEvent(ctx, c, text);
}

// ------------------------------------------------------------------ the concert keeps the peace
/** a war between sovereign states (not against rebels, insurgents or native lands) */
function isStateWar(ctx: Ctx, w: War): boolean {
  return [w.leaders[0], w.leaders[1]].every((x) => {
    const X = ctx.s.states[x];
    return X && X.tier !== 'insurgent' && !X.flags.rebel && X.flags.native === undefined;
  });
}

/** how willing the powers of an area are to meet and settle, 0..0.9: nothing below 20 of cohesion */
export function concertWill(ctx: Ctx, area: string): number {
  return clamp((cohesionOf(ctx, area) - 20) / 80, 0, 0.9);
}

/**
 * What the concert makes a war cost the AI before it starts (docs/DECISIONS "Congressos que evitam guerras"): in a
 * cohesive area the powers are expected to step in, impose a peace and guarantee it, so aggression rarely pays —
 * more so without a casus belli. Nothing when the concert has fallen apart.
 */
export function concertDeterrence(ctx: Ctx, target: StateId, hasCb: boolean): number {
  const b = ctx.bal.congress;
  return Math.max(0, cohesionOf(ctx, areaOfState(ctx, target)) - 20) * (hasCb ? b.deterCb : b.deterNoCb);
}

/**
 * Monthly: a war between sovereign states draws a peace congress — a neutral power calls it a couple of months in,
 * and again every year the war lasts, with a chance that grows with the area's cohesion. Low cohesion: few try.
 */
function mediation(ctx: Ctx): void {
  const b = ctx.bal.congress;
  for (const wid of sortedIds(ctx.s.wars)) {
    const w = ctx.s.wars[wid];
    if (w.civil || !isStateWar(ctx, w)) continue;
    const age = ctx.turn - w.startTurn;
    if (age !== b.mediateAfter && !(age >= 12 && age % 12 === 0)) continue;
    if (ctx.s.diplomacy.congresses.some((c) => c.status === 'open' && c.warId === wid)) continue;
    const area = areaOfState(ctx, w.leaders[1]);
    if (cohesionOf(ctx, area) < b.minCohesion) continue;
    if (!ctx.rng(`mediate/${wid}/${age}`).chance(concertWill(ctx, area))) continue;
    const parties = [...w.attackers, ...w.defenders];
    // the mediator: a neutral great power (else a neutral secondary power of the area), the most prestigious
    const neutral = (x: StateId) => ctx.exists(x) && !parties.includes(x) && !(ctx.isPlayer(x) && !ctx.s.meta.autopilot) && !ctx.s.states[x].flags.rebel;
    const pool = ctx.s.diplomacy.concert.members.filter(neutral);
    const mediator = (pool.length ? pool : congressMembers(ctx, area, []).filter(neutral)).sort((a, c) => ctx.s.states[c].prestige - ctx.s.states[a].prestige || (a < c ? -1 : 1))[0];
    if (!mediator) continue;
    const c = convokeCongress(ctx, { topic: `A paz na ${w.name.toLowerCase()}`, members: parties, convokedBy: mediator, kind: 'war', warId: wid, parties, area });
    if (c) ctx.s.stats.mediations = (ctx.s.stats.mediations ?? 0) + 1;
  }
}

// ------------------------------------------------------------------ cohesion over the years
/** yearly: peace among the great powers knits the concert; wars between them unravel it; old guarantees lapse */
function cohesionYearly(ctx: Ctx): void {
  const areas = new Set(['europe', 'americas', 'asia', 'africa', ...Object.keys(ctx.s.diplomacy.concert.areas ?? {})]);
  for (const area of [...areas].sort()) {
    addCohesion(ctx, area, cohesionForecast(ctx, area).delta);
  }
  if (ctx.s.diplomacy.guarantees) ctx.s.diplomacy.guarantees = ctx.s.diplomacy.guarantees.filter((g) => g.until > ctx.turn || (g.broken && ctx.turn - g.broken.turn < 24));
}

/**
 * What December will do to an area's cohesion, from the wars running now (spec 0.4.2 § 3): every war costs, a great
 * power war costs more; a year with no great power at war knits the concert (+peaceYear); below the floor, a year with
 * no war between great powers recovers toward it (+floorRecovery).
 */
export function cohesionForecast(ctx: Ctx, area: string): { delta: number; gpWars: number; gpInvolved: number; minor: number; parts: Record<string, number> } {
  let gpWars = 0;
  let gpInvolved = 0;
  let minor = 0;
  for (const wid of sortedIds(ctx.s.wars)) {
    const w = ctx.s.wars[wid];
    if (w.civil || areaOfState(ctx, w.leaders[1]) !== area || !isStateWar(ctx, w)) continue;
    const gpA = w.attackers.some((x) => ctx.s.states[x]?.tier === 'great_power');
    const gpD = w.defenders.some((x) => ctx.s.states[x]?.tier === 'great_power');
    if (gpA && gpD) gpWars++;
    else if (gpA || gpD) gpInvolved++;
    else minor++;
  }
  const b = ctx.bal.congress;
  const parts: Record<string, number> = {};
  if (gpWars) parts['guerras entre grandes potências'] = -gpWars * b.gpWarYear;
  if (gpInvolved + minor) parts['outras guerras'] = -Math.min(4, gpInvolved + minor) * b.warYear;
  if (!gpWars && !gpInvolved) parts['paz entre as potências'] = b.peaceYear;
  if (!gpWars && cohesionOf(ctx, area) < b.minCohesion) parts['memória de 1815 (abaixo de ' + b.minCohesion + ')'] = b.floorRecovery;
  const delta = Object.values(parts).reduce((a, v) => a + v, 0);
  return { delta, gpWars, gpInvolved, minor, parts };
}

/** why the player cannot call "Reafirmar o concerto" in an area now (null: they can) */
export function convokeConcertBlocked(ctx: Ctx, by: StateId, area: string): string | null {
  const st = ctx.s.states[by];
  const b = ctx.bal.congress;
  if (!st || !ctx.exists(by)) return 'Estado inexistente.';
  if (!AREA_PT[area]) return 'Área desconhecida.';
  const inArea = areaOfState(ctx, by) === area || holdersOf(ctx, area).has(by);
  if (!inArea) return `Você não tem presença em ${AREA_PT[area]}.`;
  if (st.tier !== 'great_power' && !(st.tier === 'secondary' && st.prestige >= b.refoundMinPrestige)) return `Só uma grande potência, ou uma potência secundária com prestígio ${b.refoundMinPrestige} ou mais, pode reunir o concerto.`;
  const last = st.flags[`refound:${area}`];
  if (typeof last === 'number' && ctx.turn - last < b.refoundCooldown) return `Você reuniu o concerto há pouco; de novo em ${b.refoundCooldown - (ctx.turn - last)} mês(es).`;
  if (ctx.s.diplomacy.congresses.some((c) => c.status === 'open' && c.refound && (c.area ?? 'europe') === area)) return 'O concerto já está reunido.';
  if (st.treasury < b.refoundTreasury) return `Faltam recursos: custa ${b.refoundTreasury} do tesouro.`;
  return null;
}

/** "Reafirmar o concerto": a congress to rebuild a divided concert, allowed below the usual floor (spec 0.4.2 § 3) */
export function convokeConcert(ctx: Ctx, by: StateId, area: string): { ok: boolean; text: string } {
  const why = convokeConcertBlocked(ctx, by, area);
  if (why) return { ok: false, text: why };
  const b = ctx.bal.congress;
  const st = ctx.s.states[by];
  const spec: CongressSpec = { topic: `Reafirmar o concerto (${AREA_PT[area]})`, members: [by], convokedBy: by, kind: 'generic', area };
  const members = congressMembers(ctx, area, [by]);
  if (members.length < 2) return { ok: false, text: 'Não há potências suficientes para reunir.' };
  // convokeCongress builds the proposals from the congress; mark it before they are drawn
  const open = ctx.s.diplomacy.congresses.length;
  const c = convokeCongress(ctx, { ...spec, refound: true });
  if (!c || ctx.s.diplomacy.congresses.length === open) return { ok: false, text: 'Não foi possível reunir as potências.' };
  st.treasury -= b.refoundTreasury;
  st.prestige = Math.max(0, st.prestige - b.refoundPrestige);
  st.flags[`refound:${area}`] = ctx.turn;
  return { ok: true, text: `As potências se reúnem em ${c.city} para reafirmar o concerto.` };
}

/** unjust gains (conquest with no claim) cost the concert (called by the peace table) */
export function injustice(ctx: Ctx, by: StateId, provinces: number): void {
  if (provinces <= 0) return;
  addCohesion(ctx, areaOfState(ctx, by), -Math.min(15, 3 * provinces));
}
