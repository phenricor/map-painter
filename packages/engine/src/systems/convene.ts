// The will to convene (spec 0.5.0 bug-5): each month every AI state with a seat weighs every open question — a war
// between states, someone's recent conquests — by Motive × Hope × Availability × Personality, and calls the congress
// with the chance that follows. No yearly cap: only the numbers. Hope is the engine's own vote forecast with the state
// as author; the convener pays in prestige when its congress fails (the player too).
import { contains } from './ambitions';
import type { Congress, StateId, War } from '@mp/shared';
import type { Ctx } from '../ctx';
import { areaOfState, cohesionOf, congressMembers, disputeRegion, specRegion, draftCongress, isStateWar, recentAcquisitions, requestCongress, revisionBlocked, revisionWait } from './congress';
import { forecastCongress } from './congress-floor';
import { interestIn, levelRank } from './regions';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface ConveneTopic {
  key: string;
  kind: 'war' | 'settlement';
  area: string;
  /** spec 0.10.0 con-2: the region of the dispute */
  region?: string;
  warId?: string;
  subject?: StateId;
  /** settlement: who lost what */
  victims?: StateId[];
}

/** the open questions the concert could take up this month (cohesion high enough to meet, nothing open on them) */
export function conveneTopics(ctx: Ctx): ConveneTopic[] {
  const b = ctx.bal.congress;
  const out: ConveneTopic[] = [];
  const open = ctx.s.diplomacy.congresses.filter((c) => c.status === 'open');
  for (const wid of Object.keys(ctx.s.wars).sort()) {
    const w = ctx.s.wars[wid];
    if (w.civil || !isStateWar(ctx, w)) continue;
    if (ctx.turn - w.startTurn < b.mediateAfter) continue;
    if (open.some((c) => c.warId === wid)) continue;
    const failed = ctx.s.worldFlags[`medfail:${wid}`];
    if (typeof failed === 'number' && ctx.turn - failed < b.mediationWait) continue;
    const area = areaOfState(ctx, w.leaders[1]);
    if (cohesionOf(ctx, area) < b.minCohesion) continue;
    out.push({ key: `war:${wid}`, kind: 'war', area, region: disputeRegion(ctx, [w.leaders[1]]), warId: wid });
  }
  // one pass over the acquisition marks (not one per state): who holds land taken from whom
  const holders = new Set<StateId>();
  for (const k of Object.keys(ctx.s.worldFlags)) if (k.startsWith('acq:')) holders.add(String(ctx.s.worldFlags[k]).split(':')[2]);
  const bySubject = new Map<StateId, Set<StateId>>();
  for (const id of [...holders].sort()) {
    if (!ctx.exists(id)) continue;
    const acq = recentAcquisitions(ctx, id).filter((a) => a.from !== id);
    if (acq.length) bySubject.set(id, new Set(acq.map((a) => a.from)));
  }
  for (const [subject, victims] of [...bySubject].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    if (open.some((c) => c.subject === subject) || revisionWait(ctx, subject) > 0) continue;
    const area = areaOfState(ctx, subject);
    if (cohesionOf(ctx, area) < b.minCohesion) continue;
    out.push({ key: `rev:${subject}`, kind: 'settlement', area, region: specRegion(ctx, { kind: 'settlement', subject, convokedBy: subject }), subject, victims: [...victims].sort() });
  }
  return out;
}

/** who may call it: the seats of the area (great and secondary powers), the victims too; never a party at war over it */
export function conveneCandidates(ctx: Ctx, t: ConveneTopic): StateId[] {
  const w = t.warId ? ctx.s.wars[t.warId] : undefined;
  const parties = w ? [...w.attackers, ...w.defenders] : [];
  const pool = new Set([...congressMembers(ctx, t.area, [], t.region), ...(t.victims ?? [])]);
  return [...pool]
    .filter((x) => ctx.exists(x) && x !== t.subject && !parties.includes(x) && !ctx.s.states[x].flags.rebel && ctx.s.states[x].flags.native === undefined && ctx.s.states[x].tier !== 'insurgent')
    // spec 0.18.2 rev-1: a signed peace binds — the loser and its allies do not call its revision
    .filter((x) => t.kind !== 'settlement' || !t.subject || !revisionBlocked(ctx, x, t.subject))
    .sort();
}

const isGreat = (ctx: Ctx, x: StateId) => ctx.s.states[x]?.tier === 'great_power';

/** Motive: why this state wants the congress (0 … ~2.5) */
export function conveneMotive(ctx: Ctx, x: StateId, t: ConveneTopic): number {
  const b = ctx.bal.convene;
  const coh = cohesionOf(ctx, t.area);
  let m = 0;
  if (t.kind === 'settlement' && t.subject) {
    const rel = ctx.relation(x, t.subject);
    const victim = t.victims?.includes(x) ?? false;
    m += clamp((50 - rel) / 100, 0, 1);
    if (contains(ctx, x, t.subject)) m += b.rival;
    if (victim) m += b.victim;
    else if ((t.victims ?? []).some((v) => ctx.allies(x).includes(v))) m += b.victimAlly;
    m += clamp((coh - 50) / 50, 0, 1) * b.guardianRevision;
    // a friendly target: the motive is divided, down to a tenth at relation 100
    if (rel > 50) m *= clamp(1 - ((rel - 50) / 50) * 0.9, 0.1, 1);
    if (!isGreat(ctx, x) && !victim) m *= b.secondary;
  } else if (t.kind === 'war' && t.warId) {
    const w = ctx.s.wars[t.warId] as War;
    m += b.mediateBase + clamp((coh - 40) / 60, 0, 1) * b.guardianWar;
    const gpAtt = w.attackers.some((a) => isGreat(ctx, a));
    const gpDef = w.defenders.some((a) => isGreat(ctx, a));
    if (gpAtt && gpDef) m *= b.greatWar;
    const parties = [...w.attackers, ...w.defenders];
    if (ctx.neighbors(x).some((n) => parties.includes(n))) m += b.neighbor;
    // the side ahead: stop a hostile winner, let a friendly one finish off a hostile loser
    const ahead = w.warScore >= 0 ? w.leaders[0] : w.leaders[1];
    const behind = w.warScore >= 0 ? w.leaders[1] : w.leaders[0];
    const relAhead = ctx.relation(x, ahead);
    if (Math.abs(w.warScore) >= 10) {
      if (relAhead < 0) m += clamp(-relAhead / 100, 0, 1) * b.weakenEnemy;
      else if (relAhead > 40 && ctx.relation(x, behind) < 0) m *= 0.5;
    }
    if (!isGreat(ctx, x)) m *= b.secondary;
  }
  return m;
}

/** Availability: can it look outward now (0.1 … 1, lower at war and after many congresses) */
export function conveneAvailability(ctx: Ctx, x: StateId, t: ConveneTopic): number {
  const b = ctx.bal.convene;
  const st = ctx.s.states[x];
  let a = clamp((st.stability + 20) / 40, 0.1, 1);
  if (ctx.atWar(x) && !(t.warId && ctx.s.wars[t.warId] && [...ctx.s.wars[t.warId].attackers, ...ctx.s.wars[t.warId].defenders].includes(x))) a *= b.atWar;
  a *= Math.pow(b.fatigue, recentConvocations(ctx, x));
  return a;
}

/** Personality: the ruler's traits */
export function convenePersonality(ctx: Ctx, x: StateId, t: ConveneTopic): number {
  const st = ctx.s.states[x];
  const ruler = st.ruler ? ctx.s.characters[st.ruler] : undefined;
  const table = t.kind === 'war' ? ctx.bal.convene.traitsMediate : ctx.bal.convene.traitsRevise;
  let f = 1;
  for (const tr of ruler?.traits ?? []) f *= (table as Record<string, number>)[tr] ?? (ctx.bal.convene.traitsAny as Record<string, number>)[tr] ?? 1;
  return f;
}

function recentConvocations(ctx: Ctx, x: StateId): number {
  const raw = ctx.s.worldFlags[`convened:${x}`];
  if (typeof raw !== 'string' || !raw) return 0;
  return raw.split(',').filter((s) => ctx.turn - Number(s) < 12).length;
}
function noteConvocation(ctx: Ctx, x: StateId): void {
  const raw = ctx.s.worldFlags[`convened:${x}`];
  const kept = (typeof raw === 'string' && raw ? raw.split(',') : []).filter((s) => ctx.turn - Number(s) < 12);
  ctx.s.worldFlags[`convened:${x}`] = [...kept, String(ctx.turn)].join(',');
}

/** The congress this state would call, as a draft (nothing stored) */
function draftFor(ctx: Ctx, x: StateId, t: ConveneTopic): Congress | undefined {
  if (t.kind === 'war' && t.warId) {
    const w = ctx.s.wars[t.warId];
    const parties = [...w.attackers, ...w.defenders];
    return draftCongress(ctx, { topic: `A paz na ${w.name.toLowerCase()}`, members: parties, convokedBy: x, kind: 'war', warId: w.id, parties, area: t.area }, `draft_${t.key}_${x}`);
  }
  if (t.subject) {
    const parties = [t.subject, ...(t.victims ?? [])];
    return draftCongress(ctx, { topic: `O tratado imposto por ${ctx.stateName(t.subject)}`, members: parties, convokedBy: x, kind: 'settlement', subject: t.subject, parties, area: t.area }, `draft_${t.key}_${x}`);
  }
  return undefined;
}

/** Hope: the chance its congress carries (the engine's own forecast, the state as author), and the concert's faith */
export function conveneHope(ctx: Ctx, x: StateId, t: ConveneTopic): { p: number; hope: number; veto: boolean } {
  const c = draftFor(ctx, x, t);
  if (!c || !c.proposals.length) return { p: 0, hope: 0, veto: false };
  const f = forecastCongress(ctx, c);
  // the best margin among what is on the table; a veto on the question that matters closes it
  let best = -1;
  let veto = false;
  for (const pr of c.proposals) {
    const fp = f.byProposal[pr.id];
    if (!fp) continue;
    if (fp.vetoBy.length) {
      if (t.kind === 'settlement') veto = true;
      continue;
    }
    const tot = Math.max(1, fp.yes + fp.no);
    best = Math.max(best, (fp.yes - fp.no) / tot);
  }
  const p = veto || best < -0.999 ? 0 : 1 / (1 + Math.exp(-ctx.bal.convene.forecastSlope * best));
  const faith = clamp((cohesionOf(ctx, t.area) - 20) / 60, 0, 1);
  return { p, hope: p * (0.4 + 0.6 * faith), veto };
}

/** The whole reckoning for one state and one question (also what the player sees, without the roll) */
export function conveneWill(ctx: Ctx, x: StateId, t: ConveneTopic): { will: number; p: number; motive: number; availability: number; personality: number; worth: boolean; veto: boolean } {
  const b = ctx.bal.convene;
  const motive = conveneMotive(ctx, x, t);
  const availability = conveneAvailability(ctx, x, t);
  const personality = convenePersonality(ctx, x, t);
  if (motive * availability * personality < b.minScore) return { will: 0, p: 0, motive, availability, personality, worth: false, veto: false };
  const { p, hope, veto } = conveneHope(ctx, x, t);
  // worth the risk: what success brings (more for enemies and victims) against the prestige a failure costs
  const gain = ctx.bal.progression.congressProposal * (1 + motive);
  const worth = p * gain > (1 - p) * b.failPrestige;
  return { will: worth ? motive * hope * availability * personality : 0, p, motive, availability, personality, worth, veto };
}

/** Monthly: the AI calls the congresses it wants (spec 0.5.0 bug-5) */
/** spec 0.10.0 con-2: with fewer seats, the powers with a real stake in the region push harder to call */
function interestBoost(ctx: Ctx, x: StateId, t: ConveneTopic): number {
  if (!ctx.bal.features.congressInterest || !t.region) return 1;
  return 1 + ctx.bal.convene.interestBoost * levelRank(interestIn(ctx, x, t.region).level);
}

export function aiConvene(ctx: Ctx): void {
  const b = ctx.bal.convene;
  for (const t of conveneTopics(ctx)) {
    // the cheap part first; the forecast only for the few most motivated
    const ranked = conveneCandidates(ctx, t)
      .filter((x) => !ctx.isPlayer(x) || ctx.s.meta.autopilot)
      .map((x) => ({ x, s: conveneMotive(ctx, x, t) * conveneAvailability(ctx, x, t) * convenePersonality(ctx, x, t) * interestBoost(ctx, x, t) }))
      .filter((r) => r.s >= b.minScore)
      .sort((a, c) => c.s - a.s || (a.x < c.x ? -1 : 1))
      .slice(0, b.maxCandidates);
    for (const { x, s: bound } of ranked) {
      // one draw against the ceiling first (hope ≤ 1): the forecast runs only when the draw falls under it, and the
      // outcome is the same as drawing against the true chance
      const u = ctx.rng(`convene/${t.key}/${x}/${ctx.turn}`).next();
      if (u >= 1 - Math.exp(-b.rate * bound)) continue;
      const r = conveneWill(ctx, x, t);
      if (r.will <= 0 || u >= 1 - Math.exp(-b.rate * r.will * interestBoost(ctx, x, t))) continue;
      const res = t.kind === 'war' ? requestCongress(ctx, x, { warId: t.warId }) : requestCongress(ctx, x, { subject: t.subject });
      if (res.ok) {
        noteConvocation(ctx, x);
        if (t.kind === 'war') ctx.s.stats.mediations = (ctx.s.stats.mediations ?? 0) + 1;
        break;
      }
    }
  }
}

/** What the player sees before calling a congress on an open question: the chance it carries, the cost if it fails */
export function playerConveneOutlook(ctx: Ctx, t: ConveneTopic): { chance: number; veto: boolean; failCost: number } {
  const me = ctx.player;
  const { p, veto } = conveneHope(ctx, me, t);
  return { chance: Math.round(p * 100), veto, failCost: ctx.bal.convene.failPrestige };
}

/** the open question for a war or a subject, as the player would call it (no cooldown filter beyond the engine's own) */
export function topicFor(ctx: Ctx, opts: { warId?: string; subject?: StateId }): ConveneTopic | undefined {
  if (opts.warId) {
    const w = ctx.s.wars[opts.warId];
    if (!w) return undefined;
    return { key: `war:${w.id}`, kind: 'war', area: areaOfState(ctx, w.leaders[1]), warId: w.id };
  }
  if (opts.subject) {
    const acq = recentAcquisitions(ctx, opts.subject).filter((a) => a.from !== opts.subject);
    if (!acq.length) return undefined;
    return { key: `rev:${opts.subject}`, kind: 'settlement', area: areaOfState(ctx, opts.subject), subject: opts.subject, victims: [...new Set(acq.map((a) => a.from))].sort() };
  }
  return undefined;
}

