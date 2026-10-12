// Spec 0.7.0 § 2: commitments — agreements the engine keeps and checks. Each one binds a state toward another with
// guarded clauses: when the bound state does a watched act to the target (and the condition holds), the clause's
// effects apply and, as a rule, the commitment is broken; an obligation ("deadline") is checked by the end. The
// player is warned before an action that would break one, and must confirm it. War is never one of the effects
// [INVARIANTE docs/03 § 5.3].
import type { Commitment, CommitmentAct, CommitmentClause, StateId } from '@mp/shared';
import { COMMITMENT_ACTS } from '@mp/shared';
import type { Ctx } from '../ctx';
import { compileCondition, compileEffects, dslErrorPt, DslError } from '../rules/compile';
import { evaluate, type Bindings } from '../rules/evaluate';
import { applyEffects } from '../rules/effects';
import { worldIndex } from '../director/validate';
import { addGrievance } from './grievance';
import { pushSystemEvent } from './events';

export const ACT_PT: Record<CommitmentAct | 'deadline', string> = {
  autonomy_down: 'reduzir a autonomia de',
  annex: 'anexar',
  war: 'declarar guerra a',
  demand: 'fazer exigências a',
  take_province: 'tomar províncias de',
  break_treaty: 'romper um tratado com',
  ally: 'aliar-se a',
  support_movement: 'apoiar movimentos em',
  insult: 'insultar',
  sphere: 'pôr na sua esfera',
  leave_bloc: 'sair do bloco de',
  colonize: 'colonizar em',
  refuse_call: 'recusar o chamado às armas contra',
  deadline: 'até o prazo',
};

export interface CommitmentDraft {
  bound: StateId;
  party: StateId;
  text: string;
  clauses: CommitmentClause[];
  /** how long it binds (default commitments.defaultMonths) */
  months?: number;
  source: Commitment['source'];
}

function hasWar(effects: unknown[]): boolean {
  return effects.some((e) => Array.isArray(e) && (e[0] === 'diplo.declareWar' || (e[0] === 'as' && hasWar(e.slice(2)))));
}

/** Validates a commitment written by the LLM, an event or the engine. Clauses that do not compile are dropped with
 * their reason in Portuguese; a commitment with no clause left is refused. */
export function validateCommitment(ctx: Ctx, d: CommitmentDraft): { commitment: Commitment | null; dropped: string[] } {
  const b = ctx.bal.commitments;
  const dropped: string[] = [];
  if (!ctx.exists(d.bound) || !ctx.exists(d.party) || d.bound === d.party) return { commitment: null, dropped: ['as partes do compromisso não existem'] };
  const text = String(d.text ?? '').trim().slice(0, 200);
  if (!text) return { commitment: null, dropped: ['compromisso sem texto'] };
  const idx = worldIndex(ctx);
  const clauses: CommitmentClause[] = [];
  for (const c of (d.clauses ?? []).slice(0, b.maxClauses)) {
    try {
      if (c.on !== 'deadline' && !COMMITMENT_ACTS.includes(c.on)) throw new DslError(`Unknown act "${c.on}"`, 'bad_enum');
      if (c.on === 'deadline' && c.if === undefined) throw new DslError('A deadline needs a condition', 'bad_arg');
      if (c.target !== undefined && c.on !== 'colonize' && c.target !== '$FROM' && !ctx.exists(c.target)) throw new DslError(`State ${c.target} not found`, 'unknown_id');
      if (c.if !== undefined) compileCondition(c.if, idx, { director: true, allowPlaceholders: true, forbidRandom: true });
      if (!Array.isArray(c.then) || !c.then.length) throw new DslError('A clause needs effects', 'bad_arg');
      // [INVARIANTE] war is never automatic: a clause may give a casus belli, never a war
      if (hasWar(c.then)) throw new DslError('diplo.declareWar is forbidden in a commitment', 'forbidden_effect');
      compileEffects(c.then, idx, { director: true, enforceCaps: true, allowPlaceholders: true });
      const ct = String(c.text ?? '').trim().slice(0, 200);
      if (!ct) throw new DslError('A clause needs its consequence in words', 'bad_arg');
      clauses.push({ on: c.on, ...(c.target !== undefined ? { target: c.target === '$FROM' ? d.party : c.target } : {}), ...(c.if !== undefined ? { if: c.if } : {}), then: c.then, text: ct, ...(c.breaks === false ? { breaks: false } : {}) });
    } catch (e) {
      const err = e as DslError;
      dropped.push(err instanceof DslError ? dslErrorPt(err.message, err.code) : 'cláusula malformada');
    }
  }
  if (!clauses.length) return { commitment: null, dropped };
  const active = (ctx.s.diplomacy.commitments ?? []).filter((x) => x.status === 'active' && ((x.bound === d.bound && x.party === d.party) || (x.bound === d.party && x.party === d.bound)));
  if (active.length >= b.maxPerPair) return { commitment: null, dropped: [...dropped, `já há ${b.maxPerPair} compromissos ativos entre os dois`] };
  const months = Math.max(6, Math.min(b.maxMonths, Math.round(d.months ?? b.defaultMonths)));
  const commitment: Commitment = { id: `cmt${ctx.s.meta.nextUid++}`, bound: d.bound, party: d.party, text, source: d.source, made: ctx.turn, until: ctx.turn + months, clauses, status: 'active' };
  return { commitment, dropped };
}

/** stores a validated commitment and records it in the chronicle */
export function addCommitment(ctx: Ctx, c: Commitment): void {
  (ctx.s.diplomacy.commitments ??= []).push(c);
  ctx.chronicle('treaty', [c.bound, c.party], `${ctx.stateName(c.bound)} se compromete com ${ctx.stateName(c.party)}: ${c.text.charAt(0).toLowerCase()}${c.text.slice(1)}.`, { commitment: c.id }, 1);
}

/** validates and stores; returns what was dropped (for the screen and the Director) */
export function makeCommitment(ctx: Ctx, d: CommitmentDraft): { commitment: Commitment | null; dropped: string[] } {
  const r = validateCommitment(ctx, d);
  if (r.commitment) addCommitment(ctx, r.commitment);
  return r;
}

export interface Fired {
  commitment: Commitment;
  clause: CommitmentClause;
  index: number;
  breaks: boolean;
}

function bindings(c: Commitment, target: string): Bindings {
  return { $THIS: c.bound, $FROM: c.party, $TARGET: target };
}

/** the clauses an act by `actor` to `target` would fire, without touching anything */
export function wouldFire(ctx: Ctx, actor: StateId, act: CommitmentAct, target: string): Fired[] {
  const out: Fired[] = [];
  for (const c of ctx.s.diplomacy.commitments ?? []) {
    if (c.status !== 'active' || c.bound !== actor || ctx.turn > c.until) continue;
    c.clauses.forEach((cl, index) => {
      if (cl.on !== act || (cl.target ?? c.party) !== target) return;
      if (cl.if !== undefined && !evaluate(cl.if, ctx, bindings(c, target))) return;
      out.push({ commitment: c, clause: cl, index, breaks: cl.breaks !== false });
    });
  }
  return out;
}

/** The engine's check, at the act: every clause it fires applies its effects; a breaking clause breaks the
 * commitment (the other side remembers it), and the player on either side hears of it. */
export function commitmentAct(ctx: Ctx, actor: StateId, act: CommitmentAct, target: string): Fired[] {
  const fired = wouldFire(ctx, actor, act, target);
  for (const f of fired) {
    const c = f.commitment;
    if (c.status !== 'active') continue;
    applyEffects(f.clause.then, ctx, c.bound, bindings(c, target), { source: 'commitment', label: c.text });
    if (!f.breaks) continue;
    c.status = 'broken';
    c.broken = { turn: ctx.turn, clause: f.index };
    addGrievance(ctx, c.party, c.bound, ctx.bal.commitments.breakGrievance, `rompeu o compromisso: ${c.text}`, ctx.bal.commitments.breakGrievanceMonths);
    ctx.chronicle('treaty', [c.bound, c.party], `${ctx.stateName(c.bound)} rompe o compromisso com ${ctx.stateName(c.party)} (${c.text.charAt(0).toLowerCase()}${c.text.slice(1)}): ${f.clause.text}.`, { commitment: c.id }, 2);
    if (ctx.isPlayer(c.party) && !ctx.s.meta.observer)
      pushSystemEvent(ctx, c.party, {
        id: 'system.commitment_broken',
        kind: 'news',
        title: `${ctx.stateName(c.bound)} rompe o compromisso`,
        text: `${ctx.stateName(c.bound)} se comprometera: "${c.text}" (${c.source.title}). Ao ${ACT_PT[f.clause.on]} ${ctx.stateName(target) || target}, rompeu-o. Consequência: ${f.clause.text}.`,
        image: 'palace',
        anchors: [c.bound],
        choices: [{ id: 'ok', label: 'Tomar nota', effects: [], default: true }],
      });
  }
  return fired;
}

/** Monthly: obligations are judged by their end, kept commitments rewarded, old ones archived. */
export function commitmentsMonthly(ctx: Ctx): void {
  const list = ctx.s.diplomacy.commitments;
  if (!list?.length) return;
  const b = ctx.bal.commitments;
  for (const c of list) {
    if (c.status !== 'active') continue;
    if (!ctx.exists(c.bound) || !ctx.exists(c.party)) {
      c.status = 'kept';
      continue;
    }
    // obligations are judged at the end (a condition that holds early may not hold later; "not to" holds from the start)
    if (ctx.turn < c.until) continue;
    const deadlines = c.clauses.map((cl, i) => ({ cl, i })).filter((x) => x.cl.on === 'deadline');
    const missed = deadlines.find((x) => !evaluate(x.cl.if, ctx, bindings(c, c.party)));
    if (missed) {
      applyEffects(missed.cl.then, ctx, c.bound, bindings(c, c.party), { source: 'commitment', label: c.text });
      c.status = 'broken';
      c.broken = { turn: ctx.turn, clause: missed.i };
      addGrievance(ctx, c.party, c.bound, b.breakGrievance, `não cumpriu: ${c.text}`, b.breakGrievanceMonths);
      ctx.chronicle('treaty', [c.bound, c.party], `${ctx.stateName(c.bound)} não cumpre o que prometeu a ${ctx.stateName(c.party)} (${c.text.charAt(0).toLowerCase()}${c.text.slice(1)}): ${missed.cl.text}.`, { commitment: c.id }, 2);
    } else keep(ctx, c);
  }
  // keep the record short: the active ones and the last ended
  const ended = list.filter((c) => c.status !== 'active');
  if (ended.length > b.keepEnded) {
    const drop = new Set(ended.slice(0, ended.length - b.keepEnded).map((c) => c.id));
    ctx.s.diplomacy.commitments = list.filter((c) => !drop.has(c.id));
  }
}

function keep(ctx: Ctx, c: Commitment): void {
  c.status = 'kept';
  ctx.addRelation(c.bound, c.party, ctx.bal.commitments.keptRelations);
  ctx.chronicle('treaty', [c.bound, c.party], `${ctx.stateName(c.bound)} cumpre o compromisso com ${ctx.stateName(c.party)}: ${c.text.charAt(0).toLowerCase()}${c.text.slice(1)}.`, { commitment: c.id }, 1);
}

/** the commitments between two states, both ways, for the screen */
export function commitmentsBetween(ctx: Ctx, a: StateId, b: StateId): Commitment[] {
  return (ctx.s.diplomacy.commitments ?? []).filter((c) => (c.bound === a && c.party === b) || (c.bound === b && c.party === a));
}

/** a clause in words, for the screen: "Se você reduzir a autonomia do Canadá: relações −20…" */
export function clauseLine(ctx: Ctx, c: Commitment, cl: CommitmentClause, you: StateId): string {
  const who = c.bound === you ? 'você' : ctx.stateName(c.bound);
  if (cl.on === 'deadline') return `Se ${who} não cumprir até ${yearOf(ctx, c.until)}: ${cl.text}`;
  const target = cl.on === 'colonize' ? (cl.target ?? '') : ctx.stateName(cl.target ?? c.party);
  return `Se ${who} ${ACT_PT[cl.on]} ${target}: ${cl.text}${cl.breaks === false ? '' : ' (rompe o compromisso)'}`;
}

/** the year a turn falls in */
export function yearOf(ctx: Ctx, turn: number): number {
  return Math.floor((ctx.date.year * 12 + (ctx.date.month - 1) + (turn - ctx.turn)) / 12);
}

/** spec 0.7.0 cmp-4: the commitments the engine writes on its own when a topic is concluded (the game works without
 * the LLM). `rung`: an overlord promises not to lower a subject's autonomy; `non_aggression`: not to attack. */
export function defaultCommitment(ctx: Ctx, kind: 'rung' | 'non_aggression', bound: StateId, party: StateId, opts: { rung?: string; months?: number; title: string }): Commitment | null {
  const name = ctx.stateName(party);
  const draft: CommitmentDraft =
    kind === 'rung'
      ? {
          bound,
          party,
          text: `Não reduzir a autonomia de ${name}${opts.rung ? ` abaixo de ${opts.rung}` : ''}`,
          source: { kind: 'engine', title: opts.title },
          months: opts.months,
          clauses: [
            {
              on: 'autonomy_down',
              then: [
                ['state.relations', '$FROM', -20],
                ['diplo.grantCb', '$FROM', '$THIS', 'treaty_violation', 36],
                ['state.prestige', -10],
                ['state.infamy', 5],
              ],
              text: `relações −20 com ${name}, que ganha motivo de guerra por 36 meses; prestígio −10; infâmia +5`,
            },
          ],
        }
      : {
          bound,
          party,
          text: `Não atacar ${name}`,
          source: { kind: 'engine', title: opts.title },
          months: opts.months,
          clauses: [
            {
              on: 'war',
              then: [
                ['state.infamy', 10],
                ['state.prestige', -10],
                ['state.relations', '$FROM', -20],
              ],
              text: `infâmia +10; prestígio −10; relações −20 com ${name}`,
            },
          ],
        };
  return makeCommitment(ctx, draft).commitment;
}
