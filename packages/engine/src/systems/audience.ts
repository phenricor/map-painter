// Conversational diplomacy mechanics (docs/05): delta bands, repeated arguments, promises, memory.
// INVARIANT: the LLM never decides acceptance; it only proposes a bounded delta that the engine clamps.
import type { CharacterId, DiploActionKind, MemoryEntry, PlayerAction, StateId } from '@mp/shared';
import { addMonths, compareDates, sortedIds } from '@mp/shared';
import { addMemoryNotes } from './memory';
import type { Ctx } from '../ctx';
import { acceptance } from './diplomacy';
import { evaluate } from '../rules/evaluate';
import type { ActionResult } from '../tick';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function audienceKey(from: StateId, to: StateId, topic: DiploActionKind): string {
  return `${from}:${to}:${topic}`;
}

/** Can the player hold an audience with this state this month? */
export function audienceAvailable(ctx: Ctx, target: StateId): { ok: boolean; reason: string } {
  if (!ctx.exists(target) || target === ctx.player) return { ok: false, reason: 'Estado inválido' };
  const last = ctx.s.audiences.lastTurn[target];
  if (last !== undefined && last >= ctx.turn) return { ok: false, reason: 'Já houve uma audiência com este Estado neste mês' };
  if (ctx.atWarWith(ctx.player, target)) return { ok: true, reason: 'Em guerra: apenas pautas de paz' };
  const ruler = ctx.s.characters[ctx.s.states[target].ruler];
  if (ruler && (ruler.traits.includes('offended') || (ruler.traits.includes('proud') && ctx.relation(ctx.player, target) < -40)))
    return { ok: false, reason: `${ruler.name} recusa-se a receber o enviado` };
  return { ok: true, reason: '' };
}

/** Who receives the player (etiquette: a minor is not received by the tsar). */
export function interlocutors(ctx: Ctx, target: StateId): CharacterId[] {
  const st = ctx.s.states[target];
  const me = ctx.s.states[ctx.player];
  const out: CharacterId[] = [];
  const tierRank = { great_power: 3, secondary: 2, minor: 1, insurgent: 0 } as const;
  const canSeeRuler = tierRank[me.tier] >= tierRank[st.tier] || ctx.relation(ctx.player, target) > 50;
  if (canSeeRuler) out.push(st.ruler);
  if (st.headOfGovernment) out.push(st.headOfGovernment);
  if (st.foreignMinister && st.foreignMinister !== st.headOfGovernment) out.push(st.foreignMinister);
  if (!out.length) out.push(st.ruler);
  return out.filter((c) => ctx.s.characters[c] && !ctx.s.characters[c].died);
}

export function positionLabel(S: number, T: number): string {
  if (T >= 999) return 'inegociável';
  const gap = T - S;
  if (gap <= 0) return 'favorável';
  if (gap <= 10) return 'inclinado';
  if (gap <= 25) return 'relutante';
  return 'muito relutante';
}

export interface ReplyClamp {
  delta: number;
  reason: string;
  repeated: boolean;
}

/** Applies the per-reply cap (±5), the repeated-argument rule and the session/year bands (docs/05 § 2). */
export function clampReplyDelta(ctx: Ctx, target: StateId, topic: DiploActionKind, rawDelta: number, tags: string[], sessionSoFar: number): ReplyClamp {
  const cap = ctx.bal.audience.deltaCapPerReply;
  let d = Math.round(clamp(Number.isFinite(rawDelta) ? rawDelta : 0, -cap, cap));
  const used = new Set(ctx.s.audiences.used[`${ctx.player}:${target}`] ?? []);
  const repeated = tags.length > 0 && tags.every((t) => used.has(t));
  if (d > 0 && (repeated || tags.length === 0)) d = 0;
  // session band ±15
  const band = ctx.bal.audience.deltaPerAudience;
  d = clamp(sessionSoFar + d, -band, band) - sessionSoFar;
  // yearly positive band +25 per topic
  if (d > 0) {
    const ykey = `${audienceKey(ctx.player, target, topic)}:${ctx.date.year}`;
    const usedYear = ctx.s.audiences.yearlyDelta[ykey] ?? 0;
    d = Math.min(d, Math.max(0, ctx.bal.audience.deltaPerYear - usedYear - Math.max(0, sessionSoFar)));
  }
  return { delta: d, reason: repeated ? 'argumento repetido' : '', repeated };
}

/** End of an audience: persists the clamped delta into S, memory and promises. */
export function applyAudience(ctx: Ctx, a: Extract<PlayerAction, { type: 'audience.apply' }>): ActionResult {
  const target = a.target;
  const avail = audienceAvailable(ctx, target);
  if (!avail.ok) return { action: a.type, ok: false, text: avail.reason };
  const band = ctx.bal.audience.deltaPerAudience;
  let delta = clamp(Math.round(a.delta), -band, band);
  const ykey = `${audienceKey(ctx.player, target, a.topic)}:${ctx.date.year}`;
  if (delta > 0) {
    const usedYear = ctx.s.audiences.yearlyDelta[ykey] ?? 0;
    delta = Math.min(delta, Math.max(0, ctx.bal.audience.deltaPerYear - usedYear));
    ctx.s.audiences.yearlyDelta[ykey] = usedYear + delta;
  }
  const key = audienceKey(ctx.player, target, a.topic);
  ctx.s.audiences.sOffsets[key] = clamp((ctx.s.audiences.sOffsets[key] ?? 0) + delta, -60, 60);
  ctx.s.audiences.lastTurn[target] = ctx.turn;
  const usedKey = `${ctx.player}:${target}`;
  const used = ctx.s.audiences.used[usedKey] ?? [];
  for (const t of a.argumentTags) if (!used.includes(t)) used.push(t);
  ctx.s.audiences.used[usedKey] = used.slice(-60);
  // relations move a little with tone
  ctx.addRelation(ctx.player, target, delta / 3);
  const ch = a.characterId ? ctx.s.characters[a.characterId] : undefined;
  if (ch) {
    remember(ctx, ch.id, {
      date: { ...ctx.date },
      kind: 'audience',
      summary: `Audiência com ${ctx.stateName(ctx.player)} sobre ${a.topic}${delta > 0 ? ': saiu inclinado' : delta < 0 ? ': saiu irritado' : ''}.`,
      sentiment: delta >= 6 ? 2 : delta > 0 ? 1 : delta <= -6 ? -2 : delta < 0 ? -1 : 0,
      withState: ctx.player,
    });
    if (a.promise) {
      remember(ctx, ch.id, {
        date: { ...ctx.date },
        kind: 'promise',
        summary: a.promise.summary.slice(0, 200),
        sentiment: 1,
        withState: ctx.player,
        condition: a.promise.condition as never,
        deadline: addMonths(ctx.date, 24),
      });
    }
  }
  // what the interlocutor wants remembered: only about itself, the two states or open threads
  if (a.memory?.length) {
    const ok = new Set([`state:${target}`, `state:${ctx.player}`, 'thread', ...(a.characterId ? [`character:${a.characterId}`] : [])]);
    addMemoryNotes(ctx, a.memory, 'audience', { allowedScopes: (sc) => ok.has(sc) });
  }
  const acc = acceptance(ctx, ctx.player, target, a.topic);
  return { action: a.type, ok: true, text: `Posição de ${ctx.stateName(target)}: ${acc.S}/${acc.T >= 999 ? '∞' : acc.T} (${positionLabel(acc.S, acc.T)}).` };
}

export function remember(ctx: Ctx, charId: CharacterId, m: MemoryEntry): void {
  const c = ctx.s.characters[charId];
  if (!c) return;
  c.memory.push(m);
  if (c.memory.length > 40) {
    // compress the 15 oldest into one long-term entry (the routine model may rewrite the summary)
    const old = c.memory.splice(0, 15);
    const avg = old.reduce((t, x) => t + x.sentiment, 0) / old.length;
    c.memory.unshift({
      date: old[old.length - 1].date,
      kind: 'longterm',
      summary: `Lembranças antigas de ${old.length} contatos, em geral ${avg > 0.3 ? 'favoráveis' : avg < -0.3 ? 'amargas' : 'mistas'}.`,
      sentiment: (avg > 0.5 ? 1 : avg < -0.5 ? -1 : 0) as MemoryEntry['sentiment'],
      withState: old[0].withState,
    });
  }
}

/** Promise checking (docs/05 § 2): a broken promise costs relations −20, opinion −30 and leaves a betrayal. */
export function promisesMonthly(ctx: Ctx): void {
  for (const cid of sortedIds(ctx.s.characters)) {
    const c = ctx.s.characters[cid];
    if (c.died) continue;
    for (const m of c.memory) {
      if (m.kind !== 'promise' || m.resolved || !m.deadline) continue;
      const kept = m.condition ? evaluate(m.condition, ctx, { $THIS: m.withState, $PLAYER: ctx.player }) : false;
      if (kept) {
        m.resolved = true;
        c.opinionOf[m.withState] = clamp((c.opinionOf[m.withState] ?? 0) + 10, -100, 100);
        continue;
      }
      if (compareDates(ctx.date, m.deadline) < 0) continue;
      m.resolved = true;
      if (!m.condition) continue; // unverifiable promises just fade
      ctx.addRelation(c.state, m.withState, -20);
      c.opinionOf[m.withState] = clamp((c.opinionOf[m.withState] ?? 0) - 30, -100, 100);
      remember(ctx, cid, { date: { ...ctx.date }, kind: 'betrayal', summary: `${ctx.stateName(m.withState)} não cumpriu: ${m.summary}`, sentiment: -2, withState: m.withState });
      ctx.chronicle('news', [c.state, m.withState], `${c.name} acusa ${ctx.stateName(m.withState)} de quebrar sua palavra.`, { character: cid }, 2);
    }
  }
}
