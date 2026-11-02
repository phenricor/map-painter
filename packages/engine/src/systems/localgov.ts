// Spec 0.30.0 ADM-1..ADM-13 (docs/specs/poder/02-regras.md): the local government of each region a state holds —
// who sits there, how it got there, how it gets along with the center and with the people — and what follows:
// the efficiency of taxes, orders, levies and laws, the regional stability, and the levers of the Interior.
import type { GroupType, LocalGov, LocalGovMode, StateId } from '@mp/shared';
import { CLASS_ESTATE, CLASS_GROUPS, CLASS_IDS } from '@mp/shared';
import type { Ctx } from '../ctx';
import { basketOf, classesOf, statusMix, unhappyOf } from './classes';
import { electorateShare, governors, groupSympathy, legalParties } from './factions';
import { ensurePrograms, ownedIn, progKey, regionPrograms, regionsOf, revenueOf, popShare } from './relief';
import { regionOf, subregionName, subregionOf } from './regions';
import { addGrudge } from './grudge';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

export function localGovOf(ctx: Ctx, owner: StateId, region: string): LocalGov | undefined {
  return ctx.s.power?.localGov[progKey(owner, region)];
}

/** ADM-2: the mode the law gives (a holding on another continent is always appointed) */
export function modeFor(ctx: Ctx, owner: StateId, region: string): LocalGovMode {
  const st = ctx.s.states[owner];
  const cap = st?.capital;
  const any = ownedIn(ctx, owner, region)[0];
  if (cap && any && regionOf(ctx, any) !== regionOf(ctx, cap)) return 'appointed';
  const bur = st?.reforms.bureaucracy ?? 1;
  if (bur <= 0) return 'notables';
  if (bur >= 2 && (st?.reforms.suffrage ?? 0) >= 1 && st?.parliament) return 'elected';
  return 'appointed';
}

/** the loyalties a state's local governments can hold: its legal parties, or its groups (court regimes) */
export function loyaltiesOf(ctx: Ctx, owner: StateId): string[] {
  const st = ctx.s.states[owner];
  if (st?.parliament && st.politics) return legalParties(ctx, owner).map((p) => p.id);
  return (st?.politics?.groups ?? []).filter((g) => !g.banned).map((g) => `group:${g.id}`);
}
export function loyaltyName(ctx: Ctx, owner: StateId, loyalty: string): string {
  const P = ctx.s.states[owner]?.politics;
  if (loyalty.startsWith('group:')) return P?.groups.find((g) => g.id === loyalty.slice(6))?.name ?? 'notáveis';
  return P?.parties.find((p) => p.id === loyalty)?.name ?? loyalty;
}
export function loyaltyColor(ctx: Ctx, owner: StateId, loyalty: string): string {
  const P = ctx.s.states[owner]?.politics;
  if (loyalty.startsWith('group:')) {
    const t = P?.groups.find((g) => g.id === loyalty.slice(6))?.type;
    return GROUP_COLOR[t ?? 'landed'];
  }
  return P?.parties.find((p) => p.id === loyalty)?.color ?? '#8a7a60';
}
const GROUP_COLOR: Record<GroupType, string> = { landed: '#4f7393', clergy: '#5e4f3c', military: '#6b6b6b', capital: '#c9a44e', industry: '#94721f', intelligentsia: '#8daa74', peasantry: '#7d9a4a', workers: '#b8312a' };

/** the loyalties of those who govern (cabinet parties, court groups) */
const govMemo = new WeakMap<Ctx, Map<StateId, Set<string>>>();
export function governingLoyalties(ctx: Ctx, owner: StateId): Set<string> {
  // once per Ctx and state (the government changes at most once a month, before the local governments are read)
  let m = govMemo.get(ctx);
  if (!m) govMemo.set(ctx, (m = new Map()));
  const hit = m.get(owner);
  if (hit) return hit;
  const g = governors(ctx, owner);
  const v = new Set(g.kind === 'cabinet' ? g.parties.map((p) => p.id) : g.groups.map((x) => `group:${x.id}`));
  m.set(owner, v);
  return v;
}

/** ADM-7: the popularity of each loyalty in a region (votes weighed by suffrage and status; court regimes: the
 *  weight of each group among those who count) */
export function regionPopularity(ctx: Ctx, owner: StateId, region: string): Record<string, number> {
  const st = ctx.s.states[owner];
  const P = st?.politics;
  const out: Record<string, number> = {};
  if (!P) return out;
  const pids = ownedIn(ctx, owner, region);
  let pop = 0;
  const cls: Record<string, number> = {};
  let lit = 0;
  let voice = 0;
  for (const pid of pids) {
    const p = ctx.s.provinces[pid];
    const c = classesOf(ctx, pid);
    pop += p.population;
    lit += p.literacy * p.population;
    voice += statusMix(ctx, pid).voice * p.population;
    for (const k of CLASS_IDS) cls[k] = (cls[k] ?? 0) + c[k] * p.population;
  }
  if (pop <= 0) return out;
  lit /= pop;
  voice /= pop;
  const byType = new Map<GroupType, number>();
  for (const k of CLASS_IDS) for (const [g, w] of Object.entries(CLASS_GROUPS[k])) byType.set(g as GroupType, (byType.get(g as GroupType) ?? 0) + ((cls[k] ?? 0) / pop) * (w ?? 0) * (CLASS_ESTATE[k] === 'elite' ? 1 : CLASS_ESTATE[k] === 'middle' ? 0.6 : 0.3));
  if (st.parliament) {
    const suffrage = st.reforms.suffrage ?? 0;
    for (const g of P.groups.filter((x) => !x.banned)) {
      const w = (byType.get(g.type) ?? 0) * electorateShare(suffrage, g.type, lit) * voice;
      const sym = groupSympathy(ctx, owner, g);
      for (const [pid, s] of Object.entries(sym)) out[pid] = (out[pid] ?? 0) + w * s;
    }
  } else {
    for (const g of P.groups.filter((x) => !x.banned)) out[`group:${g.id}`] = (byType.get(g.type) ?? 0) * (0.5 + g.clout / 100);
  }
  const tot = Object.values(out).reduce((a, b) => a + b, 0) || 1;
  for (const k of Object.keys(out)) out[k] = Math.round((out[k] / tot) * 1000) / 1000;
  return out;
}

function topOf(m: Record<string, number>, filter?: (k: string) => boolean): string | undefined {
  return Object.keys(m)
    .filter((k) => !filter || filter(k))
    .sort((a, b) => m[b] - m[a] || (a < b ? -1 : 1))[0];
}

/** ADM-3: who would hold the region under its mode */
function seatFor(ctx: Ctx, owner: StateId, region: string, mode: LocalGovMode): string {
  const pop = regionPopularity(ctx, owner, region);
  const loy = loyaltiesOf(ctx, owner);
  const gov = [...governingLoyalties(ctx, owner)].sort();
  if (mode === 'elected') return topOf(pop) ?? gov[0] ?? loy[0] ?? 'crown';
  if (mode === 'appointed') return gov[0] ?? topOf(pop) ?? loy[0] ?? 'crown';
  // notables: the strongest elite group, or the party its members vote for
  const P = ctx.s.states[owner]?.politics;
  const elite = (P?.groups ?? []).filter((g) => !g.banned && (g.type === 'landed' || g.type === 'clergy' || g.type === 'capital')).sort((a, b) => b.clout - a.clout || (a.id < b.id ? -1 : 1))[0];
  if (!elite) return gov[0] ?? loy[0] ?? 'crown';
  if (!ctx.s.states[owner]?.parliament) return `group:${elite.id}`;
  const sym = groupSympathy(ctx, owner, elite);
  return topOf(sym) ?? gov[0] ?? 'crown';
}

function nextChange(ctx: Ctx, mode: LocalGovMode, owner: StateId, region: string): number {
  const b = ctx.bal.power.localgov;
  const years = mode === 'elected' ? b.electedYears : mode === 'notables' ? b.notablesYears : 0;
  if (!years) return Number.MAX_SAFE_INTEGER;
  // spread the dates over the cycle (deterministic by key)
  let h = 0;
  for (const ch of progKey(owner, region)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ctx.turn + 12 * years - (h % (12 * years));
}

export function aligned(ctx: Ctx, lg: LocalGov): boolean {
  return governingLoyalties(ctx, lg.owner).has(lg.loyalty);
}

function create(ctx: Ctx, owner: StateId, region: string): LocalGov {
  const mode = modeFor(ctx, owner, region);
  const lg: LocalGov = { owner, region, loyalty: seatFor(ctx, owner, region, mode), mode, relCenter: 0, relPop: 0, next: nextChange(ctx, mode, owner, region), since: ctx.turn };
  lg.relCenter = centerTarget(ctx, lg);
  lg.relPop = popTarget(ctx, lg);
  return lg;
}

/** ADM-9 */
function centerTarget(ctx: Ctx, lg: LocalGov): number {
  const b = ctx.bal.power.localgov;
  const prog = regionPrograms(ctx, lg.owner, lg.region);
  let t = aligned(ctx, lg) ? b.centerAligned : b.centerUnaligned;
  if (prog?.dealUntil !== undefined && ctx.turn < prog.dealUntil) t += b.dealRelCenter;
  if (prog?.concession !== undefined) t += b.concessionRelCenter;
  return clamp(t, -100, 100);
}

/** ADM-8 */
function popTarget(ctx: Ctx, lg: LocalGov): number {
  const b = ctx.bal.power.localgov;
  const pop = regionPopularity(ctx, lg.owner, lg.region);
  const prog = regionPrograms(ctx, lg.owner, lg.region);
  let sat = 0;
  let w = 0;
  let foreign = 0;
  const st = ctx.s.states[lg.owner];
  for (const pid of ownedIn(ctx, lg.owner, lg.region)) {
    const p = ctx.s.provinces[pid];
    const bk = basketOf(ctx, pid);
    const cls = classesOf(ctx, pid);
    let s = 0;
    for (const k of CLASS_IDS) s += bk.classes[k] * cls[k];
    sat += s * p.population;
    w += p.population;
    if (st && p.culture !== st.primaryCulture && !st.acceptedCultures.includes(p.culture)) foreign += p.population;
  }
  const avg = w > 0 ? sat / w : 0.6;
  let t = (topOf(pop) === lg.loyalty ? b.popTopLoyalty : 0) + b.popSatisfaction * (avg - 0.6) * 5;
  if (lg.mode === 'elected') t += b.popElected;
  if (lg.mode === 'appointed' && w > 0 && foreign / w > 0.5) t += b.popForeignAppointee;
  if (prog?.concession !== undefined) t += b.concessionRelPop;
  if (prog?.visitUntil !== undefined && ctx.turn < prog.visitUntil) t += b.visitRelPop;
  if (prog?.siegeUntil !== undefined && ctx.turn < prog.siegeUntil) t += b.siegeRelPop;
  return clamp(t, -100, 100);
}

/** monthly: every held region has its local government; scheduled changes happen; relations walk */
export function localGovMonthly(ctx: Ctx): void {
  const b = ctx.bal.power.localgov;
  const all = ctx.s.power.localGov;
  const seen = new Set<string>();
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent' || st.flags.rebel !== undefined) continue;
    const legal = loyaltiesOf(ctx, id);
    for (const region of regionsOf(ctx, id)) {
      const key = progKey(id, region);
      seen.add(key);
      let lg = all[key];
      if (!lg) {
        all[key] = lg = create(ctx, id, region);
        continue;
      }
      const mode = modeFor(ctx, id, region);
      if (mode !== lg.mode) {
        lg.mode = mode;
        lg.loyalty = seatFor(ctx, id, region, mode);
        lg.next = nextChange(ctx, mode, id, region);
        lg.since = ctx.turn;
      } else if (ctx.turn >= lg.next) {
        const before = lg.loyalty;
        lg.loyalty = seatFor(ctx, id, region, mode);
        lg.next = nextChange(ctx, mode, id, region) + (lg.mode === 'elected' ? 0 : 0);
        if (lg.loyalty !== before) lg.since = ctx.turn;
        if (lg.loyalty !== before && ctx.isPlayer(id) && lg.mode === 'elected') ctx.ticker(`${subregionName(ctx, region)}: o governo local passa a ${loyaltyName(ctx, id, lg.loyalty)}.`, undefined, 1, false);
      } else if (lg.loyalty !== 'crown' && !legal.includes(lg.loyalty)) {
        // the party or group was banned or dissolved: the seat is filled again
        lg.loyalty = seatFor(ctx, id, region, mode);
        lg.since = ctx.turn;
      }
      lg.relCenter = r1(clamp(lg.relCenter + (centerTarget(ctx, lg) - lg.relCenter) * b.walk, -100, 100));
      // ADM-8 walks 5% a month; the target (the region's classes and baskets) is read every third month, staggered by
      // region, with the three months' walk at once (the same path, a third of the cost)
      if ((ctx.turn + key.length) % 3 === 0) lg.relPop = r1(clamp(lg.relPop + (popTarget(ctx, lg) - lg.relPop) * (1 - (1 - b.walk) ** 3), -100, 100));
    }
  }
  for (const key of Object.keys(all)) if (!seen.has(key)) delete all[key];
  effCache.delete(ctx);
}

// ---------------------------------------------------------------- ADM-5: efficiency
const effCache = new WeakMap<Ctx, Map<string, number>>();
/** ADM-5: the efficiency of a region's local government (0.3..1) */
export function regionEfficiency(ctx: Ctx, owner: StateId, region: string): number {
  let m = effCache.get(ctx);
  if (!m) effCache.set(ctx, (m = new Map()));
  const key = progKey(owner, region);
  const hit = m.get(key);
  if (hit !== undefined) return hit;
  const lg = localGovOf(ctx, owner, region);
  const b = ctx.bal.power.localgov;
  let v = 0.8;
  if (lg) {
    v = b.effBase + (aligned(ctx, lg) ? b.effAligned : 0) + (b.effCenter * lg.relCenter) / 100 + (b.effPop * lg.relPop) / 100 + (lg.mode === 'appointed' ? b.effAppointed : lg.mode === 'notables' ? b.effNotables : 0);
    v = clamp(v, b.effMin, b.effMax);
  }
  v = Math.round(v * 1000) / 1000;
  m.set(key, v);
  return v;
}
export function efficiency(ctx: Ctx, pid: string): number {
  const p = ctx.s.provinces[pid];
  return regionEfficiency(ctx, p.owner, subregionOf(ctx, pid));
}
/** ADM-5: the state's efficiency weighed by people */
export function stateEfficiency(ctx: Ctx, id: StateId): number {
  let w = 0;
  let t = 0;
  for (const pid of ctx.provincesOf(id)) {
    const p = ctx.s.provinces[pid];
    w += p.population;
    t += p.population * efficiency(ctx, pid);
  }
  return w > 0 ? t / w : 0.8;
}

// ---------------------------------------------------------------- ADM-6, ADM-10..ADM-12
/** ADM-6/ADM-11: what the region's government and the classes add to a province's unrest target */
export function adminUnrest(ctx: Ctx, pid: string): number {
  const b = ctx.bal.power.localgov;
  const p = ctx.s.provinces[pid];
  const lg = localGovOf(ctx, p.owner, subregionOf(ctx, pid));
  return b.forceUnrest * unhappyOf(ctx, pid).force - (lg ? lg.relPop * b.unrestPerRelPop : 0);
}

/** ADM-10: the stability of a region (−100..100) */
export function regionStability(ctx: Ctx, owner: StateId, region: string): number {
  const b = ctx.bal.power.localgov;
  const pids = ownedIn(ctx, owner, region);
  let w = 0;
  let u = 0;
  for (const pid of pids) {
    const p = ctx.s.provinces[pid];
    w += p.population;
    u += p.population * p.unrest;
  }
  const lg = localGovOf(ctx, owner, region);
  const unrest = w > 0 ? u / w : 0;
  const v = b.regionBase - b.regionUnrest * unrest + (lg ? lg.relPop * b.regionRelPop + (aligned(ctx, lg) ? b.regionAligned : -b.regionAligned) : 0);
  return Math.round(clamp(v, -100, 100));
}

/** ADM-12: the regions' part of the national stability */
export function regionsStabilityTerm(ctx: Ctx, id: StateId): number {
  const b = ctx.bal.power.localgov;
  let w = 0;
  let t = 0;
  for (const r of regionsOf(ctx, id)) {
    const sh = popShare(ctx, id, r);
    w += sh;
    t += sh * regionStability(ctx, id, r);
  }
  const avg = w > 0 ? t / w : 40;
  return avg * b.nationalWeight - b.nationalShift;
}

/** ADM-6: the voice of the unsatisfied, weighed by people (it costs legitimacy) */
export function voicePressure(ctx: Ctx, id: StateId): number {
  let w = 0;
  let t = 0;
  for (const pid of ctx.provincesOf(id)) {
    const p = ctx.s.provinces[pid];
    w += p.population;
    t += p.population * unhappyOf(ctx, pid).voice;
  }
  return w > 0 ? t / w : 0;
}

// ---------------------------------------------------------------- ADM-13: the levers
function needRegion(ctx: Ctx, id: StateId, region: string): string | null {
  if (!ownedIn(ctx, id, region).length) return 'Essa região não é sua.';
  if (!localGovOf(ctx, id, region)) return 'A região ainda não tem governo local.';
  return null;
}

export function replaceGovernor(ctx: Ctx, id: StateId, region: string, loyalty: string): { ok: boolean; text: string } {
  const err = needRegion(ctx, id, region);
  if (err) return { ok: false, text: err };
  const lg = localGovOf(ctx, id, region)!;
  if (lg.mode !== 'appointed') return { ok: false, text: lg.mode === 'elected' ? 'O governo local é eleito: só a eleição o troca.' : 'Os notáveis não se demitem: faça um acordo com eles.' };
  if (!loyaltiesOf(ctx, id).includes(loyalty)) return { ok: false, text: 'Lealdade desconhecida.' };
  if (lg.loyalty === loyalty) return { ok: false, text: 'Já é essa a lealdade do governador.' };
  lg.loyalty = loyalty;
  lg.since = ctx.turn;
  lg.relPop = clamp(lg.relPop + ctx.bal.power.localgov.replaceRelPop, -100, 100);
  effCache.delete(ctx);
  return { ok: true, text: `Novo governador em ${subregionName(ctx, region)}: ${loyaltyName(ctx, id, loyalty)}.` };
}

export function dealCost(ctx: Ctx, id: StateId, region: string): number {
  return Math.round(revenueOf(ctx, id) * popShare(ctx, id, region) * ctx.bal.power.localgov.dealCost * 100) / 100;
}
export function dealNotables(ctx: Ctx, id: StateId, region: string): { ok: boolean; text: string } {
  const err = needRegion(ctx, id, region);
  if (err) return { ok: false, text: err };
  const prog = ensurePrograms(ctx, id, region);
  if (prog.dealUntil !== undefined && ctx.turn < prog.dealUntil) return { ok: false, text: 'Já há um acordo em vigor.' };
  const cost = dealCost(ctx, id, region);
  const st = ctx.s.states[id];
  if (st.treasury < cost) return { ok: false, text: `Faltam ${Math.ceil(cost - st.treasury)} no tesouro.` };
  st.treasury = Math.round((st.treasury - cost) * 100) / 100;
  prog.dealUntil = ctx.turn + 12 * ctx.bal.power.localgov.dealYears;
  return { ok: true, text: `Acordo com os notáveis de ${subregionName(ctx, region)}: cooperam com o centro por ${ctx.bal.power.localgov.dealYears} anos (−${cost}); as reformas esperam.` };
}

export function setConcession(ctx: Ctx, id: StateId, region: string, revoke: boolean): { ok: boolean; text: string } {
  const err = needRegion(ctx, id, region);
  if (err) return { ok: false, text: err };
  const prog = ensurePrograms(ctx, id, region);
  const lg = localGovOf(ctx, id, region)!;
  const b = ctx.bal.power.localgov;
  if (!revoke) {
    if (prog.concession !== undefined) return { ok: false, text: 'A região já tem a concessão.' };
    prog.concession = ctx.turn;
    lg.relPop = clamp(lg.relPop + b.concessionRelPop / 2, -100, 100);
    return { ok: true, text: `${subregionName(ctx, region)} recebe privilégios locais: mais aceitação, menos controle do centro.` };
  }
  if (prog.concession === undefined) return { ok: false, text: 'Não há concessão a revogar.' };
  delete prog.concession;
  prog.concessionRevoked = ctx.turn;
  lg.relPop = clamp(lg.relPop + b.revokeRelPop, -100, 100);
  return { ok: true, text: `Os privilégios de ${subregionName(ctx, region)} são revogados: a região se agita.` };
}

export function visitCost(ctx: Ctx, id: StateId, region: string): number {
  return Math.round(revenueOf(ctx, id) * Math.max(0.05, popShare(ctx, id, region)) * ctx.bal.power.localgov.visitCost * 100) / 100;
}
export function officialVisit(ctx: Ctx, id: StateId, region: string): { ok: boolean; text: string } {
  const err = needRegion(ctx, id, region);
  if (err) return { ok: false, text: err };
  const b = ctx.bal.power.localgov;
  const prog = ensurePrograms(ctx, id, region);
  if (prog.lastVisit !== undefined && ctx.turn - prog.lastVisit < 12 * b.visitEveryYears) return { ok: false, text: `Houve uma visita há pouco; a próxima em ${12 * b.visitEveryYears - (ctx.turn - prog.lastVisit)} meses.` };
  const cost = visitCost(ctx, id, region);
  const st = ctx.s.states[id];
  if (st.treasury < cost) return { ok: false, text: `Faltam ${Math.ceil(cost - st.treasury)} no tesouro.` };
  st.treasury = Math.round((st.treasury - cost) * 100) / 100;
  prog.lastVisit = ctx.turn;
  prog.visitUntil = ctx.turn + b.visitMonths;
  return { ok: true, text: `Visita oficial a ${subregionName(ctx, region)}: festa nas ruas por alguns meses (−${cost}).` };
}

export function setSiege(ctx: Ctx, id: StateId, region: string, on: boolean): { ok: boolean; text: string } {
  const err = needRegion(ctx, id, region);
  if (err) return { ok: false, text: err };
  const b = ctx.bal.power.localgov;
  const prog = ensurePrograms(ctx, id, region);
  const st = ctx.s.states[id];
  if (!on) {
    if (prog.siegeUntil === undefined || ctx.turn >= prog.siegeUntil) return { ok: false, text: 'Não há estado de sítio.' };
    delete prog.siegeUntil;
    return { ok: true, text: `Estado de sítio suspenso em ${subregionName(ctx, region)}.` };
  }
  if (st.army.size < 5) return { ok: false, text: 'Não há tropas para impor o sítio.' };
  prog.siegeUntil = ctx.turn + b.siegeMonths;
  const lg = localGovOf(ctx, id, region)!;
  lg.relPop = clamp(lg.relPop + b.siegeRelPop, -100, 100);
  for (const pid of ownedIn(ctx, id, region)) ctx.s.provinces[pid].unrest = Math.max(0, ctx.s.provinces[pid].unrest - b.siegeUnrest);
  for (const g of st.politics?.groups ?? []) if (!g.banned && (g.type === 'peasantry' || g.type === 'workers')) addGrudge(ctx, g, b.siegeGrudge, `estado de sítio em ${subregionName(ctx, region)}`);
  return { ok: true, text: `Estado de sítio em ${subregionName(ctx, region)}: a ordem volta, o rancor fica.` };
}

/** the national term the screens show next to the regions (for the review) */
export function localGovSummary(ctx: Ctx, id: StateId): { regions: number; aligned: number; efficiency: number } {
  const rs = regionsOf(ctx, id);
  let al = 0;
  for (const r of rs) {
    const lg = localGovOf(ctx, id, r);
    if (lg && aligned(ctx, lg)) al++;
  }
  return { regions: rs.length, aligned: al, efficiency: Math.round(stateEfficiency(ctx, id) * 100) / 100 };
}
