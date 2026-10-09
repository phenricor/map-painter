// Favours that are called in and congress pledges that bind (spec 0.5.0 con-4). A vote bought in the corridors with
// "Dever um favor" is a debt: the delegation that obliged comes back with a request (its congress vote, its side of a
// demand, or a public word against its rival) within favorCallMonths; refusing costs relations and spends the favour.
// The "support in the next congress" promised in an audience becomes a pledged vote in the next congress both attend;
// changing it costs credibility and relations.
import type { Congress, DiploMessage, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { takeSide } from './plays';
import { remember } from './audience';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface FavorAsk {
  kind: 'vote' | 'play' | 'support';
  congress?: string;
  proposal?: string;
  play?: string;
  side?: 'att' | 'def';
  rival?: StateId;
  /** the button that grants it */
  accept: string;
  /** what granting it costs, besides the favour (pt-BR) */
  acceptLoss?: string;
  ask: string;
}

/** the proposal a delegation backs in a congress: its own, else the one it votes for */
function favourite(c: Congress, who: StateId) {
  return c.proposals.find((p) => p.by === who) ?? c.proposals.find((p) => p.votes[who] === 'yes');
}

/** Pure: what `creditor` would ask of `debtor` now (null: nothing to ask yet; `fallback` always finds something). */
export function favorAsk(ctx: Ctx, creditor: StateId, debtor: StateId, fallback: boolean): FavorAsk | null {
  for (const c of ctx.s.diplomacy.congresses) {
    if (c.status !== 'open' || !c.members.includes(creditor) || !c.members.includes(debtor)) continue;
    const p = favourite(c, creditor);
    if (!p || p.votes[debtor] === 'yes') continue;
    return { kind: 'vote', congress: c.id, proposal: p.id, accept: 'Votar como pedem', ask: `Agora pede seu voto por "${p.description}" no Congresso de ${c.city}.` };
  }
  for (const play of ctx.s.diplomacy.plays ?? []) {
    if (play.status !== 'open' || play.by === debtor || play.target === debtor || play.att.includes(debtor) || play.def.includes(debtor)) continue;
    if (play.by !== creditor && play.target !== creditor) continue;
    const side = play.by === creditor ? 'att' : 'def';
    const other = side === 'att' ? play.target : play.by;
    return { kind: 'play', play: play.id, side, accept: `Apoiar ${ctx.stateName(creditor)}`, acceptLoss: `relações com ${ctx.stateName(other)} pioram`, ask: `Agora pede seu apoio na disputa com ${ctx.stateName(other)} (${play.demand}).` };
  }
  if (!fallback) return null;
  const rival = ctx
    .liveStates()
    .filter((x) => x !== creditor && x !== debtor && ctx.s.states[x].tier === 'great_power' && ctx.relation(creditor, x) < 0)
    .sort((a, b) => ctx.relation(creditor, a) - ctx.relation(creditor, b) || (a < b ? -1 : 1))[0];
  const loss = ctx.bal.concertPaths.favorRefuseRelations;
  if (rival) return { kind: 'support', rival, accept: 'Declarar apoio', acceptLoss: `relações com ${ctx.stateName(rival)} −${Math.round(loss * 0.7)}`, ask: `Agora pede uma declaração pública de apoio diante de ${ctx.stateName(rival)}.` };
  return { kind: 'support', accept: 'Declarar apoio', ask: 'Agora pede uma declaração pública de amizade.' };
}

/** Monthly: each favour the player owes is called in, at the latest after favorCallMonths. */
export function favorsMonthly(ctx: Ctx): void {
  const debts = ctx.s.diplomacy.favorDebts;
  if (!debts?.length) return;
  const b = ctx.bal.concertPaths;
  const keep: typeof debts = [];
  for (const d of debts) {
    if (!ctx.exists(d.creditor) || !ctx.exists(d.debtor) || !ctx.isPlayer(d.debtor)) continue;
    const age = ctx.turn - d.turn;
    // one request at a time from the same delegation
    if (age < b.favorMinMonths || ctx.s.diplomacy.incoming.some((m) => m.action === 'call_favor' && m.from === d.creditor && m.to === d.debtor)) {
      keep.push(d);
      continue;
    }
    const due = age >= b.favorCallMonths;
    const ask = favorAsk(ctx, d.creditor, d.debtor, due);
    if (!ask || (!due && !ctx.rng(`favor/${d.creditor}/${d.turn}/${ctx.turn}`).chance(b.favorChance))) {
      keep.push(d);
      continue;
    }
    const c = ask.congress ? ctx.s.diplomacy.congresses.find((x) => x.id === ask.congress) : undefined;
    const months = c ? clamp(c.rounds - c.round + 1, 1, b.favorReplyMonths) : b.favorReplyMonths;
    const msg: DiploMessage = {
      id: ctx.uid('msg'),
      from: d.creditor,
      to: d.debtor,
      action: 'call_favor',
      turn: ctx.turn,
      expiresTurn: ctx.turn + months,
      text: `${ctx.stateName(d.creditor)} cobra o favor. Votou com você em ${d.city}. ${ask.ask}`,
      params: { favor: { ...ask, since: d.turn, city: d.city } },
    };
    ctx.s.diplomacy.incoming.push(msg);
    if (ctx.isPlayer(d.debtor)) ctx.ticker(`${ctx.stateName(d.creditor)} cobra o favor que você deve.`, { kind: 'state', id: d.creditor }, 2);
  }
  ctx.s.diplomacy.favorDebts = keep;
}

/** The player's answer to a favour called in (or its expiry, a refusal). Returns pt-BR text. */
export function resolveFavor(ctx: Ctx, m: DiploMessage, accept: boolean): string {
  const ask = (m.params?.favor ?? {}) as FavorAsk;
  const fav = ctx.s.diplomacy.favors;
  const key = `${m.to}>${m.from}`;
  if (fav[key]) {
    fav[key] = Math.max(0, fav[key] - 1);
    if (!fav[key]) delete fav[key];
  }
  const b = ctx.bal.concertPaths;
  const C = ctx.stateName(m.from);
  if (!accept) {
    ctx.addRelation(m.from, m.to, -b.favorRefuseRelations);
    ctx.chronicle('news', [m.from, m.to], `${ctx.stateName(m.to)} recusa pagar o favor devido a ${C}.`, {}, 1);
    return `Favor recusado: relações com ${C} −${b.favorRefuseRelations}.`;
  }
  ctx.addRelation(m.from, m.to, 3);
  if (ask.kind === 'vote') {
    const c = ctx.s.diplomacy.congresses.find((x) => x.id === ask.congress && x.status === 'open');
    const p = c?.proposals.find((x) => x.id === ask.proposal);
    if (!c || !p || !c.members.includes(m.to)) return `O congresso já terminou; ${C} dá o favor por pago.`;
    for (const o of c.proposals) if (o !== p && o.votes[m.to] === 'yes') o.votes[m.to] = 'abstain';
    p.votes[m.to] = 'yes';
    (c.pledged ??= {})[`${m.to}/${p.id}`] = m.from;
    return `Favor pago: você vota com ${C} no Congresso de ${c.city}.`;
  }
  if (ask.kind === 'play') {
    const play = (ctx.s.diplomacy.plays ?? []).find((p) => p.id === ask.play && p.status === 'open');
    if (!play) return `A disputa já se resolveu; ${C} dá o favor por pago.`;
    takeSide(ctx, play, m.to, ask.side ?? 'def');
    const other = ask.side === 'att' ? play.target : play.by;
    ctx.addRelation(m.to, other, -Math.round(b.favorRefuseRelations * 0.5));
    return `Favor pago: você apoia ${C} na disputa.`;
  }
  if (ask.rival && ctx.exists(ask.rival)) ctx.addRelation(m.to, ask.rival, -Math.round(b.favorRefuseRelations * 0.7));
  ctx.addRelation(m.from, m.to, 5);
  return `Favor pago: você declara apoio a ${C}.`;
}

// ------------------------------------------------------------------ congress pledges (the audience's promise)
/** an audience concession "support in the next congress": recorded as a pledge to bind in the next congress */
export function addCongressPledge(ctx: Ctx, by: StateId, to: StateId): void {
  const list = (ctx.s.diplomacy.congressPledges ??= []);
  if (list.some((p) => p.by === by && p.to === to && !p.congress)) return;
  list.push({ by, to, turn: ctx.turn });
}

/** the pledge that binds the player in congress `c`, if any */
export function pledgeIn(ctx: Ctx, c: Congress): { to: StateId; proposal?: string; vote?: 'yes' | 'no' } | undefined {
  return (ctx.s.diplomacy.congressPledges ?? []).find((p) => p.congress === c.id && ctx.isPlayer(p.by));
}

/**
 * Monthly, after the congresses: a pledge binds to the first congress both attend (the player's vote goes where the
 * promised delegation's goes, and stays pledged); when that congress closes, the vote is checked.
 */
export function pledgesMonthly(ctx: Ctx): void {
  const list = ctx.s.diplomacy.congressPledges;
  if (!list?.length) return;
  const b = ctx.bal.concertPaths;
  const keep: typeof list = [];
  for (const p of list) {
    if (!ctx.exists(p.by) || !ctx.exists(p.to)) continue;
    if (!p.congress) {
      const c = ctx.s.diplomacy.congresses.find((x) => x.status === 'open' && x.members.includes(p.by) && x.members.includes(p.to) && x.proposals.length > 0);
      const fav = c && (favourite(c, p.to) ?? (c.proposals.length === 1 && c.proposals[0].votes[p.to] === 'no' ? c.proposals[0] : undefined));
      if (!c || !fav) {
        // a promise nobody could keep fades after ten years
        if (ctx.turn - p.turn < 120) keep.push(p);
        continue;
      }
      p.congress = c.id;
      p.proposal = fav.id;
      p.vote = fav.votes[p.to] === 'no' ? 'no' : 'yes';
      if (p.vote === 'yes') for (const o of c.proposals) if (o !== fav && o.votes[p.by] === 'yes') o.votes[p.by] = 'abstain';
      fav.votes[p.by] = p.vote;
      (c.pledged ??= {})[`${p.by}/${fav.id}`] = p.to;
      if (ctx.isPlayer(p.by)) ctx.ticker(`Congresso de ${c.city}: seu voto está empenhado com ${ctx.stateName(p.to)}, como prometido.`, undefined, 2);
      keep.push(p);
      continue;
    }
    const c = ctx.s.diplomacy.congresses.find((x) => x.id === p.congress);
    if (c && c.status === 'open') {
      keep.push(p);
      continue;
    }
    // the congress closed (or was dropped from the record): was the word kept?
    const prop = c?.proposals.find((x) => x.id === p.proposal);
    const kept = !!c && !!prop && c.members.includes(p.by) && (prop.votes[p.by] ?? 'abstain') === p.vote;
    if (kept) {
      ctx.addRelation(p.by, p.to, 5);
      continue;
    }
    const st = ctx.s.states[p.by];
    st.credibility = clamp((st.credibility ?? ctx.bal.spheres.credibilityBase) - b.pledgeCredibility, 0, 100);
    ctx.addRelation(p.to, p.by, -b.pledgeRelations);
    const T = ctx.s.states[p.to];
    for (const cid of [T.ruler, ...Object.keys(ctx.s.characters).filter((k) => ctx.s.characters[k].state === p.to && ctx.s.characters[k].role === 'foreign_minister').sort()]) {
      const ch = ctx.s.characters[cid];
      if (!ch || ch.died) continue;
      remember(ctx, ch.id, { date: { ...ctx.date }, kind: 'betrayal', summary: `${ctx.stateName(p.by)} prometeu apoio no congresso${c ? ` de ${c.city}` : ''} e não cumpriu.`, sentiment: -2, withState: p.by });
    }
    ctx.chronicle('news', [p.to, p.by], `${ctx.stateName(p.to)} acusa ${ctx.stateName(p.by)} de faltar ao voto prometido${c ? ` no Congresso de ${c.city}` : ''}.`, {}, 2);
    if (ctx.isPlayer(p.by)) ctx.ticker(`Você faltou ao voto prometido a ${ctx.stateName(p.to)}: credibilidade −${b.pledgeCredibility}, relações −${b.pledgeRelations}.`, undefined, 2);
  }
  ctx.s.diplomacy.congressPledges = keep;
}
