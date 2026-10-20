// Spec 0.8.0 § 4 (gab-6..gab-11): the council of ministers. The month before it meets, the engine lists what each
// portfolio could do (ordinary actions, with their cost and the engine's value) and asks the LLM to weigh everything
// and decide — an empty minutes is normal. At the meeting the engine validates the answer (or decides by rule when
// none came), never spends below the reserve unless the ruler lets the cabinet borrow, applies what is autonomous and
// puts the rest before the ruler as an event of the month: what is not decided by the end of the month lapses.
import { decide, describeAction } from './review';
import { rivalAdvice } from './rivals';
import type { CouncilLlmAnswer, CouncilMinutes, CouncilOption, Directive, DirectiveKind, GameState, Ministry, MinutesItem, PlayerAction, PortfolioId, StateId } from '@mp/shared';
import { MINISTRIES, PORTFOLIO_IDS } from '@mp/shared';
import { programLines } from './orders';
import { Ctx } from '../ctx';
import { gdpGrowth, gdpMoney } from './gdp';
import { cornLaws } from './markets';
import { incentiveCost } from './fund';
import { regionName, regionOf } from './regions';
import { devastationPreview, limitationOf, punitiveOn, rearmRisk, revanchismOf } from './punitive';
import { colonialHoldings, coloniesOn, holdingUnrest, openMarketsTargets, ruleOf, troopsCost } from './colonial';
import { llmEnabled } from '../director/director';
import { ladderSteps } from './grudge';
import { Desk } from './desk';
import { computeEconomy, investmentAllowed, investmentCost, investmentGain, investmentName, maneuversBlocked, poorReliefCost } from './economy';
import { lawLevel, lawMax, LAW_PT } from './factions';
import { billBlocked, openBills, previewLawBill } from './bills';
import { changeLoyalty, CONVICTION_PT, convictionOf, ensureCabinet, MINISTRY_PT, MINISTRY_SKILL, MONTHLY_PORTFOLIOS, partyTrust, PORTFOLIO_PT, portfolioMinistry, record, tradeOf } from './cabinet';
import { pathOf } from './road';
import { repressCooldown } from './politics';
import { relationsPriorities } from './automation';
import { diploBlocked } from './diplomacy';
import { worksEffect } from '../economyViews';

type Apply = (a: PlayerAction) => { ok: boolean; text: string };
const f1 = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',');
const sign = (x: number) => `${x >= 0 ? '+' : '−'}${f1(Math.abs(x))}`;

/** Pure: the net per month after `patch`, computed dry on a copy (same engine numbers as the tax previews). */
function dryNet(s: GameState, id: StateId, patch: (s: GameState) => void): number {
  const sh = new Desk(s, id).shadow();
  patch(sh);
  computeEconomy(new Ctx(sh), true, id);
  return sh.states[id].income - sh.states[id].expenses;
}

/** the money the cabinet may spend now without borrowing: what sits above `reserveMonths` of expenses */
export function spendable(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  return st.treasury - Math.max(0, st.expenses) * ctx.bal.cabinet.reserveMonths;
}

function threatened(ctx: Ctx, id: StateId): boolean {
  if (ctx.atWar(id)) return true;
  const mine = ctx.s.states[id].army.size * (ctx.s.states[id].army.quality / 50);
  const near = new Set<StateId>();
  for (const pid of ctx.provincesOf(id)) for (const n of ctx.adjacency(pid)) {
    const o = ctx.s.provinces[n]?.owner;
    if (o && o !== id) near.add(o);
  }
  return [...near].some((o) => ctx.relation(id, o) < -25 && ctx.s.states[o].army.size * (ctx.s.states[o].army.quality / 50) > mine * 1.2);
}

function bestProvince(ctx: Ctx, id: StateId, kind: Parameters<typeof investmentAllowed>[2], rank: (pid: string) => number): string | undefined {
  return ctx
    .provincesOf(id)
    .filter((pid) => !investmentAllowed(ctx, id, kind, pid))
    .sort((a, b) => rank(b) - rank(a) || (a < b ? -1 : 1))[0];
}

function works(ctx: Ctx, id: StateId, portfolio: PortfolioId, kind: Parameters<typeof investmentAllowed>[2], pid: string | undefined, value: number): CouncilOption | null {
  if (!pid) return null;
  const cost = investmentCost(ctx, id, kind, pid);
  const name = investmentName(kind);
  const eff = worksEffect(ctx, id, kind, pid);
  const gain = kind === 'railway' || kind === 'industry' || kind === 'port' ? investmentGain(ctx, id, kind, pid) : 0;
  return {
    id: `${portfolio}:${kind}`,
    portfolio,
    label: `${name[0].toUpperCase()}${name.slice(1)} em ${ctx.provinceName(pid)}`,
    action: { type: 'invest', kind, province: pid },
    cost,
    value: Math.round(value),
    effects: [`custa ${f1(cost)}`, ...(gain > 0 ? [`${sign(gain)}/mês quando pronta`] : []), ...(eff ? [eff] : [])],
  };
}

/** gab-7: what each portfolio could do now — ordinary actions, valued by the engine (0..100). Deterministic. */
export function councilOptions(ctx: Ctx, id: StateId): CouncilOption[] {
  const st = ctx.s.states[id];
  const out: CouncilOption[] = [];
  const add = (o: CouncilOption | null) => {
    if (o) out.push(o);
  };
  const base = st.income - st.expenses;
  const atWar = ctx.atWar(id);
  const deficit = base < 0;
  const short = deficit && st.treasury < -base * 6;
  const pr = st.budgetPriorities;
  const prioStep = (portfolio: PortfolioId, key: keyof typeof pr, dir: 1 | -1, value: number, why: string): CouncilOption | null => {
    const to = pr[key] + dir;
    if (to < 0 || to > 2) return null;
    const priorities = { ...pr, [key]: to as 0 | 1 | 2 };
    const net = dryNet(ctx.s, id, (s) => (s.states[id].budgetPriorities = priorities));
    const names = { army: 'exército', navy: 'marinha', education: 'educação', infrastructure: 'infraestrutura', industry: 'indústria' } as const;
    const lv = ['Baixa', 'Média', 'Alta'][to];
    return { id: `${portfolio}:${key}_${dir > 0 ? 'up' : 'down'}`, portfolio, label: `Prioridade de ${names[key]} para ${lv}`, action: { type: 'budget.set', priorities }, cost: 0, monthly: Math.round((net - base) * 10) / 10, value, effects: [`saldo ${sign(net - base)}/mês`, why] };
  };

  // ---- War
  const threat = threatened(ctx, id);
  if (threat) add(prioStep('war.army', 'army', 1, atWar ? 70 : 55, atWar ? 'em guerra' : 'vizinhos mais fortes e hostis'));
  else if (deficit && !atWar) add(prioStep('war.army', 'army', -1, short ? 60 : 40, 'déficit em tempo de paz'));
  if (!atWar) {
    const border = (pid: string) => (ctx.adjacency(pid).some((n) => ctx.s.provinces[n] && ctx.s.provinces[n].owner !== id) ? 10 : 0);
    const bpid = bestProvince(ctx, id, 'barracks', (pid) => ctx.s.provinces[pid].unrest + border(pid) + ctx.s.provinces[pid].population / 400);
    if (bpid) add(works(ctx, id, 'war.works', 'barracks', bpid, 18 + ctx.s.provinces[bpid].unrest * 0.6 + (threat ? 10 : 0)));
    const fpid = threat ? bestProvince(ctx, id, 'fortress', (pid) => ctx.s.provinces[pid].development - ctx.s.provinces[pid].fortLevel * 5) : undefined;
    if (fpid) add(works(ctx, id, 'war.works', 'fortress', fpid, 40));
    const apid = bestProvince(ctx, id, 'arsenal', (pid) => ctx.s.provinces[pid].industry);
    if (apid) add(works(ctx, id, 'war.works', 'arsenal', apid, pr.army >= 1 ? 42 : 28));
    if (!maneuversBlocked(ctx, id, 'general'))
      out.push({ id: 'war.works:maneuvers', portfolio: 'war.works', label: 'Manobras gerais do exército', action: { type: 'army.maneuvers', scope: 'general' }, cost: ctx.bal.peaceWorks.maneuversCost, value: ctx.date.month >= 8 && ctx.date.month <= 10 ? 34 : 24, effects: [`custa ${ctx.bal.peaceWorks.maneuversCost}`, `qualidade do exército +${f1(ctx.bal.peaceWorks.maneuversQuality)}`] });
  }

  // ---- Foreign (spec 0.10.0 min-5): autonomous, the minister acts every month; otherwise his gestures come here
  if (st.cabinet && st.cabinet.portfolios['foreign.relations'] !== 'auto') {
    for (const t of relationsPriorities(ctx, id).slice(0, ctx.bal.cabinet.foreignSlots)) {
      if (diploBlocked(ctx, id, t.id, 'improve_relations', {})) continue;
      out.push({ id: `foreign.relations:improve_${t.id}`, portfolio: 'foreign.relations', label: `Melhorar relações com ${ctx.stateName(t.id)}`, action: { type: 'diplo', action: 'improve_relations', target: t.id }, cost: 0, value: 40, effects: ['relação +8', t.why] });
    }
  }

  // spec 0.10.0 min-2: the minister suggests a rival to declare or one to drop (never decides alone)
  if (st.cabinet && st.cabinet.portfolios['foreign.rivals'] !== 'auto') {
    const adv = rivalAdvice(ctx, id);
    if (adv.declare)
      out.push({ id: `foreign.rivals:declare_${adv.declare}`, portfolio: 'foreign.rivals', label: `Declarar ${ctx.stateName(adv.declare)} rival`, action: { type: 'rival.declare', target: adv.declare }, cost: 0, value: 22, effects: ['vitória sobre ele: prestígio +50%', 'relação com ele piora aos poucos'] });
    if (adv.drop)
      out.push({ id: `foreign.rivals:drop_${adv.drop}`, portfolio: 'foreign.rivals', label: `Desfazer a rivalidade com ${ctx.stateName(adv.drop)}`, action: { type: 'rival.remove', target: adv.drop }, cost: 0, value: 18, effects: [`prestígio −${ctx.bal.rivals.removePrestige}`, 'poder desigual: não rende mais prestígio'] });
  }

  // ---- Navy
  const coastal = ctx.provincesOf(id).filter((p) => ctx.s.provinces[p].port).length;
  if (coastal > 0) {
    const naval = st.colonies.length > 0 || (ctx.s.ambitions.player.at(-1)?.themes ?? []).some((t) => t === 'naval' || t === 'colonial');
    if ((naval || atWar) && pr.navy < 2 && !short) add(prioStep('navy.fleet', 'navy', 1, atWar ? 50 : 40, naval ? 'colônias e rotas a proteger' : 'em guerra'));
    else if (deficit && pr.navy > 0 && !atWar) add(prioStep('navy.fleet', 'navy', -1, short ? 55 : 35, 'déficit em tempo de paz'));
    const npid = !atWar ? bestProvince(ctx, id, 'naval_base', (pid) => ctx.s.provinces[pid].development + ctx.s.provinces[pid].industry) : undefined;
    if (npid) add(works(ctx, id, 'navy.works', 'naval_base', npid, 26 + 8 * pr.navy + (naval ? 8 : 0)));
    // spec 0.10.0 pib-12/min-2: a steam fleet wants coaling stations overseas, where its home ports are far
    if (ctx.bal.features.markets && st.navy.steam && !atWar) {
      const home = regionOf(ctx, st.capital);
      const cpid = bestProvince(ctx, id, 'naval_base', (pid) => (regionOf(ctx, pid) !== home ? 100 : -100) + ctx.s.provinces[pid].development);
      if (cpid && regionOf(ctx, cpid) !== home) {
        const o = works(ctx, id, 'navy.coaling', 'naval_base', cpid, 30 + (naval ? 10 : 0));
        if (o) add({ ...o, effects: ['estação de carvão: a esquadra a vapor não perde força nestes mares', ...o.effects] });
      }
    }
  }

  // ---- Interior: the most dangerous movement, the laws of the agenda, schools
  const worst = st.movements
    .map((m) => ctx.s.movements[m])
    .filter((m) => m && !m.dead)
    .sort((a, b) => b.strength * b.radicalism - a.strength * a.radicalism || (a.id < b.id ? -1 : 1))[0];
  // spec 0.9.0 pop-6: poor relief, when the poor are many (the money check is the reserve's, like any monthly cost)
  if (!st.poorRelief) {
    const provs = ctx.provincesOf(id);
    const pop = provs.reduce((t, p) => t + ctx.s.provinces[p].population, 0);
    const pov = pop ? provs.reduce((t, p) => t + (ctx.s.provinces[p].poverty ?? 0) * ctx.s.provinces[p].population, 0) / pop : 0;
    if (pov > ctx.bal.population.povertyReliefFrom + 5) {
      const c = poorReliefCost(ctx, id);
      out.push({ id: 'interior.order:relief', portfolio: 'interior.order', label: 'Socorro aos pobres', action: { type: 'poorRelief.set', on: true }, cost: 0, monthly: -c, value: Math.round(15 + pov * 0.5), effects: [`${sign(-c)}/mês`, `pobreza −${ctx.bal.population.povertyRelief} onde passa de ${ctx.bal.population.povertyReliefFrom}`, `legitimidade +${ctx.bal.population.reliefLegitimacy}`] });
    }
  }
  if (worst && worst.strength > 30) {
    const ppid = bestProvince(ctx, id, 'police', (pid) => (worst.supportProvinces.includes(pid) ? 100 : 0) + ctx.s.provinces[pid].unrest);
    if (ppid && worst.supportProvinces.includes(ppid)) add(works(ctx, id, 'interior.order', 'police', ppid, 22 + worst.strength * 0.4));
    if (worst.radicalism <= ctx.bal.cabinet.repressMaxRadicalism && worst.strength > 50 && repressCooldown(ctx, worst.id) === 0)
      out.push({ id: 'interior.order:repress', portfolio: 'interior.order', label: `Reprimir: ${worst.name}`, action: { type: 'movement.repress', movement: worst.id }, cost: 0, value: Math.round(25 + worst.strength * 0.4), effects: ['estabilidade −5 · legitimidade −3', `chance de sucesso ~${Math.round((0.65 - worst.radicalism / 300) * 100)}%`, 'se falhar, o movimento cresce'] });
  }
  if (st.politics?.agenda?.length && st.parliament) {
    for (const ag of st.politics.agenda) {
      const cur = lawLevel(ctx, id, ag.law);
      if (cur === ag.target || ag.law === 'tariff') continue;
      const dir = (ag.target > cur ? 1 : -1) as 1 | -1;
      const v = previewLawBill(ctx, id, ag.law, dir);
      if (!v?.settle.passes || billBlocked(ctx, id, { law: ag.law, dir })) continue;
      out.push({ id: `interior.deals:${ag.law}`, portfolio: 'interior.deals', label: `Abrir pauta: ${LAW_PT[ag.law]}`, action: { type: 'reform.propose', reform: ag.law, direction: dir }, cost: 0, bill: true, value: 50, effects: [`abre pauta ${v.venue === 'chamber' ? 'na câmara' : 'na corte'}`, `tende a passar por ${v.settle.yesFinal} a ${100 - v.settle.yesFinal}`] });
      break;
    }
  }
  const spid = bestProvince(ctx, id, 'schools', (pid) => (1 - ctx.s.provinces[pid].literacy) * 10 + ctx.s.provinces[pid].population / 300);
  if (spid) add(works(ctx, id, 'interior.schools', 'schools', spid, 22 + (1 - ctx.s.provinces[spid].literacy) * 20 + 6 * pr.education));

  // ---- Finance: one step toward balance (the 0.7.0 rules), the civil works, the tariff in January
  if (short && st.taxLevel !== 'high' && st.stability > ctx.bal.automation.taxStability) {
    const to = st.taxLevel === 'low' ? 'medium' : 'high';
    const net = dryNet(ctx.s, id, (s) => (s.states[id].taxLevel = to));
    out.push({ id: 'finance.budget:tax_up', portfolio: 'finance.budget', label: `Imposto para ${to === 'high' ? 'Alto' : 'Médio'}`, action: { type: 'tax.set', level: to }, cost: 0, monthly: Math.round((net - base) * 10) / 10, value: 70, effects: [`saldo ${sign(net - base)}/mês`, 'humor dos grupos cai'] });
  } else if (short) {
    const key = (['navy', 'army', 'infrastructure', 'industry', 'education'] as const).find((k) => pr[k] > 0 && !(k === 'army' && atWar));
    if (key) add(prioStep('finance.budget', key, -1, 65, 'déficit e caixa curto'));
  } else if (base > st.income * ctx.bal.automation.surplusShare && st.treasury > st.income * ctx.bal.automation.surplusMonths) {
    if (st.taxLevel !== 'low' && st.stability < ctx.bal.automation.reliefStability) {
      const to = st.taxLevel === 'high' ? 'medium' : 'low';
      const net = dryNet(ctx.s, id, (s) => (s.states[id].taxLevel = to));
      out.push({ id: 'finance.budget:tax_down', portfolio: 'finance.budget', label: `Imposto para ${to === 'low' ? 'Baixo' : 'Médio'}`, action: { type: 'tax.set', level: to }, cost: 0, monthly: Math.round((net - base) * 10) / 10, value: 40, effects: [`saldo ${sign(net - base)}/mês`, 'humor dos grupos sobe'] });
    } else {
      const key = (['education', 'industry'] as const).find((k) => pr[k] < 2);
      if (key) add(prioStep('finance.budget', key, 1, 38, 'sobra no orçamento'));
    }
  }
  if (!short) {
    // the civil works of the quarter: the best returns, as many as the works in progress allow (like the AI's)
    const cands: CouncilOption[] = [];
    const net = ctx.railNet(id);
    for (const kind of ['railway', 'industry', 'port'] as const) {
      const ranked = ctx
        .provincesOf(id)
        .filter((p) => !investmentAllowed(ctx, id, kind, p))
        .map((p) => ({ p, g: investmentGain(ctx, id, kind, p) / Math.max(1, investmentCost(ctx, id, kind, p)) + (kind === 'railway' && (net.has(p) || ctx.adjacency(p).some((n) => net.has(n))) ? 0.0005 : 0) }))
        .sort((a, b) => b.g - a.g || (a.p < b.p ? -1 : 1))
        .slice(0, 3);
      for (const { p } of ranked) {
        const gain = investmentGain(ctx, id, kind, p);
        const payback = investmentCost(ctx, id, kind, p) / Math.max(0.01, gain);
        const o = works(ctx, id, 'finance.works', kind, p, Math.max(10, Math.min(70, 75 - payback / 4)));
        if (o) cands.push(o);
      }
    }
    cands.sort((a, b) => b.value - a.value || (a.label < b.label ? -1 : 1));
    const cap = Math.max(1, Math.ceil(ctx.provincesOf(id).length / 6)) + Math.floor(st.treasury / Math.max(1, st.income * 12)) - st.investments.filter((i) => !i.private).length;
    const budget = Math.max(0, spendable(ctx, id)) * ctx.bal.economy.autoInvestShare;
    const take: CouncilOption[] = [];
    const used = new Set<string>();
    let sum = 0;
    for (const o of cands) {
      const pid = o.action.type === 'invest' ? o.action.province : '';
      if (take.length >= Math.min(3, cap) || used.has(pid) || sum + o.cost > budget) continue;
      take.push(o);
      used.add(pid);
      sum += o.cost;
    }
    if (take.length === 1) add(take[0]);
    else if (take.length > 1)
      out.push({
        id: 'finance.works:bundle',
        portfolio: 'finance.works',
        label: `${take.length} obras civis: ${take.map((o) => o.label.toLowerCase()).join('; ')}`,
        action: take[0].action,
        more: take.slice(1).map((o) => o.action),
        cost: Math.round(sum * 10) / 10,
        value: Math.round(take.reduce((t, o) => t + o.value, 0) / take.length),
        effects: [`custam ${f1(sum)} ao todo`, ...take.flatMap((o) => o.effects.filter((e) => e.includes('/mês')).map((e) => `${o.label}: ${e}`))],
      });
  }
  if (ctx.date.month === 1 && st.politics) {
    const ranked = ctx.liveStates().sort((x, y) => ctx.industryTotal(y) - ctx.industryTotal(x) || (x < y ? -1 : 1));
    const fin = ctx.s.characters[st.cabinet?.ministers.finance ?? ''];
    const want = short ? 2 : ranked.indexOf(id) < 3 || (fin && tradeOf(fin) === 'free') ? 0 : 1;
    const cur = lawLevel(ctx, id, 'tariff');
    if (want !== cur) {
      const to = cur + (want > cur ? 1 : -1);
      const v = previewLawBill(ctx, id, 'tariff', want > cur ? 1 : -1);
      if (!st.politics || (v?.settle.passes && !billBlocked(ctx, id, { law: 'tariff', dir: want > cur ? 1 : -1 })))
        out.push({ id: 'finance.tariff:step', portfolio: 'finance.tariff', label: `Tarifa para ${['Baixa', 'Média', 'Alta'][to]}`, action: { type: 'tariff.set', level: (['low', 'medium', 'high'] as const)[to] }, cost: 0, bill: !!st.politics, value: 40, effects: [want === 0 ? 'livre comércio' : want === 2 ? 'proteção ao tesouro em crise' : 'tarifa média', v ? `abre pauta; tende a passar por ${v.settle.yesFinal} a ${100 - v.settle.yesFinal}` : 'decreto da coroa'] });
    }
  }
  // spec 0.10.0 min-2 finance.trade: the Corn Laws, when bread is scarce or the towns suffer
  if (cornLaws(ctx, id)) {
    const scarce = st.economy?.trade?.scarce?.includes('grain');
    const workers = st.politics?.groups.find((g) => g.type === 'workers');
    if (scarce || (workers && workers.approval < -20)) out.push({ id: 'finance.trade:repeal_corn', portfolio: 'finance.trade', label: 'Revogar as Leis do Trigo', action: { type: 'cornLaws.set', on: false }, cost: 0, bill: !!st.politics, value: scarce ? 55 : 35, effects: ['pão mais barato nas cidades', 'proprietários de terra descontentes', 'operários satisfeitos'] });
  }
  // min-2 finance.industry: incentives to the private fund, when the treasury can carry them
  if (ctx.bal.features.gdp && st.economy?.fund !== undefined) {
    const cost = incentiveCost(ctx, id);
    if (!st.economy.incentive && !deficit && cost > 0 && st.treasury > cost * 2) out.push({ id: 'finance.industry:incentive_on', portfolio: 'finance.industry', label: 'Incentivar o investimento privado', action: { type: 'fund.incentive', on: true }, cost: 0, monthly: -Math.round((cost / 12) * 10) / 10, value: 28, effects: [`fundo privado +${Math.round((ctx.bal.fund.incentive - 1) * 100)}% ao ano`, `custa ${f1(cost)} por ano`] });
    else if (st.economy.incentive && deficit) out.push({ id: 'finance.industry:incentive_off', portfolio: 'finance.industry', label: 'Retirar os incentivos ao investimento privado', action: { type: 'fund.incentive', on: false }, cost: 0, monthly: Math.round((cost / 12) * 10) / 10, value: short ? 50 : 30, effects: [`poupa ${f1(cost)} por ano`, 'o fundo privado cresce menos'] });
  }
  out.push(...punitiveOptions(ctx, id), ...colonialOptions(ctx, id));
  // the fronts, the squadrons and the elections are monthly: never on the council's table; 0.17.2: nor what the ruler
  // vetoed in the last 12 months (the same option, the same law step)
  return out.filter((o) => !MONTHLY_PORTFOLIOS.includes(o.portfolio) && !vetoedRecently(ctx, id, o.id));
}

/** 0.17.2: an option the ruler refused in the minutes stays off the table for `cabinet.vetoMonths` */
function vetoedRecently(ctx: Ctx, id: StateId, optionId: string): boolean {
  const at = ctx.s.states[id].flags[`council_veto:${optionId}`] as number | undefined;
  return at !== undefined && ctx.turn - at < ctx.bal.cabinet.vetoMonths;
}

/** spec 0.10.0 gue-6: devastate the occupied land (war.devastation); rearm past a treaty in secret (foreign.limitations) */
function punitiveOptions(ctx: Ctx, id: StateId): CouncilOption[] {
  const out: CouncilOption[] = [];
  if (!punitiveOn(ctx)) return out;
  const st = ctx.s.states[id];
  for (const wid of Object.keys(ctx.s.wars).sort()) {
    const w = ctx.s.wars[wid];
    if ((!w.attackers.includes(id) && !w.defenders.includes(id)) || w.devastate?.[id] || w.civil) continue;
    const pv = devastationPreview(ctx, w, id);
    if (!pv.provinces) continue;
    const just = pv.targets.every((t) => t.ok);
    out.push({
      id: 'war.devastation:start',
      portfolio: 'war.devastation',
      label: `Devastar o território ocupado (${w.name})`,
      action: { type: 'war.devastate', warId: wid, on: true, all: true },
      cost: 0,
      value: just ? 40 : 12,
      effects: [`${pv.provinces} províncias ocupadas`, `saque de até ${pv.lootCap}`, `infâmia +${pv.infamyYear} no ano`, just ? `justificada: ${pv.targets[0]?.why ?? ''}` : 'sem justificativa: infâmia triplicada e prestígio em queda'],
    });
  }
  const lim = limitationOf(ctx, id);
  if (lim?.limits?.army !== undefined && !st.secretRearm && !lim.limits.discovered) {
    const rev = Math.max(0, ...lim.members.slice(1).map((g) => revanchismOf(ctx, id, g)));
    out.push({
      id: 'foreign.limitations:rearm',
      portfolio: 'foreign.limitations',
      label: 'Rearmar em segredo, além dos limites do tratado',
      action: { type: 'limits.rearm', on: true },
      cost: 0,
      value: rev > ctx.bal.limits.revanchism.aiRearm ? 40 : 10,
      effects: [`risco de descoberta de ${rearmRisk(ctx, id)}% ao ano`, `descoberto: crise com os garantidores e infâmia +${ctx.bal.limits.violationInfamy}`],
    });
  }
  return out;
}

/** spec 0.10.0 col-3..col-5 navy.colonies: answer a revolt; ease the rule of a restless holding */
function colonialOptions(ctx: Ctx, id: StateId): CouncilOption[] {
  const out: CouncilOption[] = [];
  if (!coloniesOn(ctx)) return out;
  const C = ctx.bal.colonial;
  for (const [region, pids] of [...colonialHoldings(ctx, id).entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const r = ruleOf(ctx, id, region);
    const u = holdingUnrest(ctx, pids);
    const name = regionName(ctx, region);
    if (r.revolt !== undefined) {
      const cost = troopsCost(ctx, id, region);
      out.push({ id: 'navy.colonies:troops', portfolio: 'navy.colonies', label: `Mandar tropas contra a revolta em ${name}`, action: { type: 'colony.revolt', region, answer: 'troops' }, cost, value: 50, effects: [`custa ${cost}`, `agitação ${C.troopsUnrest}`] });
      out.push({ id: 'navy.colonies:negotiate', portfolio: 'navy.colonies', label: `Negociar com os chefes de ${name}`, action: { type: 'colony.revolt', region, answer: 'negotiate' }, cost: 0, value: 45, effects: ['domínio indireto e extração branda', `agitação ${C.negotiateUnrest}`] });
      continue;
    }
    if (u > 50 && r.regime === 'direct' && r.regimeChange === undefined)
      out.push({ id: 'navy.colonies:indirect', portfolio: 'navy.colonies', label: `Governar ${name} pelos chefes locais`, action: { type: 'colony.regime', region, regime: 'indirect' }, cost: 0, value: u > C.revoltAbove ? 50 : 30, effects: [`impostos da colônia −${Math.round((1 - C.indirectIncome) * 100)}%`, `agitação ${C.indirectUnrest} no alvo`, `+${C.changeUnrest} durante ${C.changeMonths} meses`] });
    if (u > 40 && r.extraction !== 'mild')
      out.push({ id: 'navy.colonies:mild', portfolio: 'navy.colonies', label: `Extração branda em ${name}`, action: { type: 'colony.extraction', region, level: 'mild' }, cost: 0, value: u > C.revoltAbove ? 45 : 25, effects: [`impostos da colônia −${Math.round((1 - C.extraction.mild.income) * 100)}%`, `agitação ${C.extraction.mild.unrest} no alvo`] });
  }
  // min-3 "abrir mercados": a state not westernized, in a region of interest, that the fleet can reach and outweighs
  for (const t of openMarketsTargets(ctx, id).slice(0, 1))
    out.push({ id: 'navy.colonies:open_markets', portfolio: 'navy.colonies', label: `Exigir de ${ctx.stateName(t)} um tratado desigual`, action: { type: 'unequal.demand', target: t }, cost: 0, value: 15, effects: ['abre uma crise: portos de tratado, tarifa mínima, extraterritorialidade', 'o alvo cede com facilidade diante de uma frota maior'] });
  return out;
}

// ------------------------------------------------------------------------------------------- scoring

const SPENDING = (o: CouncilOption) => o.cost > 0 || (o.monthly ?? 0) < 0;

/** the minister's score of an option: the engine's value, his conviction, the directives (or the ambition's path) */
export function scoreOption(ctx: Ctx, id: StateId, o: CouncilOption): number {
  const b = ctx.bal.cabinet;
  const st = ctx.s.states[id];
  const m = portfolioMinistry(o.portfolio);
  const c = ctx.s.characters[st.cabinet?.ministers[m] ?? ''];
  let v = o.value;
  if (c) {
    const conv = convictionOf(c, m);
    const up = o.id.endsWith('_up') || o.cost > 0;
    if (conv === 'hawk' && m === 'war') v += up ? b.convictionShift : -b.convictionShift;
    if (conv === 'dove' && m === 'war') v += up ? -b.convictionShift : b.convictionShift;
    if (conv === 'expansionist' && m === 'navy') v += up ? b.convictionShift : -b.convictionShift;
    if (conv === 'cautious' && m === 'navy') v += up ? -b.convictionShift : b.convictionShift;
    if (m === 'interior') {
      const hard = o.id === 'interior.order:repress' || o.id === 'interior.order:police';
      if (conv === 'order') v += hard ? b.convictionShift : o.portfolio === 'interior.deals' ? -b.convictionShift : 0;
      if (conv === 'reformer') v += hard ? -b.convictionShift * (o.id.endsWith('repress') ? 2 : 1) : o.portfolio === 'interior.deals' ? b.convictionShift : 0;
    }
    if (m === 'finance') {
      if (conv === 'austere') v += SPENDING(o) ? -b.convictionShift : b.convictionShift;
      if (conv === 'spender') v += SPENDING(o) ? b.convictionShift : -b.convictionShift / 2;
    }
  }
  const dirs = st.cabinet?.directives ?? [];
  for (const d of dirs) v += directiveShift(ctx, id, d, o);
  if (!dirs.length) v += pathShift(ctx, o);
  return Math.round(v);
}

/** pacify: the province named and the ones around it */
function nearProvince(ctx: Ctx, o: CouncilOption, target: string): boolean {
  const pid = o.action.type === 'invest' ? o.action.province : undefined;
  return !!pid && (pid === target || ctx.adjacency(target).includes(pid));
}

function directiveShift(ctx: Ctx, id: StateId, d: Directive, o: CouncilOption): number {
  const k = ctx.bal.cabinet.directiveShift;
  switch (d.kind) {
    case 'defeat':
      return o.id === 'war.army:army_up' || o.id.startsWith('war.works:') ? k : o.id === 'war.army:army_down' ? -k * 2 : 0;
    case 'pacify':
      return (o.id === 'war.works:barracks' || o.id === 'interior.order:police') && d.target && nearProvince(ctx, o, d.target) ? k : 0;
    case 'contain':
      return o.portfolio === 'interior.order' && (o.action.type !== 'movement.repress' || o.action.movement === d.target) ? k : 0;
    case 'balance_budget':
      return o.portfolio === 'finance.budget' && !SPENDING(o) ? k : SPENDING(o) && ctx.s.states[id].income < ctx.s.states[id].expenses ? -k * 2 : 0;
    case 'no_tax_rise':
      return o.id === 'finance.budget:tax_up' ? -1000 : 0;
    case 'expand_fleet':
      return o.id === 'navy.fleet:navy_up' || o.id === 'navy.works:naval_base' ? k : o.id === 'navy.fleet:navy_down' ? -k * 2 : 0;
    case 'industrialize':
      return o.portfolio === 'finance.works' || o.id.includes('industry_up') || o.id.includes('infrastructure_up') ? k : 0;
    case 'reform':
      return o.id === `interior.deals:${d.target}` ? k * 1.5 : 0;
    // spec 0.10.0 min-3: Finance's directives
    case 'free_trade':
      return o.id === 'finance.trade:repeal_corn' || (o.action.type === 'tariff.set' && o.action.level === 'low') ? k : o.action.type === 'tariff.set' && o.action.level === 'high' ? -k * 2 : 0;
    case 'protect_industry':
      return o.id === 'finance.industry:incentive_on' || (o.action.type === 'tariff.set' && o.action.level !== 'low') ? k : o.action.type === 'tariff.set' && o.action.level === 'low' ? -k * 2 : 0;
    // min-3: the Navy forces unequal treaties where it has a stake and a fleet
    case 'open_markets':
      return o.id === 'navy.colonies:open_markets' ? k * 2 : 0;
    default:
      return 0;
  }
  return 0;
}

function pathShift(ctx: Ctx, o: CouncilOption): number {
  const amb = ctx.s.ambitions.player.filter((a) => a.status === 'active').at(-1);
  const path = pathOf(ctx, amb);
  if (!path.length) return 0;
  const k = ctx.bal.cabinet.pathShift;
  for (const step of path) {
    if (step.kind === 'law' && o.id === `interior.deals:${step.law}`) return k;
    if (step.kind === 'build' && o.action.type === 'invest' && o.action.kind === step.investment) return k;
  }
  return 0;
}

/** the rule's pick (no LLM): per portfolio the best score if it reaches the threshold, misjudged by competence */
function rulePicks(ctx: Ctx, id: StateId, opts: CouncilOption[]): { option: CouncilOption; score: number; error: boolean }[] {
  const b = ctx.bal.cabinet;
  const st = ctx.s.states[id];
  const out: { option: CouncilOption; score: number; error: boolean }[] = [];
  for (const p of PORTFOLIO_IDS) {
    const mine = opts.filter((o) => o.portfolio === p);
    if (!mine.length) continue;
    const c = ctx.s.characters[st.cabinet?.ministers[portfolioMinistry(p)] ?? ''];
    const comp = Math.max(1, Math.min(5, c?.competence[MINISTRY_SKILL[portfolioMinistry(p)]] ?? 3));
    const rng = ctx.rng(`council/${id}/${ctx.turn}/${p}`);
    const scored = mine.map((o) => ({ o, true: scoreOption(ctx, id, o) })).map((x) => ({ ...x, seen: x.true * (1 + rng.range(-b.noise[comp - 1], b.noise[comp - 1])) }));
    const best = scored.slice().sort((a, b2) => b2.true - a.true || (a.o.id < b2.o.id ? -1 : 1))[0];
    const seen = scored.slice().sort((a, b2) => b2.seen - a.seen || (a.o.id < b2.o.id ? -1 : 1))[0];
    if (seen.seen < b.ruleThreshold) continue;
    out.push({ option: seen.o, score: seen.seen, error: seen.o.id !== best.o.id && best.true >= b.ruleThreshold });
  }
  return out.sort((a, b2) => b2.score - a.score || (a.option.id < b2.option.id ? -1 : 1));
}

// ------------------------------------------------------------------------------------------- the LLM

/** the briefing the LLM weighs: the state's numbers, the ministers, the options, the directives and the ambition */
export function councilBriefing(ctx: Ctx, id: StateId, opts: CouncilOption[]): string {
  const st = ctx.s.states[id];
  const cab = st.cabinet!;
  const L: string[] = [];
  L.push(`Estado: ${st.name} [${id}], ${ctx.date.month}/${ctx.date.year}. Governo: ${st.government}.`);
  L.push(`Tesouro ${f1(st.treasury)}; receita ${f1(st.income)}/mês; despesa ${f1(st.expenses)}/mês; saldo ${sign(st.income - st.expenses)}/mês; dívida ${f1(st.debt)}.`);
  L.push(`Reserva: o gabinete não gasta abaixo de ${f1(Math.max(0, st.expenses) * ctx.bal.cabinet.reserveMonths)} (${ctx.bal.cabinet.reserveMonths} meses de despesa); pode gastar agora até ${f1(Math.max(0, spendable(ctx, id)))}. Dívida ${ctx.s.settings.cabinetMayBorrow ? 'PERMITIDA pelo governante' : 'NÃO permitida'}.`);
  if (ctx.bal.features.gdp) L.push(gdpLine(ctx, id));
  L.push(`Estabilidade ${Math.round(st.stability)}; legitimidade ${Math.round(st.legitimacy)}; pautas em debate ${openBills(ctx, id).length}/${ctx.bal.politics.bills.max}; em guerra: ${ctx.atWar(id) ? 'sim' : 'não'}.`);
  const movs = st.movements.map((m) => ctx.s.movements[m]).filter((m) => m && !m.dead);
  if (movs.length) L.push(`Movimentos: ${movs.map((m) => `${m.name} (força ${Math.round(m.strength)}, radicalismo ${Math.round(m.radicalism)})`).join('; ')}.`);
  // spec 0.17.0: the groups' grudge against the government and the open threats, in one line
  const sore = (st.politics?.groups ?? [])
    .filter((g) => !g.banned && ((g.grudge ?? 0) >= 40 || g.ladder))
    .sort((a, b) => (b.grudge ?? 0) - (a.grudge ?? 0) || (a.id < b.id ? -1 : 1))
    .slice(0, 4);
  if (sore.length) L.push(`Rancor dos grupos: ${sore.map((g) => `${g.name} ${Math.round(g.grudge ?? 0)}${g.ladder ? ` (${g.ladder.phase === 'threat' ? 'ameaça' : 'em ação'}: ${ladderSteps(g.type)[g.ladder.step - 1]?.name ?? `degrau ${g.ladder.step}`})` : ''}`).join('; ')}.`.slice(0, 220));
  L.push('Ministros:');
  for (const m of MINISTRIES) {
    const c = ctx.s.characters[cab.ministers[m]];
    if (c) L.push(`- ${MINISTRY_PT[m]} (${m}): ${c.name}, competência ${c.competence[MINISTRY_SKILL[m]]}/5, ${CONVICTION_PT[convictionOf(c, m)]}, lealdade ${Math.round(c.loyalty ?? 6)}.`);
  }
  if (cab.directives.length) L.push(`Diretrizes do governante: ${cab.directives.map((d) => directiveText(ctx, d)).join('; ')}.`);
  else {
    const amb = ctx.s.ambitions.player.filter((a) => a.status === 'active').at(-1);
    const path = pathOf(ctx, amb);
    if (amb) L.push(`Sem diretrizes: siga a ambição "${amb.title}"${path.length ? ` (caminho: ${path.map((p) => pathStepText(p)).join('; ')})` : ''}.`);
  }
  L.push('Opções (id: o que é · custo · efeitos · valor do motor 0–100):');
  for (const o of opts) L.push(`- ${o.id}: ${o.label} · ${o.cost ? `custa ${f1(o.cost)}` : o.monthly ? `${sign(o.monthly)}/mês` : 'sem custo em dinheiro'}${o.bill ? ' · abre pauta' : ''} · ${o.effects.join('; ')} · valor ${o.value} · pasta ${PORTFOLIO_PT[o.portfolio]} (${cab.portfolios[o.portfolio]})`);
  return L.join('\n');
}

export function pathStepText(p: NonNullable<GameState['ambitions']['player'][number]['path']>[number]): string {
  switch (p.kind) {
    case 'law':
      return `${LAW_PT[p.law]} no nível ${p.level}`;
    case 'group':
      return `${p.group} com peso ${p.clout}`;
    case 'tech':
      return `tecnologia ${p.tech}`;
    case 'tie':
      return `${p.tie === 'alliance' ? 'aliança' : p.tie === 'guarantee' ? 'garantia' : 'esfera'} com ${p.anyOf.join(' ou ')}`;
    case 'build':
      return `${p.count} × ${investmentName(p.investment)}`;
  }
}

export const DIRECTIVE_PT: Record<DirectiveKind, string> = {
  defeat: 'Vencer',
  pacify: 'Pacificar',
  contain: 'Conter',
  balance_budget: 'Equilibrar o orçamento',
  no_tax_rise: 'Não aumentar impostos',
  expand_fleet: 'Expandir a frota',
  industrialize: 'Industrializar',
  reform: 'Reformar',
  free_trade: 'Livre-comércio',
  protect_industry: 'Proteger a indústria',
  avoid_war: 'Evitar a guerra',
  never_yield: 'Não ceder',
  open_markets: 'Abrir mercados',
};
export function directiveText(ctx: Ctx, d: Directive): string {
  const t = d.target;
  switch (d.kind) {
    case 'defeat':
      return `Vencer ${t ? ctx.stateName(t) : '?'}`;
    case 'pacify':
      return `Pacificar ${t ? ctx.provinceName(t) : '?'}`;
    case 'contain':
      return `Conter ${t ? (ctx.s.movements[t]?.name ?? t) : '?'}`;
    case 'reform':
      return `Reformar: ${t ? LAW_PT[t as keyof typeof LAW_PT] : '?'}${d.level !== undefined ? ` (nível ${d.level})` : ''}`;
    default:
      return DIRECTIVE_PT[d.kind];
  }
}

/** gab-8: the month before the council — the request to the LLM (only the briefing; the options are rebuilt at the meeting) */
function prepare(ctx: Ctx, id: StateId, extraordinary = false): void {
  const cab = ctx.s.states[id].cabinet!;
  const opts = councilOptions(ctx, id);
  const reqId = `cab_${ctx.turn}_${id}`;
  cab.agenda = { id: reqId, turn: ctx.turn, ...(extraordinary ? { extraordinary: true } : {}) };
  // the routine model writes the minutes; with it off, the meeting uses the engine's own (rule-based) minutes
  if (!opts.length || !llmEnabled(ctx) || ctx.s.settings.models.routine === 'off') return;
  ctx.out.llmRequests.push({ id: reqId, fn: 'cabinet.minutes', turn: ctx.turn, payload: { briefing: councilBriefing(ctx, id, opts), model: ctx.s.settings.models.routine } });
}

/** the LLM's answer lands (logged action): kept for the meeting, validated there */
export function intakeMinutes(ctx: Ctx, requestId: string, answer: CouncilLlmAnswer): string {
  const cab = ctx.s.states[ctx.player]?.cabinet;
  if (!cab?.agenda || cab.agenda.id !== requestId) return 'Ata fora de hora: descartada.';
  const decisions = (Array.isArray(answer?.decisions) ? answer.decisions : []).slice(0, 12).map((d) => ({ option: String(d.option ?? ''), priority: Number(d.priority) || 9, ...(d.text ? { text: String(d.text).slice(0, 220) } : {}) }));
  cab.agenda.llm = { strategy: String(answer?.strategy ?? '').slice(0, 400), decisions, disputes: Array.isArray(answer?.disputes) ? answer.disputes.map(String).slice(0, 4) : [] };
  return `Ata do gabinete recebida: ${decisions.length} decisão(ões).`;
}

// ------------------------------------------------------------------------------------------- the meeting

/** an option and the rest of its bundle; ok when the first goes through */
function applyAll(apply: Apply, o: CouncilOption): { ok: boolean; text: string } {
  const r = apply(o.action);
  if (!r.ok) return r;
  const more = (o.more ?? []).map((a) => apply(a)).filter((x) => !x.ok);
  return more.length ? { ok: true, text: `${r.text} (${more.length} obra(s) não começaram: ${more[0].text})` } : r;
}

function newItem(ctx: Ctx, id: StateId, o: CouncilOption, mode: MinutesItem['mode'], options: CouncilOption[], text?: string, error?: boolean): MinutesItem {
  const cab = ctx.s.states[id].cabinet!;
  const m = portfolioMinistry(o.portfolio);
  return { id: `${o.portfolio}`, portfolio: o.portfolio, ministry: m, minister: cab.ministers[m], mode, options, pick: o.id, ...(text ? { text } : {}), ...(error ? { error: true } : {}) };
}

/** gab-6..gab-9: the meeting. Returns the minutes (also stored). */
export function holdCouncil(ctx: Ctx, id: StateId, apply: Apply): CouncilMinutes {
  const b = ctx.bal.cabinet;
  const st = ctx.s.states[id];
  const cab = st.cabinet!;
  const opts = councilOptions(ctx, id);
  const byId = new Map(opts.map((o) => [o.id, o]));
  const llm = cab.agenda?.llm;
  // 1. the picks: the LLM's (only options that exist, one per portfolio) or the rule's
  let picks: { option: CouncilOption; priority: number; text?: string; error?: boolean }[] = [];
  if (llm) {
    const seen = new Set<string>();
    for (const d of llm.decisions.slice().sort((a, c) => a.priority - c.priority)) {
      const o = byId.get(d.option);
      if (!o || seen.has(o.portfolio)) continue;
      if (cab.directives.some((x) => x.kind === 'no_tax_rise') && o.id === 'finance.budget:tax_up') continue;
      seen.add(o.portfolio);
      picks.push({ option: o, priority: d.priority, text: d.text });
    }
  } else picks = rulePicks(ctx, id, opts).map((p, i) => ({ option: p.option, priority: i + 1, error: p.error }));
  // 2. the money: never below the reserve without leave to borrow (gab-11); cut from the lowest priority
  const borrow = !!ctx.s.settings.cabinetMayBorrow;
  let room = borrow ? st.treasury : spendable(ctx, id);
  let net = st.income - st.expenses;
  let slots = ctx.bal.politics.bills.max - openBills(ctx, id).length;
  const kept: typeof picks = [];
  const cut: typeof picks = [];
  for (const p of picks) {
    const o = p.option;
    const money = o.cost;
    const monthlyOk = (o.monthly ?? 0) >= 0 || borrow || net + (o.monthly ?? 0) >= 0 || spendable(ctx, id) > -(net + (o.monthly ?? 0)) * 12;
    // spec 0.11.0: a bill needs a free slot (at most 2 in debate)
    const billOk = !o.bill || slots > 0;
    if (money <= Math.max(0, room) && monthlyOk && billOk) {
      kept.push(p);
      if (o.bill) slots--;
      room -= money;
      net += o.monthly ?? 0;
    } else cut.push(p);
  }
  // 3. the disputes: what a spending minister wanted and the treasury's reserve refused, against an austere Finance
  const fin = ctx.s.characters[cab.ministers.finance];
  const austere = fin && convictionOf(fin, 'finance') === 'austere';
  // only what the minister wants hard enough (score well above the bar), and only when the treasury could pay it at all
  const disputable = cut.filter((p) => portfolioMinistry(p.option.portfolio) !== 'finance' && SPENDING(p.option) && scoreOption(ctx, id, p.option) >= b.ruleThreshold + b.disputeMargin && p.option.cost <= st.treasury && !p.option.bill);
  const disputes = (llm ? disputable.filter((p) => llm.disputes?.includes(p.option.id)) : austere ? disputable : []).slice(0, b.maxDisputes);
  // 4. the minutes
  const minutes: CouncilMinutes = { id: `min_${ctx.turn}_${id}`, turn: ctx.turn, strategy: '', items: [], source: llm ? 'llm' : 'rule', status: 'closed', ...(cab.agenda?.extraordinary ? { extraordinary: true } : {}) };
  for (const p of kept) {
    const o = p.option;
    const mode = cab.portfolios[o.portfolio];
    const m = portfolioMinistry(o.portfolio);
    if (mode === 'auto') {
      // spec 0.20.0 bal-1: the minister's own decision
      const r = ctx.isPlayer(id) ? decide(ctx, { area: describeAction(ctx, o.action)?.area ?? 'eco', who: 'cabinet', by: ctx.s.characters[cab.ministers[m]]?.name, ministry: MINISTRY_PT[m], title: o.label, action: o.action.type }, () => applyAll(apply, o)) : applyAll(apply, o);
      const item = newItem(ctx, id, o, 'done', [o], p.text, p.error);
      item.result = r.text;
      item.decided = r.ok ? 'minister' : 'failed';
      minutes.items.push(item);
      record(ctx, id, m, `${o.label}${r.ok ? '' : ` (não deu: ${r.text})`}`, p.error);
      if (r.ok) partyTrust(ctx, id, ctx.s.characters[cab.ministers[m]]?.party, b.successTrust);
    } else if (mode === 'ask') minutes.items.push(newItem(ctx, id, o, 'ask', [o], p.text, p.error));
    else {
      const alts = opts.filter((x) => x.portfolio === o.portfolio).sort((a, c) => (a.id === o.id ? -1 : c.id === o.id ? 1 : scoreOption(ctx, id, c) - scoreOption(ctx, id, a))).slice(0, 3);
      minutes.items.push(newItem(ctx, id, o, 'advise', alts, p.text, p.error));
    }
  }
  for (const p of disputes) {
    const item = newItem(ctx, id, p.option, 'dispute', [p.option], p.text);
    item.against = cab.ministers.finance;
    minutes.items.push(item);
  }
  // spec 0.10.2 gab-14: what the reserve cut is in the minutes, with its cost and why, and can be approved anyway
  const above = Math.max(0, spendable(ctx, id));
  const months = ctx.bal.cabinet.reserveMonths;
  const reserve = Math.max(0, st.expenses) * months;
  minutes.budget = { treasury: Math.round(st.treasury), reserve: Math.round(reserve), months, expenses: Math.round(Math.max(0, st.expenses)) };
  for (const p of cut.filter((x) => !disputes.includes(x))) {
    record(ctx, id, portfolioMinistry(p.option.portfolio), `Ficou para depois: ${p.option.label} (o tesouro não cobria sem passar da reserva).`);
    const o = p.option;
    const why = o.bill && o.cost <= 0 ? `já há ${ctx.bal.politics.bills.max} pautas em debate` : o.cost > 0 ? `custa ${f1(o.cost)}; o tesouro tem ${f1(st.treasury)}, mas guarda ${f1(reserve)} de reserva (${months} meses de despesa): ${above > 0 ? `sobram só ${f1(above)}` : 'nada sobra'}` : 'o saldo do mês ficaria negativo';
    minutes.items.push(newItem(ctx, id, o, 'deferred', [o], p.text ?? why));
  }
  // spec 0.10.2 gab-13: every minister has a line — a minister with no item gives his word on why
  const withItem = new Set(minutes.items.map((i) => i.ministry));
  minutes.positions = MINISTRIES.filter((m) => !withItem.has(m) && cab.ministers[m]).map((m) => {
    const mine = opts.filter((o) => portfolioMinistry(o.portfolio) === m).map((o) => ({ o, v: scoreOption(ctx, id, o) }));
    mine.sort((a, c) => c.v - a.v || (a.o.id < c.o.id ? -1 : 1));
    const best = mine[0];
    const text = !best ? 'Nada pede ação na pasta neste trimestre.' : `Nada compensa agora: ${best.o.label.charAt(0).toLowerCase()}${best.o.label.slice(1)} fica abaixo do que vale a pena (nota ${Math.round(best.v)} de ${b.ruleThreshold}).`;
    return { ministry: m, minister: cab.ministers[m], text };
  });
  const dirs = cab.directives.map((d) => directiveText(ctx, d));
  minutes.followed = dirs[0] ?? (ctx.s.ambitions.player.filter((a) => a.status === 'active').at(-1)?.title ? `a ambição` : undefined);
  // spec 0.12.0 ses-4: the programs in course, one line each under their ministry
  const programs = programLines(ctx, id);
  if (programs.length) minutes.programs = programs;
  minutes.strategy = llm?.strategy || ruleStrategy(ctx, id, minutes, cut.length > 0);
  minutes.status = minutes.items.some((i) => i.mode !== 'done') ? 'open' : 'closed';
  // the ministers' lines follow the cabinet's order
  minutes.items.sort((a, c) => MINISTRIES.indexOf(a.ministry) - MINISTRIES.indexOf(c.ministry));
  cab.minutes = minutes;
  delete cab.agenda;
  // 5. resignations: a minister whose loyalty fell below the bar leaves now
  for (const m of MINISTRIES) {
    const c = ctx.s.characters[cab.ministers[m]];
    if (c && (c.loyalty ?? b.loyaltyStart) < b.resignBelow) {
      record(ctx, id, m, `${c.name} renuncia à pasta de ${MINISTRY_PT[m]}: perdeu a confiança no governante.`);
      ctx.ticker(`${c.name} renuncia à pasta de ${MINISTRY_PT[m]}.`, { kind: 'state', id }, 2);
      delete (cab.ministers as Partial<Record<Ministry, string>>)[m];
      c.role = 'minister';
      c.loyalty = b.loyaltyStart;
      // the vacancy is filled at once (the resigned man stays at court, but not first in line)
      ensureCabinet(ctx, id);
    }
  }
  const asks = minutes.items.filter((i) => i.mode === 'ask' || i.mode === 'advise' || i.mode === 'dispute').length;
  const done = minutes.items.filter((i) => i.mode === 'done').length;
  if (!minutes.items.length) ctx.ticker('O conselho de ministros se reuniu: nada a decidir.', { kind: 'state', id }, 1);
  else if (!asks) ctx.ticker(done ? `O conselho de ministros decidiu ${done} pauta${done > 1 ? 's' : ''}: veja a ata.` : 'O conselho de ministros se reuniu: veja a ata.', { kind: 'state', id }, 1);
  else ctx.ticker(`Ata do conselho: ${asks} pauta${asks > 1 ? 's' : ''} pede${asks > 1 ? 'm' : ''} a sua decisão até o fim do mês.`, { kind: 'state', id }, 2);
  return minutes;
}

function ruleStrategy(ctx: Ctx, id: StateId, m: CouncilMinutes, short: boolean): string {
  // spec 0.10.0 pib-15: the Finance minister opens with the year's growth
  const gr = ctx.bal.features.gdp ? gdpGrowth(ctx, id) : undefined;
  const growth = gr === undefined ? '' : ` O PIB ${gr >= 0 ? 'cresceu' : 'caiu'} ${String(Math.abs(gr)).replace('.', ',')}% no último ano.`;
  if (!m.items.length) return (short ? 'O tesouro não permite novas despesas sem passar da reserva: o gabinete espera.' : 'Nada pede ação do gabinete neste trimestre.') + growth;
  const atWar = ctx.atWar(id);
  const parts = [atWar ? 'A guerra vem primeiro' : 'Tempo de paz para construir'];
  if (m.followed) parts.push(`, pela diretriz: ${m.followed.toLowerCase()}`);
  if (short) parts.push('; o que passaria da reserva ficou para depois');
  return `${parts.join('')}.${growth}`;
}

/** pib-15: the GDP for the ministers: its size and growth, what the revenue and a mobilization weigh in it */
export function gdpLine(ctx: Ctx, id: StateId): string {
  const st = ctx.s.states[id];
  const gdp = gdpMoney(ctx, id);
  const gr = gdpGrowth(ctx, id);
  const pct = (v: number) => `${String(Math.round(v * 1000) / 10).replace('.', ',')}%`;
  const army = st.expenseBreakdown?.exercito ?? 0;
  const mobil = st.army.mobilized ? army - army / 1.6 : army * 0.6;
  return `PIB ${f1(gdp)} por ano${gr !== undefined ? ` (${gr >= 0 ? '+' : ''}${String(gr).replace('.', ',')}% no último ano)` : ''}; a receita é ${pct((st.income * 12) / Math.max(1, gdp))} do PIB; mobilizar o exército custa ${pct(mobil / Math.max(1, gdp / 12))} do PIB ao mês.`;
}

/** gab-9: the ruler decides an item of the open minutes */
export function decideItem(ctx: Ctx, itemId: string, choice: string, apply: Apply): { ok: boolean; text: string } {
  const b = ctx.bal.cabinet;
  const id = ctx.player;
  const cab = ctx.s.states[id]?.cabinet;
  const min = cab?.minutes;
  if (!min || min.status !== 'open') return { ok: false, text: 'Não há ata aberta.' };
  const item = min.items.find((i) => i.id === itemId);
  if (!item || item.mode === 'done') return { ok: false, text: 'Pauta inexistente.' };
  if (item.decided) return { ok: false, text: 'Essa pauta já foi decidida.' };
  const pick = item.options.find((o) => o.id === item.pick);
  const run = (o: CouncilOption | undefined) => {
    if (!o) return { ok: true, text: 'Nada a fazer.' };
    // the reserve again at the moment of applying (gab-9)
    if (!ctx.s.settings.cabinetMayBorrow && o.cost > 0 && o.cost > ctx.s.states[id].treasury) return { ok: false, text: 'O tesouro não cobre.' };
    return applyAll(apply, o);
  };
  let r: { ok: boolean; text: string };
  if (item.mode === 'ask') {
    if (choice === 'approve') {
      r = run(pick);
      if (r.ok) changeLoyalty(ctx, item.minister, b.approveLoyalty);
    } else {
      r = { ok: true, text: 'Vetado.' };
      changeLoyalty(ctx, item.minister, -b.vetoLoyalty);
    }
  } else if (item.mode === 'deferred') {
    // gab-14: approved anyway, below the reserve (the treasury must still cover it, unless the cabinet may borrow)
    if (choice !== 'approve') return { ok: false, text: 'Escolha inexistente.' };
    r = run(pick ?? item.options[0]);
  } else if (item.mode === 'advise') {
    const o = item.options.find((x) => x.id === choice);
    if (choice !== 'none' && !o) return { ok: false, text: 'Opção inexistente.' };
    r = choice === 'none' ? { ok: true, text: 'Nada a fazer.' } : run(o);
    if (r.ok && o && o.id === item.pick) changeLoyalty(ctx, item.minister, b.approveLoyalty);
  } else {
    // a dispute: the minister who asked, or Finance that refused
    if (choice === 'minister') {
      r = run(pick);
      changeLoyalty(ctx, item.against, -b.arbitrateLoyalty);
    } else {
      r = { ok: true, text: 'O tesouro fica como está.' };
      changeLoyalty(ctx, item.minister, -b.arbitrateLoyalty);
    }
  }
  item.decided = choice;
  item.result = r.text;
  // 0.17.2: the ruler said no (veto, nothing, Finance's side): the minister does not ask for it again for a while
  if (pick && (choice === 'veto' || choice === 'opponent' || (item.mode === 'advise' && choice === 'none'))) ctx.s.states[id].flags[`council_veto:${pick.id}`] = ctx.turn;
  const label = pick?.label ?? item.options[0]?.label ?? '';
  record(ctx, id, item.ministry, `${label}: ${choice === 'veto' ? 'vetado pelo governante' : choice === 'none' ? 'o governante não fez nada' : choice === 'opponent' ? 'o governante deu razão às Finanças' : item.mode === 'deferred' && r.ok ? 'aprovado pelo governante abaixo da reserva' : r.ok ? 'feito' : `não deu (${r.text})`}.`);
  if (!r.ok && item.mode === 'deferred') {
    // a cut that still cannot be paid stays open for another try this month
    delete item.decided;
    delete item.result;
    return r;
  }
  if (min.items.every((i) => i.mode === 'done' || i.decided)) min.status = 'closed';
  return r;
}

// ------------------------------------------------------------------------------------------- directives (gab-10)

export function addDirective(ctx: Ctx, kind: DirectiveKind, target?: string, level?: number): string | null {
  const cab = ctx.s.states[ctx.player]?.cabinet;
  if (!cab) return 'Sem gabinete.';
  if (cab.directives.length >= ctx.bal.cabinet.maxDirectives) return `No máximo ${ctx.bal.cabinet.maxDirectives} diretrizes.`;
  const needs: Partial<Record<DirectiveKind, (t: string) => boolean>> = {
    defeat: (t) => ctx.exists(t) && t !== ctx.player,
    pacify: (t) => ctx.s.provinces[t]?.owner === ctx.player,
    contain: (t) => !!ctx.s.movements[t] && !ctx.s.movements[t].dead && ctx.s.movements[t].state === ctx.player,
    reform: (t) => (LAW_PT as Record<string, string>)[t] !== undefined,
  };
  const check = needs[kind];
  if (check && (!target || !check(target))) return 'Alvo inválido para essa diretriz.';
  if (kind === 'reform' && level !== undefined && (level < 0 || level > lawMax(target as never))) return 'Nível inválido.';
  if (cab.directives.some((d) => d.kind === kind && d.target === target)) return 'Essa diretriz já existe.';
  cab.directives.push({ id: `dir${ctx.s.meta.nextUid++}`, kind, ...(target ? { target } : {}), ...(level !== undefined ? { level } : {}), since: ctx.turn });
  return null;
}

export function removeDirective(ctx: Ctx, id: string): string | null {
  const cab = ctx.s.states[ctx.player]?.cabinet;
  if (!cab) return 'Sem gabinete.';
  const n = cab.directives.length;
  cab.directives = cab.directives.filter((d) => d.id !== id);
  return cab.directives.length === n ? 'Diretriz inexistente.' : null;
}

// ------------------------------------------------------------------------------------------- the month

/** Every month (after the economy): the minutes of last month lapse, the council is prepared and held. */
export function councilMonthly(ctx: Ctx, apply: Apply): void {
  const id = ctx.player;
  const st = ctx.s.states[id];
  if (ctx.s.meta.observer || ctx.s.meta.autopilot || !st?.cabinet || !ctx.exists(id)) return;
  const cab = st.cabinet;
  // what the ruler did not decide in the month of the minutes lapses (gab-6)
  if (cab.minutes?.status === 'open' && ctx.turn > cab.minutes.turn) {
    const left = cab.minutes.items.filter((i) => i.mode !== 'done' && !i.decided);
    for (const i of left) {
      i.decided = 'lapsed';
      if (i.mode !== 'deferred') record(ctx, id, i.ministry, `${i.options.find((o) => o.id === i.pick)?.label ?? 'Pauta'}: caiu sem decisão.`);
    }
    cab.minutes.status = 'closed';
  }
  // extraordinary session: a war declared on us, or bankruptcy, this month
  const struck = Object.values(ctx.s.wars).some((w) => w.startTurn === ctx.turn && w.defenders.includes(id)) || st.flags.defaulted_at === ctx.turn;
  if (struck && cab.nextCouncil > ctx.turn + 1) {
    cab.nextCouncil = ctx.turn + 1;
    prepare(ctx, id, true);
    return;
  }
  if (ctx.turn === cab.nextCouncil - 1 && !cab.agenda) prepare(ctx, id);
  if (ctx.turn >= cab.nextCouncil) {
    if (!cab.agenda) cab.agenda = { id: `cab_${ctx.turn}_${id}`, turn: ctx.turn };
    holdCouncil(ctx, id, apply);
    cab.nextCouncil = ctx.turn + (ctx.s.settings.councilEvery ?? 3);
  }
}
