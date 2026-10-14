// Views for the war and peace flows of spec 0.5.0 § 1 (kept apart from views.ts): the war card's fronts with the share
// each really gets, exhaustion by name, the mobilization lever, the rebels' table, interventions, ultimatums, the
// loser's offer and the white-peace verdict before the click; the demand box's thresholds and the target's way out.
import { STEP_PT, crisesOn, ministerAdvice, oddsOf, retreatCost } from './systems/crises';
import type { CrisisChoice } from '@mp/shared';
import type { DiploPlay, PeaceTerm, StateId, War } from '@mp/shared';
import type { Ctx } from './ctx';
import { civilTalksView, debtTransferAmount, describeTerms, evaluatePeaceProposal, interveneCheck, isRebel, joinWarCheck, leaderConsent, offerOptions, sideLeader, sideOf } from './systems/war';
import { compromiseOffer, concedeLosses, sidePower } from './systems/plays';
import { callRows } from './systems/allies';
import { warBlocked } from './systems/factions';
import { evaluateEnemyPeace } from './systems/peace';
import { deadlineLabel, quarterLabel } from './systems/warplan';

const n0 = (x: number) => String(Math.round(x));
const dec1 = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',');

/** What each posture does (war.ts sideForce/resolveFront), shown beside the choice (spec 0.5.0 war-12). */
export const POSTURE_FX: Record<string, string> = {
  attack: 'força ×1,0; toma províncias se vencer o mês',
  hold: 'defende ×1,15, ataca ×0,8',
  support: 'força ×0,9, baixas próprias −40%; não avança',
};

export function warFlowView(ctx: Ctx, w: War, player: StateId) {
  const s = ctx.s;
  const side = sideOf(w, player);
  const st = s.states[player];
  const months = s.meta.turn - w.startTurn;
  const army = st?.army.size ?? 0;
  // war-10: exhaustion by name, with the line where a side gives way, and the exhaustion peace countdown
  const leaders = new Set(w.leaders);
  const exhaustionList = [...w.attackers, ...w.defenders]
    .filter((x) => s.states[x])
    .map((x) => ({ id: x, name: s.states[x].name, value: Math.round(w.exhaustion[x] ?? 0), leader: leaders.has(x), mine: x === player }))
    .sort((a, b) => Number(b.leader) - Number(a.leader) || Number(b.mine) - Number(a.mine) || b.value - a.value);
  const exhaustionPeaceIn = w.exhaustionPeaceOffered ? null : Math.max(0, ctx.bal.war.maxMonths - months);
  // war-11: the mobilization lever inside the war card
  let mobilize: { mobilized: boolean; enemyMobilized: string[]; gains: string[]; losses: string[] } | undefined;
  if (side && st) {
    const bonus = ctx.bal.war.mobilizeBonus;
    const upkeep = st.expenseBreakdown?.exercito ?? 0;
    const factor = (1 + bonus) * 1.6;
    const enemies = side === 'att' ? w.defenders : w.attackers;
    mobilize = {
      mobilized: st.army.mobilized,
      enemyMobilized: enemies.filter((e) => s.states[e]?.army.mobilized && !isRebel(ctx, e)).map((e) => s.states[e].name),
      gains: st.army.mobilized ? [] : [`+${Math.round(bonus * 100)}% de tropas: ${n0(army)} → ${n0(army * (1 + bonus))} mil`],
      losses: st.army.mobilized ? [] : [`soldo +${dec1(upkeep * (factor - 1))}/mês`, 'exaustão +0,3/mês enquanto mobilizado', 'desmobiliza sozinho na paz'],
    };
  }
  // war-6: someone else's war — intervene where the player has an interest (or back a rising)
  let intervene: { side: 'att' | 'def'; leaderName: string; blocked: string | null; gains: string[]; losses: string[] }[] | undefined;
  if (!side) {
    const sides: ('att' | 'def')[] = w.civil ? ['att'] : ['def', 'att'];
    const veto = warBlocked(ctx, player);
    intervene = sides
      .filter((sd) => w.civil || joinWarCheck(ctx, player, w, sd).blocked)
      .map((sd) => {
        const c = interveneCheck(ctx, player, w, sd);
        const f = ctx.bal.warFlow;
        return {
          side: sd,
          leaderName: w.civil ? 'a revolta' : s.states[c.leader]?.name ?? c.leader,
          blocked: c.blocked ?? veto,
          gains: ['entra na guerra e cobra na mesa de paz'],
          losses: [`infâmia +${f.interveneInfamy} (intervenção sem obrigação)`, `relações −${f.interveneRelations} com ${c.others.map((x) => s.states[x]?.name ?? x).join(', ')}`],
        };
      });
  }
  const ultimatums = (w.ultimatums ?? []).map((u) => ({ by: u.by, byName: s.states[u.by]?.name ?? u.by, monthsLeft: Math.max(0, u.deadline - s.meta.turn), total: Math.max(1, u.deadline - u.issued), against: !!side && side !== u.side }));
  const civilTalks = civilTalksView(ctx, w, player);
  const offer = side && !w.civil ? offerOptions(ctx, w, player) : undefined;
  // war-10: the white peace verdict before the click (the same function the action uses)
  const whitePeace =
    side && !w.civil
      ? (() => {
          // spec 0.18.0: the white peace with the enemy leader (a member's is a separate peace)
          const r = evaluateEnemyPeace(ctx, w, player, sideLeader(w, side === 'att' ? 'def' : 'att'), []);
          return { enemy: { accept: r.accept, reason: r.reason, cost: r.price, budget: r.budget }, leader: null };
        })()
      : undefined;
  // spec 0.15.0 ali-2: the treaty partners the player can call, with their will; and the calls made in this war
  const calls = side ? callRows(ctx, w, player).map((r) => ({ id: r.id, name: ctx.stateName(r.id), why: r.why, state: r.state, retry: r.retry, will: r.will })) : [];
  const called = (w.calls ?? []).map((c) => ({ by: c.by, byName: ctx.stateName(c.by), ally: c.ally, allyName: ctx.stateName(c.ally), result: c.result, mine: c.by === player }));
  return { flow: { exhaustionList, exhaustionLimit: ctx.bal.war.aiPeaceExhaustion, exhaustionPeaceIn, maxMonths: ctx.bal.war.maxMonths, mobilize, intervene, ultimatums, civilTalks, offer, whitePeace, calls, called, defensive: side === 'def' } };
}

/** The demand box (spec 0.5.0 war-3, war-4): the thresholds against the odds, and the target's ways out. */
export function playFlowView(ctx: Ctx, p: DiploPlay, player: StateId) {
  const b = ctx.bal.plays;
  const open = p.status === 'open' && ctx.exists(p.by) && ctx.exists(p.target);
  const target = open && p.target === player;
  const offer = target ? compromiseOffer(ctx, p) : undefined;
  return {
    thresholds: { yieldRatio: b.yieldRatio, backDownRatio: b.backDownRatio, compromiseRatio: ctx.bal.warFlow.compromiseRatio },
    awaiting: !!p.awaiting,
    iAmTarget: target,
    resisted: target && !ctx.s.pendingEvents.some((pe) => pe.event.id === 'system.play_demand' && pe.event.anchors[0] === p.id),
    concede: target ? { gains: ['sem guerra', 'trégua de 5 anos'], losses: concedeLosses(ctx, p) } : undefined,
    compromise: offer ? { amount: offer.amount, ok: offer.ok, reason: offer.reason, ratio: offer.ratio, threshold: offer.threshold, income: Math.round(Math.max(1, ctx.s.states[player].income)), losses: [`${offer.amount} do tesouro`, `prestígio −${b.yieldPrestige}`] } : undefined,
    ratioExact: open ? Math.round(sidePower(ctx, p).ratio * 100) / 100 : undefined,
    crisis: open && crisesOn(ctx) && (p.by === player || p.target === player) ? crisisView(ctx, p, player) : undefined,
  };
}

/** spec 0.10.0 cri-8: the crisis page — the ladder, the balance, the supporters, the price of backing down now, the
 * minister's advice and the moves open to the player */
export function crisisView(ctx: Ctx, p: DiploPlay, player: StateId) {
  const challenger = p.by === player;
  const step = p.step ?? 1;
  const odds = oddsOf(ctx, p);
  const mine = Math.round((challenger ? odds : 1 - odds) * 100);
  const cost = retreatCost(ctx, p, player);
  const adv = ministerAdvice(ctx, p);
  const moves: { id: CrisisChoice; label: string; fx: string }[] = challenger
    ? [
        { id: 'raise', label: step === 3 ? 'Ir à guerra' : `Subir: ${STEP_PT[step + 1]}`, fx: step === 1 ? 'prazo de 3 meses; vizinhos dele −5' : step === 2 ? 'o exército custa o dobro' : 'guerra com os lados formados' },
        { id: 'hold', label: 'Manter', fx: 'a tensão sobe com o degrau' },
        { id: 'compromise', label: 'Propor compromisso', fx: 'metade da exigência, sem custo de recuo' },
        { id: 'back', label: 'Recuar', fx: `prestígio −${cost.prestige}${cost.legitimacy ? ` · legitimidade −${cost.legitimacy}` : ''}` },
      ]
    : [
        { id: 'concede', label: 'Ceder', fx: concedeLosses(ctx, p).join(' · ') },
        { id: 'hold', label: 'Resistir', fx: 'a tensão sobe com o degrau' },
        { id: 'compromise', label: 'Propor compromisso', fx: 'metade da exigência' },
        { id: 'raise', label: 'Mobilizar em resposta', fx: 'o exército custa o dobro; tensão +10' },
      ];
  return {
    playId: p.id,
    challenger,
    other: ctx.stateName(challenger ? p.target : p.by),
    step,
    steps: [1, 2, 3, 4].map((i) => ({ n: i, name: STEP_PT[i], on: i === step, done: i < step })),
    tension: Math.round(p.tension ?? 0),
    weight: Math.round((p.weight ?? 0) * 100),
    monthsLeft: Math.max(0, (p.expiresTurn ?? p.deadlineTurn) - ctx.turn),
    stepMonths: ctx.turn - (p.stepTurn ?? p.startTurn),
    mine,
    att: p.att.filter((x) => ctx.exists(x)),
    def: p.def.filter((x) => ctx.exists(x)),
    retreat: cost,
    advice: adv.text,
    adviceChoice: adv.choice,
    moves,
  };
}

/** Alerts from the war flows (they join the attention list): fronts where nobody moves, ultimatums running. */
export function warAttention(ctx: Ctx, id: StateId) {
  const out: { key: string; tone: 'bad' | 'warn' | 'gilt'; icon: string; title: string; value?: string; text: string; tab: 'military' }[] = [];
  for (const wid of Object.keys(ctx.s.wars).sort()) {
    const w = ctx.s.wars[wid];
    const side = sideOf(w, id);
    if (!side) continue;
    // spec 0.18.0 pla-2: the quarterly plan waiting for an answer
    const plan = ctx.s.states[id]?.warPlan;
    if (plan?.status === 'proposed' && ctx.isPlayer(id) && !ctx.s.settings.autoWar) out.push({ key: `plan:${plan.from}`, tone: 'gilt', icon: 'war', title: `Plano de guerra para ${quarterLabel(ctx.date.month - ((ctx.turn - plan.from) % 12))}`, value: deadlineLabel(ctx, plan.deadline - 1), text: `Decida até ${deadlineLabel(ctx, plan.deadline - 1)}. Sem resposta, vale a proposta dos ministros.`, tab: 'military' });
    // tea-7: a theater opened or closed this month
    for (const x of (w.theaterLog ?? []).filter((x) => x.turn === ctx.turn)) out.push({ key: `theater:${wid}:${x.id}:${x.kind}`, tone: x.kind === 'open' ? 'warn' : 'gilt', icon: 'war', title: x.kind === 'open' ? `Abriu um teatro: ${x.name}` : `Fechou um teatro: ${x.name}`, text: x.kind === 'open' ? 'O ministro da Guerra pôs tropas da reserva; você pode mudar.' : `${x.troops ? `Os ${x.troops} mil que estavam lá voltaram à reserva.` : 'Nenhuma tropa sua estava lá.'}`, tab: 'military' });
    const stalled = w.theaters.filter((t) => t.last && [...t.last.att, ...t.last.def].some((c) => c.id === id) && t.posture.att !== 'attack' && t.posture.def !== 'attack');
    if (stalled.length) out.push({ key: `stalled:${wid}`, tone: 'warn', icon: 'war', title: stalled.length > 1 ? `${stalled.length} teatros parados` : `Teatro parado: ${stalled[0].name}`, text: 'Os dois lados estão em Segurar, e ninguém avança.', tab: 'military' });
    for (const u of w.ultimatums ?? [])
      if (u.side !== side) {
        const m = Math.max(0, u.deadline - ctx.turn);
        out.push({ key: `ultimatum:${wid}:${u.by}`, tone: 'bad', icon: 'war', title: `Ultimato de ${ctx.stateName(u.by)}`, value: `${m} m`, text: `Paz na ${w.name.toLowerCase()} em ${m} ${m === 1 ? 'mês' : 'meses'}, ou ${ctx.stateName(u.by)} entra contra você.`, tab: 'military' });
      }
  }
  return out;
}

/** A peace letter to the player (spec 0.5.0 war-7, usr-2): what accepting brings and loses, what refusing costs. */
export function peaceLetterView(ctx: Ctx, m: { from: StateId; params?: Record<string, unknown> }, player: StateId) {
  const w = ctx.s.wars[String(m.params?.war ?? '')];
  if (!w) return undefined;
  const side = sideOf(w, player);
  if (!side) return undefined;
  const terms = (m.params?.terms ?? []) as PeaceTerm[];
  const winner = (m.params?.winner as 'att' | 'def' | undefined) ?? sideOf(w, m.from) ?? side;
  const iWin = winner === side;
  const myScore = side === 'att' ? w.warScore : -w.warScore;
  const me = ctx.s.states[player];
  const W = ctx.s.states[winner === 'att' ? w.leaders[0] : w.leaders[1]];
  const loser = ctx.s.states[winner === 'att' ? w.leaders[1] : w.leaders[0]];
  const parts: string[] = [];
  const provs = terms.filter((t): t is Extract<PeaceTerm, { kind: 'province' }> => t.kind === 'province').map((t) => ctx.provinceName(t.province));
  if (provs.length) parts.push(provs.join(', '));
  for (const t of terms) {
    if (t.kind === 'indemnity' && loser) parts.push(`${Math.round(Math.max(5, loser.income * 12))} de indenização`);
    else if (t.kind === 'humiliate' && loser) parts.push(`prestígio ${iWin ? '+' : '−'}${Math.round(Math.min(20, loser.prestige * 0.2))} (humilhação)`);
    else if (t.kind === 'debt_transfer' && W) parts.push(`≈ ${Math.round(debtTransferAmount(ctx, W.id, loser?.id))} de dívida`);
    else if (t.kind !== 'province' && t.kind !== 'indemnity' && t.kind !== 'humiliate' && t.kind !== 'debt_transfer') parts.push(describeTerms(ctx, [t]));
  }
  const truce = `trégua de ${Math.round(ctx.bal.diplomacy.truceMonths / 12)} anos`;
  const f = ctx.bal.warFlow;
  void me;
  return {
    warId: w.id,
    warName: w.name,
    fromName: ctx.stateName(m.from),
    iWin,
    myScore,
    terms,
    accept: iWin ? { gains: [...parts, 'prestígio +6', 'a guerra acaba'], losses: [] as string[] } : { gains: ['a guerra acaba', truce], losses: [...parts, 'prestígio −5'] },
    refuse: myScore <= -f.refuseScore ? `estabilidade −${f.refuseStability} · exaustão +${f.refuseExhaustion} (ele vence por ${-myScore}; a próxima carta vem em 4 meses)` : null,
  };
}
