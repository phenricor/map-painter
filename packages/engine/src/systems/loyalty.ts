// A vassal's foreign policy belongs to its overlord (spec 0.5.0 vas-1, vas-2): no treaties with third parties, no
// wars of its own (a company inside its overlord's interests excepted, docs/11 § 7.7). Acting alone is possible, at a
// very high price: relations, a step down in autonomy, prestige, and a casus belli of rebellion for the overlord.
import type { AutonomyLevel, DiploActionKind, StateId, TreatyType } from '@mp/shared';
import type { Ctx } from '../ctx';
import { AUTONOMY_PT, autonomyOf } from './spheres';
import { hasInterestIn } from './regions';
import { pushSystemEvent } from './events';
import { TREATY_PT } from '../rules/describe';
import { breakTreaty, grantCb } from './diplomacy';
import { concludePeace, declareWar } from './war';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** treaties a vassal does not sign with third parties */
export const BOUND_TREATIES: TreatyType[] = ['alliance', 'defensive_pact', 'guarantee', 'non_aggression'];
const BOUND_ACTIONS: DiploActionKind[] = ['alliance', 'defensive_pact', 'guarantee', 'non_aggression', 'request_guarantee'];

function liveOverlord(ctx: Ctx, id: StateId): StateId | undefined {
  const o = ctx.s.states[id]?.overlord;
  return o && ctx.exists(o) ? o : undefined;
}

/** Why `a` and `b` cannot sign this treaty because one of them is a vassal of someone else, or null. */
export function treatyBond(ctx: Ctx, a: StateId, b: StateId, action: DiploActionKind): string | null {
  if (!BOUND_ACTIONS.includes(action)) return null;
  const oa = liveOverlord(ctx, a);
  const ob = liveOverlord(ctx, b);
  if (oa && oa !== b) return `Como vassalo de ${ctx.stateName(oa)}, ${ctx.stateName(a)} não assina tratados com terceiros: a política externa é de ${ctx.stateName(oa)}.`;
  if (ob && ob !== a) return `${ctx.stateName(b)} é vassalo de ${ctx.stateName(ob)}: a política externa de lá é decidida por ${ctx.stateName(ob)}.`;
  return null;
}

/** Why `a` cannot go to war (or demand) against `target` on its own, or null (spec 0.5.0 vas-2, docs/11 § 7.7). */
export function warBond(ctx: Ctx, a: StateId, target: StateId): string | null {
  const o = liveOverlord(ctx, a);
  if (!o) return null;
  if (target !== o && autonomyOf(ctx, a) === 'company' && hasInterestIn(ctx, o, target)) return null;
  return `Como vassalo de ${ctx.stateName(o)}, ${ctx.stateName(a)} só vai à guerra pelo suserano.`;
}

const ORDER: AutonomyLevel[] = ['vassal', 'protectorate', 'protected', 'company', 'dominion'];
function stepDown(level: AutonomyLevel): AutonomyLevel {
  if (level === 'company') return 'protectorate';
  return ORDER[Math.max(0, ORDER.indexOf(level) - 1)];
}

/** What acting alone costs a vassal, for the preview before the click. */
export function disloyaltyCost(ctx: Ctx, v: StateId): { overlord: StateId; overlordName: string; relations: number; prestige: number; autonomyFrom: string; autonomyTo: string; cbMonths: number; lines: string[] } | null {
  const o = liveOverlord(ctx, v);
  if (!o) return null;
  const b = ctx.bal.bonds;
  const cur = autonomyOf(ctx, v);
  const to = stepDown(cur);
  const lines = [`relações com ${ctx.stateName(o)} −${b.disloyalRelations}`, cur === to ? `segue ${AUTONOMY_PT[cur]}` : `autonomia cai para ${AUTONOMY_PT[to]}`, `prestígio −${b.disloyalPrestige}`, `${ctx.stateName(o)} ganha casus belli de rebeldia por ${Math.round(b.rebellionCbMonths / 12)} anos`];
  return { overlord: o, overlordName: ctx.stateName(o), relations: b.disloyalRelations, prestige: b.disloyalPrestige, autonomyFrom: AUTONOMY_PT[cur], autonomyTo: AUTONOMY_PT[to], cbMonths: b.rebellionCbMonths, lines };
}

export type DisloyalAct = { kind: 'war'; other: StateId; warId?: string } | { kind: 'demand'; other: StateId } | { kind: 'treaty'; other: StateId; type: TreatyType };

/** Has `v` already paid for acting alone against `other` this year (a demand that turns into war pays once)? */
export function paidRecently(ctx: Ctx, v: StateId, other: StateId): boolean {
  const t = ctx.s.states[v]?.flags[`disloyal:${other}`];
  return typeof t === 'number' && ctx.turn - t < 12;
}

/** A vassal acted alone: the price, the overlord's casus belli, and the overlord's decision when it is the player. */
export function actAlone(ctx: Ctx, v: StateId, act: DisloyalAct): void {
  const o = liveOverlord(ctx, v);
  const V = ctx.s.states[v];
  if (!o || !V || paidRecently(ctx, v, act.other)) return;
  const b = ctx.bal.bonds;
  ctx.addRelation(v, o, -b.disloyalRelations);
  const from = autonomyOf(ctx, v);
  const to = stepDown(from);
  V.autonomy = to;
  V.prestige = Math.max(0, V.prestige - b.disloyalPrestige);
  grantCb(ctx, o, v, 'rebellion', b.rebellionCbMonths);
  V.flags[`disloyal:${act.other}`] = ctx.turn;
  const what =
    act.kind === 'treaty'
      ? `${V.name} assina ${TREATY_PT[act.type] ?? act.type} com ${ctx.stateName(act.other)}`
      : act.kind === 'demand'
        ? `${V.name} faz exigências a ${ctx.stateName(act.other)}`
        : `${V.name} declara guerra a ${ctx.stateName(act.other)}`;
  ctx.chronicle('treaty', [v, o, act.other], `${what} sem ${ctx.stateName(o)}, passando por cima da vassalagem: cai para ${AUTONOMY_PT[to]} e ${ctx.stateName(o)} ganha casus belli de rebeldia.`, { disloyal: act.kind }, 2);
  if (ctx.isPlayer(o) && !ctx.s.meta.observer) {
    const third = ctx.stateName(act.other);
    const demand =
      act.kind === 'treaty'
        ? { label: `Exigir que rompa ${TREATY_PT[act.type] ?? 'o tratado'}`, fx: [['state.relations', v, -b.demandRelations], ['state.relations', act.other, -b.demandThirdRelations]] }
        : { label: 'Exigir que faça a paz', fx: [['state.relations', v, -b.demandRelations], ['state.relations', act.other, -b.demandThirdRelations]] };
    pushSystemEvent(ctx, o, {
      id: 'system.vassal_disloyal',
      kind: 'crisis',
      title: `${V.name} age sem ${ctx.stateName(o)}`,
      text: `${what}, passando por cima da vassalagem. Já perdeu ${b.disloyalPrestige} de prestígio e caiu para ${AUTONOMY_PT[to]}; ${ctx.stateName(o)} ganhou casus belli de rebeldia por ${Math.round(b.rebellionCbMonths / 12)} anos. Se o prazo vencer, exigimos que desfaça o que fez.`,
      image: 'palace',
      anchors: [v, act.other, act.kind === 'treaty' ? `treaty:${act.type}` : act.kind === 'war' ? `war:${act.warId ?? ''}` : 'demand'],
      choices: [
        { id: 'demand', label: demand.label, effects: demand.fx, default: true },
        { id: 'annex', label: 'Anexar por rebeldia', effects: [['state.infamy', b.annexInfamy]] },
        { id: 'tolerate', label: `Tolerar (${third} fica sabendo que pode)`, effects: [['state.prestige', -b.tolerancePrestige]] },
      ],
      expiresInTurns: 2,
    });
  }
  if (ctx.isPlayer(v)) ctx.ticker(`Agimos sem ${ctx.stateName(o)}: relações −${b.disloyalRelations}, prestígio −${b.disloyalPrestige}, autonomia ${AUTONOMY_PT[to]}.`, { kind: 'state', id: o }, 2, false);
}

/** Hook for the player overlord's answer (system.vassal_disloyal). */
export function resolveDisloyal(ctx: Ctx, overlord: StateId, anchors: string[], choice: string): void {
  const [v, other, what] = anchors;
  const V = ctx.s.states[v];
  if (!V || V.overlord !== overlord) return;
  if (choice === 'demand') {
    if (what?.startsWith('treaty:')) breakTreaty(ctx, v, other, what.slice(7) as TreatyType);
    else {
      // a war of its own: the vassal makes peace where it leads its side; elsewhere it simply leaves
      for (const w of ctx.warsOf(v)) {
        if (!(w.attackers.includes(other) || w.defenders.includes(other))) continue;
        if (w.leaders.includes(v)) concludePeace(ctx, w, [{ kind: 'white_peace' }], 'none');
        else {
          w.attackers = w.attackers.filter((x) => x !== v);
          w.defenders = w.defenders.filter((x) => x !== v);
          ctx.warsChanged();
        }
      }
    }
    ctx.chronicle('treaty', [overlord, v], `${ctx.stateName(overlord)} obriga ${V.name} a desfazer o que fez sozinho.`, {}, 1);
  } else if (choice === 'annex') {
    declareWar(ctx, overlord, v, { kind: 'conquer', by: overlord, target: v });
  } else if (choice === 'tolerate') {
    for (const x of ctx.s.states[overlord].vassals) {
      if (x === v) continue;
      const X = ctx.s.states[x];
      if (X) X.satisfaction = clamp((X.satisfaction ?? 60) - ctx.bal.bonds.toleranceSatisfaction, 0, 100);
    }
  }
}

/** Vassals keep no treaties of their own with third parties (vas-1): on vassalage, and in the monthly pass for
 * older saves. */
export function dropThirdPartyTreaties(ctx: Ctx, only?: StateId): void {
  const before = ctx.s.diplomacy.treaties.length;
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((t) => {
    if (!BOUND_TREATIES.includes(t.type) || t.members.length !== 2) return true;
    for (const m of t.members) {
      if (only && m !== only) continue;
      const o = ctx.s.states[m]?.overlord;
      if (o && !t.members.includes(o)) return false;
    }
    return true;
  });
  if (ctx.s.diplomacy.treaties.length !== before) ctx.treatiesChanged();
}
