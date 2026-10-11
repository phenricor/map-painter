// Spec 0.12.0 ses-3/ses-4: what the screen shows of the government's orders and programs (read-only).
import type { GameState, OrderDraft } from '@mp/shared';
import { Ctx } from './ctx';
import { checkOrder, programHook } from './systems/orders';
import { MINISTRY_PT } from './systems/cabinet';

/** ses-3: the engine's preview of an order the Session proposed (nothing changes in the game) */
export function orderPreview(s: GameState, draft: OrderDraft) {
  return checkOrder(new Ctx(s), s.meta.playerState, structuredClone(draft));
}

/** ses-4: the programs in course, and how many actions the month still allows */
export function programsView(s: GameState) {
  const ctx = new Ctx(s);
  const id = s.meta.playerState;
  const st = s.states[id];
  const ob = ctx.bal.orders;
  const used = st?.ordersMonth?.turn === ctx.turn ? st.ordersMonth.n : 0;
  const programs = (st?.programs ?? []).map((pr) => {
    const pv = checkOrder(ctx, id, { kind: 'program', title: pr.title, effects: pr.effects, months: pr.months }, { month: true });
    return {
      id: pr.id,
      title: pr.title,
      ministry: pr.ministry ? MINISTRY_PT[pr.ministry] : undefined,
      months: pr.months,
      done: pr.done,
      left: pr.months - pr.done,
      paused: pr.paused,
      spent: pr.spent,
      cost: pv.ok ? pv.cost : undefined,
      efficacy: pv.ok ? pv.efficacy : undefined,
      lines: pv.ok ? pv.lines : [],
      reactionLines: pv.ok ? pv.reactionLines : [],
      problem: pv.ok ? undefined : pv.text,
      hook: programHook(ctx, pr),
      history: pr.history ?? [],
      why: pr.why,
    };
  });
  return { programs, max: ob.maxPrograms, actionsLeft: Math.max(0, ob.actionsPerMonth - used), actionsPerMonth: ob.actionsPerMonth };
}
