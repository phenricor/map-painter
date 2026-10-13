import { onLeaveThreat } from './internal';
// Spec 0.17.0 Parte B: who governs makes a difference. The leading party of the cabinet carries a program (gov-1) —
// budget, taxes, tariff, the army, the war stance — whose fit is administrative efficiency, and whose line (industrial
// or agrarian, belligerent or pacifist) moves investment, interest, the countryside and the war. Its affinities enter
// the relations and bar a war or an alliance (gov-2). It demands (gov-3), and power wears it (gov-4).
import type { BudgetPriorities, Party, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { baseGroups, lawLevel, partyById, setBanned } from './factions';
import { addGrudge } from './grudge';
import { addCohesion, AXIS_POS, platformOf } from './parties';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const TAX = ['low', 'medium', 'high'] as const;
const TAX_PT: Record<string, string> = { low: 'Baixo', medium: 'Médio', high: 'Alto' };
const BUDGET_PT: Record<keyof BudgetPriorities, string> = { army: 'exército', navy: 'marinha', education: 'educação', infrastructure: 'infraestrutura', industry: 'indústria' };

/** the party that leads the cabinet (none without a chamber) */
export function leadingParty(ctx: Ctx, id: StateId): Party | undefined {
  const cab = ctx.s.states[id]?.parliament?.cabinet;
  return cab?.length ? partyById(ctx, cab[0]) : undefined;
}

export interface Program {
  party: string;
  name: string;
  /** the budget lines it wants high */
  budget: (keyof BudgetPriorities)[];
  tax: 'low' | 'medium' | 'high';
  tariff: number;
  conscription: number;
  war: number;
  /** steps between the program and the state today, by item */
  gaps: { key: string; label: string; want: string; now: string; steps: number }[];
  steps: number;
  /** gov-1: the administrative efficiency the fit gives (+0,05, 0 or −0,05) */
  efficiency: number;
  line: 'industrial' | 'agrarian' | null;
  military: 'belligerent' | 'pacifist' | null;
}

/** Pure: the leading party's program and its fit with the state today (gov-1) */
export function governmentProgram(ctx: Ctx, id: StateId): Program | null {
  const st = ctx.s.states[id];
  const p = leadingParty(ctx, id);
  if (!st || !p) return null;
  const g = ctx.bal.government;
  const pl = platformOf(ctx, id, p);
  const b = p.base;
  const budget: (keyof BudgetPriorities)[] = [];
  if ((b.military ?? 0) >= 0.4 || pl.war >= 1) budget.push('army');
  if ((b.intelligentsia ?? 0) >= 0.4 || (b.workers ?? 0) >= 0.4) budget.push('education');
  if ((b.industry ?? 0) >= 0.4) budget.push('industry');
  if ((b.capital ?? 0) >= 0.4 || (b.landed ?? 0) >= 0.5) budget.push('infrastructure');
  // the tax: the propertied want it low, the workers and radicals high
  const taxWant = (b.workers ?? 0) >= 0.5 || p.ideology === 'socialist' ? 2 : (b.landed ?? 0) + (b.capital ?? 0) >= 0.9 ? 0 : 1;
  const tariff = Math.round(pl.laws.tariff?.[0] ?? lawLevel(ctx, id, 'tariff'));
  const conscription = Math.round(pl.laws.conscription?.[0] ?? lawLevel(ctx, id, 'conscription'));
  const gaps: Program['gaps'] = [];
  for (const k of budget) {
    const now = st.budgetPriorities[k];
    if (now < 2) gaps.push({ key: `budget.${k}`, label: `Orçamento: ${BUDGET_PT[k]}`, want: 'Alto', now: ['Baixo', 'Médio', 'Alto'][now], steps: 2 - now });
  }
  const taxNow = TAX.indexOf(st.taxLevel);
  if (taxNow !== taxWant) gaps.push({ key: 'tax', label: 'Imposto', want: TAX_PT[TAX[taxWant]], now: TAX_PT[st.taxLevel], steps: Math.abs(taxNow - taxWant) });
  const tNow = lawLevel(ctx, id, 'tariff');
  if (tNow !== tariff) gaps.push({ key: 'tariff', label: 'Tarifa', want: String(tariff), now: String(tNow), steps: Math.abs(tNow - tariff) });
  // the efficiency reads the budget and the tax (the tariff is a law, shown apart)
  const fit = gaps.filter((x) => x.key !== 'tariff');
  const steps = fit.reduce((t, x) => t + x.steps, 0);
  const each = fit.every((x) => x.steps <= 1);
  const efficiency = steps >= g.misalignedSteps ? -g.efficiency : each ? g.efficiency : 0;
  const line = (b.industry ?? 0) >= 0.4 || (b.capital ?? 0) >= 0.4 ? 'industrial' : (b.landed ?? 0) >= 0.4 || (b.clergy ?? 0) >= 0.4 ? 'agrarian' : null;
  const military = pl.war >= 1 ? 'belligerent' : pl.war <= -1 ? 'pacifist' : null;
  return { party: p.id, name: p.short, budget, tax: TAX[taxWant], tariff, conscription, war: pl.war, gaps, steps, efficiency, line, military };
}

/** gov-1: the efficiency the program's fit adds (economy.ts adminEfficiency) */
export function programEfficiency(ctx: Ctx, id: StateId): number {
  return governmentProgram(ctx, id)?.efficiency ?? 0;
}
/** gov-1: the economic line on the investors (opportunities.ts) and on the rate (economy.ts interestParts) */
export function programInvestors(ctx: Ctx, id: StateId): number {
  const l = governmentProgram(ctx, id)?.line;
  return l === 'industrial' ? ctx.bal.government.investorsIndustrial : l === 'agrarian' ? -ctx.bal.government.investorsAgrarian : 0;
}
export function programInterest(ctx: Ctx, id: StateId): number {
  return governmentProgram(ctx, id)?.line === 'industrial' ? -ctx.bal.government.interestIndustrial : 0;
}
/** gov-1: the agrarian line calms the countryside (politics.ts unrest, poor provinces) */
export function programRuralCalm(ctx: Ctx, id: StateId): number {
  return governmentProgram(ctx, id)?.line === 'agrarian' ? ctx.bal.government.ruralCalm : 0;
}
/** gov-1: the military line on war exhaustion (war.ts) and on the mobilization (war.ts mobilize) */
export function programExhaustion(ctx: Ctx, id: StateId): number {
  const m = governmentProgram(ctx, id)?.military;
  return m === 'belligerent' ? 1 - ctx.bal.government.exhaustionBelligerent : m === 'pacifist' ? 1 + ctx.bal.government.exhaustionPacifist : 1;
}
/** gov-1: a belligerent government mobilizes cheaper (the mobilized army's extra upkeep × this) */
export function programMobilization(ctx: Ctx, id: StateId): number {
  return governmentProgram(ctx, id)?.military === 'belligerent' ? 1 - ctx.bal.government.mobilization : 1;
}
/** gov-1: a pacifist government's will to answer a call to war is halved (allies.ts callWill) */
export function pacifistGovernment(ctx: Ctx, id: StateId): boolean {
  return governmentProgram(ctx, id)?.military === 'pacifist';
}

/** gov-1: the player decides against the program (budget, tax): the leading party loses trust */
export function againstProgram(ctx: Ctx, id: StateId, before: { budget: BudgetPriorities; tax: string }): void {
  const prog = governmentProgram(ctx, id);
  const st = ctx.s.states[id];
  if (!prog) return;
  const worse =
    prog.budget.some((k) => st.budgetPriorities[k] < before.budget[k]) ||
    Math.abs(TAX.indexOf(st.taxLevel) - TAX.indexOf(prog.tax)) > Math.abs(TAX.indexOf(before.tax as never) - TAX.indexOf(prog.tax));
  if (!worse) return;
  const p = partyById(ctx, prog.party);
  if (p) p.trust = clamp(p.trust + ctx.bal.government.againstProgram, 0, 100);
}

// ------------------------------------------------------------------------------------------------ gov-2

/** gov-2: the leading party's affinity toward another state (−30..30), 0 without a chamber */
export function governmentAffinity(ctx: Ctx, id: StateId, other: StateId): number {
  const p = leadingParty(ctx, id);
  return p ? platformOf(ctx, id, p).affinity[other] ?? 0 : 0;
}

/** gov-2: the leading party bars a war on a friend, or an alliance with a foe (a reason, or null) */
export function affinityBlock(ctx: Ctx, from: StateId, to: StateId, action: 'declare_war' | 'alliance'): string | null {
  const st = ctx.s.states[from];
  const p = leadingParty(ctx, from);
  if (!st?.parliament || !p) return null;
  const a = platformOf(ctx, from, p).affinity[to] ?? 0;
  const lim = ctx.bal.government.affinityBlock;
  const name = ctx.s.states[to]?.name ?? to;
  if (action === 'declare_war' && a >= lim) return `${p.short} não aceitam guerra contra ${name} (afinidade +${Math.round(a)}).`;
  if (action === 'alliance' && a <= -lim) return `${p.short} não aceitam aliança com ${name} (afinidade ${Math.round(a)}).`;
  return null;
}

// ------------------------------------------------------------------------------------------------ gov-4

/** gov-4: the election's factor for the cabinet's wear in power */
export function fatigueFactor(ctx: Ctx, p: Party): number {
  const g = ctx.bal.government;
  return Math.max(g.fatigueFloor, 1 - g.fatiguePerYear * Math.max(0, (p.fatigue ?? 0) - g.fatigueFrom));
}

/** gov-4: the player prefers a party — the opposed families resent it, the abandoned one more */
export function preferParty(ctx: Ctx, id: StateId, pid: string | undefined): void {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!P) return;
  const g = ctx.bal.government;
  const prev = P.preferred ? partyById(ctx, P.preferred) : undefined;
  if (prev && prev.id !== pid) {
    prev.trust = clamp(prev.trust + g.abandonTrust, 0, 100);
    for (const gr of baseGroups(ctx, id, prev.id)) gr.grudge = clamp((gr.grudge ?? 0) + g.abandonGrudge, 0, 100);
    ctx.chronicle('news', [id], `${st.name}: o governo deixa de apoiar ${prev.name}, que se diz traído.`, { party: prev.id }, 2);
  }
  const np = pid ? partyById(ctx, pid) : undefined;
  if (np && np.id !== prev?.id)
    for (const o of P.parties) {
      if (o.id === np.id || o.banned) continue;
      if (Math.abs(AXIS_POS[o.ideology] - AXIS_POS[np.ideology]) >= 3) {
        o.trust = clamp(o.trust + g.preferOpposedTrust, 0, 100);
        for (const gr of baseGroups(ctx, id, o.id)) gr.grudge = clamp((gr.grudge ?? 0) + g.preferOpposedGrudge, 0, 100);
      }
    }
  P.preferred = pid;
}

/** yearly: the leading party wears in power; a party four years out starts afresh */
export function governmentYearly(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const cab = st.parliament?.cabinet ?? [];
  for (const p of st.politics?.parties ?? []) {
    if (p.banned) continue;
    if (cab[0] === p.id) {
      p.fatigue = (p.fatigue ?? 0) + 1;
      p.outSince = undefined;
    } else {
      p.outSince ??= ctx.turn;
      if (ctx.turn - p.outSince >= ctx.bal.government.fatigueReset * 12) p.fatigue = 0;
    }
  }
  if (!ctx.isPlayer(id)) aiPartiesYearly(ctx, id);
}

/** spec 0.17.0 ai-2: the AI's fixed rules — it backs the party closest to the government and changes it after ten
 *  years of wear; with a restrictive association law it bans one party a year from outside the government's family
 *  (it loses its seats, its base takes a grudge, its strength goes to the family's movement) */
function aiPartiesYearly(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const P = st.politics;
  const lead = leadingParty(ctx, id);
  if (!P || !lead || !st.parliament) return;
  const legal = P.parties.filter((p) => !p.banned);
  const seats = (p: Party) => st.parliament!.seats[p.id] ?? 0;
  const near = (a: Party, b: Party) => Math.abs(AXIS_POS[a.ideology] - AXIS_POS[b.ideology]);
  if (!P.preferred || !legal.some((p) => p.id === P.preferred)) P.preferred = lead.id;
  else if (P.preferred === lead.id && (lead.fatigue ?? 0) >= ctx.bal.government.aiChangeAfter) {
    const next = legal.filter((p) => p.id !== lead.id && seats(p) > 0).sort((a, b) => near(a, lead) - near(b, lead) || seats(b) - seats(a) || (a.id < b.id ? -1 : 1))[0];
    if (next) preferParty(ctx, id, next.id);
  }
  if (lawLevel(ctx, id, 'association') > ctx.bal.government.aiBanAssociation) return;
  const target = legal
    .filter((p) => !st.parliament!.cabinet.includes(p.id) && near(p, lead) >= 3 && seats(p) > 0)
    .sort((a, b) => seats(b) - seats(a) || (a.id < b.id ? -1 : 1))[0];
  if (!target) return;
  setBanned(ctx, id, { party: target.id }, true, true);
  for (const g of baseGroups(ctx, id, target.id)) addGrudge(ctx, g, ctx.bal.government.aiBanGrudge, `${target.short} proibidos`);
  ctx.s.stats.aiBans = (ctx.s.stats.aiBans ?? 0) + 1;
  ctx.chronicle('reform', [id], `${st.name}: o governo proíbe ${target.name}.`, { party: target.id }, st.tier === 'great_power' ? 2 : 1);
}

/** gov-3: a demand met or missed moves the party's trust and cohesion */
export function demandOutcome(ctx: Ctx, id: StateId, by: string, met: boolean): void {
  const g = ctx.bal.government;
  const p = partyById(ctx, by);
  if (!p) return;
  if (met) {
    p.trust = clamp(p.trust + g.demandMetTrust, 0, 100);
    addCohesion(ctx, p, g.demandMetCohesion);
    p.missed = 0;
  } else {
    p.trust = clamp(p.trust + g.demandMissedTrust, 0, 100);
    addCohesion(ctx, p, g.demandMissedCohesion);
    for (const gr of baseGroups(ctx, id, p.id)) gr.grudge = clamp((gr.grudge ?? 0) + g.demandMissedGrudge, 0, 100);
    p.missed = (p.missed ?? 0) + 1;
  }
}

// ------------------------------------------------------------------------------------------------ gov-3

const BUDGET_KEYS: (keyof BudgetPriorities)[] = ['army', 'navy', 'education', 'infrastructure', 'industry'];

/** gov-3 (monthly, the player): the leading party's budget and foreign demands, met or missed, and its threat to leave */
export function governmentAsks(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  const P = st.politics;
  const g = ctx.bal.government;
  if (!P) return;
  const lead = leadingParty(ctx, id);
  P.asks = (P.asks ?? []).filter((a) => a.by === lead?.id);
  for (const a of P.asks.slice()) {
    const met = a.kind === 'budget' ? st.budgetPriorities[a.key as keyof BudgetPriorities] === 2 : a.action === 'alliance' ? ctx.hasTreaty(id, a.target!, 'alliance') : !ctx.hasTreaty(id, a.target!, 'alliance');
    if (met) {
      demandOutcome(ctx, id, a.by, true);
      ctx.ticker(`${partyById(ctx, a.by)?.short ?? ''} comemora: a exigência foi atendida.`, { kind: 'state', id }, 1);
    } else if (ctx.turn >= a.until) {
      demandOutcome(ctx, id, a.by, false);
      ctx.chronicle('news', [id], `${partyById(ctx, a.by)?.name ?? ''} perde a paciência: ${askText(ctx, a)} não veio.`, {}, 2);
    } else continue;
    P.asks = P.asks.filter((x) => x !== a);
  }
  if (lead && ctx.date.month === 1) {
    const prog = governmentProgram(ctx, id);
    if (prog && !P.asks.some((a) => a.kind === 'budget')) {
      const key = BUDGET_KEYS.find((k) => prog.budget.includes(k) && st.budgetPriorities[k] < 2);
      if (key) P.asks.push({ by: lead.id, kind: 'budget', key, until: ctx.turn + g.demandMonths });
    }
    if (!P.asks.some((a) => a.kind === 'foreign')) {
      const aff = Object.entries(platformOf(ctx, id, lead).affinity).sort((x, y) => (y[1] ?? 0) - (x[1] ?? 0) || (x[0] < y[0] ? -1 : 1));
      const friend = aff.find(([x, v]) => (v ?? 0) >= g.affinityBlock && ctx.exists(x) && !ctx.hasTreaty(id, x, 'alliance') && !ctx.atWarWith(id, x));
      const foe = aff.reverse().find(([x, v]) => (v ?? 0) <= -20 && ctx.exists(x) && ctx.hasTreaty(id, x, 'alliance'));
      if (foe) P.asks.push({ by: lead.id, kind: 'foreign', action: 'break', target: foe[0], until: ctx.turn + g.demandMonths });
      else if (friend) P.asks.push({ by: lead.id, kind: 'foreign', action: 'alliance', target: friend[0], until: ctx.turn + g.demandMonths });
    }
  }
  // the threat to leave: two missed in a row with little trust; after the deadline, it goes
  if (P.leaveThreat) {
    const p = partyById(ctx, P.leaveThreat.party);
    if (!p || !st.parliament?.cabinet.includes(p.id) || p.trust >= g.leaveTrust) P.leaveThreat = undefined;
    else if (ctx.turn >= P.leaveThreat.until) {
      st.parliament.cabinet = st.parliament.cabinet.filter((x) => x !== p.id);
      p.missed = 0;
      P.leaveThreat = undefined;
      ctx.chronicle('news', [id], `${st.name}: ${p.name} cumpre a ameaça e deixa o gabinete.`, { party: p.id }, 3);
      ctx.ticker(`${p.short} deixam o gabinete: as exigências não foram atendidas.`, { kind: 'state', id }, 3, true);
    }
  } else
    for (const p of st.politics?.parties ?? []) {
      if ((p.missed ?? 0) >= g.leaveMissed && p.trust < g.leaveTrust && st.parliament?.cabinet.includes(p.id)) {
        P.leaveThreat = { party: p.id, until: ctx.turn + g.leaveMonths };
        ctx.ticker(`${p.short} ameaçam deixar o gabinete em ${g.leaveMonths} meses: duas exigências vencidas e pouca confiança.`, { kind: 'state', id }, 3, true);
        onLeaveThreat(ctx, id, p);
        break;
      }
    }
}

export function askText(ctx: Ctx, a: NonNullable<NonNullable<ReturnType<Ctx['state']>['politics']>['asks']>[number]): string {
  if (a.kind === 'budget') return `orçamento alto para ${BUDGET_PT[a.key as keyof BudgetPriorities] ?? a.key}`;
  const name = ctx.s.states[a.target!]?.name ?? a.target;
  return a.action === 'alliance' ? `uma aliança com ${name}` : `romper a aliança com ${name}`;
}
