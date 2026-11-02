// Congress rulings that can be defied (spec 0.6.2 cgr): a settlement that takes something from a party (provinces, or
// the terms of an imposed peace) waits for its answer. Accepted — it applies, as before. Refused — sanctions at once
// (relations by the relation before, infamy, an embargo on income), a casus belli for every power that voted it, and
// a coalition only if the powers decide it ([INVARIANTE] docs/03 § 5.3: never an automatic war).
import { omissionPenalty } from './congress-power';
import type { Congress, CongressProposal, CongressRuling, PeaceTerm, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { pushSystemEvent } from './events';
import { militaryStrength } from './rank';
import { callCandidates, callWill } from './allies';
import { grantCb } from './diplomacy';
import { addCohesion, adoptCongress, closeEvent, recentAcquisitions } from './congress';
import { joinWar, startWar, termCost } from './war';
import { applyEffects } from '../rules/effects';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
type WarProposal = CongressProposal & { terms?: PeaceTerm[]; termsSide?: 'att' | 'def' };

export function rulingOf(ctx: Ctx, id: string): { c: Congress; p: CongressProposal } | undefined {
  const c = ctx.s.diplomacy.congresses.find((x) => x.id === id);
  const p = c?.ruling ? c.proposals.find((x) => x.id === c.ruling!.proposal) : undefined;
  return c && p ? { c, p } : undefined;
}

/** spec 0.18.3 cgr-5: every party a decision binds must consent — both leaders of a war the congress closes (the one
 *  that gives up the most first), whoever loses provinces, and a state the decision itself punishes */
export function consentsOf(ctx: Ctx, c: Congress, p: CongressProposal): StateId[] {
  const wp = p as WarProposal;
  if (c.kind === 'war' && c.warId) {
    const w = ctx.s.wars[c.warId];
    if (!w) return [];
    const terms = (wp.terms ?? []).filter((t) => t.kind !== 'white_peace');
    // with terms, the beaten leader gives up the most; in a white peace, the leader ahead gives up its gains
    const side = terms.length ? (wp.termsSide ?? (w.warScore >= 0 ? 'att' : 'def')) : w.warScore >= 0 ? 'def' : 'att';
    const first = side === 'att' ? w.leaders[1] : w.leaders[0];
    return [first, ...w.leaders.filter((x) => x !== first)];
  }
  const losers = new Map<StateId, number>();
  for (const e of p.effects) {
    if (e[0] === 'province.transfer') {
      const owner = ctx.s.provinces[String(e[1])]?.owner;
      if (owner && owner !== e[2]) losers.set(owner, (losers.get(owner) ?? 0) + 2);
    } else if (e[0] === 'as' && typeof e[1] === 'string') {
      // ['as', X, ['state.prestige', -n], …]: the decision punishes X
      const hurts = (e.slice(2) as unknown[]).some((x) => Array.isArray(x) && (x[0] === 'state.prestige' || x[0] === 'state.stability') && Number(x[1]) < 0);
      if (hurts) losers.set(e[1], (losers.get(e[1]) ?? 0) + 1);
    }
  }
  if (c.kind === 'union' && c.subject) losers.set(c.subject, (losers.get(c.subject) ?? 0) + 1);
  return [...losers].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map((x) => x[0]);
}

/** who must still accept an adopted proposal (the first that has not consented) */
export function obligatedOf(ctx: Ctx, c: Congress, p: CongressProposal): StateId | undefined {
  return consentsOf(ctx, c, p).find((x) => ctx.exists(x) && p.votes[x] !== 'yes' && ctx.s.states[x].tier !== 'insurgent');
}

/** the ruling an adopted proposal opens, or null when everyone it binds has consented (voted for it, or accepted) */
export function rulingFor(ctx: Ctx, c: Congress, p: CongressProposal): CongressRuling | null {
  const ob = obligatedOf(ctx, c, p);
  if (!ob) return null;
  const yes = c.members.filter((m) => m !== ob && p.votes[m] === 'yes' && ctx.exists(m)).sort();
  return { proposal: p.id, obligated: ob, yes, deadline: ctx.turn + ctx.bal.rulings.answerMonths };
}

/** what the obliged party gives up, as peace terms (to price and describe it) */
function rulingTerms(ctx: Ctx, c: Congress, p: CongressProposal): PeaceTerm[] {
  const wp = p as WarProposal;
  if (c.kind === 'war') return (wp.terms ?? []).filter((t) => t.kind !== 'white_peace');
  return p.effects.filter((e) => e[0] === 'province.transfer').map((e) => ({ kind: 'province', province: String(e[1]), to: String(e[2]) }) as PeaceTerm);
}
export function rulingCost(ctx: Ctx, congressId: string): number {
  const r = rulingOf(ctx, congressId);
  return r ? rulingTerms(ctx, r.c, r.p).reduce((t, x) => t + termCost(ctx, x), 0) : 0;
}

/** the sanctions and the coalition a refusal would bring, and the AI's chance of accepting (cgr-1/2/3) */
export function rulingOutlook(ctx: Ctx, c: Congress, ruling: CongressRuling) {
  const b = ctx.bal.rulings;
  const ob = ruling.obligated;
  const p = c.proposals.find((x) => x.id === ruling.proposal)!;
  const sanctions = ruling.yes
    .filter((m) => ctx.exists(m))
    .map((m) => {
      const rel = ctx.relation(m, ob);
      return { id: m, name: ctx.stateName(m), delta: -(rel >= b.friendAt ? b.relFriend : rel <= b.hostileAt ? b.relHostile : b.relNeutral) };
    });
  const willing = coalitionCandidates(ctx, ruling, true);
  // spec 0.18.3 cgr-6: the obliged party sounds out its allies — only those that would answer its call count
  const consulted = consultAllies(ctx, ob, willing);
  const allies = consulted.filter((x) => x.joins).map((x) => x.id);
  const power = willing.reduce((t, m) => t + militaryStrength(ctx, m), 0);
  const theirs = militaryStrength(ctx, ob) + allies.reduce((t, x) => t + militaryStrength(ctx, x), 0);
  const ratio = Math.round((power / Math.max(1, theirs)) * 10) / 10;
  // what this party gives up: the terms when it is the one that pays; in a peace, the gains of its war score
  const w = c.kind === 'war' && c.warId ? ctx.s.wars[c.warId] : undefined;
  const pays = !w || consentsOf(ctx, c, p)[0] === ob;
  const loses = pays ? rulingTerms(ctx, c, p) : [];
  const myScore = w ? (w.attackers.includes(ob) ? w.warScore : -w.warScore) : 0;
  const lose = loses.length
    ? loses.map((t) => (t.kind === 'province' ? ctx.provinceName(t.province) : t.kind === 'indemnity' ? 'indenização' : t.kind === 'vassalize' ? 'vassalagem' : t.kind === 'humiliate' ? 'humilhação' : t.kind === 'reform' ? 'reforma imposta' : t.kind))
    : w
      ? [myScore > 0 ? `os ganhos da guerra (placar ${Math.round(myScore)})` : 'a guerra, como está']
      : [p.description];
  // the AI weighs the risk of a coalition and the sanctions against what it would give up, and its ruler's temper
  const ruler = ctx.s.characters[ctx.s.states[ob]?.ruler ?? ''];
  const temper = (ruler?.traits.includes('proud') ? -b.proud : 0) + (ruler?.traits.includes('cautious') ? b.cautious : 0);
  const risk = ratio >= b.coalitionRatio ? clamp((ratio - 1) * b.riskStep, 0, b.riskMax) : 0;
  const loss = (loses.reduce((t, x) => t + termCost(ctx, x), 0) + (w && !loses.length ? Math.max(0, myScore) : 0)) * b.lossWeight;
  const score = risk + b.sanctionWeight + temper - loss;
  const accept = clamp(1 / (1 + Math.exp(-score / 10)), 0.05, 0.95);
  return {
    lose,
    sanctions,
    infamy: b.infamy,
    embargo: Math.round(b.embargoIncome * 100),
    months: b.embargoMonths,
    coalition: { ids: willing, power: Math.round(power), theirs: Math.round(theirs), ratio, enough: ratio >= b.coalitionRatio },
    allies: consulted,
    acceptChance: Math.round(accept * 100) / 100,
  };
}

/** spec 0.18.3 cgr-6: whether each treaty partner of `ob` would enter a war the congress coalition brings (the same
 *  reckoning as a call to arms, so the answer on the screen is the one the call would get) */
export function consultAllies(ctx: Ctx, ob: StateId, coalition: StateId[]): { id: StateId; name: string; joins: boolean; S: number; T: number; why: string }[] {
  const lead = coalition.slice().sort((a, b) => militaryStrength(ctx, b) - militaryStrength(ctx, a) || (a < b ? -1 : 1))[0];
  if (!lead) return [];
  return callCandidates(ctx, ob, lead, 'def', coalition).map((cand) => {
    const v = callWill(ctx, cand.id, ob, lead, 'def', cand.treaty, { mine: [ob], theirs: coalition });
    const top = Object.entries(v.parts).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
    return { id: cand.id, name: ctx.stateName(cand.id), joins: v.joins, S: v.S, T: v.T, why: top ? v.notes[top[0]] : '' };
  });
}

/** powers that voted the ruling and could take up arms for it: not allied to the refuser, not its friends */
function coalitionCandidates(ctx: Ctx, ruling: CongressRuling, includePlayer: boolean): StateId[] {
  const b = ctx.bal.rulings;
  const ob = ruling.obligated;
  const allies = new Set(ctx.allies(ob));
  return ruling.yes.filter(
    (m) => ctx.exists(m) && (includePlayer || !ctx.isPlayer(m)) && !allies.has(m) && ctx.relation(m, ob) < b.coalitionRelation && ctx.s.states[m].overlord !== ob && ctx.s.states[ob].overlord !== m,
  );
}

// ------------------------------------------------------------------ opening, answering
export function openRuling(ctx: Ctx, c: Congress, p: CongressProposal, ruling: CongressRuling): void {
  c.status = 'awaiting';
  c.ruling = ruling;
  const ob = ruling.obligated;
  const months = ruling.deadline - ctx.turn;
  ctx.chronicle('congress', c.members, `O Congresso de ${c.city} adota: ${p.description}. ${ctx.stateName(ob)} tem ${months} meses para acatar ou recusar.`, { congress: c.id, proposal: p.id }, 3);
  closeEvent(ctx, c, `O congresso adota: ${p.description}. Falta a resposta de ${ctx.stateName(ob)} (${months} meses).`);
  if (ctx.isPlayer(ob) && !ctx.s.meta.observer) {
    const o = rulingOutlook(ctx, c, ruling);
    const sanc = o.sanctions.map((x) => `${x.name} ${x.delta}`).join(', ');
    const sounded = o.allies.length ? ` Seus aliados, consultados: ${o.allies.map((a) => `${a.name} ${a.joins ? 'entraria' : 'não entraria'} (${a.why})`).join('; ')}.` : ' Você não tem aliados a consultar.';
    pushSystemEvent(ctx, ob, {
      id: 'system.congress_ruling',
      kind: 'complication',
      title: `O Congresso de ${c.city} decide contra você`,
      text: `${p.description}. Acatar: você entrega ${o.lose.join(', ')}. Recusar: relações ${sanc || 'sem mudança'}; infâmia +${o.infamy}; embargo de ${o.months} meses (renda −${o.embargo}%); ${o.coalition.ids.length ? `${o.coalition.ids.map((x) => ctx.stateName(x)).join(', ')} ganham o direito de impor a decisão pela guerra (força somada ${o.coalition.ratio}× a sua com os aliados)` : 'ninguém em condições de impor a decisão pela guerra'}. Sem resposta em ${months} meses, a decisão vale como acatada.${o.coalition.ids.length ? sounded : ''}`,
      image: 'palace',
      choices: [
        { id: 'accept', label: 'Acatar a decisão', effects: [], fx: `entrega ${o.lose.join(', ')}`, default: true },
        { id: 'defy', label: 'Recusar a decisão', effects: [], fx: `infâmia +${o.infamy} · embargo −${o.embargo}% · ${o.coalition.enough ? 'risco de coalizão' : 'coalizão improvável hoje'}` },
      ],
      anchors: [c.id, ob],
      expiresInTurns: months,
    });
  }
}

export function acceptRuling(ctx: Ctx, c: Congress, silence = false): void {
  const r = c.ruling;
  const p = r && c.proposals.find((x) => x.id === r.proposal);
  if (!r || !p || c.status !== 'awaiting') return;
  r.decided = 'accepted';
  ctx.chronicle('congress', [r.obligated, ...r.yes], `${ctx.stateName(r.obligated)} acata a decisão do Congresso de ${c.city}${silence ? ' (sem responder no prazo)' : ''}.`, { congress: c.id }, 2);
  // cgr-5: the acceptance is its consent; the next party the decision binds is asked in turn
  p.votes[r.obligated] = 'yes';
  const next = rulingFor(ctx, c, p);
  if (next) openRuling(ctx, c, p, next);
  else adoptCongress(ctx, c, p);
}

export function defyRuling(ctx: Ctx, c: Congress): void {
  const r = c.ruling;
  if (!r || c.status !== 'awaiting') return;
  const b = ctx.bal.rulings;
  const ob = r.obligated;
  const O = ctx.s.states[ob];
  const o = rulingOutlook(ctx, c, r);
  r.decided = 'defied';
  r.until = ctx.turn + b.cbMonths;
  c.status = 'defied';
  for (const x of o.sanctions) ctx.addRelation(x.id, ob, x.delta);
  O.infamy = clamp(O.infamy + b.infamy, 0, 100);
  O.flags.embargo_until = Math.max(Number(O.flags.embargo_until ?? 0), ctx.turn + b.embargoMonths);
  for (const m of r.yes) {
    if (!ctx.exists(m)) continue;
    grantCb(ctx, m, ob, 'congress', b.cbMonths);
    const cb = ctx.s.diplomacy.casusBelli.find((x) => x.from === m && x.to === ob && x.type === 'congress');
    if (cb) cb.congress = c.id;
  }
  addCohesion(ctx, c.area ?? 'europe', -b.cohesionDefied);
  ctx.chronicle('congress', [ob, ...r.yes], `${O.name} recusa a decisão do Congresso de ${c.city}. Vêm as sanções, e ${r.yes.length ? `${r.yes.map((m) => ctx.stateName(m)).join(', ')} ganham o direito de impô-la pela força` : 'ninguém tem como impô-la'}.`, { congress: c.id }, 3);
  if (c.members.includes(ctx.player) && !ctx.isPlayer(ob) && !ctx.s.meta.observer) {
    pushSystemEvent(ctx, ctx.player, {
      id: 'system.congress_defied',
      kind: 'news',
      title: `${O.name} recusa a decisão do Congresso de ${c.city}`,
      text: `Sanções em vigor por ${b.embargoMonths} meses (relações, infâmia +${b.infamy}, embargo −${Math.round(b.embargoIncome * 100)}% da renda).${r.yes.includes(ctx.player) ? ` Você tem casus belli para impor a decisão por ${b.cbMonths} meses.` : ''}`,
      image: 'palace',
      choices: [{ id: 'ok', label: 'Entendido', effects: [], default: true }],
      anchors: [c.id],
      expiresInTurns: 3,
    });
  }
}

/** each month: the AI answers, silence becomes acceptance, and powers decide whether to enforce a refused ruling */
export function rulingsMonthly(ctx: Ctx): void {
  const b = ctx.bal.rulings;
  for (const c of ctx.s.diplomacy.congresses) {
    const r = c.ruling;
    if (!r) continue;
    if (c.status === 'awaiting') {
      if (!ctx.exists(r.obligated)) acceptRuling(ctx, c, true);
      else if (!ctx.isPlayer(r.obligated) || ctx.s.meta.observer) {
        const o = rulingOutlook(ctx, c, r);
        if (ctx.rng(`ruling/${c.id}`).chance(o.acceptChance)) acceptRuling(ctx, c);
        else defyRuling(ctx, c);
      } else if (ctx.turn >= r.deadline) acceptRuling(ctx, c, true);
      continue;
    }
    // spec 0.30.0 CON-7: refused and nobody enforced it in time — the world members that voted it pay for the omission
    if (c.status === 'defied' && !r.war && !r.omitted && r.until !== undefined && ctx.turn >= r.until - b.cbMonths + ctx.bal.power.congress.enforceMonths && ctx.s.power) {
      r.omitted = true;
      omissionPenalty(ctx, c);
      addCohesion(ctx, c.area ?? 'europe', -ctx.bal.power.congress.omissionCohesion);
    }
    // a coalition: never in the month of the refusal, never automatic — the powers decide (cgr-3)
    if (c.status !== 'defied' || r.war || !r.until || ctx.turn >= r.until || ctx.turn <= r.until - b.cbMonths || !ctx.exists(r.obligated)) continue;
    const o = rulingOutlook(ctx, c, r);
    const ai = coalitionCandidates(ctx, r, false).filter((m) => !ctx.atWarWith(m, r.obligated));
    if (!ai.length || !o.coalition.enough) continue;
    if (!ctx.rng(`coalition/${c.id}/${ctx.turn}`).chance(b.coalitionChance)) continue;
    formCoalition(ctx, c, r, ai);
  }
}

function formCoalition(ctx: Ctx, c: Congress, r: CongressRuling, all: StateId[]): void {
  const ob = r.obligated;
  // tre-1: a state in truce with the refuser keeps the peace it signed
  const members = all.filter((m) => !ctx.hasTreaty(m, ob, 'truce'));
  if (!members.length) return;
  const sorted = members.slice().sort((a, b) => militaryStrength(ctx, b) - militaryStrength(ctx, a) || (a < b ? -1 : 1));
  // an imposed peace refused: the coalition joins the war still under way against the refuser
  const ongoing = c.kind === 'war' && c.warId ? ctx.s.wars[c.warId] : undefined;
  let warId: string;
  if (ongoing && (ongoing.attackers.includes(ob) || ongoing.defenders.includes(ob))) {
    const side = ongoing.attackers.includes(ob) ? 'def' : 'att';
    for (const m of sorted) if (!ongoing.attackers.includes(m) && !ongoing.defenders.includes(m)) joinWar(ctx, ongoing.id, m, side, `Congresso de ${c.city}`);
    warId = ongoing.id;
  } else {
    const w = startWar(ctx, sorted[0], ob, { kind: 'enforce', by: sorted[0], target: ob, congress: c.id }, 'congress', false);
    for (const m of sorted.slice(1)) if (!w.attackers.includes(m) && !w.defenders.includes(m)) joinWar(ctx, w.id, m, 'att', `Congresso de ${c.city}`);
    warId = w.id;
  }
  r.war = warId;
  // cgr-7: the concert at war with one of its own is the concert breaking
  addCohesion(ctx, c.area ?? 'europe', -ctx.bal.rulings.cohesionEnforced);
  const w = ctx.s.wars[warId];
  ctx.chronicle('war.declared', [...sorted, ob], `Uma coalizão (${sorted.map((m) => ctx.stateName(m)).join(', ')}) toma as armas para impor a decisão do Congresso de ${c.city} a ${ctx.stateName(ob)}.`, { congress: c.id, war: warId }, 3);
  // the player who voted it is invited (cgr-3 / aceite 6)
  if (r.yes.includes(ctx.player) && !ctx.isPlayer(ob) && w && !w.attackers.includes(ctx.player) && !w.defenders.includes(ctx.player) && !ctx.s.meta.observer) {
    const side = w.attackers.includes(sorted[0]) ? 'att' : 'def';
    pushSystemEvent(ctx, ctx.player, {
      id: 'system.coalition_invite',
      kind: 'opportunity',
      title: `Coalizão para impor o Congresso de ${c.city}`,
      text: `${sorted.map((m) => ctx.stateName(m)).join(', ')} vão à guerra contra ${ctx.stateName(ob)}, que recusou a decisão que você votou. Entrar mostra que a palavra do concerto vale; ficar de fora não custa nada além disso.`,
      image: 'battle',
      choices: [
        { id: 'join', label: 'Entrar na coalizão', effects: [] },
        { id: 'decline', label: 'Ficar de fora', effects: [], default: true },
      ],
      anchors: [warId, side, c.id],
      expiresInTurns: 3,
    });
  }
}

// ------------------------------------------------------------------ the end of an enforcement war
/** the coalition won: the ruling is imposed as it was adopted */
export function enforceRuling(ctx: Ctx, congressId: string): string | null {
  const x = rulingOf(ctx, congressId);
  if (!x) return null;
  const { c, p } = x;
  applyEffects(p.effects, ctx, c.convokedBy, { $THIS: c.convokedBy }, { source: 'congress', label: c.topic });
  for (const e of p.effects) if (e[0] === 'province.transfer') delete ctx.s.worldFlags[`acq:${String(e[1])}`];
  c.status = 'succeeded';
  ctx.chronicle('congress', [c.ruling!.obligated, ...c.ruling!.yes], `A decisão do Congresso de ${c.city} é imposta pela força: ${p.description}.`, { congress: c.id }, 3);
  return `a decisão do Congresso de ${c.city}`;
}

/** the coalition lost (or made a white peace): the treaty stands, and the question leaves the table */
export function upholdDefiance(ctx: Ctx, congressId: string): void {
  const x = rulingOf(ctx, congressId);
  if (!x) return;
  const { c } = x;
  const ob = c.ruling!.obligated;
  if (c.subject) for (const a of recentAcquisitions(ctx, c.subject)) delete ctx.s.worldFlags[`acq:${a.pid}`];
  c.ruling!.until = ctx.turn;
  ctx.chronicle('congress', [ob, ...c.ruling!.yes], `A coalizão não impõe a decisão do Congresso de ${c.city}: ${ctx.stateName(ob)} mantém o que tinha.`, { congress: c.id }, 3);
}

// ------------------------------------------------------------------ the player enforces a refused ruling
/** the refused ruling the player may enforce against `target` with its congress casus belli, if any */
export function enforceOption(ctx: Ctx, me: StateId, target: StateId): { congress: string; city: string; description: string; allies: string[] } | null {
  for (const c of ctx.s.diplomacy.congresses) {
    const r = c.ruling;
    if (c.status !== 'defied' || !r || r.obligated !== target || !r.yes.includes(me) || r.war || !r.until || ctx.turn >= r.until) continue;
    if (!ctx.s.diplomacy.casusBelli.some((x) => x.from === me && x.to === target && x.type === 'congress' && x.congress === c.id)) continue;
    const p = c.proposals.find((x) => x.id === r.proposal);
    return { congress: c.id, city: c.city, description: p?.description ?? c.topic, allies: coalitionCandidates(ctx, r, false).map((m) => ctx.stateName(m)) };
  }
  return null;
}
export function enforceBlocked(ctx: Ctx, me: StateId, target: StateId, congress: string | undefined): string | null {
  const o = enforceOption(ctx, me, target);
  return o && o.congress === congress ? null : 'Não há decisão de congresso recusada que você possa impor a esse Estado.';
}
/** the player declared to enforce: the willing powers that voted the ruling join (each decides by the same reckoning) */
export function joinEnforcers(ctx: Ctx, warId: string, congress: string): void {
  const x = rulingOf(ctx, congress);
  const w = ctx.s.wars[warId];
  if (!x || !w || !x.c.ruling) return;
  x.c.ruling.war = warId;
  addCohesion(ctx, x.c.area ?? 'europe', -ctx.bal.rulings.cohesionEnforced);
  for (const m of coalitionCandidates(ctx, x.c.ruling, false)) {
    if (w.attackers.includes(m) || w.defenders.includes(m) || ctx.atWarWith(m, x.c.ruling.obligated)) continue;
    if (ctx.rng(`enforce-join/${warId}/${m}`).chance(0.6)) joinWar(ctx, warId, m, 'att', `Congresso de ${x.c.city}`);
  }
}

/** a congress still deciding: open, waiting for the obliged party, or refused with its sanctions in force */
export function pendingCongress(ctx: Ctx, c: Congress): boolean {
  return c.status === 'open' || c.status === 'awaiting' || (c.status === 'defied' && !!c.ruling?.until && ctx.turn < c.ruling.until);
}
