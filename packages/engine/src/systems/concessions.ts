// Concessions (spec 0.5.0 eco-6): investment offers that are not works the state builds itself — a mining
// concession, a national bank, a telegraph line, a shipping company. Each has its own effect, read here, and its
// own political price, paid when it is signed (opportunities.ts). No imports from other systems: research.ts and
// economy.ts read these on hot paths.
import type { InvestConcession as Concession, ConcessionKind, ProvinceId, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';

export const CONCESSION_PT: Record<ConcessionKind, string> = { mining: 'concessão de minas', bank: 'banco nacional', telegraph: 'linha telegráfica', shipping: 'companhia de navegação' };

function live(ctx: Ctx, c: Concession): boolean {
  return c.from <= ctx.turn && c.until > ctx.turn;
}

/** the concessions of `id` in force now (of one kind, if given) */
export function activeConcessions(ctx: Ctx, id: StateId, kind?: ConcessionKind): Concession[] {
  const list = ctx.s.states[id]?.concessions;
  if (!list?.length) return [];
  return list.filter((c) => live(ctx, c) && (!kind || c.kind === kind));
}

/** does `id` hold (or is building) a concession of this kind (in a province, for mines) */
export function hasConcession(ctx: Ctx, id: StateId, kind: ConcessionKind, province?: ProvinceId): boolean {
  return (ctx.s.states[id]?.concessions ?? []).some((c) => c.kind === kind && c.until > ctx.turn && (!province || c.province === province));
}

/** production multiplier of a province from mines worked under concession (1 when none) */
export function mineFactor(ctx: Ctx, pid: ProvinceId): number {
  const p = ctx.s.provinces[pid];
  const list = p ? ctx.s.states[p.owner]?.concessions : undefined;
  if (!list?.length) return 1;
  for (const c of list) if (c.kind === 'mining' && c.province === pid && live(ctx, c)) return 1 + ctx.bal.opportunities.miningBoost;
  return 1;
}

/** interest-rate cut from a national bank */
export function bankCut(ctx: Ctx, id: StateId): number {
  const list = ctx.s.states[id]?.concessions;
  if (!list?.length) return 0;
  return list.some((c) => c.kind === 'bank' && live(ctx, c)) ? ctx.bal.opportunities.bankRateCut : 0;
}

/** what concessions add to a tech-like bonus (research, supply, colonial income); added in techBonus */
export function concessionBonus(ctx: Ctx, id: StateId, key: string): number {
  const list = ctx.s.states[id]?.concessions;
  if (!list?.length) return 0;
  const b = ctx.bal.opportunities;
  let v = 0;
  for (const c of list) {
    if (!live(ctx, c)) continue;
    if (c.kind === 'telegraph' && key === 'research') v += b.telegraphResearch;
    if (c.kind === 'telegraph' && key === 'supply') v += b.telegraphSupply;
    if (c.kind === 'shipping' && key === 'colonyIncome') v += b.shippingColonyIncome;
    if (c.kind === 'shipping' && key === 'tariff') v += b.shippingTariff;
  }
  return v;
}
