// Technology by eras (docs/03 § 7). Levels: 1.0 = 1840 era; frontier ≈ +1 era every ~13 years.
import type { StateDecision, StateId, TechArea } from '@mp/shared';
import { ERAS, TECH_AREAS } from '@mp/shared';
import { derivedLevel, grantResearch, initialKnown, startResearch } from './research';
import { zonePresence } from './naval';
import type { Ctx } from '../ctx';

/** global frontier level for a year */
export function frontier(year: number, perYear: number): number {
  return 1 + Math.max(0, year - 1840) * perYear;
}

/** era index (0..4) reached by a tech level: thresholds at 1, 2, 3, 4, 5 */
export function eraOfLevel(level: number): number {
  return Math.max(0, Math.min(ERAS.length - 1, Math.floor(level + 1e-9) - 1));
}

export function maxIndustryFor(industryTech: number): number {
  return [4, 5, 6, 8, 10][eraOfLevel(industryTech)];
}

/** creates the research state of a state that has none (new states, old saves) from its area levels */
export function ensureResearch(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  if (!st || st.research) return;
  st.research = { known: initialKnown(ctx, st.tech), current: {}, points: 0 };
  for (const a of TECH_AREAS) st.tech[a] = derivedLevel(ctx, st.research.known, a);
  if (st.tier !== 'insurgent') startResearch(ctx, id);
}

/**
 * Yearly (docs/11 § 8.3): research for new states; isolation, the pressure of a foreign shock, and the AI's choices to
 * open the country and modernize.
 */
export function techYearly(ctx: Ctx): void {
  const rng = ctx.rng('tech');
  const gps = ctx.liveStates().filter((x) => ctx.s.states[x].tier === 'great_power');
  const gpLevel = gps.length ? gps.reduce((t, g) => t + avgLevel(ctx.s.states[g].tech), 0) / gps.length : 1;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent' || st.flags.rebel) continue;
    ensureResearch(ctx, id);
    // last year's pressure fades first, then the black ships add to it (adding first let the decay overwrite it)
    const p = Number(st.flags.modernization_pressure ?? 0);
    if (p > 0) st.flags.modernization_pressure = Math.max(0, Math.round((p - 5) * 10) / 10);
    // black ships: great-power fleets off an isolated coast
    if (st.flags.isolated !== undefined && gps.some((g) => g !== id && [...ctx.seaZonesOf(id)].some((z) => zonePresence(ctx, g, z) > 10))) addPressure(ctx, id, 10);
    if (ctx.isPlayer(id) && !ctx.s.meta.autopilot) continue;
    const pressure = Number(st.flags.modernization_pressure ?? 0);
    if (st.flags.isolated !== undefined) {
      if (pressure >= 50 && rng.chance(0.35)) takeDecision(ctx, id, 'open_country');
      continue;
    }
    const behind = avgLevel(st.tech) < gpLevel - 0.8;
    if (pressure >= 30 && behind && st.treasury > st.income * 6 && rng.chance(0.4)) {
      const options = (['modernize_missions', 'modernize_advisors', 'modernize_arms', 'modernize_arsenal'] as const).filter((d) => !decisionBlocked(ctx, id, d));
      const pick = options[Math.floor(rng.range(0, options.length))];
      if (pick) takeDecision(ctx, id, pick);
    }
  }
}

function avgLevel(t: Record<TechArea, number>): number {
  return (t.industry + t.military + t.naval + t.admin) / 4;
}

/** a foreign shock (defeat by a great power, an unequal treaty, black ships) pushes toward modernization */
export function addPressure(ctx: Ctx, id: StateId, n: number): void {
  const st = ctx.s.states[id];
  if (!st) return;
  st.flags.modernization_pressure = Math.min(100, Number(st.flags.modernization_pressure ?? 0) + n);
}

const DECISION_PT: Record<StateDecision, string> = {
  open_country: 'abre o país ao comércio e às ideias estrangeiras',
  isolate: 'fecha o país ao estrangeiro',
  modernize_missions: 'envia missões de estudo ao exterior',
  modernize_advisors: 'contrata conselheiros estrangeiros',
  modernize_arms: 'compra navios e fuzis no exterior',
  modernize_arsenal: 'funda arsenais e estaleiros modernos',
};

export function decisionBlocked(ctx: Ctx, id: StateId, d: StateDecision): string | null {
  const st = ctx.s.states[id];
  if (!st) return 'Estado inválido.';
  const isolated = st.flags.isolated !== undefined;
  if (d === 'open_country') return isolated ? null : 'O país já está aberto.';
  if (d === 'isolate') return isolated ? 'O país já está fechado.' : st.tier === 'great_power' ? 'Uma grande potência não se isola.' : null;
  if (isolated) return 'Primeiro é preciso abrir o país.';
  // below the pressure floor the court still yields, at double the price and with the clergy in revolt (spec 0.5.0 con-8)
  const last = st.flags[d] as number | undefined;
  if (last !== undefined && ctx.turn - last < 60) return `Feito há pouco; de novo em ${Math.ceil((60 - (ctx.turn - last)) / 12)} ano(s).`;
  const cost = decisionCost(ctx, id, d);
  if (cost > 0 && st.treasury < cost && d !== 'modernize_arms') return `Exige ${cost} no tesouro.`;
  return null;
}

const MODERNIZE: StateDecision[] = ['modernize_missions', 'modernize_advisors', 'modernize_arms', 'modernize_arsenal'];

/** a modernization taken without a foreign shock behind it (pressure below the floor): everything costs double */
export function modernizeDoubled(ctx: Ctx, id: StateId, d: StateDecision): boolean {
  return MODERNIZE.includes(d) && Number(ctx.s.states[id]?.flags.modernization_pressure ?? 0) < ctx.bal.concertPaths.modernizeFloor;
}

function decisionCost(ctx: Ctx, id: StateId, d: StateDecision): number {
  const inc = Math.max(1, ctx.s.states[id].income);
  const k = modernizeDoubled(ctx, id, d) ? ctx.bal.concertPaths.modernizeFactor : 1;
  return Math.round({ open_country: 0, isolate: 0, modernize_missions: inc * 6, modernize_advisors: inc * 4, modernize_arms: inc * 12, modernize_arsenal: inc * 10 }[d] * k);
}

/** What a decision costs, gains and loses, with the numbers takeDecision applies (spec 0.5.0 con-9). */
export function decisionPreview(ctx: Ctx, id: StateId, d: StateDecision): { cost: number; months: number; doubled: boolean; gains: string[]; losses: string[] } {
  const st = ctx.s.states[id];
  const cost = decisionCost(ctx, id, d);
  const months = Math.round(cost / Math.max(1, st.income));
  const doubled = modernizeDoubled(ctx, id, d);
  const k = doubled ? ctx.bal.concertPaths.modernizeFactor : 1;
  const gains: string[] = [];
  const losses: string[] = [];
  const b = ctx.bal.research;
  switch (d) {
    case 'open_country':
      gains.push(`pesquisa volta ao normal (hoje ${Math.round(b.isolatedPoints * 100)}%)`, 'difusão de técnicas estrangeiras', 'pode fundar colônias');
      losses.push('estabilidade −10', 'legitimidade −5');
      break;
    case 'isolate':
      gains.push('estabilidade +10');
      losses.push(`pesquisa −${Math.round((1 - b.isolatedPoints) * 100)}%`, 'difusão de técnicas −80%', 'não funda colônias');
      break;
    default: {
      if (d === 'modernize_arms') gains.push('qualidade do exército +12', 'marinha +10 de qualidade e +4 navios');
      if (d === 'modernize_arsenal') gains.push('indústria da capital +1', 'avanço imediato nas pesquisas naval e militar');
      if (d === 'modernize_missions') gains.push('pontos de pesquisa +40% por 5 anos');
      if (d === 'modernize_advisors') gains.push('tecnologias 30% mais baratas por 5 anos');
      losses.push(d === 'modernize_arms' ? `dívida +${cost} (${months} meses de receita)` : `tesouro −${cost} (${months} meses de receita)`);
      losses.push(`legitimidade −${3 * k}`, `estabilidade −${5 * k}`, `movimento clerical +${ctx.bal.concertPaths.clericalRise * k}${doubled ? ' e revolta do clero' : ''}`);
      if (doubled) losses.push(`tudo dobrado: pressão abaixo de ${ctx.bal.concertPaths.modernizeFloor}`);
    }
  }
  return { cost, months, doubled, gains, losses };
}

/** the clergy rises against a modernization nobody abroad forced: its movement grows and stays strong for years */
function clericalRevolt(ctx: Ctx, id: StateId, rise: number, revolt: boolean): void {
  const st = ctx.s.states[id];
  const b = ctx.bal.concertPaths;
  let mv = st.movements.map((m) => ctx.s.movements[m]).find((m) => m && !m.dead && m.kind === 'clerical');
  if (!mv && revolt) {
    const mid = `${id}.clerical_${ctx.turn}_${ctx.s.meta.nextUid++}`;
    mv = ctx.s.movements[mid] = { id: mid, state: id, name: 'Reação clerical', kind: 'clerical', goal: 'reform', strength: 15, radicalism: 40, supportProvinces: ctx.provincesOf(id).slice(0, 8) };
    st.movements.push(mid);
  }
  for (const m of st.movements) {
    const x = ctx.s.movements[m];
    if (x && !x.dead && x.kind === 'clerical') x.strength = Math.min(100, x.strength + rise);
  }
  if (revolt && mv) (mv.mods ??= []).push({ value: rise, until: ctx.turn + b.clericalModMonths, why: 'modernização sem choque externo' });
}

/** isolation, opening and modernization (docs/11 § 8.3). Returns an error text or null. */
export function takeDecision(ctx: Ctx, id: StateId, d: StateDecision): string | null {
  const why = decisionBlocked(ctx, id, d);
  if (why) return why;
  const st = ctx.s.states[id];
  const cost = decisionCost(ctx, id, d);
  const clampS = (v: number) => Math.max(-100, Math.min(100, v));
  switch (d) {
    case 'open_country':
      delete st.flags.isolated;
      st.stability = clampS(st.stability - 10);
      st.legitimacy = Math.max(0, st.legitimacy - 5);
      break;
    case 'isolate':
      st.flags.isolated = ctx.turn;
      st.stability = clampS(st.stability + 10);
      break;
    default: {
      // the price in money (arms are bought on credit) and in politics: the old order resists
      if (d === 'modernize_arms') st.debt += cost;
      else st.treasury -= cost;
      st.flags[d] = ctx.turn;
      const doubled = modernizeDoubled(ctx, id, d);
      const k = doubled ? ctx.bal.concertPaths.modernizeFactor : 1;
      st.legitimacy = Math.max(0, st.legitimacy - 3 * k);
      st.stability = clampS(st.stability - 5 * k);
      clericalRevolt(ctx, id, ctx.bal.concertPaths.clericalRise * k, doubled);
      // spec 0.7.0 chn-3: self-strengthening ends the banners' decline
      delete st.flags.banner_decline;
      if (d === 'modernize_arms') {
        st.army.quality = Math.min(100, st.army.quality + 12);
        st.navy.quality = Math.min(100, st.navy.quality + 10);
        st.navy.ships += 4;
        // the seller gains influence
        const seller = ctx.liveStates().filter((g) => ctx.s.states[g].tier === 'great_power' && g !== id).sort((a, b) => ctx.relation(id, b) - ctx.relation(id, a) || (a < b ? -1 : 1))[0];
        if (seller && st.tier !== 'great_power') {
          const inf = (st.influence ??= {});
          inf[seller] = Math.min(100, (inf[seller] ?? 0) + 15);
        }
      }
      if (d === 'modernize_arsenal') {
        const cap = ctx.s.provinces[st.capital];
        if (cap && cap.owner === id) cap.industry = Math.min(10, cap.industry + 1);
        grantResearch(ctx, id, 'naval', 0.2);
        grantResearch(ctx, id, 'military', 0.2);
      }
    }
  }
  ctx.chronicle('news', [id], `${st.name} ${DECISION_PT[d]}.`, { decision: d }, d === 'open_country' || d === 'isolate' ? 3 : 2);
  return null;
}

export function doctrineName(d: string): string {
  return { linear: 'linha', rifled: 'raiada', breech: 'retrocarga', modern: 'moderna' }[d] ?? d;
}

export function currentEraName(year: number): string {
  let name = ERAS[0].name;
  for (const e of ERAS) if (year >= e.year) name = e.name;
  return name;
}
