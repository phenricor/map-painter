// Director budget and resistance (docs/04 § 6).
import type { Ambition } from '@mp/shared';
import { dateToIndex } from '@mp/shared';
import type { Ctx } from '../ctx';

export function expectedProgress(ctx: Ctx, a: Ambition): number {
  const start = dateToIndex(a.createdOn);
  const end = a.deadline ? dateToIndex(a.deadline) : start + 40 * 12;
  const now = dateToIndex(ctx.date);
  return Math.max(0, Math.min(1, (now - start) / Math.max(1, end - start)));
}

export function directorBudget(ctx: Ctx, a: Ambition | undefined): { opportunities: number; complications: number; deficit: number } {
  const base = ctx.bal.director.budgetBase;
  const deficit = a ? Math.max(0, expectedProgress(ctx, a) - a.progress) : 0;
  const B = base * (1 + deficit);
  const R = (B * ctx.s.settings.resistance) / 50;
  return { opportunities: Math.round(B * 10) / 10, complications: Math.round(R * 10) / 10, deficit: Math.round(deficit * 100) / 100 };
}
