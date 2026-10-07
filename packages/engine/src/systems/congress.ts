// Concert of Europe and congresses (docs/03 § 5.4, docs/05 § 4) — menu version, no LLM required.
import type { Congress, CongressProposal, EffectExpr, StateId } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { applyEffects } from '../rules/effects';
import { concludePeace, desiredTerms, describeTerms } from './war';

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
}

export function convokeCongress(ctx: Ctx, spec: CongressSpec): Congress | undefined {
  const members = [...new Set([...spec.members, ...ctx.s.diplomacy.concert.members])].filter((m) => ctx.exists(m)).sort();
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
  };
  c.proposals = defaultProposals(ctx, c);
  ctx.s.diplomacy.congresses.push(c);
  ctx.s.stats.congresses++;
  ctx.chronicle('congress', members, `${ctx.stateName(spec.convokedBy)} convoca um congresso em ${c.city}: "${spec.topic}".`, { congress: c.id }, 2);
  if (members.includes(ctx.player) && !ctx.s.meta.observer) {
    ctx.out.interrupts.push(`Congresso de ${c.city}`);
    ctx.s.director.pendingTriggers.push({ kind: 'congress', turn: ctx.turn, detail: c.id });
  }
  return c;
}

function recentAcquisitions(ctx: Ctx, subject: StateId): { pid: string; from: StateId }[] {
  const out: { pid: string; from: StateId }[] = [];
  for (const k of Object.keys(ctx.s.worldFlags).sort()) {
    if (!k.startsWith('acq:')) continue;
    const pid = k.slice(4);
    const [turnS, from, to] = String(ctx.s.worldFlags[k]).split(':');
    if (to !== subject || ctx.turn - Number(turnS) > 120) continue;
    const p = ctx.s.provinces[pid];
    if (p && p.owner === subject && !p.cores.includes(subject) && ctx.exists(from)) out.push({ pid, from });
  }
  return out;
}

function defaultProposals(ctx: Ctx, c: Congress): CongressProposal[] {
  const props: CongressProposal[] = [];
  const add = (by: StateId, description: string, effects: EffectExpr[]) => props.push({ id: `${c.id}_p${props.length + 1}`, by, description, effects, votes: {} });
  if (c.kind === 'infamy' && c.subject) {
    const acq = recentAcquisitions(ctx, c.subject);
    if (acq.length)
      add(c.convokedBy, `${ctx.stateName(c.subject)} restitui ${acq.map((a) => ctx.provinceName(a.pid)).join(', ')}`, [
        ...acq.map((a) => ['province.transfer', a.pid, a.from] as EffectExpr),
        ['as', c.subject, ['state.infamy', -30], ['state.prestige', -10]] as EffectExpr,
      ]);
    add(c.subject, `As potências reconhecem o status quo; ${ctx.stateName(c.subject)} se compromete com a moderação`, [['as', c.subject, ['state.infamy', -20], ['state.prestige', 3]] as EffectExpr]);
  } else if (c.kind === 'war' && c.warId && ctx.s.wars[c.warId]) {
    const w = ctx.s.wars[c.warId];
    add(c.convokedBy, `Paz branca na ${w.name.toLowerCase()}`, [['chronicle.note', `O Congresso de ${c.city} impõe a paz branca.`]]);
    const side = w.warScore >= 0 ? 'att' : 'def';
    const terms = desiredTerms(ctx, w, side, Math.max(10, Math.abs(w.warScore) * 0.7));
    add(side === 'att' ? w.leaders[0] : w.leaders[1], `Paz com concessões: ${describeTerms(ctx, terms)}`, [['chronicle.note', `O Congresso de ${c.city} sanciona concessões.`]]);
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
  } else {
    add(c.convokedBy, `Declaração conjunta das potências sobre "${c.topic}"`, [['chronicle.note', `As potências reunidas em ${c.city} afirmam o equilíbrio europeu.`]]);
    add(c.members.find((m) => m !== c.convokedBy) ?? c.convokedBy, 'Adiar a questão: cada potência mantém liberdade de ação', []);
  }
  // resolve ids via aliases (oriental proposal uses key places)
  for (const p of props) {
    p.effects = p.effects.map((e) => (e[0] === 'province.transfer' ? (['province.transfer', ctx.resolveProvince(String(e[1])), e[2]] as EffectExpr) : e)).filter((e) => e[0] !== 'province.transfer' || ctx.s.provinces[String(e[1])]);
  }
  return props;
}

/** AI vote: interests by relations with subject/proposer and ambition containment. */
function aiVote(ctx: Ctx, c: Congress, member: StateId, p: CongressProposal): 'yes' | 'no' | 'abstain' {
  if (member === p.by) return 'yes';
  const st = ctx.s.states[member];
  const relBy = ctx.relation(member, p.by);
  let u = relBy / 3;
  if (c.subject) {
    const relS = ctx.relation(member, c.subject);
    const harmsSubject = p.effects.some((e) => e[0] === 'province.transfer') || p.description.includes('restitui');
    if (member === c.subject) return harmsSubject ? 'no' : 'yes';
    u += harmsSubject ? -relS / 2 + (st.strategy?.contain.includes(c.subject) ? 25 : 0) : relS / 3;
    if (harmsSubject && p.effects.some((e) => e[0] === 'province.transfer' && e[2] === member)) u += 50;
  }
  if (c.kind === 'oriental_crisis') {
    const toOtt = p.effects.some((e) => e[0] === 'province.transfer');
    const egy = ctx.relation(member, 'EGY');
    const ott = ctx.relation(member, 'OTT');
    u += toOtt ? (ott - egy) / 2 + (member === 'FRA' ? -20 : 15) : (egy - ott) / 2;
    if (member === 'OTT') return toOtt ? 'yes' : 'no';
    if (member === 'EGY') return toOtt ? 'no' : 'yes';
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
  const rng = ctx.rng(`vote/${c.id}/${member}/${p.id}`);
  u += rng.range(-8, 8);
  return u > 5 ? 'yes' : u < -5 ? 'no' : 'abstain';
}

export function congressMonthly(ctx: Ctx): void {
  for (const c of ctx.s.diplomacy.congresses) {
    if (c.status !== 'open') continue;
    if (c.started && ctx.turn === 0) continue;
    // members vote each round (AI); player votes stay as cast
    for (const p of c.proposals) for (const m of c.members) if (!ctx.isPlayer(m) || p.votes[m] === undefined) if (!ctx.isPlayer(m)) p.votes[m] = aiVote(ctx, c, m, p);
    if (c.round < c.rounds) {
      c.round++;
      continue;
    }
    // final tally: prestige-weighted majority without protector veto
    let best: CongressProposal | undefined;
    let bestMargin = 0;
    for (const p of c.proposals) {
      let yes = 0;
      let no = 0;
      let veto = false;
      for (const m of c.members) {
        if (!ctx.exists(m)) continue;
        const w = Math.max(5, ctx.s.states[m].prestige);
        const v = p.votes[m] ?? 'abstain';
        if (v === 'yes') yes += w;
        if (v === 'no') {
          no += w;
          if (ctx.s.states[m].tier === 'great_power' && c.subject && ctx.relation(m, c.subject) > 60) veto = true;
        }
      }
      const margin = yes - no;
      if (!veto && margin > bestMargin) {
        best = p;
        bestMargin = margin;
      }
    }
    if (best) {
      c.status = 'succeeded';
      ctx.s.stats.congressesSucceeded++;
      applyEffects(best.effects, ctx, c.convokedBy, { $THIS: c.convokedBy }, { source: 'congress', label: c.topic });
      if (c.kind === 'war' && c.warId && ctx.s.wars[c.warId]) {
        const w = ctx.s.wars[c.warId];
        const terms = (best as CongressProposal & { terms?: unknown }).terms as never;
        if (terms) concludePeace(ctx, w, terms, w.warScore >= 0 ? 'att' : 'def');
        else concludePeace(ctx, w, [{ kind: 'white_peace' }], 'none');
      }
      ctx.s.diplomacy.concert.cohesion = clamp(ctx.s.diplomacy.concert.cohesion + 10, 0, 100);
      // diplomatic success is prestige too: the author of the adopted settlement and the host city's convener
      const author = ctx.s.states[best.by];
      if (author && ctx.exists(best.by)) author.prestige += ctx.bal.progression.congressProposal;
      const host = ctx.s.states[c.convokedBy];
      if (host && c.convokedBy !== best.by && ctx.exists(c.convokedBy)) host.prestige += Math.round(ctx.bal.progression.congressProposal / 2);
      ctx.chronicle('congress', c.members, `O Congresso de ${c.city} chega a um acordo: ${best.description}.`, { congress: c.id, proposal: best.id }, 3);
    } else {
      c.status = 'failed';
      ctx.s.diplomacy.concert.cohesion = clamp(ctx.s.diplomacy.concert.cohesion - ctx.bal.congress.cohesionFail, 0, 100);
      ctx.chronicle('congress', c.members, `O Congresso de ${c.city} fracassa sem acordo sobre "${c.topic}".`, { congress: c.id }, 2);
    }
    ctx.s.diplomacy.concert.active = ctx.s.diplomacy.concert.cohesion >= 30;
  }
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
        convokeCongress(ctx, { topic: `A agressividade de ${st.name}`, members: [...gps, id], convokedBy: by, kind: 'infamy', subject: id });
        ctx.s.worldFlags[`infamyCongress:${id}`] = ctx.turn;
        if (!over) delete ctx.s.worldFlags[key];
      }
    }
  }
}

export function playerVote(ctx: Ctx, congressId: string, proposalId: string, vote: 'yes' | 'no' | 'abstain'): void {
  const c = ctx.s.diplomacy.congresses.find((x) => x.id === congressId);
  const p = c?.proposals.find((x) => x.id === proposalId);
  if (c && p && c.members.includes(ctx.player)) p.votes[ctx.player] = vote;
}

export function playerPropose(ctx: Ctx, congressId: string, description: string, effects: EffectExpr[]): void {
  const c = ctx.s.diplomacy.congresses.find((x) => x.id === congressId);
  if (!c || c.status !== 'open' || !c.members.includes(ctx.player)) return;
  c.proposals.push({ id: `${c.id}_p${c.proposals.length + 1}`, by: ctx.player, description, effects, votes: { [ctx.player]: 'yes' } });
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
