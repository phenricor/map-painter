// Ambition progress (docs/04 § 2, § 9.3): milestones evaluated monthly for the player and the AIs.
import type { Ambition, StateId } from '@mp/shared';
import { compareDates, sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { evaluate } from '../rules/evaluate';
import { pushSystemEvent } from './events';
import { ambitionFromDef } from '../state/create';

function milestoneReady(a: Ambition, id: string): boolean {
  const m = a.milestones.find((x) => x.id === id);
  if (!m) return false;
  return m.requires.every((r) => a.milestones.find((x) => x.id === r)?.achievedOn);
}

function evaluateAmbition(ctx: Ctx, a: Ambition, owner: StateId, isPlayer: boolean): void {
  if (a.status !== 'active') return;
  for (const m of a.milestones) {
    if (m.achievedOn || !milestoneReady(a, m.id)) continue;
    if (evaluate(m.condition, ctx, { $THIS: owner, $PLAYER: ctx.player })) {
      m.achievedOn = { ...ctx.date };
      if (isPlayer) {
        ctx.chronicle('milestone', [owner], `Marco atingido: ${m.title}.`, { ambition: a.id, milestone: m.id }, 3);
        pushSystemEvent(ctx, owner, {
          id: `milestone.${a.id}.${m.id}`,
          kind: 'milestone',
          title: m.title,
          text: `${m.description || m.title}. ${a.milestones.every((x) => x.achievedOn) ? 'A ambição está cumprida.' : 'O caminho segue.'}`,
          image: 'palace',
          choices: [{ id: 'ok', label: 'Seguir adiante', effects: [['state.prestige', 3]], default: true }],
          expiresInTurns: 3,
        });
        ctx.s.director.pendingTriggers.push({ kind: 'milestone', turn: ctx.turn, detail: m.id });
      } else if (ctx.s.states[owner]?.tier === 'great_power') {
        ctx.chronicle('milestone', [owner], `${ctx.stateName(owner)} alcança: ${m.title}.`, { ambition: a.id, milestone: m.id, ai: true }, 1);
      }
    }
  }
  const done = a.milestones.filter((m) => m.achievedOn).length;
  a.progress = Math.round((done / Math.max(1, a.milestones.length)) * 100) / 100;
  const last = a.milestones[a.milestones.length - 1];
  if (last?.achievedOn) {
    a.status = 'achieved';
    ctx.chronicle('milestone', [owner], `${ctx.stateName(owner)} realiza sua ambição: ${a.title}.`, { ambition: a.id, final: true }, 3);
    if (!isPlayer) chooseNextAiAmbition(ctx, owner, a);
    return;
  }
  if (a.deadline && compareDates(ctx.date, a.deadline) > 0) {
    a.status = 'failed';
    if (isPlayer) {
      ctx.chronicle('milestone', [owner], `O prazo da ambição "${a.title}" se esgota sem que ela se cumpra.`, { ambition: a.id, failed: true }, 3);
      pushSystemEvent(ctx, owner, {
        id: `ambition.failed.${a.id}`,
        kind: 'news',
        title: 'Um sonho adiado',
        text: `O prazo para "${a.title}" chegou ao fim. A história não terminou: pode-se insistir, mudar de rumo ou escrever uma nova ambição.`,
        image: 'court',
        choices: [{ id: 'ok', label: 'Refletir e seguir', effects: [['state.stability', 2]], default: true }],
        expiresInTurns: 3,
      });
    } else chooseNextAiAmbition(ctx, owner, a);
  }
}

function chooseNextAiAmbition(ctx: Ctx, owner: StateId, prev: Ambition): void {
  const defs = ctx.content.ambitions.filter((d) => d.state === owner && d.id !== prev.id);
  if (!defs.length) return;
  const rng = ctx.rng(`nextamb/${owner}`);
  const def = rng.weighted(defs, (d) => d.weight) ?? defs[0];
  const amb = ambitionFromDef(def, owner);
  amb.createdOn = { ...ctx.date };
  ctx.s.ambitions.ai[owner] = amb;
  const st = ctx.s.states[owner];
  st.aiAmbition = amb.id;
  st.strategy = { ...def.strategy, align: [...def.strategy.align], contain: [...def.strategy.contain] };
}

export function ambitionsMonthly(ctx: Ctx): void {
  if (!ctx.s.meta.observer) for (const a of ctx.s.ambitions.player) evaluateAmbition(ctx, a, a.owner, true);
  if (ctx.date.month % 3 === 0) for (const id of sortedIds(ctx.s.ambitions.ai)) if (ctx.exists(id) && !ctx.isPlayer(id)) evaluateAmbition(ctx, ctx.s.ambitions.ai[id], id, false);
}
