// Disputes and the congresses that settle them (spec 0.5.0 usr-1, evt-1). A congress convoked by an event — the
// Director, the fallback generator or a script — must be about something real: a live war (a peace congress with the
// parties, the enemy included) or a treaty under revision. A mediation between two states needs a live dispute and
// ends in something: a peace congress, a mediated settlement of the demand, or a revision congress.
import type { DiploPlay, StateId, War } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import { pendingCongress } from './rulings';
import type { Ctx } from '../ctx';
import { concedePlay, openPlays } from './plays';
import { areaOfState, convokeCongress, recentAcquisitions, revisionBlocked, revisionWait } from './congress';

/** a war between sovereign states (civil wars and native lands do not go to congress) */
function stateWar(ctx: Ctx, w: War): boolean {
  if (w.civil) return false;
  return [w.leaders[0], w.leaders[1]].every((x) => {
    const X = ctx.s.states[x];
    return X && X.tier !== 'insurgent' && !X.flags.rebel && X.flags.native === undefined;
  });
}

export type Dispute = { kind: 'war'; war: War } | { kind: 'play'; play: DiploPlay } | { kind: 'settlement'; subject: StateId; from: StateId };

/** the live dispute between two states, if any: a war on opposite sides, an open demand, or land taken recently */
export function disputeBetween(ctx: Ctx, a: StateId, b: StateId): Dispute | null {
  if (!a || !b || a === b || !ctx.exists(a) || !ctx.exists(b)) return null;
  for (const wid of sortedIds(ctx.s.wars)) {
    const w = ctx.s.wars[wid];
    if (!stateWar(ctx, w)) continue;
    if ((w.attackers.includes(a) && w.defenders.includes(b)) || (w.attackers.includes(b) && w.defenders.includes(a))) return { kind: 'war', war: w };
  }
  const play = openPlays(ctx).find((p) => (p.by === a && p.target === b) || (p.by === b && p.target === a));
  if (play) return { kind: 'play', play };
  for (const [subject, from] of [
    [a, b],
    [b, a],
  ])
    if (revisionWait(ctx, subject) === 0 && recentAcquisitions(ctx, subject).some((x) => x.from === from)) return { kind: 'settlement', subject, from };
  return null;
}

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** whole-word, case-insensitive mention of a name (≥ 4 letters) in a text */
export function mentions(text: string, name: string | undefined): boolean {
  if (!name || name.length < 4) return false;
  return new RegExp(`(^|[^\\p{L}])${esc(name)}($|[^\\p{L}])`, 'iu').test(text);
}

export interface CongressPlan {
  kind: 'war' | 'settlement';
  topic: string;
  warId?: string;
  subject?: StateId;
  parties: StateId[];
  area: string;
}

/**
 * What a congress convoked by an event is about (spec 0.5.0 usr-1). A live war tied to the topic — the war id given,
 * a party, a province held by a party or the war's name in the topic, or members on both sides — and involving the
 * player or a member becomes a peace congress with all the parties. Otherwise a subject (given, or named in the topic)
 * that took land in the last ten years becomes a revision congress. Without either: no congress, with the reason.
 */
export function congressPlan(ctx: Ctx, topic: string, members: StateId[], convokedBy: StateId, opts: { war?: string; subject?: string } = {}): CongressPlan | { why: string } {
  const seated = new Set([...members, convokedBy].filter((m) => ctx.exists(m)));
  const warPlan = (w: War): CongressPlan | { why: string } => {
    if (ctx.s.diplomacy.congresses.some((c) => pendingCongress(ctx, c) && c.warId === w.id)) return { why: `já há um congresso sobre a ${w.name.toLowerCase()}` };
    return { kind: 'war', topic, warId: w.id, parties: [...w.attackers, ...w.defenders].filter((x) => ctx.exists(x)).sort(), area: areaOfState(ctx, w.leaders[1]) };
  };
  if (opts.war) {
    const w = ctx.s.wars[opts.war];
    if (!w || !stateWar(ctx, w)) return { why: `a guerra ${opts.war} não existe ou não vai a congresso` };
    return warPlan(w);
  }
  const names = (id: StateId) => {
    const st = ctx.s.states[id];
    return st ? [st.name, st.shortName, ctx.stateName(id)] : [];
  };
  let best: { w: War; score: number } | undefined;
  for (const wid of sortedIds(ctx.s.wars)) {
    const w = ctx.s.wars[wid];
    if (!stateWar(ctx, w)) continue;
    const parties = [...w.attackers, ...w.defenders];
    let score = 0;
    if (mentions(topic, w.name)) score += 3;
    if (parties.some((p) => names(p).some((n) => mentions(topic, n)))) score += 2;
    if (parties.some((p) => ctx.provincesOf(p).some((pid) => mentions(topic, ctx.provinceName(pid))))) score += 2;
    else if (sortedIds(ctx.s.provinces).some((pid) => parties.includes(ctx.s.provinces[pid].controller) && mentions(topic, ctx.provinceName(pid)))) score += 2;
    if (w.attackers.some((x) => seated.has(x)) && w.defenders.some((x) => seated.has(x))) score += 2;
    if (!score) continue;
    const involved = parties.includes(ctx.player) || parties.some((p) => seated.has(p));
    if (!involved) continue;
    if (!best || score > best.score) best = { w, score };
  }
  if (best) return warPlan(best.w);
  const subjects = opts.subject ? [opts.subject] : ctx.liveStates().filter((x) => names(x).some((n) => mentions(topic, n)) || ctx.provincesOf(x).some((pid) => mentions(topic, ctx.provinceName(pid))));
  for (const subject of subjects) {
    if (!ctx.exists(subject)) continue;
    const acq = recentAcquisitions(ctx, subject).filter((a) => a.from !== subject);
    if (!acq.length || revisionWait(ctx, subject) > 0) continue;
    if (ctx.s.diplomacy.congresses.some((c) => pendingCongress(ctx, c) && c.subject === subject)) return { why: `já há um congresso sobre ${ctx.stateName(subject)}` };
    return { kind: 'settlement', topic, subject, parties: [subject, ...new Set(acq.map((a) => a.from))].sort(), area: areaOfState(ctx, subject) };
  }
  return { why: `"${topic}" não está ligado a uma guerra viva nem a um tratado em revisão` };
}

/** opens the congress a plan describes; returns its city, or undefined when the powers could not be gathered */
export function convokePlanned(ctx: Ctx, plan: CongressPlan, convokedBy: StateId, members: StateId[]): string | undefined {
  const c = convokeCongress(ctx, {
    topic: plan.topic,
    members: [...members.filter((m) => ctx.exists(m)), ...plan.parties],
    convokedBy,
    kind: plan.kind,
    warId: plan.warId,
    subject: plan.subject,
    parties: plan.parties,
    area: plan.area,
  });
  return c?.city;
}

/** what a mediation between two states would do now, in words (null: there is nothing to mediate) */
export function mediationOutcome(ctx: Ctx, a: StateId, b: StateId): string | null {
  const d = disputeBetween(ctx, a, b);
  if (!d) return null;
  if (d.kind === 'war') return `congresso de paz na ${d.war.name.toLowerCase()}`;
  if (d.kind === 'play') return `acordo mediado: ${ctx.stateName(d.play.target)} paga uma indenização menor a ${ctx.stateName(d.play.by)} e a exigência se encerra`;
  return `congresso de revisão do tratado imposto por ${ctx.stateName(d.subject)}`;
}

/** the mediator brings the dispute between a and b to an outcome; returns false when there is nothing to mediate */
export function mediate(ctx: Ctx, mediator: StateId, a: StateId, b: StateId): boolean {
  const d = disputeBetween(ctx, a, b);
  if (!d) return false;
  if (d.kind === 'war') {
    const w = d.war;
    if (ctx.s.diplomacy.congresses.some((c) => pendingCongress(ctx, c) && c.warId === w.id)) return false;
    const parties = [...w.attackers, ...w.defenders].filter((x) => ctx.exists(x)).sort();
    return !!convokePlanned(ctx, { kind: 'war', topic: `A paz na ${w.name.toLowerCase()}`, warId: w.id, parties, area: areaOfState(ctx, w.leaders[1]) }, mediator, [mediator]);
  }
  if (d.kind === 'play') {
    concedePlay(ctx, d.play, true);
    ctx.chronicle('news', [mediator, d.play.by, d.play.target], `${ctx.stateName(mediator)} medeia entre ${ctx.stateName(d.play.by)} e ${ctx.stateName(d.play.target)}: a exigência termina em acordo.`, { play: d.play.id, mediator }, 2);
    return true;
  }
  if (revisionBlocked(ctx, mediator, d.subject)) return false;
  const acq = recentAcquisitions(ctx, d.subject).filter((x) => x.from !== d.subject);
  const parties = [d.subject, ...new Set(acq.map((x) => x.from))].sort();
  return !!convokePlanned(ctx, { kind: 'settlement', topic: `O tratado imposto por ${ctx.stateName(d.subject)}`, subject: d.subject, parties, area: areaOfState(ctx, d.subject) }, mediator, [mediator]);
}
