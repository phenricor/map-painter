// Moving the capital by decision: expensive, slow and contested (Rio→Petrópolis was a summer; St Petersburg, Bern,
// Rome 1871, Tokyo 1868 were years of works and politics). The court, the old capital and the conservatives resist;
// halfway through, the government must choose to persist, buy consent or give up.
import type { StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { pushSystemEvent } from './events';
import { ensureCapital } from './territory';

const MOVE_MONTHS = 24;
const COOLDOWN_MONTHS = 240;

export function capitalMoveCost(ctx: Ctx, id: StateId): number {
  return Math.round(Math.max(50, (ctx.s.states[id]?.income ?? 0) * 18));
}

/** why the capital cannot be moved to `pid` now, or null */
export function capitalMoveBlocked(ctx: Ctx, id: StateId, pid: string): string | null {
  const st = ctx.s.states[id];
  const p = ctx.s.provinces[pid];
  if (!st || !p) return 'Província inválida.';
  if (p.owner !== id) return 'A nova capital precisa ser uma província sua.';
  if (st.capital === pid) return 'Já é a capital.';
  if (p.controller !== id) return 'Província ocupada pelo inimigo.';
  if (st.flags.capital_move_to) return `A mudança para ${ctx.provinceName(String(st.flags.capital_move_to))} já está em curso.`;
  const last = st.flags.capital_moved as number | undefined;
  if (last !== undefined && ctx.turn - last < COOLDOWN_MONTHS) return `A capital mudou há pouco; de novo só em ${Math.ceil((COOLDOWN_MONTHS - (ctx.turn - last)) / 12)} anos.`;
  if (!p.cores.includes(id) && p.culture !== st.primaryCulture) return 'A corte não aceitaria uma capital em terra recém-conquistada e estrangeira.';
  const cost = capitalMoveCost(ctx, id);
  if (st.treasury < cost) return `Exige ${cost} no tesouro (obras, palácios, ministérios).`;
  return null;
}

/** starts the move; returns an error text or null */
export function startCapitalMove(ctx: Ctx, id: StateId, pid: string): string | null {
  const why = capitalMoveBlocked(ctx, id, pid);
  if (why) return why;
  const st = ctx.s.states[id];
  const old = ctx.s.provinces[st.capital];
  st.treasury -= capitalMoveCost(ctx, id);
  st.flags.capital_move_to = pid;
  st.flags.capital_move_done = ctx.turn + MOVE_MONTHS;
  // the price in politics: the court and the old capital lose
  st.legitimacy = Math.max(0, st.legitimacy - 8);
  st.stability = Math.max(-100, st.stability - 8);
  if (old) old.unrest = Math.min(100, old.unrest + 15);
  for (const m of st.movements) {
    const mv = ctx.s.movements[m];
    if (mv && !mv.dead && (mv.kind === 'clerical' || mv.goal === 'restoration')) mv.strength = Math.min(100, mv.strength + 6);
  }
  ctx.chronicle('news', [id], `${st.name} decide transferir a capital de ${old?.name ?? '?'} para ${ctx.provinceName(pid)}.`, { capital: pid }, 2);
  return null;
}

function finish(ctx: Ctx, id: StateId, pid: string): void {
  const st = ctx.s.states[id];
  const old = ctx.s.provinces[st.capital];
  if (old?.capitalOf === id) old.capitalOf = undefined;
  st.capital = pid;
  const p = ctx.s.provinces[pid];
  p.capitalOf = id;
  p.infrastructure = Math.min(5, p.infrastructure + 1);
  p.development = Math.min(20, p.development + 1);
  st.prestige += 5;
  st.flags.capital_moved = ctx.turn;
  delete st.flags.capital_move_to;
  delete st.flags.capital_move_done;
  ctx.railChanged(id);
  ctx.chronicle('milestone', [id], `A corte de ${st.name} se instala em ${p.name}, a nova capital.`, { capital: pid }, 2);
}

function cancel(ctx: Ctx, id: StateId, why: string): void {
  const st = ctx.s.states[id];
  delete st.flags.capital_move_to;
  delete st.flags.capital_move_done;
  ctx.chronicle('news', [id], `${st.name} abandona a mudança da capital: ${why}.`, {}, 2);
}

/** monthly: every live state has a capital it owns; moves in progress advance, meet resistance, finish */
export function capitalsMonthly(ctx: Ctx): void {
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (ctx.s.provinces[st.capital]?.owner !== id) ensureCapital(ctx, id);
    const to = st.flags.capital_move_to as string | undefined;
    if (!to) continue;
    const p = ctx.s.provinces[to];
    if (!p || p.owner !== id) {
      cancel(ctx, id, 'a nova capital foi perdida');
      continue;
    }
    if (p.controller !== id) continue; // works stop while the enemy holds it
    const done = Number(st.flags.capital_move_done ?? ctx.turn);
    // halfway: the old elites push back
    if (done - ctx.turn === MOVE_MONTHS / 2) {
      if (ctx.isPlayer(id) && !ctx.s.meta.observer) {
        const extra = Math.round(Math.max(20, st.income * 6));
        pushSystemEvent(ctx, id, {
          id: 'system.capital_move',
          kind: 'crisis',
          title: 'A corte resiste à mudança',
          text: `Ministros, nobres e comerciantes de ${ctx.provinceName(st.capital)} se recusam a partir para ${p.name}. Jornais falam em capricho caro; o clero, em afronta à tradição.`,
          image: 'palace',
          choices: [
            { id: 'persist', label: 'Seguir com a mudança', effects: [['state.stability', -5]], default: true },
            { id: 'buy', label: `Comprar o apoio das elites (${extra})`, effects: [['state.treasury', -extra], ['state.legitimacy', 5]] },
            { id: 'abandon', label: 'Desistir da mudança', effects: [['state.prestige', -10]] },
          ],
          anchors: [to],
          expiresInTurns: 3,
        });
      } else if (st.stability < -30) cancel(ctx, id, 'a instabilidade não permite');
    }
    if (ctx.turn >= done) finish(ctx, id, to);
  }
}

/** event hook: the player chose to give up */
export function abandonCapitalMove(ctx: Ctx, id: StateId): void {
  if (ctx.s.states[id]?.flags.capital_move_to) cancel(ctx, id, 'a resistência da corte venceu');
}
