// Spec 0.10.0 gue-6 and col-7: the screens of punitive war and peace, and of the colonies. Pure reads of the state:
// the limits a state lives under, the conduct of a war (devastation), a province's ruin and peak, the colonial
// holdings with their rule, and the treaty ports.
import type { GameState, ProvinceId, StateId } from '@mp/shared';
import { Ctx } from './ctx';
import { devastationJustified, devastationPreview, limitationOf, occupiedBy, punitiveOn, rearmRisk, revanchismOf } from './systems/punitive';
import { colonialHoldings, coloniesOn, EXTRACTION_PT, holdingCrop, holdingTax, holdingUnrest, REGIME_PT, revisionDue, revisionYear, revoltRisk, ruleIncomeMult, ruleOf, ruleUnrestParts, troopsCost, unequalAgainst, unequalImposed } from './systems/colonial';
import { regionName } from './systems/regions';
import { GOOD_PT, type Good } from './systems/markets';

const r1 = (v: number) => Math.round(v * 10) / 10;

/** gue-6 "No Estado limitado": the caps with their counters, the reparations, the secret rearmament and its risk */
export function limitsView(s: GameState, id: StateId = s.meta.playerState) {
  const ctx = new Ctx(s);
  const st = s.states[id];
  if (!punitiveOn(ctx) || !st) return undefined;
  const t = limitationOf(ctx, id);
  const revanchism = Object.entries(st.revanchism ?? {})
    .filter(([, v]) => v >= 1)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([x, v]) => ({ id: x, name: ctx.stateName(x), value: Math.round(v) }));
  if (!t?.limits) return revanchism.length ? { revanchism } : undefined;
  const L = t.limits;
  const guarantors = t.members.slice(1).filter((g) => s.states[g]);
  return {
    revanchism,
    treaty: {
      until: t.expires?.year,
      guarantors: guarantors.map((g) => ({ id: g, name: ctx.stateName(g) })),
      army: L.army !== undefined ? { cap: L.army, now: r1(st.army.size) } : undefined,
      navy: L.navy !== undefined ? { cap: L.navy, now: st.navy.ships } : undefined,
      demilitarized: L.demilitarized?.length ? L.demilitarized.map((p) => ctx.provinceName(p)) : undefined,
      reparations: L.reparations ? { pct: L.reparations } : undefined,
      discovered: !!L.discovered,
    },
    secretRearm: !!st.secretRearm,
    risk: rearmRisk(ctx, id),
    /** the revanchism against the guarantors, the reason the AI would rearm */
    against: Math.max(0, ...guarantors.map((g) => revanchismOf(ctx, id, g))),
  };
}

/** gue-6 Guerra › Conduta: the devastation order, its monthly preview, and the provinces laid waste in this war */
export function conductView(s: GameState, warId: string, by: StateId = s.meta.playerState) {
  const ctx = new Ctx(s);
  const w = s.wars[warId];
  if (!punitiveOn(ctx) || !w || (!w.attackers.includes(by) && !w.defenders.includes(by))) return undefined;
  const occ = occupiedBy(ctx, w, by);
  const order = w.devastate?.[by];
  const prov = (pid: ProvinceId) => {
    const p = s.provinces[pid];
    return { id: pid, name: p.name, owner: p.owner, ownerName: ctx.stateName(p.owner), infrastructure: p.infrastructure, industry: p.industry, development: p.development, peak: p.peak, months: p.devastation?.war === warId ? p.devastation.months : 0, ordered: !!order && (!!order.all || !!order.provinces?.includes(pid)) };
  };
  const theirs = Object.entries(w.devastated ?? {})
    .filter(([x]) => x !== by)
    .map(([x, ps]) => ({ id: x, name: ctx.stateName(x), provinces: ps.map((p) => ctx.provinceName(p)) }));
  return {
    warId,
    order: order ? { all: !!order.all, provinces: order.provinces?.length ?? 0 } : undefined,
    preview: devastationPreview(ctx, w, by),
    occupied: occ.map(prov),
    mine: (w.devastated?.[by] ?? []).map(prov),
    theirs,
  };
}

/** gue-1/gue-3 on the province: who devastates it, the peak it can be rebuilt to cheaper, and whether the player can
 *  give the order here */
export function provinceRuinView(s: GameState, pid: ProvinceId) {
  const ctx = new Ctx(s);
  const p = s.provinces[pid];
  if (!punitiveOn(ctx) || !p) return undefined;
  const me = s.meta.playerState;
  const war = Object.values(s.wars).find((w) => occupiedBy(ctx, w, me).includes(pid));
  const order = war?.devastate?.[me];
  const below = p.peak && (p.industry < p.peak.industry || p.infrastructure < p.peak.infrastructure || p.development < p.peak.development);
  if (!war && !p.devastation && !below) return undefined;
  return {
    devastatedBy: p.devastation ? { id: p.devastation.by, name: ctx.stateName(p.devastation.by), months: p.devastation.months } : undefined,
    peak: below ? p.peak : undefined,
    rebuild: below ? { cost: Math.round(ctx.bal.devastation.rebuildCost * 100), time: Math.round(ctx.bal.devastation.rebuildTime * 100) } : undefined,
    can: war ? { warId: war.id, warName: war.name, on: !!order && (!!order.all || !!order.provinces?.includes(pid)), justified: devastationJustified(ctx, war, me, p.owner) } : undefined,
  };
}

/** col-7: the Colonies tab — each holding's rule, crop, risk, coaling; the treaty ports; the treaties suffered */
export function colonialView(s: GameState, id: StateId = s.meta.playerState) {
  const ctx = new Ctx(s);
  const st = s.states[id];
  if (!coloniesOn(ctx) || !st) return undefined;
  const C = ctx.bal.colonial;
  const holdings = [...colonialHoldings(ctx, id).entries()]
    .sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))
    .map(([region, pids]) => {
      const r = ruleOf(ctx, id, region);
      const u = holdingUnrest(ctx, pids);
      const crop = holdingCrop(ctx, pids);
      const tax = holdingTax(ctx, id, region);
      const mult = ruleIncomeMult(ctx, r);
      return {
        region,
        name: regionName(ctx, region),
        provinces: pids.length,
        unrest: Math.round(u),
        regime: r.regime,
        regimeLabel: REGIME_PT[r.regime],
        extraction: r.extraction,
        extractionLabel: EXTRACTION_PT[r.extraction],
        changeMonths: r.regimeChange !== undefined ? Math.max(0, r.regimeChange - ctx.turn) : undefined,
        revolt: r.revolt !== undefined ? { months: ctx.turn - r.revolt, lostIn: Math.max(0, C.revoltLostMonths - (ctx.turn - r.revolt)), troops: troopsCost(ctx, id, region) } : undefined,
        risk: revoltRisk(ctx, r, u),
        crop: crop ? (GOOD_PT[crop as Good] ?? crop) : undefined,
        coaling: pids.some((p) => s.provinces[p].navalBase),
        tax: r1(tax * mult),
        mult: Math.round(mult * 100),
        parts: ruleUnrestParts(ctx, r),
      };
    });
  const ports = unequalImposed(ctx, id).map((t) => ({
    id: t.id,
    target: t.members[1],
    targetName: ctx.stateName(t.members[1]),
    since: t.started.year,
    ports: (t.unequal?.ports ?? []).map((p) => ctx.provinceName(p)),
    extraterritoriality: !!t.unequal?.extraterritoriality,
    tariffCap: !!t.unequal?.tariffCap,
    indemnity: t.unequal?.indemnity ? { perMonth: t.unequal.indemnity.perMonth, months: Math.max(0, t.unequal.indemnity.until - ctx.turn) } : undefined,
    revision: revisionYear(ctx, t),
  }));
  const suffered = unequalAgainst(ctx, id).map((t) => ({
    id: t.id,
    by: t.members[0],
    byName: ctx.stateName(t.members[0]),
    since: t.started.year,
    ports: (t.unequal?.ports ?? []).map((p) => ctx.provinceName(p)),
    extraterritoriality: !!t.unequal?.extraterritoriality,
    tariffCap: !!t.unequal?.tariffCap,
    indemnity: t.unequal?.indemnity ? { perMonth: t.unequal.indemnity.perMonth, months: Math.max(0, t.unequal.indemnity.until - ctx.turn) } : undefined,
    revision: revisionYear(ctx, t),
    canRevise: revisionDue(ctx, t),
  }));
  if (!holdings.length && !ports.length && !suffered.length) return undefined;
  return { holdings, ports, suffered, rule: { indirectIncome: Math.round((1 - C.indirectIncome) * 100), revoltAbove: C.revoltAbove, revoltMonths: C.revoltMonths, changeMonths: C.changeMonths } };
}
