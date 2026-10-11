// Spec 0.10.0 opi-1..opi-5: public opinion, from pacifist (−100) to belligerent (+100). It weighs as far as the people
// have a voice (literacy, a free press, the vote); insults, demands, victories and defeats move it; it drifts back to 0;
// it makes backing down in a crisis dearer or cheaper, a declaration of war easier or harder, a war more or less tiring.
import type { StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { lawLevel } from './factions';
import { rivalledBy } from './rivals';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** opi-1: how much the opinion counts, 0.2 .. 1 (halved under censorship) */
const weightCache = new WeakMap<Ctx, Map<StateId, number>>();
export function opinionWeight(ctx: Ctx, id: StateId): number {
  let m = weightCache.get(ctx);
  if (!m) weightCache.set(ctx, (m = new Map()));
  const hit = m.get(id);
  if (hit !== undefined) return hit;
  const v = weightOf(ctx, id);
  m.set(id, v);
  return v;
}

function weightOf(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  if (!st) return 0.2;
  const press = lawLevel(ctx, id, 'press_freedom') / 3;
  const vote = lawLevel(ctx, id, 'suffrage') / 3;
  const w = 0.2 + 0.4 * ctx.avgLiteracy(id) + 0.2 * press + 0.2 * vote;
  return Math.round(clamp(st.censorship ? w / 2 : w, 0.1, 1) * 100) / 100;
}

export const opinionOf = (ctx: Ctx, id: StateId): number => (ctx.bal.features.opinion ? ctx.s.states[id]?.opinion ?? 0 : 0);

/** the opinion as it acts: its value times its weight */
export function effectiveOpinion(ctx: Ctx, id: StateId): number {
  return opinionOf(ctx, id) * opinionWeight(ctx, id);
}

/** opi-2: one cause moves the opinion by `delta × weight`, recorded for the screen (one year kept) */
export function moveOpinion(ctx: Ctx, id: StateId, delta: number, text: string): void {
  const st = ctx.s.states[id];
  if (!ctx.bal.features.opinion || !st || !delta) return;
  const v = Math.round(delta * opinionWeight(ctx, id) * 10) / 10;
  if (!v) return;
  st.opinion = clamp((st.opinion ?? 0) + v, -100, 100);
  const log = (st.opinionLog ?? []).filter((x) => ctx.turn - x.turn < 12);
  const same = log.find((x) => x.text === text && x.turn === ctx.turn);
  if (same) same.value = Math.round((same.value + v) * 10) / 10;
  else log.push({ turn: ctx.turn, text, value: v });
  st.opinionLog = log.slice(-24);
}

/** opi-3: what backing down costs, ×0.6 (pacifist) .. ×1.5 (belligerent) */
export function retreatMult(ctx: Ctx, id: StateId): number {
  const o = ctx.bal.opinion;
  const e = effectiveOpinion(ctx, id) / 100;
  return Math.round((e >= 0 ? 1 + (o.retreatMax - 1) * e : 1 + (1 - o.retreatMin) * e) * 100) / 100;
}

/** opi-3: legitimacy gained or lost declaring a war */
export function declareLegitimacy(ctx: Ctx, id: StateId): number {
  const o = ctx.bal.opinion;
  const op = opinionOf(ctx, id);
  const w = opinionWeight(ctx, id);
  if (op > o.hawkish) return o.declareHawk * w;
  if (op < -o.hawkish) return o.declareDove * w;
  return 0;
}

/** opi-3: how fast a war tires the people */
export function exhaustionMult(ctx: Ctx, id: StateId): number {
  const o = ctx.bal.opinion;
  const op = opinionOf(ctx, id);
  const w = opinionWeight(ctx, id);
  if (op > o.hawkish) return 1 - (1 - o.exhaustHawk) * w;
  if (op < -o.hawkish) return 1 + (o.exhaustDove - 1) * w;
  return 1;
}

export const OPINION_PT = (v: number): string => (v >= 60 ? 'belicosa' : v >= 30 ? 'inflamada' : v > -30 ? 'calma' : v > -60 ? 'cansada da guerra' : 'pacifista');

/** opi-2: a rival of `winner` takes it badly when `winner` gains a province or a crisis */
export function rivalGained(ctx: Ctx, winner: StateId, what: string): void {
  if (!ctx.bal.features.opinion) return;
  for (const r of rivalledBy(ctx, winner)) moveOpinion(ctx, r, ctx.bal.opinion.rivalGains, `${ctx.stateName(winner)}, nosso rival, ${what}`);
}

/** opi-5: start or stop a press campaign */
export function setPressCampaign(ctx: Ctx, id: StateId, dir: 1 | -1 | 0): string | null {
  const st = ctx.s.states[id];
  if (!ctx.bal.features.opinion) return 'Opinião pública desativada nesta partida.';
  if (!st) return 'Estado inválido.';
  if (dir === 0) {
    delete st.pressCampaign;
    return null;
  }
  st.pressCampaign = { dir, until: ctx.turn + ctx.bal.opinion.campaignMonths };
  return null;
}

/** opi-5: censorship needs a restricted press (censura or censura branda) */
export function censorBlock(ctx: Ctx, id: StateId): string | null {
  if (!ctx.bal.features.opinion) return 'Opinião pública desativada nesta partida.';
  return lawLevel(ctx, id, 'press_freedom') <= 1 ? null : 'Exige a lei de imprensa restrita (censura ou censura branda).';
}

export function setCensorship(ctx: Ctx, id: StateId, on: boolean): string | null {
  const st = ctx.s.states[id];
  if (!st) return 'Estado inválido.';
  if (!on) {
    st.censorship = false;
    weightCache.get(ctx)?.delete(id);
    return null;
  }
  const why = censorBlock(ctx, id);
  if (why) return why;
  st.censorship = true;
  weightCache.get(ctx)?.delete(id);
  for (const pid of ctx.provincesOf(id)) ctx.s.provinces[pid].unrest = clamp(ctx.s.provinces[pid].unrest + ctx.bal.opinion.censorUnrest, 0, 100);
  return null;
}

/** monthly: the drift back to 0, the long war, the press campaign, and a sensational press that inflames a grievance */
export function opinionMonthly(ctx: Ctx): void {
  if (!ctx.bal.features.opinion) return;
  const o = ctx.bal.opinion;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent' || st.flags.rebel) continue;
    if (st.opinion) {
      const next = st.opinion * (1 - o.decay);
      st.opinion = Math.abs(next) < 0.5 ? 0 : Math.round(next * 10) / 10;
    }
    if (ctx.atWar(id) && st.warExhaustion > o.warMonthExhaustion) moveOpinion(ctx, id, o.warMonth, 'guerra longa');
    const c = st.pressCampaign;
    if (c) {
      if (ctx.turn >= c.until) delete st.pressCampaign;
      else {
        const cost = Math.max(1, Math.round(Math.max(0, st.treasury) * o.campaignCost * 10) / 10);
        st.treasury -= cost;
        moveOpinion(ctx, id, o.campaign * c.dir, c.dir > 0 ? 'campanha de imprensa pela firmeza' : 'campanha de imprensa pela paz');
      }
    }
    // opi-4: a strong press seizes on a fresh wrong (an insult or a demand this month)
    const fresh = (st.opinionLog ?? []).some((x) => x.turn === ctx.turn - 1 && x.value > 0 && /insult|exig/i.test(x.text));
    if (fresh && !st.censorship && ctx.avgLiteracy(id) > o.pressLiteracy && ctx.rng(`press:${id}`).chance(o.pressEventChance)) {
      moveOpinion(ctx, id, 5, 'os jornais exigem desagravo');
      ctx.chronicle('news', [id], `Os jornais de ${st.name} exigem desagravo; a opinião se inflama.`, {}, 1);
    }
  }
}
