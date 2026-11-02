// Spec 0.30.0 AMB-9 (docs/specs/poder/02-regras.md): rivalry is no longer declared — it is born of ambitions in the
// same field on the same area. This module keeps the old effects of a rival (a victory over a rival is worth more,
// a demand on a rival costs less infamy, two states with the same rival find each other), now read from the
// ambitions' rivalry.
import type { StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { rivalryOf, rivalsOf as ambitionRivals } from './ambitions';

export const rivalsOf = (ctx: Ctx, id: StateId): StateId[] => ambitionRivals(ctx, id);
export const isRival = (ctx: Ctx, a: StateId, b: StateId): boolean => rivalsOf(ctx, a).includes(b);
export { rivalryOf };

/** riv-3: rivals in common */
export function commonRivals(ctx: Ctx, a: StateId, b: StateId): StateId[] {
  const ra = new Set(rivalsOf(ctx, a));
  return rivalsOf(ctx, b).filter((x) => ra.has(x) && x !== a && x !== b);
}

/** riv-2: what a victory over `loser` is worth to `winner`, as a multiplier on prestige */
export function victoryMult(ctx: Ctx, winner: StateId, losers: StateId[]): number {
  return losers.some((l) => isRival(ctx, winner, l)) ? ctx.bal.rivals.victoryPrestige : 1;
}

/** riv-2: a demand on a rival costs less infamy: the world expects that quarrel */
export function demandInfamyMult(ctx: Ctx, by: StateId, target: StateId): number {
  return isRival(ctx, by, target) ? ctx.bal.rivals.demandInfamy : 1;
}

/** riv-3: who rivals those you rival — your potential friends — with the relation to each */
export function rivalsOfRivals(ctx: Ctx, me: StateId): { id: StateId; against: StateId[] }[] {
  const mine = new Set(rivalsOf(ctx, me));
  if (!mine.size) return [];
  const out: { id: StateId; against: StateId[] }[] = [];
  for (const id of ctx.horizon(me)) {
    if (id === me || mine.has(id)) continue;
    const against = rivalsOf(ctx, id).filter((x) => mine.has(x));
    if (against.length) out.push({ id, against });
  }
  return out.sort((a, b) => ctx.relation(me, b.id) - ctx.relation(me, a.id) || (a.id < b.id ? -1 : 1));
}

/** who counts `me` among its rivals (rivalry is mutual) */
export function rivalledBy(ctx: Ctx, me: StateId): StateId[] {
  return rivalsOf(ctx, me);
}

/** January: a great power draws a little prestige from rivals of its own league */
export function rivalsYearly(ctx: Ctx): void {
  const R = ctx.bal.rivals;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier !== 'great_power') continue;
    const n = rivalsOf(ctx, id).filter((x) => ctx.s.states[x]?.tier === 'great_power').length;
    if (n) st.prestige += R.gpPrestige * 12 * n;
  }
}
