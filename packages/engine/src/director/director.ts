// Director agenda, triggers, LLM request emission and proposal intake (docs/04 § 1, § 4, § 8, § 10).
import type { LlmFallbackReason, StateId } from '@mp/shared';
import { quarterKey } from '@mp/shared';
import { ambitionsOf, bandOf, declareAmbition, leadAmbition } from '../systems/ambitions';
import { addMemoryNotes } from '../systems/memory';
import type { Ctx } from '../ctx';
import { buildBriefing } from './briefing';
import { quarterBudget } from './budget';
import { fallbackProposals, triggerFamily } from './fallback';
import { materialize, validateProposal, validateItem, worldIndex, findAnachronisms, type ValidationResult } from './validate';
import { deliverEvent } from '../systems/events';
import { hashString } from '../state/hash';

const PACE: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12 };
const REWRITE: Record<string, string> = { telefone: 'telégrafo', tanque: 'carro blindado', aeroplano: 'balão', 'avião': 'balão', 'automóvel': 'carruagem', 'rádio': 'telégrafo', metralhadora: 'canhão de tiro rápido', 'dínamo': 'máquina', dinamite: 'pólvora', encouraçado: 'navio de linha', cinema: 'teatro' };

export function llmEnabled(ctx: Ctx): boolean {
  return ctx.s.settings.models.director !== 'off' && ctx.s.worldFlags.llm_available !== undefined;
}

export function deAnachronize(text: string, words: string[]): string {
  let t = text;
  for (const w of words) t = t.replace(new RegExp(w, 'gi'), REWRITE[w] ?? '…');
  return t;
}

/** Called every turn after events (tick step 11). */
export function directorMonthly(ctx: Ctx): void {
  if (ctx.s.meta.observer) return;
  const d = ctx.s.director;
  const player: StateId = ctx.player;
  if (!ctx.exists(player)) return;
  const q = quarterKey(ctx.date);
  if (d.budgetSpent.quarter !== q) {
    d.budgetSpent = { opportunities: 0, complications: 0, quarter: q };
    d.nudgesThisQuarter = 0;
  }
  const amb = playerAmbition(ctx);
  // pending LLM request timed out (2 turns) → fallback (docs/01 § 3)
  const pending = ctx.s.worldFlags.director_pending as string | undefined;
  if (pending) {
    const [, turnS] = pending.split('@');
    if (ctx.turn - Number(turnS) >= 2) {
      delete ctx.s.worldFlags.director_pending;
      const reason = (ctx.s.worldFlags.director_fallback as LlmFallbackReason | undefined) ?? 'timeout';
      delete ctx.s.worldFlags.director_fallback;
      runFallback(ctx, 'timeout', undefined, { reason });
    }
    return;
  }
  const scheduled = ctx.turn >= d.nextScheduledTurn;
  // Triggers are merged into one call and spaced by the pace (docs/DECISIONS.md "Ritmo do Diretor"): the briefing
  // already covers everything since the last call, so a queue of triggers must not mean one call per month.
  const lastCall = Number(ctx.s.worldFlags.director_last_trigger_call ?? -999);
  const gap = ctx.bal.director.triggerGapMonths[ctx.s.settings.directorPace] ?? 2;
  const triggerReady = d.pendingTriggers.length > 0 && ctx.turn - lastCall >= gap;
  if (!scheduled && !triggerReady) return;
  const triggers = d.pendingTriggers.splice(0); // all of them, into this one call
  const trigger = triggers[0];
  if (!scheduled) ctx.s.worldFlags.director_last_trigger_call = ctx.turn;
  // a call (scheduled or triggered) restarts the clock of the scheduled one
  d.nextScheduledTurn = ctx.turn + (PACE[ctx.s.settings.directorPace] ?? 3);
  // evt-10: without an active ambition the Director keeps working in "reconstruction" mode once the player has had
  // one (failed, abandoned, achieved, or lost with the state); before the first is declared it waits
  if (!amb && !ambitionsOf(ctx, player, true).length) return;
  ctx.s.director.lastWhy = whyNow(ctx, amb, triggers.map((t) => t.kind));
  if (llmEnabled(ctx)) {
    const since = Number(ctx.s.worldFlags.director_last_call ?? 0);
    const briefing = buildBriefing(ctx, since);
    const id = `dir_${ctx.turn}_${hashString(briefing.dynamic).slice(0, 8)}`;
    ctx.out.llmRequests.push({ id, fn: 'director.propose', turn: ctx.turn, payload: { briefing, trigger: triggers.length ? [...new Set(triggers.map((t) => t.kind))].join(', ') : 'agenda', model: ctx.s.settings.models.director } });
    ctx.s.worldFlags.director_pending = `${id}@${ctx.turn}`;
    ctx.s.worldFlags.director_last_call = ctx.turn;
  } else {
    // spec 0.5.0 evt-13: the trigger that asks for a family of templates (defeat, editor…) leads the call
    const lead = triggers.find((t) => triggerFamily(t)) ?? trigger;
    runFallback(ctx, lead?.kind ?? 'agenda', lead?.detail, { reason: ctx.s.settings.models.director === 'off' ? 'off' : 'offline', keepWhy: true });
  }
}

/** the ambition the Director serves: the player's most advanced active one (spec 0.30.0) */
function playerAmbition(ctx: Ctx) {
  return leadAmbition(ctx, ctx.player);
}

const TRIGGER_PT: Record<string, string> = {
  ambition_set: 'ambição declarada',
  ambition_failed: 'ambição fracassada',
  ambition_achieved: 'ambição alcançada',
  league_change: 'mudança de liga',
  congress: 'congresso aberto',
  election: 'eleições',
  nation_formed: 'nação formada',
  peace: 'paz assinada',
  player_lost_state: 'perda do Estado',
  politics_shift: 'virada política',
  regime_change: 'mudança de regime',
  revolution: 'revolução',
  revolution_won: 'revolução vitoriosa',
  revolution_crushed: 'revolução esmagada',
  ruler_died: 'morte do soberano',
  succession_crisis: 'crise de sucessão',
  war_declared: 'guerra declarada',
  timeout: 'IA sem resposta',
  rejected: 'proposta da IA recusada',
};

/** evt-12: "Por que agora" — the ambition the Director works on and the triggers behind this call, in words */
export function whyNow(ctx: Ctx, amb: ReturnType<typeof playerAmbition>, triggers: string[]): string {
  const parts: string[] = [];
  const BAND_PT = { advancing: 'avança', risk: 'em risco', lost: 'perdendo' } as const;
  if (amb) parts.push(`${amb.title} (${Math.round(amb.progress * 100)}%, ${BAND_PT[bandOf(ctx, amb)]})`);
  else parts.push('sem ambição ativa, o Diretor reconstrói');
  const kinds = [...new Set(triggers)].map((k) => TRIGGER_PT[k] ?? k.replace(/_/g, ' '));
  parts.push(kinds.length ? `gatilho: ${kinds.join(', ')}` : 'agenda do trimestre');
  return `${parts.join(' · ')}.`;
}

/** spec 0.12.0 ia-5: why a reserve event came without AI, in the player's words */
export const FALLBACK_PT: Record<LlmFallbackReason, string> = {
  timeout: 'o Diretor não respondeu a tempo',
  rejected: 'a proposta foi recusada',
  offline: 'o servidor de IA está fora do ar',
  skipped: 'você seguiu sem esperar',
  off: 'a IA está desligada',
  error: 'a chamada à IA falhou',
};

function runFallback(ctx: Ctx, why: string, detail?: string, noAi?: { reason: LlmFallbackReason; detail?: string; keepWhy?: boolean }): void {
  const amb = playerAmbition(ctx);
  if (!amb && !ambitionsOf(ctx, ctx.player, true).length) return;
  const budget = quarterBudget(ctx, amb);
  const items = fallbackProposals(ctx, amb, budget, { kind: why, detail });
  // the weight of what is delivered counts against the quarter (evt-12)
  const idx = worldIndex(ctx);
  const weightOf = (item: (typeof items)[number]) => {
    const v = validateItem(ctx, idx, item);
    return 'weight' in v ? v.weight : 0;
  };
  const res: ValidationResult = { accepted: items.map((item) => ({ item, weight: weightOf(item), anachronisms: [] })), rejections: [], totals: { opportunities: 0, complications: 0 } };
  const evs = materialize(ctx, res.accepted, 'fallback');
  // ia-5: the reserve says why it is a reserve; "Por que agora" is that reason, not the request that went unanswered
  if (noAi) {
    const text = `sem IA: ${FALLBACK_PT[noAi.reason]}${noAi.detail ? ` (${noAi.detail})` : ''}`;
    for (const ev of evs) {
      ev.noAi = text;
      ev.why = noAi.keepWhy && ev.why ? `${text[0].toUpperCase()}${text.slice(1)} · ${ev.why}` : `${text[0].toUpperCase()}${text.slice(1)}.`;
    }
  }
  for (const ev of evs) deliverEvent(ctx, ev);
}

/** Host returns an LLM proposal (as a player-log action). Validated before anything is applied. */
export function intakeProposal(ctx: Ctx, requestId: string, raw: unknown): ValidationResult {
  const pending = ctx.s.worldFlags.director_pending as string | undefined;
  if (pending && pending.startsWith(requestId)) delete ctx.s.worldFlags.director_pending;
  const res = validateProposal(ctx, raw);
  for (const r of res.rejections) ctx.s.director.rejections.push({ turn: ctx.turn, reason: `${r.code}: ${r.reason}`, payloadHash: hashString(JSON.stringify(raw ?? null)).slice(0, 10) });
  ctx.s.director.rejections = ctx.s.director.rejections.slice(-50);
  for (const a of res.accepted) {
    const ana = findAnachronisms(ctx, `${a.item.title} ${a.item.text}`);
    if (ana.length) {
      a.item.title = deAnachronize(a.item.title, ana);
      a.item.text = deAnachronize(a.item.text, ana);
    }
  }
  const evs = materialize(ctx, res.accepted, 'director');
  for (const ev of evs) deliverEvent(ctx, ev);
  // nudges (max 1 per quarter, with reason) — docs/04 § 3
  const p = raw as { aiNudges?: { state: string; ambition: string; reason: string }[] } | null;
  if (p?.aiNudges?.length && ctx.s.director.nudgesThisQuarter < 1) {
    const n = p.aiNudges[0];
    const def = ctx.content.ambitions.find((a) => a.id === n.ambition && a.state === n.state);
    if (def && n.reason && ctx.exists(n.state) && !ctx.isPlayer(n.state)) {
      ctx.s.director.nudgesThisQuarter++;
      const st = ctx.s.states[n.state];
      // spec 0.30.0: a nudge is the AI declaring one of its content ambitions — the engine checks reach and capacity
      const r = declareAmbition(ctx, n.state, def.field, def.area, def.variant ?? 'gain', { title: def.title, text: def.text, historical: def.historical, pretext: def.pretext, quiet: true });
      if (r.ok) ctx.chronicle('news', [n.state], `${st.name} muda de rumo: ${def.title}.`, { nudge: n.ambition, reason: n.reason }, 1);
    }
  }
  // campaign memory proposed by the Director (validated and capped by the engine)
  const mem = (raw as { memory?: unknown } | null)?.memory;
  if (mem) {
    const r = addMemoryNotes(ctx, mem, 'director');
    for (const why of r.rejected) ctx.s.director.rejections.push({ turn: ctx.turn, reason: `memory: ${why}`, payloadHash: '' });
  }
  if (!evs.length && res.rejections.length) runFallback(ctx, 'rejected', undefined, { reason: 'rejected', detail: res.rejections[0].reason.slice(0, 80) });
  return res;
}

/**
 * Editor retcon (docs/06 § 1.5): the Director narrates a plausible cause for the last intervention and may add
 * up to 2 complications. The narration enters the Chronicle as a world event; the structured log keeps
 * `editor.intervention`. Complications go through the normal proposal validation.
 */
export function applyRetcon(ctx: Ctx, requestId: string, narration: string, proposal: unknown): { ok: boolean; text: string } {
  const last = [...ctx.s.chronicle].reverse().find((e) => e.kind === 'editor.intervention');
  if (!last) return { ok: false, text: 'Nenhuma intervenção a narrar.' };
  if (last.data.retcon) return { ok: false, text: 'Esta intervenção já foi narrada.' };
  let text = String(narration ?? '').replace(/\s+/g, ' ').trim().slice(0, 1200);
  if (!text) return { ok: false, text: 'Narração vazia.' };
  const ana = findAnachronisms(ctx, text);
  if (ana.length) text = deAnachronize(text, ana);
  last.data = { ...last.data, retcon: requestId };
  ctx.chronicle('news', last.actors.length ? last.actors : [ctx.player], text, { retcon: requestId, intervention: last.turn }, 2);
  if (proposal && typeof proposal === 'object') {
    const p = proposal as { complications?: unknown[] };
    intakeProposal(ctx, requestId, { opportunities: [], complications: (p.complications ?? []).slice(0, 2) });
  }
  return { ok: true, text: 'A Crônica registrou uma causa para a mudança.' };
}
