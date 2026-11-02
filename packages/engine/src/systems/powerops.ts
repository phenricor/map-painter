// Spec 0.30.0 MIN-1..MIN-4 (docs/specs/poder/02-regras.md): the levers of the structures of power as council options
// (the player's ministers pick them at the council; the AI countries' heuristic minister picks the same options each
// quarter) and the one place every such action is applied (the player's, the minister's, the AI's: P-3).
import type { CouncilOption, PlayerAction, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { regionPrograms, regionsOf, ownedIn, revenueOf, popShare, setRelief, setWorks } from './relief';
import { aligned, dealCost, dealNotables, governingLoyalties, localGovOf, officialVisit, replaceGovernor, setConcession, setSiege, visitCost } from './localgov';
import { subregionName } from './regions';
import { foundCharter, makeLoan, setSubsidy, setTariffWar, tradeShare } from './trade';
import { tradeRegionName } from './areas';
import { abandonAmbition, ambitionsOf, declareAmbition, rivalAmbitions } from './ambitions';
import { proposeAccord } from './accords';

const r1 = (v: number) => Math.round(v * 10) / 10;

/** P-3: the one door for the levers of power — the player's actions, the ministers' and the AI's */
export function applyPowerAction(ctx: Ctx, id: StateId, a: PlayerAction): { ok: boolean; text: string } | null {
  switch (a.type) {
    case 'ambition.declare':
      return declareAmbition(ctx, id, a.field, a.area, a.variant ?? 'gain');
    case 'ambition.abandon':
      return abandonAmbition(ctx, id, a.id);
    case 'spheres.propose':
      return proposeAccord(ctx, { from: id, to: a.target, form: a.form, mine: a.mine, theirs: a.theirs, pay: a.pay });
    case 'region.works':
      return setWorks(ctx, id, a.region, a.on);
    case 'region.relief':
      return setRelief(ctx, id, a.region, a.on);
    case 'localgov.replace':
      return replaceGovernor(ctx, id, a.region, a.loyalty);
    case 'localgov.deal':
      return dealNotables(ctx, id, a.region);
    case 'localgov.concession':
      return setConcession(ctx, id, a.region, !!a.revoke);
    case 'localgov.visit':
      return officialVisit(ctx, id, a.region);
    case 'localgov.siege':
      return setSiege(ctx, id, a.region, a.on);
    case 'trade.subsidy':
      return setSubsidy(ctx, id, a.region, a.on, 'subsidy');
    case 'trade.bounty':
      return setSubsidy(ctx, id, a.region, a.on, 'bounty');
    case 'trade.charter':
      return foundCharter(ctx, id, a.region);
    case 'trade.loan':
      return makeLoan(ctx, id, a.to, a.amount);
    case 'trade.tariffWar':
      return setTariffWar(ctx, id, a.target, a.on);
    default:
      return null;
  }
}

function regionAvg(ctx: Ctx, id: StateId, region: string): { poverty: number; unrest: number } {
  let w = 0;
  let pov = 0;
  let un = 0;
  for (const pid of ownedIn(ctx, id, region)) {
    const p = ctx.s.provinces[pid];
    w += p.population;
    pov += (p.poverty ?? 0) * p.population;
    un += p.unrest * p.population;
  }
  return w > 0 ? { poverty: pov / w, unrest: un / w } : { poverty: 0, unrest: 0 };
}

/** MIN-2: the options of the new portfolios for a state, with the engine's value (0..100) */
export function powerOptions(ctx: Ctx, id: StateId): CouncilOption[] {
  const st = ctx.s.states[id];
  if (!st || !ctx.exists(id)) return [];
  const out: CouncilOption[] = [];
  const rev = revenueOf(ctx, id);
  const b = ctx.bal.power;
  const grain = st.economy?.avail?.grain ?? 1;
  const regions = regionsOf(ctx, id);
  // ---- interior.relief
  let bestWorks: { r: string; v: number } | undefined;
  let bestRelief: { r: string; v: number } | undefined;
  for (const r of regions) {
    const prog = regionPrograms(ctx, id, r);
    const { poverty, unrest } = regionAvg(ctx, id, r);
    if (prog?.works === undefined && (poverty >= 35 || unrest >= 35)) {
      const v = Math.min(90, 30 + poverty / 2 + unrest / 3);
      if (!bestWorks || v > bestWorks.v) bestWorks = { r, v };
    }
    if (prog?.works !== undefined && ctx.turn - prog.works >= 24 && poverty < 20)
      out.push({ id: `interior.relief:works_off_${r}`, portfolio: 'interior.relief', label: `Encerrar as obras em ${subregionName(ctx, r)}`, action: { type: 'region.works', region: r, on: false }, cost: 0, monthly: r1(rev * popShare(ctx, id, r) * b.relief.worksCost), value: 38, effects: ['poupa o custo mensal', 'agitação por 6 meses'] });
    if (prog?.relief === undefined && grain < 0.85 && poverty >= 30) {
      const v = Math.min(90, 35 + poverty / 2);
      if (!bestRelief || v > bestRelief.v) bestRelief = { r, v };
    }
    if (prog?.relief !== undefined && grain >= 0.95)
      out.push({ id: `interior.relief:relief_off_${r}`, portfolio: 'interior.relief', label: `Encerrar o socorro em ${subregionName(ctx, r)}`, action: { type: 'region.relief', region: r, on: false }, cost: 0, monthly: r1(rev * popShare(ctx, id, r) * b.relief.reliefCost), value: 36, effects: ['o pão voltou ao mercado', 'poupa o custo mensal'] });
  }
  if (bestWorks)
    out.push({ id: `interior.relief:works_${bestWorks.r}`, portfolio: 'interior.relief', label: `Obras públicas em ${subregionName(ctx, bestWorks.r)}`, action: { type: 'region.works', region: bestWorks.r, on: true }, cost: 0, monthly: -r1(rev * popShare(ctx, id, bestWorks.r) * b.relief.worksCost), value: Math.round(bestWorks.v), effects: ['miséria cai', 'produção +1%', 'agitação −2'] });
  if (bestRelief)
    out.push({ id: `interior.relief:relief_${bestRelief.r}`, portfolio: 'interior.relief', label: `Socorro e subsídio do pão em ${subregionName(ctx, bestRelief.r)}`, action: { type: 'region.relief', region: bestRelief.r, on: true }, cost: 0, monthly: -r1(rev * popShare(ctx, id, bestRelief.r) * b.relief.reliefCost), value: Math.round(bestRelief.v), effects: ['a cesta básica fecha mesmo na escassez'] });
  // ---- interior.localgov
  const gov = [...governingLoyalties(ctx, id)].sort();
  for (const r of regions) {
    const lg = localGovOf(ctx, id, r);
    if (!lg) continue;
    const prog = regionPrograms(ctx, id, r);
    const { unrest } = regionAvg(ctx, id, r);
    if (lg.mode === 'appointed' && !aligned(ctx, lg) && gov[0])
      out.push({ id: `interior.localgov:replace_${r}`, portfolio: 'interior.localgov', label: `Trocar o governador de ${subregionName(ctx, r)}`, action: { type: 'localgov.replace', region: r, loyalty: gov[0] }, cost: 0, value: 48, effects: ['alinha a região ao governo', `relação com a população ${b.localgov.replaceRelPop}`] });
    if (lg.mode === 'notables' && !aligned(ctx, lg) && !(prog?.dealUntil !== undefined && prog.dealUntil > ctx.turn) && st.treasury > dealCost(ctx, id, r) * 2)
      out.push({ id: `interior.localgov:deal_${r}`, portfolio: 'interior.localgov', label: `Acordo com os notáveis de ${subregionName(ctx, r)}`, action: { type: 'localgov.deal', region: r }, cost: dealCost(ctx, id, r), value: 40, effects: [`relação com o centro +${b.localgov.dealRelCenter} por ${b.localgov.dealYears} anos`, 'as reformas esperam'] });
    if (lg.relPop < -20 && !(prog?.lastVisit !== undefined && ctx.turn - prog.lastVisit < 12 * b.localgov.visitEveryYears) && st.treasury > visitCost(ctx, id, r) * 3)
      out.push({ id: `interior.localgov:visit_${r}`, portfolio: 'interior.localgov', label: `Visita oficial a ${subregionName(ctx, r)}`, action: { type: 'localgov.visit', region: r }, cost: visitCost(ctx, id, r), value: Math.round(30 + Math.abs(lg.relPop) / 3), effects: [`relação com a população +${b.localgov.visitRelPop} por ${b.localgov.visitMonths} meses`] });
    if (unrest >= 70 && st.army.size >= 5 && !(prog?.siegeUntil !== undefined && prog.siegeUntil > ctx.turn))
      out.push({ id: `interior.localgov:siege_${r}`, portfolio: 'interior.localgov', label: `Estado de sítio em ${subregionName(ctx, r)}`, action: { type: 'localgov.siege', region: r, on: true }, cost: 0, value: Math.round(45 + (unrest - 70) / 2), effects: [`agitação −${b.localgov.siegeUnrest} já`, `relação com a população ${b.localgov.siegeRelPop}`, 'rancor dos de baixo'] });
    if (lg.relPop < -40 && prog?.concession === undefined)
      out.push({ id: `interior.localgov:concession_${r}`, portfolio: 'interior.localgov', label: `Conceder privilégios a ${subregionName(ctx, r)}`, action: { type: 'localgov.concession', region: r }, cost: 0, value: 34, effects: [`relação com a população +${b.localgov.concessionRelPop}`, `controle do centro ${b.localgov.concessionRelCenter}`] });
  }
  // ---- finance.trade
  const T = ctx.s.power.trade;
  const maxVol = Math.max(1, ...Object.values(T.volume));
  const commercial = new Set(ambitionsOf(ctx, id).filter((a) => a.field === 'commercial').map((a) => a.area.id));
  let bestSub: { r: string; v: number } | undefined;
  for (const tr of ctx.content.tradeRegions) {
    if (T.levers.some((l) => l.by === id && l.kind === 'subsidy' && l.region === tr.id)) continue;
    const sh = tradeShare(ctx, id, tr.id);
    if (!commercial.has(tr.id) && (sh < 0.08 || sh > 0.45)) continue;
    const v = 25 + 40 * ((T.volume[tr.id] ?? 0) / maxVol) + (commercial.has(tr.id) ? 15 : 0);
    if (!bestSub || v > bestSub.v) bestSub = { r: tr.id, v };
  }
  if (bestSub && rev > 5)
    out.push({ id: `finance.trade:subsidy_${bestSub.r}`, portfolio: 'finance.trade', label: `Subsidiar uma linha para ${tradeRegionName(ctx, bestSub.r)}`, action: { type: 'trade.subsidy', region: bestSub.r, on: true }, cost: 0, monthly: -r1(rev * b.trade.subsidyCost), value: Math.round(bestSub.v), effects: [`força comercial +${b.trade.subsidy} na região`] });
  for (const r of commercial)
    if (!T.levers.some((l) => l.by === id && l.kind === 'charter' && l.region === r) && st.treasury > rev * b.trade.charterCapital * 3)
      out.push({ id: `finance.trade:charter_${r}`, portfolio: 'finance.trade', label: `Carta régia: companhia para ${tradeRegionName(ctx, r)}`, action: { type: 'trade.charter', region: r }, cost: r1(rev * b.trade.charterCapital), value: 36, effects: [`força comercial +${b.trade.charterStart} crescendo até +${b.trade.charterMax}`, `falência ${Math.round(b.trade.charterFail * 100)}% ao ano`] });
  // ---- foreign.spheres
  for (const a of ambitionsOf(ctx, id)) {
    const r = rivalAmbitions(ctx, a).find((x) => x.progress > a.progress + 0.3);
    if (!r || a.lostYears < 1) continue;
    out.push({ id: `foreign.spheres:accord_${a.id}`, portfolio: 'foreign.spheres', label: `Propor partilha de ${a.title} a ${ctx.stateName(r.owner)}`, action: { type: 'spheres.propose', target: r.owner, form: 'partition', mine: a.id, theirs: r.id }, cost: 0, value: 45, effects: ['fim da rivalidade se aceitarem', 'relações +20'] });
  }
  return out;
}

/** MIN-4: each quarter the AI countries' minister picks, per portfolio, the best of the same options */
export function aiPowerQuarterly(ctx: Ctx): void {
  if (ctx.date.month % 3 !== 1) return;
  for (const id of ctx.liveStates()) {
    if (ctx.isPlayer(id) && !ctx.s.meta.autopilot && !ctx.s.meta.observer) continue;
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent' || st.flags.rebel !== undefined) continue;
    const best = new Map<string, CouncilOption>();
    for (const o of powerOptions(ctx, id)) {
      if (o.value < 40) continue;
      const cur = best.get(o.portfolio);
      if (!cur || o.value > cur.value) best.set(o.portfolio, o);
    }
    for (const p of [...best.keys()].sort()) {
      const o = best.get(p)!;
      if (o.cost > st.treasury || (o.monthly ?? 0) < -Math.max(0, st.income - st.expenses)) continue;
      applyPowerAction(ctx, id, o.action);
    }
  }
}
