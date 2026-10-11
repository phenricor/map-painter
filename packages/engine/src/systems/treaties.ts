// Spec 0.10.0 tra-1..tra-5: treaties with a term (5, 10 or 20 years) and extra clauses (neutrality, support against a
// rival, partition of a third state, a subsidy), any of them secret. Six months before a treaty ends the player is
// asked to renew, renegotiate or let it lapse; the AI renews while the link holds and the relation is positive. A secret
// clause may leak each year: a scandal.
import type { DiploActionKind, StateId, Treaty, TreatyClause, TreatyType } from '@mp/shared';
import { addMonths, compareDates } from '@mp/shared';
import type { Ctx } from '../ctx';
import { hasLink } from './links';
import { effectiveOpinion } from './opinion';
import { lawLevel } from './factions';
import { pushSystemEvent } from './events';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** the treaties that run for a term (customs unions, spheres and vassalage never expire) */
export const EXPIRING: TreatyType[] = ['alliance', 'defensive_pact', 'guarantee', 'military_access', 'non_aggression'];
export const TERM_YEARS = [5, 10, 20] as const;
export const CLAUSE_PT: Record<TreatyClause['kind'], string> = { neutrality: 'Neutralidade', support: 'Apoio contra um rival', partition: 'Partilha', subsidy: 'Subsídio' };
export const treatiesOn = (ctx: Ctx) => !!ctx.bal.features.treaties;

const TREATY_OF: Partial<Record<DiploActionKind, TreatyType>> = { alliance: 'alliance', defensive_pact: 'defensive_pact', guarantee: 'guarantee', military_access: 'military_access', non_aggression: 'non_aggression' };

/** the clauses passed with a proposal, cleaned (only known kinds, the signatories as beneficiaries) */
export function clausesOf(params: Record<string, unknown>, from: StateId, to: StateId): TreatyClause[] {
  const raw = Array.isArray(params.clauses) ? (params.clauses as Partial<TreatyClause>[]) : [];
  const out: TreatyClause[] = [];
  for (const c of raw) {
    if (!c || !['neutrality', 'support', 'partition', 'subsidy'].includes(String(c.kind))) continue;
    const by = c.by === to ? to : from;
    out.push({ kind: c.kind as TreatyClause['kind'], by, against: c.against ? String(c.against) : undefined, amount: c.kind === 'subsidy' ? Math.max(1, Math.round(Number(c.amount) || 1)) : undefined, secret: !!c.secret });
  }
  return out.slice(0, 4);
}

/** tra-1/tra-2: what the term and the clauses add to the answer */
export function termParts(ctx: Ctx, from: StateId, to: StateId, action: DiploActionKind, params: Record<string, unknown>): Record<string, number> {
  const parts: Record<string, number> = {};
  if (!treatiesOn(ctx) || !TREATY_OF[action]) return parts;
  const T = ctx.bal.treaties;
  const years = Number(params.years) || T.defaultYears;
  if (action === 'alliance' || action === 'defensive_pact') {
    if (years >= 20) parts.prazo = T.term20;
    else if (years <= 5) parts.prazo = T.term5;
  }
  for (const c of clausesOf(params, from, to)) {
    if (c.kind === 'neutrality') parts.neutralidade = (parts.neutralidade ?? 0) + T.clauseNeutrality;
    if (c.kind === 'support') parts.apoio_contra_rival = (parts.apoio_contra_rival ?? 0) + T.clauseSupport;
    if (c.kind === 'partition') parts.partilha = (parts.partilha ?? 0) + T.clausePartition;
    if (c.kind === 'subsidy') {
      const payerIsProposer = c.by === from;
      const income = Math.max(1, ctx.s.states[payerIsProposer ? to : from]?.income ?? 1);
      const v = Math.min(T.subsidyMax, Math.round(((c.amount ?? 0) / income) * T.subsidyPerIncome));
      parts.subsidio = (parts.subsidio ?? 0) + (payerIsProposer ? v : -v);
    }
  }
  return parts;
}

/** set the term and the clauses on a treaty just signed */
export function applyTerms(ctx: Ctx, t: Treaty | undefined, from: StateId, to: StateId, params: Record<string, unknown>): void {
  if (!t || !treatiesOn(ctx) || !EXPIRING.includes(t.type)) return;
  const years = TERM_YEARS.includes(Number(params.years) as 5) ? Number(params.years) : t.type === 'military_access' ? 5 : ctx.bal.treaties.defaultYears;
  t.years = years;
  t.expires = addMonths(ctx.date, years * 12);
  const cl = clausesOf(params, from, to);
  if (cl.length) t.clauses = cl;
}

/** tra-3: the clauses `viewer` may see (its own treaties all; others only the open and the leaked ones) */
export function visibleClauses(t: Treaty, viewer: StateId | undefined): TreatyClause[] {
  return (t.clauses ?? []).filter((c) => !c.secret || c.leaked || (viewer !== undefined && t.members.includes(viewer)));
}

/** tra-3: the yearly chance a secret clause leaks */
export function leakChance(ctx: Ctx, t: Treaty): number {
  const T = ctx.bal.treaties;
  const spies = new Set((ctx.s.diplomacy.agents ?? []).filter((r) => t.members.includes(r.target) && ctx.turn - r.turn <= 12 && !t.members.includes(r.by)).map((r) => r.by)).size;
  const press = t.members.some((m) => ctx.s.states[m] && lawLevel(ctx, m, 'press_freedom') >= 3) ? T.leakPress : 0;
  return Math.round((T.leakBase + T.leakSpy * spies + press) * 1000) / 1000;
}

/** the third parties a clause wrongs (the rival named, the state to be shared; else the neighbours of the signatories) */
function wronged(ctx: Ctx, t: Treaty, c: TreatyClause): StateId[] {
  if (c.against && ctx.exists(c.against)) return [c.against];
  const out = new Set<StateId>();
  for (const m of t.members) for (const n of ctx.neighbors(m)) if (!t.members.includes(n) && ctx.exists(n)) out.add(n);
  return [...out].sort().slice(0, 6);
}

/** tra-3: a secret clause comes out — relations, infamy, legitimacy with a pacifist people, and the news */
export function leak(ctx: Ctx, t: Treaty, c: TreatyClause): void {
  const T = ctx.bal.treaties;
  c.leaked = true;
  for (const m of t.members) {
    const st = ctx.s.states[m];
    if (!st) continue;
    for (const x of wronged(ctx, t, c)) ctx.addRelation(x, m, T.leakRelations);
    st.infamy = clamp(st.infamy + T.leakInfamy, 0, 100);
    if (effectiveOpinion(ctx, m) < -30 || (st.opinion ?? 0) < -30) st.legitimacy = clamp(st.legitimacy - T.leakLegitimacy, 0, 100);
  }
  const names = t.members.map((m) => ctx.stateName(m)).join(' e ');
  ctx.chronicle('news', t.members, `Escândalo: vaza a cláusula secreta (${CLAUSE_PT[c.kind].toLowerCase()}) do tratado entre ${names}.`, { treaty: t.id, clause: c.kind }, 3);
}

/** monthly: old treaties get a term, the expiry alert, the AI's renewals, the subsidies, and (in January) the leaks */
export function treatiesMonthly(ctx: Ctx): void {
  if (!treatiesOn(ctx)) return;
  const T = ctx.bal.treaties;
  for (const t of ctx.s.diplomacy.treaties) {
    if (!EXPIRING.includes(t.type)) continue;
    // dip-7: a treaty with no term (a save of 0.9.2, the scenario's) runs 10 years from now
    if (!t.expires) {
      t.expires = addMonths(ctx.date, T.migrateYears * 12);
      t.years = T.migrateYears;
      continue;
    }
    const warnAt = addMonths(t.expires, -T.warnMonths);
    if (!t.warned && compareDates(ctx.date, warnAt) >= 0) {
      t.warned = true;
      const me = t.members.find((m) => ctx.isPlayer(m) && !ctx.s.meta.observer);
      if (me) askRenewal(ctx, t, me);
      else if (t.members.length === 2 && t.members.every((m) => ctx.exists(m)) && hasLink(ctx, t.members[0], t.members[1]) && ctx.relation(t.members[0], t.members[1]) > 0) renew(ctx, t, t.years ?? T.defaultYears, true);
    }
    // the subsidies
    for (const c of t.clauses ?? []) {
      if (c.kind !== 'subsidy' || !c.amount) continue;
      const payer = ctx.s.states[c.by];
      const other = t.members.find((m) => m !== c.by);
      if (!payer || !other || !ctx.s.states[other]) continue;
      const amt = Math.min(c.amount, Math.max(0, payer.treasury));
      payer.treasury -= amt;
      ctx.s.states[other].treasury += amt;
    }
  }
  if (ctx.date.month === 1) {
    const rng = ctx.rng('treaty-leaks');
    for (const t of ctx.s.diplomacy.treaties) {
      const secret = (t.clauses ?? []).filter((c) => c.secret && !c.leaked);
      if (!secret.length) continue;
      if (rng.chance(leakChance(ctx, t))) leak(ctx, t, secret[0]);
    }
  }
}

/** extend a treaty from its current end (`quiet`: an AI renewal, a line in the chronicle) */
export function renew(ctx: Ctx, t: Treaty, years: number, quiet = false, dropClauses = false): void {
  t.expires = addMonths(t.expires ?? ctx.date, years * 12);
  t.years = years;
  t.warned = false;
  if (dropClauses) delete t.clauses;
  ctx.chronicle('treaty', t.members, `Renovado: ${t.members.map((m) => ctx.stateName(m)).join(' e ')} estendem o tratado por ${years} anos.`, { treaty: t.id }, quiet ? 1 : 2);
}

function askRenewal(ctx: Ctx, t: Treaty, me: StateId): void {
  const other = t.members.find((m) => m !== me);
  if (!other) return;
  pushSystemEvent(ctx, me, {
    id: 'system.treaty_expiring',
    kind: 'news',
    title: `O tratado com ${ctx.stateName(other)} vence em ${ctx.bal.treaties.warnMonths} meses`,
    text: `O tratado (${t.type}) com ${ctx.stateName(other)} termina em ${t.expires!.month}/${t.expires!.year}. Renovar pelo mesmo prazo, renegociar por 5 anos sem as cláusulas, ou deixar expirar.`,
    image: 'palace',
    choices: [
      { id: 'renew', label: `Renovar por ${t.years ?? ctx.bal.treaties.defaultYears} anos`, effects: [] },
      { id: 'renegotiate', label: 'Renegociar: 5 anos, sem cláusulas', effects: [] },
      { id: 'expire', label: 'Deixar expirar', effects: [], default: true },
    ],
    anchors: [t.id, other],
    expiresInTurns: ctx.bal.treaties.warnMonths,
  });
}

/** the player's answer to the expiry alert; the other side agrees while the link holds and the relation is positive */
export function answerRenewal(ctx: Ctx, treatyId: string, choice: string): string {
  const t = ctx.s.diplomacy.treaties.find((x) => x.id === treatyId);
  if (!t || choice === 'expire') return 'O tratado seguirá até o prazo.';
  const me = ctx.player;
  const other = t.members.find((m) => m !== me);
  if (!other || !ctx.exists(other)) return 'O outro signatário não existe mais.';
  if (!(hasLink(ctx, me, other) && ctx.relation(other, me) > 0)) {
    ctx.chronicle('treaty', t.members, `${ctx.stateName(other)} recusa renovar o tratado com ${ctx.stateName(me)}.`, { treaty: t.id }, 2);
    return `${ctx.stateName(other)} recusa a renovação.`;
  }
  if (choice === 'renegotiate') renew(ctx, t, 5, false, true);
  else renew(ctx, t, t.years ?? ctx.bal.treaties.defaultYears);
  return 'Tratado renovado.';
}

/** tra-2 neutrality: `who` does not join a war against a co-signatory that holds a neutrality clause */
export function neutralityBars(ctx: Ctx, who: StateId, enemies: StateId[]): StateId | undefined {
  if (!treatiesOn(ctx)) return undefined;
  for (const t of ctx.treatiesOf(who)) for (const c of t.clauses ?? []) if (c.kind === 'neutrality' && c.by !== who && enemies.includes(c.by) && t.members.includes(who)) return c.by;
  return undefined;
}

/** tra-2 support: the co-signatories bound to back `by` in a crisis against `target` */
export function supportersAgainst(ctx: Ctx, by: StateId, target: StateId): StateId[] {
  if (!treatiesOn(ctx)) return [];
  const out: StateId[] = [];
  for (const t of ctx.treatiesOf(by)) for (const c of t.clauses ?? []) if (c.kind === 'support' && c.by === by && c.against === target) for (const m of t.members) if (m !== by && ctx.exists(m) && !out.includes(m)) out.push(m);
  return out;
}

/** tra-2 partition: of the land a winner takes from `loser`, every second province goes to a co-signatory that fought */
export function partitionCessions(ctx: Ctx, cessions: Map<string, StateId | null>, winners: StateId[], loserOf: (pid: string) => StateId | undefined, canHoldFn: (pid: string, to: StateId) => boolean): void {
  if (!treatiesOn(ctx)) return;
  const byTaker = new Map<StateId, string[]>();
  for (const [pid, to] of [...cessions].sort((a, b) => (a[0] < b[0] ? -1 : 1))) if (to) byTaker.set(to, [...(byTaker.get(to) ?? []), pid]);
  for (const [taker, pids] of byTaker) {
    for (const t of ctx.treatiesOf(taker)) {
      const c = (t.clauses ?? []).find((x) => x.kind === 'partition' && x.against);
      if (!c) continue;
      const partner = t.members.find((m) => m !== taker);
      if (!partner || !winners.includes(partner)) continue;
      const share = pids.filter((p) => loserOf(p) === c.against);
      share.forEach((p, i) => {
        if (i % 2 === 1 && canHoldFn(p, partner)) cessions.set(p, partner);
      });
    }
  }
}
