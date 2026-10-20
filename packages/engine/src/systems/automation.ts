// Spec 0.7.0 § 5: the player's government on its own — standing diplomatic orders (aut-1) and the budget, taxes and
// tariff balanced by themselves (aut-2), like the automatic war. Every step is an ordinary action with its ordinary
// rules and cost; only the player is concerned.
import { decide } from './review';
import { rivalsOf, rivalsOfRivals } from './rivals';
import type { Automation, BudgetPriorities, StandingOrder, StandingOrderKind, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { diploBlocked, playerDiplomacy } from './diplomacy';
import { influenceOf } from './spheres';
import { lawLevel } from './factions';
import { proposeLaw } from './bills';
import { record } from './cabinet';

export const ORDER_PT: Record<StandingOrderKind, string> = { improve: 'Melhorar relações', subsidy: 'Subsidiar', influence: 'Ganhar influência' };

function automation(ctx: Ctx): Automation {
  return (ctx.s.automation ??= { orders: [], economyLog: [] });
}

/** where an order stands: its measure now and the goal */
export function orderMeasure(ctx: Ctx, o: StandingOrder): number {
  const me = ctx.player;
  return o.kind === 'influence' ? Math.round(influenceOf(ctx, me, o.target)) : Math.round(ctx.relation(me, o.target));
}

/** gives (or replaces) the standing order of a kind toward a state */
export function setOrder(ctx: Ctx, kind: StandingOrderKind, target: StateId, goal: number, amount?: number): string | null {
  const me = ctx.player;
  if (!ctx.exists(target) || target === me) return 'Alvo inválido.';
  if (kind === 'influence' && ctx.s.states[me].tier !== 'great_power') return 'Só uma grande potência disputa influência.';
  if (kind === 'subsidy' && !(Number(amount) > 0)) return 'Diga a quantia de cada subsídio.';
  const a = automation(ctx);
  a.orders = a.orders.filter((o) => !(o.kind === kind && o.target === target));
  if (a.orders.length >= ctx.bal.automation.maxOrders) return `No máximo ${ctx.bal.automation.maxOrders} ordens permanentes.`;
  a.orders.push({ id: `ord${ctx.s.meta.nextUid++}`, kind, target, goal: Math.max(-100, Math.min(100, Math.round(goal))), ...(kind === 'subsidy' ? { amount: Math.round(Number(amount)) } : {}), since: ctx.turn });
  return null;
}

export function removeOrder(ctx: Ctx, id: string): string | null {
  const a = automation(ctx);
  const n = a.orders.length;
  a.orders = a.orders.filter((o) => o.id !== id);
  return a.orders.length === n ? 'Ordem inexistente.' : null;
}

/** aut-1: every month, each order does its step when the rules allow it */
function ordersMonthly(ctx: Ctx): void {
  const a = ctx.s.automation;
  if (!a?.orders.length) return;
  const me = ctx.player;
  const P = ctx.s.states[me];
  a.orders = a.orders.filter((o) => ctx.exists(o.target));
  for (const o of a.orders) {
    const now = orderMeasure(ctx, o);
    const name = ctx.stateName(o.target);
    if (now >= o.goal) {
      o.last = { turn: ctx.turn, text: `meta atingida (${now}/${o.goal})` };
      continue;
    }
    const action = o.kind === 'improve' ? 'improve_relations' : o.kind === 'subsidy' ? 'subsidy' : 'mission';
    const params = o.kind === 'subsidy' ? { amount: o.amount } : {};
    const blocked = diploBlocked(ctx, me, o.target, action, params);
    if (blocked) {
      o.last = { turn: ctx.turn, text: `aguarda: ${blocked}` };
      continue;
    }
    if (o.kind === 'subsidy') {
      const reserve = Math.max(0, P.expenses) * ctx.bal.automation.reserveMonths;
      if (P.treasury - (o.amount ?? 0) < reserve) {
        o.last = { turn: ctx.turn, text: `aguarda: o tesouro ficaria abaixo de ${ctx.bal.automation.reserveMonths} meses de despesa` };
        continue;
      }
    }
    const r = decide(ctx, { area: 'diplo', who: 'auto', by: 'Ordens permanentes', title: `${ORDER_PT[o.kind]}: ${name}` }, () => playerDiplomacy(ctx, o.target, action, params));
    o.last = { turn: ctx.turn, text: r.text };
    if (r.ok) ctx.ticker(`Ordem permanente: ${ORDER_PT[o.kind].toLowerCase()} — ${name} (${now} → meta ${o.goal}).`, { kind: 'state', id: o.target }, 1);
  }
}

const ORDER: (keyof BudgetPriorities)[] = ['navy', 'army', 'infrastructure', 'industry', 'education'];

function logEconomy(ctx: Ctx, text: string): void {
  const a = automation(ctx);
  a.economyLog = [{ turn: ctx.turn, text }, ...a.economyLog].slice(0, ctx.bal.automation.economyLog);
  ctx.ticker(`Governo: ${text}`, { kind: 'state', id: ctx.player }, 1);
}

/** aut-2: every three months, the budget, taxes and tariff move one step toward balance */
function economyQuarterly(ctx: Ctx): void {
  const me = ctx.player;
  const st = ctx.s.states[me];
  const b = ctx.bal.automation;
  const net = st.income - st.expenses;
  const atWar = ctx.atWar(me);
  if (net < 0 && st.treasury < -net * b.deficitMonths) {
    if (st.taxLevel !== 'high' && st.stability > b.taxStability) {
      st.taxLevel = st.taxLevel === 'low' ? 'medium' : 'high';
      logEconomy(ctx, `déficit de ${Math.round(-net)}/mês e caixa para menos de ${b.deficitMonths} meses: imposto sobe para ${st.taxLevel === 'high' ? 'alto' : 'médio'}`);
    } else {
      const cut = ORDER.find((k) => st.budgetPriorities[k] > 0 && !(k === 'army' && atWar));
      if (cut) {
        st.budgetPriorities = { ...st.budgetPriorities, [cut]: (st.budgetPriorities[cut] - 1) as 0 | 1 | 2 };
        logEconomy(ctx, `déficit de ${Math.round(-net)}/mês${st.taxLevel === 'high' ? ', imposto já alto' : ', estabilidade baixa demais para subir o imposto'}: prioridade de ${PRIO_PT[cut]} cai`);
      }
    }
  } else if (net > st.income * b.surplusShare && st.treasury > st.income * b.surplusMonths) {
    if (st.taxLevel !== 'low' && st.stability < b.reliefStability) {
      st.taxLevel = st.taxLevel === 'high' ? 'medium' : 'low';
      logEconomy(ctx, `sobra de ${Math.round(net)}/mês e estabilidade ${Math.round(st.stability)}: imposto desce para ${st.taxLevel === 'low' ? 'baixo' : 'médio'}`);
    } else {
      const up = (['education', 'industry'] as (keyof BudgetPriorities)[]).find((k) => st.budgetPriorities[k] < 2);
      if (up) {
        st.budgetPriorities = { ...st.budgetPriorities, [up]: (st.budgetPriorities[up] + 1) as 0 | 1 | 2 };
        logEconomy(ctx, `sobra de ${Math.round(net)}/mês: prioridade de ${PRIO_PT[up]} sobe`);
      }
    }
  }
  // the tariff: free trade for a leading industry, protection in a crisis, the middle otherwise (a law: one step a year)
  if (ctx.date.month === 1) {
    const ranked = ctx.liveStates().sort((x, y) => ctx.industryTotal(y) - ctx.industryTotal(x) || (x < y ? -1 : 1));
    const crisis = net < 0 && st.treasury < -net * b.deficitMonths;
    const want = ranked.indexOf(me) < 3 ? 0 : crisis ? 2 : 1;
    const cur = lawLevel(ctx, me, 'tariff');
    if (want !== cur) {
      const why = want === 0 ? 'indústria entre as 3 maiores: livre comércio' : want === 2 ? 'tesouro em crise: proteção' : 'tarifa média';
      if (!st.politics) {
        st.tariffLevel = (['low', 'medium', 'high'] as const)[want];
        logEconomy(ctx, `${why}; tarifa ${['baixa', 'média', 'alta'][want]}`);
      } else {
        const r = proposeLaw(ctx, me, 'tariff', want > cur ? 1 : -1);
        logEconomy(ctx, `${why}; ${r.ok ? 'a tarifa vai à câmara' : `a tarifa espera: ${r.text}`}`);
      }
    }
  }
}

const PRIO_PT: Record<keyof BudgetPriorities, string> = { army: 'exército', navy: 'marinha', education: 'educação', infrastructure: 'infraestrutura', industry: 'indústria' };

/** spec 0.10.0 min-5: who the Foreign minister looks after, in order: allies and protégés whose standing slips, then
 * (with the links of dip-1 and the rivals of riv-3) the rest. A standing order of the player comes first and is
 * not repeated here; declared rivals never get a diplomat. */
export function relationsPriorities(ctx: Ctx, me: StateId): { id: StateId; why: string }[] {
  const orders = new Set((ctx.s.automation?.orders ?? []).filter((o) => o.kind === 'improve').map((o) => o.target));
  const keep = ctx.bal.cabinet.allyKeepAbove;
  const out: { id: StateId; why: string; v: number }[] = [];
  const seen = new Set<StateId>();
  for (const t of ctx.treatiesOf(me)) {
    if (!['alliance', 'defensive_pact', 'guarantee'].includes(t.type)) continue;
    for (const x of t.members) {
      if (x === me || seen.has(x) || orders.has(x) || !ctx.exists(x)) continue;
      const rel = ctx.relation(me, x);
      if (rel >= keep) continue;
      seen.add(x);
      out.push({ id: x, why: `${t.type === 'guarantee' ? 'garantido' : 'aliado'} com relação ${Math.round(rel)}`, v: keep - rel });
    }
  }
  const first = out.sort((a, b) => b.v - a.v || (a.id < b.id ? -1 : 1)).map(({ id, why }) => ({ id, why }));
  // 4. the rivals of your rivals (riv-3), the warmest first; a declared rival of yours never gets a diplomat
  const mine = new Set(rivalsOf(ctx, me));
  for (const r of rivalsOfRivals(ctx, me)) {
    if (seen.has(r.id) || orders.has(r.id) || mine.has(r.id) || ctx.relation(me, r.id) >= keep) continue;
    seen.add(r.id);
    first.push({ id: r.id, why: `rival de ${r.against.map((x) => ctx.stateName(x)).join(' e ')}` });
  }
  return first.filter((x) => !mine.has(x.id));
}

/** min-5: with the portfolio autonomous, the minister makes his gestures every month (the ordinary action) */
function foreignRelationsMonthly(ctx: Ctx): void {
  const me = ctx.player;
  const cab = ctx.s.states[me]?.cabinet;
  if (!ctx.bal.features.relationsUpkeep || !cab || cab.portfolios['foreign.relations'] !== 'auto' || ctx.s.meta.autopilot) return;
  let n = 0;
  for (const t of relationsPriorities(ctx, me)) {
    if (n >= ctx.bal.cabinet.foreignSlots) break;
    if (diploBlocked(ctx, me, t.id, 'improve_relations', {})) continue;
    const minister = ctx.s.characters[cab.ministers.foreign]?.name;
    const r = decide(ctx, { area: 'diplo', who: 'cabinet', by: minister, ministry: 'Exterior', title: `Melhorar relações: ${ctx.stateName(t.id)}` }, () => playerDiplomacy(ctx, t.id, 'improve_relations', {}));
    if (!r.ok) continue;
    n++;
    record(ctx, me, 'foreign', `Melhorou relações com ${ctx.stateName(t.id)} (${t.why}).`);
  }
}

export function automationMonthly(ctx: Ctx): void {
  if (ctx.s.meta.observer || !ctx.s.states[ctx.player] || !ctx.exists(ctx.player)) return;
  ordersMonthly(ctx);
  foreignRelationsMonthly(ctx);
  // spec 0.8.0 gab-4: with a cabinet, the Finance minister balances the budget at the council
  if (ctx.s.settings.autoEconomy && !ctx.s.states[ctx.player].cabinet && ctx.date.month % 3 === 1) decide(ctx, { area: 'eco', who: 'auto', by: 'Orçamento automático', title: 'Ajuste do orçamento, impostos e tarifa' }, () => economyQuarterly(ctx));
}

/** the screen: the orders with where each stands, the kinds open toward a target, and the budget's log */
export function automationView(ctx: Ctx, target?: StateId) {
  const me = ctx.player;
  const a = ctx.s.automation ?? { orders: [], economyLog: [] };
  const gp = ctx.s.states[me]?.tier === 'great_power';
  return {
    orders: a.orders.map((o) => ({ id: o.id, kind: o.kind, label: ORDER_PT[o.kind], target: o.target, name: ctx.stateName(o.target), goal: o.goal, now: orderMeasure(ctx, o), amount: o.amount, last: o.last?.text })),
    kinds: target ? (['improve', 'subsidy', ...(gp ? ['influence'] : [])] as StandingOrderKind[]).map((k) => ({ kind: k, label: ORDER_PT[k], now: orderMeasure(ctx, { id: '', kind: k, target, goal: 0, since: 0 }) })) : [],
    suggestedSubsidy: Math.max(5, Math.round(Math.max(0, ctx.s.states[me]?.income ?? 0))),
    autoEconomy: !!ctx.s.settings.autoEconomy,
    economyLog: a.economyLog.map((x) => ({ text: x.text, monthsAgo: ctx.turn - x.turn })),
  };
}
