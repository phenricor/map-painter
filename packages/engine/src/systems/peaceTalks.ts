// Spec 0.10.0 gue-7: the peace audience. The draft (minuta) is a list of terms the player and the envoy work on; the
// LLM conducts the talk through control tools that list the possible terms, put one on the draft, take one off and
// weigh the draft. It never decides: the engine prices every term, refuses the invalid ones with the reason, and
// accepts the draft only when it fits the war score, moved at most ±5 by the talk. Without the LLM the same draft
// works, and the envoy answers with the engine's own lines.
import type { PeaceTerm, StateId, War } from '@mp/shared';
import type { Ctx } from '../ctx';
import { clampTalksShift, evaluatePeaceProposal, leaderConsent, peaceOptions, proposalTermCost, sideOf, termInvalid } from './war';
import { peaceRevanchism } from './punitive';

export interface PossibleTerm {
  term: PeaceTerm;
  label: string;
  cost: number;
  note?: string;
}

/** the terms valid now, with their cost; the provinces the player marked come first, then the occupied and claimed */
export function possibleTerms(ctx: Ctx, w: War, proposer: StateId, marked: string[] = []): PossibleTerm[] {
  const o = peaceOptions(ctx, w, proposer);
  if (!o) return [];
  const out: PossibleTerm[] = [];
  const mark = new Set(marked);
  const provs = [...o.provinces.filter((p) => mark.has(p.id)), ...o.provinces.filter((p) => !mark.has(p.id) && (p.occupied || p.claim || p.goal)).slice(0, 20)];
  for (const p of provs) out.push({ term: { kind: 'province', province: p.id, to: proposer }, label: `província ${p.name}`, cost: p.cost, note: [mark.has(p.id) ? 'marcada pelo jogador' : '', p.occupied ? 'ocupada' : 'não ocupada', p.capital ? 'capital' : ''].filter(Boolean).join(', ') });
  if (o.indemnity) out.push({ term: { kind: 'indemnity' }, label: 'indenização', cost: o.indemnity.cost, note: `cerca de ${o.indemnity.amount}` });
  if (o.debtTransfer) out.push({ term: { kind: 'debt_transfer' }, label: 'assumir dívida', cost: o.debtTransfer.cost });
  if (o.humiliate) out.push({ term: { kind: 'humiliate' }, label: 'humilhação', cost: o.humiliate.cost, note: `+${o.humiliate.prestige} de prestígio` });
  if (o.vassalize) out.push({ term: { kind: 'vassalize' }, label: 'vassalagem', cost: o.vassalize.cost });
  for (const r of o.restore ?? []) out.push({ term: { kind: 'restore', state: r.state }, label: `restaurar o governo de ${r.name}`, cost: r.cost });
  for (const l of o.liberate) out.push({ term: { kind: 'liberate', nation: l.nation }, label: `libertar ${l.name}`, cost: l.cost });
  for (const r of o.reforms) out.push({ term: { kind: 'reform', reform: r.reform }, label: `impor: ${r.name}`, cost: r.cost });
  for (const l of o.limits) {
    const base = l.costs[0];
    const t: PeaceTerm = l.kind === 'limit_army' ? { kind: 'limit_army', share: 0.5, years: 10 } : l.kind === 'reparations' ? { kind: 'reparations', pct: 2, years: 10 } : { kind: l.kind, years: 10 };
    out.push({ term: t, label: l.label.toLowerCase(), cost: base.cost, note: `${l.note}; 15 ou 20 anos custam ${l.costs[1]?.cost} e ${l.costs[2]?.cost}` });
  }
  if (o.unequal) out.push({ term: { kind: 'unequal', ports: o.unequal.ports, tariffCap: true }, label: 'tratado desigual', cost: o.unequal.cost, note: `portos em ${o.unequal.candidates.join(' e ')}; completo custa ${o.unequal.full}` });
  return out;
}

/** why a term cannot go on the draft, or null (the same checks the signature makes) */
export function checkTerm(ctx: Ctx, w: War, proposer: StateId, draft: PeaceTerm[], t: PeaceTerm): string | null {
  const side = sideOf(w, proposer);
  if (!side) return 'não participa da guerra';
  if (t.kind === 'white_peace') return 'a paz branca não entra numa minuta com termos';
  if (draft.some((x) => JSON.stringify(x) === JSON.stringify(t))) return 'o termo já está na minuta';
  const bad = termInvalid(ctx, w, side, proposer, t);
  if (bad) return bad;
  if (t.kind === 'province' && !ctx.s.provinces[t.province]) return 'província inexistente';
  const r = evaluatePeaceProposal(ctx, w, proposer, [...draft, t], clampTalksShift(ctx, ctx.bal.warFlow.talksShift));
  // a term that only breaks the budget may stay on the draft (the envoy refuses at signing); any other refusal is final
  if (!r.accept && !/placar sustenta/.test(r.reason)) return r.reason;
  return null;
}

export interface DraftVerdict {
  cost: number;
  budget: number;
  margin: number;
  accept: boolean;
  reason: string;
  leader?: { ok: boolean; reason: string };
  revanchism?: { name: string; value: number };
  items: { term: PeaceTerm; cost: number }[];
}

/** the draft weighed: its cost, the war score it can use (moved by the talk), the engine's answer and the margin */
export function evaluateDraft(ctx: Ctx, w: War, proposer: StateId, draft: PeaceTerm[], shift = 0): DraftVerdict {
  const side = sideOf(w, proposer);
  const sh = clampTalksShift(ctx, shift);
  const r = evaluatePeaceProposal(ctx, w, proposer, draft, sh);
  const items = side ? draft.map((t) => ({ term: t, cost: proposalTermCost(ctx, w, side, t) })) : [];
  const cost = items.reduce((a, x) => a + x.cost, 0);
  const myScore = side === 'att' ? w.warScore : -w.warScore;
  const budget = r.budget ?? Math.max(0, myScore + sh);
  const leaderV = side && (side === 'att' ? w.leaders[0] : w.leaders[1]) !== proposer ? leaderConsent(ctx, w, proposer, draft) : undefined;
  const loser = side === 'att' ? w.leaders[1] : w.leaders[0];
  const rv = ctx.bal.features.punitive && draft.length ? peaceRevanchism(ctx, draft, loser, cost) : 0;
  return { cost, budget, margin: budget - cost, accept: r.accept && (!leaderV || leaderV.ok), reason: r.reason, leader: leaderV, revanchism: rv ? { name: ctx.stateName(loser), value: rv } : undefined, items };
}

/** the envoy's own line, without the LLM: the engine's answer in the voice of the court */
export function envoyLine(ctx: Ctx, w: War, proposer: StateId, v: DraftVerdict): string {
  const side = sideOf(w, proposer);
  const enemy = ctx.stateName(side === 'att' ? w.leaders[1] : w.leaders[0]);
  if (!v.items.length) return `O enviado de ${enemy} aguarda os seus termos.`;
  if (v.leader && !v.leader.ok) return `${v.leader.reason}. O enviado de ${enemy} não assina sem o seu aliado.`;
  if (v.accept) return v.margin > 10 ? `O enviado de ${enemy} aceita, e não esconde o alívio.` : `O enviado de ${enemy} aceita, a contragosto.`;
  if (v.cost > v.budget) return `"Isso o meu soberano não assina." Os termos custam ${v.cost}; ${enemy} cede até ${v.budget}. Retire ${v.cost - v.budget} pontos de exigências.`;
  return `O enviado de ${enemy} recusa: ${v.reason}.`;
}
