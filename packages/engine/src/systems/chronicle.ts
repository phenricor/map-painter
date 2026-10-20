// Chronicle (docs/06 § 1): the structured log of what happened, kept for the timeline, the Director and the tools.
import type { Ctx } from '../ctx';

/** every December: minor news of other states older than ten years is dropped (the player's own entries and
 * everything of importance ≥ 2 stay for the Diary and the Director) */
export function pruneChronicle(ctx: Ctx): void {
  const cutoff = ctx.date.year - 10;
  ctx.s.chronicle = ctx.s.chronicle.filter((e) => e.importance >= 2 || e.date.year > cutoff || e.actors.includes(ctx.player));
}
