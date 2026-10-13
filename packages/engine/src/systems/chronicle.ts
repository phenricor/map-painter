// Chronicle (docs/06 § 1): structured log always; LLM chapter request every December when enabled.
import { formatDatePt } from '@mp/shared';
import type { Ctx } from '../ctx';
import { hashString } from '../state/hash';
import { memoryBlock } from './memory';

/** the year's log for the chapter: at most YEAR_LOG_MAX lines, the player's own entries and importance ≥ 2 kept first
 * (then the most important), told in the order they happened */
const YEAR_LOG_MAX = 60;
export function yearEntries(ctx: Ctx, year: number): string[] {
  const all = ctx.s.chronicle.filter((e) => e.date.year === year && e.kind !== 'chapter' && e.importance >= 1).map((e, i) => ({ e, i }));
  const tier = (e: (typeof all)[number]['e']) => (e.actors.includes(ctx.player) || e.importance >= 2 ? 0 : 1);
  const kept = all.length <= YEAR_LOG_MAX ? all : [...all].sort((a, b) => tier(a.e) - tier(b.e) || b.e.importance - a.e.importance || a.i - b.i).slice(0, YEAR_LOG_MAX).sort((a, b) => a.i - b.i);
  return kept.map(({ e }) => `${formatDatePt(e.date)}: ${e.text}`);
}

export function chronicleYearly(ctx: Ctx): void {
  const year = ctx.date.year;
  const entries = ctx.s.chronicle.filter((e) => e.date.year === year && e.kind !== 'chapter');
  const major = entries.filter((e) => e.importance >= 2);
  const summary = major.slice(0, 12).map((e) => e.text).join(' ');
  ctx.s.chronicle.push({
    date: { year, month: 12 },
    turn: ctx.turn,
    kind: 'chapter',
    actors: [],
    summaryTemplate: 'chapter',
    data: { year, count: entries.length },
    text: `${year}: ${major.length} acontecimentos marcantes.`,
    prose: summary || undefined,
    importance: 1,
  });
  // the save grows with the campaign: minor news of other states older than ten years is dropped (chapters, the
  // player's own entries and everything of importance ≥ 2 stay for the Diary and the Director)
  const cutoff = year - 10;
  ctx.s.chronicle = ctx.s.chronicle.filter((e) => e.kind === 'chapter' || e.importance >= 2 || e.date.year > cutoff || e.actors.includes(ctx.player));
  // in exile the chapters go on with the AI too (spec 0.5.0 ui-8: "a Crônica continua")
  if (ctx.s.settings.models.chronicle !== 'off' && ctx.s.worldFlags.llm_available !== undefined) {
    const lines = yearEntries(ctx, year);
    const prev = ctx.s.chronicle.filter((e) => e.kind === 'chapter' && e.date.year === year - 1)[0];
    const amb = ctx.s.ambitions.player.find((a) => a.status === 'active');
    ctx.out.llmRequests.push({
      id: `chapter_${year}_${hashString(lines.join('|')).slice(0, 8)}`,
      fn: 'chronicle.chapter',
      turn: ctx.turn,
      payload: {
        year,
        log: lines,
        previous: prev?.prose?.slice(0, 1400) ?? '',
        state: ctx.stateName(ctx.player),
        stateId: ctx.player,
        ambition: amb?.title ?? '',
        progress: amb?.progress ?? 0,
        memory: memoryBlock(ctx, ['world', 'thread', `state:${ctx.player}`], 6),
        model: ctx.s.settings.models.chronicle,
      },
    });
  }
}
