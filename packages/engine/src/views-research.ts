// Spec 0.10.2 pes-1..pes-3: what a technology does in the player's country, in the engine's numbers. The tech is
// learned on a copy of the game and the country is measured before and after (GDP, revenue, army, fleet, research,
// stability, literacy, unrest, the industry ceiling, naval reach, capacity); then why it matters now, from the
// player's situation. Reads only: the game itself is never touched.
import type { GameState, StateId } from '@mp/shared';
import { Ctx } from './ctx';
import { completeTech, hasTech, researchPoints, techIndex } from './systems/research';
import { computeEconomy, investmentCost, stateCapacityParts } from './systems/economy';
import { eraOfLevel } from './systems/tech';
import { gdpMoney } from './systems/gdp';
import { militaryStrength } from './systems/rank';
import { navalStrength, reachKm } from './systems/naval';
import { maxIndustryFor } from './systems/tech';
import { rivalsOf } from './systems/rivals';

interface Measure {
  gdp: number;
  income: number;
  research: number;
  army: number;
  navy: number;
  stability: number;
  literacy: number;
  unrest: number;
  maxIndustry: number;
  reach: number;
  capacity: number;
  /** the cost of a railway and of industry works at the capital (techs that cheapen works) */
  railCost: number;
  worksCost: number;
  /** the quality targets the area levels set (25 + 18 a level) */
  armyTarget: number;
  navyTarget: number;
  level: Record<string, number>;
}

function measure(s: GameState, id: StateId): Measure {
  const ctx = new Ctx(s);
  const st = s.states[id];
  computeEconomy(ctx, true, id);
  const provs = ctx.provincesOf(id).map((p) => s.provinces[p]);
  const avg = (f: (p: (typeof provs)[number]) => number) => (provs.length ? provs.reduce((t, p) => t + f(p), 0) / provs.length : 0);
  return {
    gdp: ctx.bal.features.gdp ? gdpMoney(ctx, id) : 0,
    income: st.income,
    research: researchPoints(ctx, id),
    army: militaryStrength(ctx, id),
    navy: navalStrength(ctx, id),
    stability: st.stability,
    literacy: avg((p) => p.literacy) * 100,
    unrest: avg((p) => p.unrest),
    maxIndustry: maxIndustryFor(st.tech.industry),
    reach: reachKm(ctx, id),
    capacity: stateCapacityParts(ctx, id).value * 100,
    railCost: investmentCost(ctx, id, 'railway', st.capital),
    worksCost: investmentCost(ctx, id, 'industry', st.capital),
    armyTarget: 18 * st.tech.military,
    navyTarget: 18 * st.tech.naval,
    level: { ...st.tech },
  };
}

const f1 = (x: number) => (Math.round(x * 10) / 10).toLocaleString('pt-BR');
const sign = (x: number, s: string) => `${x > 0 ? '+' : '−'}${s}`;

/** pes-1/pes-2: the tech learned on a copy — what changes in numbers, and why it matters now */
export function techImpactView(s: GameState, techId: string, id: StateId = s.meta.playerState) {
  const ctx = new Ctx(s);
  const ix = techIndex(ctx);
  const t = ix.byId.get(techId);
  const st = s.states[id];
  if (!t || !st?.research) return undefined;
  const known = hasTech(ctx, id, techId);
  const opens = [...ix.byId.values()].filter((x) => x.requires.includes(techId)).map((x) => x.name);
  if (known) return { id: techId, name: t.name, known: true, changes: [], why: [], opens, headline: undefined, level: undefined };
  const before = structuredClone(s);
  const after = structuredClone(s);
  completeTech(new Ctx(after), id, techId);
  const a = measure(before, id);
  const b = measure(after, id);
  type NumKey = Exclude<keyof Measure, 'level'>;
  const changes: { key: NumKey; label: string; text: string; good: boolean }[] = [];
  const pct = (k: NumKey, label: string, min = 0.1, lowerIsBetter = false) => {
    if (a[k] <= 0) return;
    const d = ((b[k] - a[k]) / a[k]) * 100;
    if (Math.abs(d) >= min) changes.push({ key: k, label, text: sign(d, `${f1(Math.abs(d))}%`), good: lowerIsBetter ? d < 0 : d > 0 });
  };
  const abs = (k: NumKey, label: string, unit: string, min: number, lowerIsBetter = false) => {
    const d = b[k] - a[k];
    if (Math.abs(d) >= min) changes.push({ key: k, label, text: `${sign(d, f1(Math.abs(d)))}${unit}`, good: lowerIsBetter ? d < 0 : d > 0 });
  };
  pct('gdp', 'PIB');
  abs('income', 'receita', ' por mês', 0.05);
  pct('army', 'força do exército', 0.5);
  pct('navy', 'poder naval', 0.5);
  abs('research', 'pesquisa', ' pts/mês', 0.05);
  abs('stability', 'estabilidade', '', 0.5);
  abs('literacy', 'alfabetização média', ' pontos', 0.3);
  abs('unrest', 'agitação média', '', 0.3, true);
  abs('maxIndustry', 'teto de indústria das províncias', '', 0.5);
  abs('reach', 'alcance naval', ' km', 50);
  abs('capacity', 'capacidade do Estado', ' pontos', 0.3);
  pct('railCost', 'custo de uma ferrovia', 0.5, true);
  pct('worksCost', 'custo das obras', 0.5, true);
  abs('armyTarget', 'meta de qualidade do exército', '', 0.3);
  abs('navyTarget', 'meta de qualidade da frota', '', 0.3);
  // the area level it adds to, and the next era of that area (the industry ceiling, the quality targets)
  const area = t.area;
  const AREA: Record<string, string> = { industry: 'indústria', military: 'exército', naval: 'marinha', admin: 'administração' };
  const lv0 = a.level[area] ?? 0;
  const lv1 = b.level[area] ?? 0;
  const nextEra = eraOfLevel(lv1) + 2;
  const level = lv1 > lv0 ? { area: AREA[area] ?? area, from: Math.round(lv0 * 100) / 100, to: Math.round(lv1 * 100) / 100, next: nextEra, toNext: Math.round((nextEra - lv1) * 100) / 100, nextGives: area === 'industry' ? `o teto de indústria das províncias sobe para ${maxIndustryFor(nextEra)}` : undefined } : undefined;
  // pes-2: why it matters now
  const why: string[] = [];
  if (b.maxIndustry > a.maxIndustry) {
    const at = ctx.provincesOf(id).filter((p) => s.provinces[p].industry >= a.maxIndustry).length;
    if (at) why.push(`${at} província${at > 1 ? 's' : ''} sua${at > 1 ? 's' : ''} já ${at > 1 ? 'estão' : 'está'} no teto de indústria (${a.maxIndustry}); esta tecnologia sobe o teto para ${b.maxIndustry}.`);
  }
  if (ctx.atWar(id) && (b.army > a.army * 1.005 || b.navy > a.navy * 1.005)) why.push(`Você está em guerra: ${b.army > a.army * 1.005 ? `o exército fica ${f1(((b.army - a.army) / a.army) * 100)}% mais forte` : `a frota fica ${f1(((b.navy - a.navy) / Math.max(1e-9, a.navy)) * 100)}% mais forte`}.`);
  if (st.income < st.expenses && b.income > a.income + 0.05) why.push(`O tesouro está no vermelho (${f1(st.income - st.expenses)} por mês): esta tecnologia traz ${f1(b.income - a.income)} por mês.`);
  const near = [...new Set([...rivalsOf(ctx, id), ...ctx.neighbors(id)])].filter((x) => ctx.exists(x) && hasTech(ctx, x, techId));
  if (near.length) why.push(`Já a têm: ${near.slice(0, 3).map((x) => ctx.stateName(x)).join(', ')}${near.length > 3 ? ` e mais ${near.length - 3}` : ''}. Por isso ela custa menos para você.`);
  for (const amb of s.ambitions.player.filter((x) => x.status === 'active'))
    for (const m of amb.milestones.filter((x) => !x.achievedOn)) if (JSON.stringify(m.condition).includes(`"${techId}"`)) why.push(`O marco "${m.title}" da sua ambição pede esta tecnologia.`);
  return {
    id: techId,
    name: t.name,
    known: false,
    changes: changes.map(({ label, text, good }) => ({ label, text, good })),
    /** pes-3: the biggest gain, for the "a seguir" line */
    headline: changes.find((c) => c.good) ? `${changes.find((c) => c.good)!.text} ${changes.find((c) => c.good)!.label}` : undefined,
    why,
    opens,
    level,
  };
}
