// Director budget and resistance (docs/04 § 6).
import type { Ambition } from '@mp/shared';
import { dateToIndex, quarterKey } from '@mp/shared';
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

/** evt-12: the quarter's budget (docs/04 § 6, base per quarter) minus what the Director already spent in it */
export function quarterBudget(ctx: Ctx, a: Ambition | undefined): { opportunities: number; complications: number; deficit: number; spent: { opportunities: number; complications: number }; full: { opportunities: number; complications: number } } {
  const full = directorBudget(ctx, a);
  const d = ctx.s.director.budgetSpent;
  const same = d.quarter === quarterKey(ctx.date);
  const spent = { opportunities: same ? d.opportunities : 0, complications: same ? d.complications : 0 };
  const left = (x: number, y: number) => Math.max(0, Math.round((x - y) * 10) / 10);
  return { opportunities: left(full.opportunities, spent.opportunities), complications: left(full.complications, spent.complications), deficit: full.deficit, spent, full: { opportunities: full.opportunities, complications: full.complications } };
}

/** evt-12: what the Director just spent counts against the quarter (reset when a new quarter begins) */
export function spendBudget(ctx: Ctx, kind: 'opportunity' | 'complication' | 'twist', weight: number): void {
  const d = ctx.s.director;
  const q = quarterKey(ctx.date);
  if (d.budgetSpent.quarter !== q) d.budgetSpent = { opportunities: 0, complications: 0, quarter: q };
  if (kind === 'opportunity') d.budgetSpent.opportunities = Math.round((d.budgetSpent.opportunities + weight) * 10) / 10;
  else if (kind === 'complication') d.budgetSpent.complications = Math.round((d.budgetSpent.complications + weight) * 10) / 10;
}
