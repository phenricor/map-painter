// Spec 0.30.0 COM-1..COM-8 (docs/specs/poder/02-regras.md): trade regions made of sea zones; the volume of each comes
// from the production of its provinces; each country's share comes from concrete factors (its industry, its presence,
// its fleet and ports, its treaties, the sea, its levers, the tariffs it meets); the share times the volume times the
// margin is its trade income. Quarterly; levers and events yearly. Pure computations, deterministic draws.
import type { StateId, TradeLever } from '@mp/shared';
import type { Ctx } from '../ctx';
import { continentOf, tradeRegionZones, zoneTrade, tradeRegionName } from './areas';
import { provinceVa } from './gdp';
import { treatyPortsOf } from './colonial';
import { baseZones, coaledZones } from './naval';
import { revenueOf } from './relief';
import { knownTechs } from './research';
import { grantCb } from './diplomacy';

const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 10000) / 10000;

// ---------------------------------------------------------------- COM-1: which region each province trades in
/** COM-1: coastal provinces trade in their zone's region; inland ones in the region of the nearest port reachable by
 *  the owner's railways (any distance) or by land (up to `inlandHops`) */
export function assignTradeRegions(ctx: Ctx): void {
  const b = ctx.bal.power.trade;
  const out: Record<string, string> = {};
  const ids = ctx.provinceIds();
  const coastal = (pid: string) => {
    const z = ctx.s.provinces[pid]?.seaZone;
    return z ? zoneTrade(ctx, z) : undefined;
  };
  for (const pid of ids) {
    const c = coastal(pid);
    if (c) out[pid] = c;
  }
  const rails = new Map<StateId, Set<string>>();
  for (const pid of ids) {
    if (out[pid]) continue;
    const owner = ctx.s.provinces[pid].owner;
    if (!rails.has(owner)) rails.set(owner, ctx.exists(owner) ? ctx.railNet(owner) : new Set());
    const rail = rails.get(owner)!;
    // breadth-first, the owner's land first (rail hops are free), then anyone's within the hop limit
    const seen = new Set([pid]);
    let frontier: { p: string; hops: number }[] = [{ p: pid, hops: 0 }];
    let found: string | undefined;
    while (frontier.length && !found) {
      const next: { p: string; hops: number }[] = [];
      for (const f of frontier.sort((a, b2) => (a.p < b2.p ? -1 : 1))) {
        const c = coastal(f.p);
        if (c && f.p !== pid) {
          found = c;
          break;
        }
        for (const n of ctx.adjacency(f.p)) {
          if (seen.has(n)) continue;
          const free = rail.has(f.p) && rail.has(n);
          const hops = f.hops + (free ? 0 : 1);
          if (hops > b.inlandHops) continue;
          seen.add(n);
          next.push({ p: n, hops });
        }
      }
      frontier = next;
    }
    if (found) out[pid] = found;
  }
  ctx.s.power.trade.regionOf = out;
}

export function tradeRegionOf(ctx: Ctx, pid: string): string | undefined {
  return ctx.s.power?.trade.regionOf[pid];
}

// ---------------------------------------------------------------- COM-2..COM-5
const TARIFF_LEVEL: Record<string, number> = { low: 0, medium: 1, high: 2, closed: 3 };
function openness(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  const o = ctx.bal.power.trade.openness;
  const base = o[(st?.tariffLevel ?? 'medium') as keyof typeof o] ?? o.medium;
  return st?.flags.blockaded !== undefined ? base * ctx.bal.power.trade.blockadeOpenness : base;
}

/** the margin of the year (COM-4): falls with freight and the telegraph */
export function tradeMargin(ctx: Ctx): number {
  const b = ctx.bal.power.trade;
  const t = Math.max(0, Math.min(1, (ctx.date.year - 1840) / 60));
  const tele = ctx.s.power.trade.events.includes('telegraph') ? b.telegraphCut : 0;
  return b.marginStart + (b.marginEnd - b.marginStart) * t - tele;
}

export interface ForceParts {
  industry: number;
  presence: number;
  fleet: number;
  treaties: number;
  sea: number;
  levers: number;
  tariffs: number;
  total: number;
}

interface RegionBook {
  volume: number;
  va: Map<StateId, number>;
  provinces: string[];
}

function regionBooks(ctx: Ctx): Map<string, RegionBook> {
  const of = ctx.s.power.trade.regionOf;
  const out = new Map<string, RegionBook>();
  for (const r of ctx.content.tradeRegions) out.set(r.id, { volume: 0, va: new Map(), provinces: [] });
  for (const pid of Object.keys(of).sort()) {
    const book = out.get(of[pid]);
    const p = ctx.s.provinces[pid];
    if (!book || !p || !ctx.exists(p.owner)) continue;
    const v = provinceVa(ctx, pid);
    const va = v.base.total * v.drag;
    book.provinces.push(pid);
    book.va.set(p.owner, (book.va.get(p.owner) ?? 0) + va);
    book.volume += va * openness(ctx, p.owner);
  }
  // COM-8: the reefer ship feeds the Plata
  if (ctx.s.power.trade.events.includes('reefer')) {
    const pl = out.get('plata');
    if (pl) pl.volume *= 1 + ctx.bal.power.trade.reeferVolume;
  }
  return out;
}

/** COM-3: the force of each country in a region, with its parts */
export function regionForces(ctx: Ctx, region: string, books = regionBooks(ctx)): Map<StateId, ForceParts> {
  const b = ctx.bal.power.trade;
  const book = books.get(region);
  const out = new Map<StateId, ForceParts>();
  if (!book) return out;
  const zones = new Set(tradeRegionZones(ctx, region));
  const vaTot = [...book.va.values()].reduce((a, x) => a + x, 0) || 1;
  const states = ctx.liveStates().filter((id) => ctx.s.states[id].tier !== 'insurgent' && ctx.s.states[id].flags.rebel === undefined && ctx.provincesOf(id).length > 0);
  let maxInd = 1;
  let maxShips = 1;
  for (const id of states) {
    maxInd = Math.max(maxInd, ctx.industryTotal(id));
    maxShips = Math.max(maxShips, ctx.s.states[id].navy.ships);
  }
  // the owners' tariff wall, weighed by their production in the region
  let wall = 0;
  for (const [o, va] of book.va) wall += (TARIFF_LEVEL[ctx.s.states[o]?.tariffLevel ?? 'medium'] ?? 1) * (va / vaTot);
  const owners = [...book.va.keys()];
  const tw = ctx.s.power.trade.tariffWars;
  const levers = ctx.s.power.trade.levers.filter((l) => l.region === region || l.kind === 'loan');
  // the navies present (a base in the region's zones)
  const navies = new Map<StateId, number>();
  for (const id of states) {
    const st = ctx.s.states[id];
    if (st.navy.ships <= 0) continue;
    let present = false;
    for (const z of baseZones(ctx, id))
      if (zones.has(z)) {
        present = true;
        break;
      }
    if (present) navies.set(id, st.navy.ships * (0.5 + st.navy.quality / 100));
  }
  const topNavy = [...navies.entries()].sort((a, c) => c[1] - a[1] || (a[0] < c[0] ? -1 : 1))[0]?.[0];
  for (const id of states) {
    const st = ctx.s.states[id];
    const presence = (book.va.get(id) ?? 0) / vaTot;
    const hasPort = ctx.provincesOf(id).some((p) => ctx.s.provinces[p].port);
    const reach = presence > 0 ? 1 : hasPort ? 0.5 : 0;
    const techRel = Math.min(1, knownTechs(ctx, id).size / 60);
    const industry = reach * b.wIndustry * (ctx.industryTotal(id) / maxInd) * (1 + techRel);
    const ports = book.provinces.filter((p) => ctx.s.provinces[p].owner === id && ctx.s.provinces[p].port && ctx.s.provinces[p].development >= 10).length;
    const fleet = (reach > 0 ? b.wFleet * (st.navy.ships / maxShips) : 0) + b.wPort * ports;
    let treaties = 0;
    for (const t of ctx.treatiesOf(id)) if (t.type === 'customs_union' && t.members.some((m) => m !== id && owners.includes(m))) treaties += b.wTreaty;
    treaties = Math.min(b.wTreatyMax, treaties) + b.wTreatyPort * treatyPortsOf(ctx, id).filter((p) => book.provinces.includes(p)).length;
    const sea = topNavy === id ? b.wSea : 0;
    let lev = 0;
    for (const l of levers) {
      if (l.by !== id) continue;
      if (l.kind === 'subsidy') lev += b.subsidy;
      else if (l.kind === 'bounty') lev += b.bounty;
      else if (l.kind === 'charter') lev += Math.min(b.charterMax, b.charterStart + ((b.charterMax - b.charterStart) * (ctx.turn - l.since)) / (12 * b.charterYears));
      else if (l.kind === 'loan' && l.to && owners.includes(l.to)) lev += Math.min(b.loanMax, (b.loanPer1000 * (l.amount ?? 0)) / 1000);
    }
    for (const x of ctx.s.power.trade.boosts) if (x.by === id && x.region === region && x.until > ctx.turn) lev += x.force;
    if (presence === 0) {
      for (const z of coaledZones(ctx, id))
        if (zones.has(z)) {
          lev += b.coaling;
          break;
        }
    }
    // COM-8: Suez brings the Indian Ocean and China within reach of the European navies
    if (ctx.s.power.trade.events.includes('suez') && (region === 'india' || region === 'south_china' || region === 'china_coast' || region === 'malacca') && st.navy.ships > 0 && continentOf(ctx, id) === 'europe') lev += b.suezForce;
    let total = industry + presence * b.wPresence + fleet + treaties + sea + lev;
    let tariffs = 0;
    if (presence < 1) {
      const cut = total * (1 - presence) * Math.min(0.9, b.tariffDrag * wall);
      tariffs -= cut;
      total -= cut;
    }
    for (const w of tw) {
      const other = w.a === id ? w.b : w.b === id ? w.a : undefined;
      if (!other) continue;
      const cut = total * b.tariffWarCut * ((book.va.get(other) ?? 0) / vaTot);
      tariffs -= cut;
      total -= cut;
    }
    if (total < b.minForce) continue;
    out.set(id, { industry: r2(industry), presence: r2(presence * b.wPresence), fleet: r2(fleet), treaties: r2(treaties), sea: r2(sea), levers: r2(lev), tariffs: r2(tariffs), total: r2(total) });
  }
  return out;
}

/** COM-2..COM-5, quarterly: volumes, shares and incomes */
export function tradeQuarterly(ctx: Ctx): void {
  const T = ctx.s.power.trade;
  if (!Object.keys(T.regionOf).length) assignTradeRegions(ctx);
  const books = regionBooks(ctx);
  const margin = tradeMargin(ctx);
  const b = ctx.bal.power.trade;
  const income: Record<StateId, number> = {};
  for (const r of ctx.content.tradeRegions) {
    const book = books.get(r.id)!;
    T.volume[r.id] = r2(book.volume);
    const forces = regionForces(ctx, r.id, books);
    const tot = [...forces.values()].reduce((a, f) => a + f.total, 0);
    const shares: Record<StateId, number> = {};
    for (const [id, f] of [...forces.entries()].sort((a, c) => (a[0] < c[0] ? -1 : 1))) shares[id] = tot > 0 ? r4(f.total / tot) : 0;
    T.shares[r.id] = shares;
    for (const [id, sh] of Object.entries(shares)) income[id] = (income[id] ?? 0) + sh * book.volume * margin * (sh >= b.dominance ? 1 + b.dominanceIncome : 1);
  }
  for (const k of Object.keys(income)) income[k] = r2(income[k]);
  T.income = income;
}

/** COM-4: the monthly trade income of a state (the quarterly figure is a monthly rate) */
export function tradeIncome(ctx: Ctx, id: StateId): number {
  return ctx.s.power?.trade.income[id] ?? 0;
}
export function tradeShare(ctx: Ctx, id: StateId, region: string): number {
  return ctx.s.power?.trade.shares[region]?.[id] ?? 0;
}
/** COM-5: who dominates a region (≥ the dominance share), if anyone */
export function dominantIn(ctx: Ctx, region: string): StateId | undefined {
  const sh = ctx.s.power?.trade.shares[region] ?? {};
  return Object.keys(sh)
    .sort()
    .find((id) => sh[id] >= ctx.bal.power.trade.dominance);
}
/** COM-5: the regions a state dominates */
export function dominatedBy(ctx: Ctx, id: StateId): string[] {
  return ctx.content.tradeRegions.map((r) => r.id).filter((r) => dominantIn(ctx, r) === id);
}
/** COM-5: the acceptance bonus a dominant trader gets with the owners of its regions */
export function dominanceAcceptance(ctx: Ctx, from: StateId, to: StateId): number {
  const T = ctx.s.power?.trade;
  if (!T) return 0;
  for (const r of dominatedBy(ctx, from)) {
    const book = T.shares[r];
    if (!book) continue;
    if (ctx.provincesOf(to).some((p) => T.regionOf[p] === r)) return ctx.bal.power.trade.dominanceAcceptance;
  }
  return 0;
}

// ---------------------------------------------------------------- COM-6/COM-7: levers and their costs
export function leverCosts(ctx: Ctx, id: StateId): { subsidies: number; bounties: number } {
  const b = ctx.bal.power.trade;
  const rev = revenueOf(ctx, id);
  let subsidies = 0;
  let bounties = 0;
  for (const l of ctx.s.power?.trade.levers ?? []) {
    if (l.by !== id) continue;
    if (l.kind === 'subsidy') subsidies += rev * b.subsidyCost;
    if (l.kind === 'bounty') bounties += rev * b.bountyCost;
  }
  return { subsidies: r2(subsidies), bounties: r2(bounties) };
}
/** what the loans a state made pay it this month */
export function loanInterest(ctx: Ctx, id: StateId): number {
  let t = 0;
  for (const l of ctx.s.power?.trade.levers ?? []) if (l.by === id && l.kind === 'loan') t += ((l.amount ?? 0) * (l.rate ?? 0.05)) / 12;
  return r2(t);
}

/** what the loans a state took cost it this month */
export function loanDebt(ctx: Ctx, id: StateId): number {
  let t = 0;
  for (const l of ctx.s.power?.trade.levers ?? []) if (l.to === id && l.kind === 'loan') t += ((l.amount ?? 0) * (l.rate ?? 0.05)) / 12;
  return r2(t);
}

function newLever(ctx: Ctx, l: Omit<TradeLever, 'id' | 'since'>): TradeLever {
  const T = ctx.s.power.trade;
  const lever: TradeLever = { ...l, id: `tl${++T.seq}`, since: ctx.turn };
  T.levers.push(lever);
  return lever;
}

function validRegion(ctx: Ctx, region: string): boolean {
  return ctx.content.tradeRegions.some((r) => r.id === region);
}

export function setSubsidy(ctx: Ctx, id: StateId, region: string, on: boolean, kind: 'subsidy' | 'bounty' = 'subsidy'): { ok: boolean; text: string } {
  if (!validRegion(ctx, region)) return { ok: false, text: 'Região comercial desconhecida.' };
  const T = ctx.s.power.trade;
  const cur = T.levers.find((l) => l.by === id && l.kind === kind && l.region === region);
  const what = kind === 'subsidy' ? 'Linha subsidiada' : 'Prêmio de exportação';
  if (on) {
    if (cur) return { ok: false, text: `${what} já existe para ${tradeRegionName(ctx, region)}.` };
    newLever(ctx, { by: id, kind, region });
    return { ok: true, text: `${what} para ${tradeRegionName(ctx, region)}.` };
  }
  if (!cur) return { ok: false, text: `Não há ${what.toLowerCase()} ali.` };
  T.levers = T.levers.filter((l) => l !== cur);
  return { ok: true, text: `${what} encerrado(a) em ${tradeRegionName(ctx, region)}.` };
}

export function charterCost(ctx: Ctx, id: StateId): number {
  return r2(revenueOf(ctx, id) * ctx.bal.power.trade.charterCapital);
}
export function foundCharter(ctx: Ctx, id: StateId, region: string): { ok: boolean; text: string } {
  if (!validRegion(ctx, region)) return { ok: false, text: 'Região comercial desconhecida.' };
  const T = ctx.s.power.trade;
  if (T.levers.some((l) => l.by === id && l.kind === 'charter' && l.region === region)) return { ok: false, text: 'Já há uma companhia sua ali.' };
  const cost = charterCost(ctx, id);
  const st = ctx.s.states[id];
  if (st.treasury < cost) return { ok: false, text: `O capital da companhia é ${cost}: faltam ${Math.ceil(cost - st.treasury)}.` };
  st.treasury = r2(st.treasury - cost);
  newLever(ctx, { by: id, kind: 'charter', region, amount: cost });
  return { ok: true, text: `Carta régia concedida: uma companhia para ${tradeRegionName(ctx, region)} (capital ${cost}).` };
}

export function makeLoan(ctx: Ctx, id: StateId, to: StateId, amount: number): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  const dt = ctx.s.states[to];
  if (!dt || !ctx.exists(to) || to === id) return { ok: false, text: 'Devedor inválido.' };
  if (!(amount > 0) || st.treasury < amount) return { ok: false, text: 'Não há dinheiro para emprestar.' };
  if (ctx.atWarWith(id, to)) return { ok: false, text: 'Não se empresta ao inimigo.' };
  st.treasury = r2(st.treasury - amount);
  dt.treasury = r2(dt.treasury + amount);
  dt.debt = r2(dt.debt + amount);
  const rate = Math.max(0.03, Math.min(0.12, dt.interestRate || 0.05));
  newLever(ctx, { by: id, kind: 'loan', region: '', to, amount: r2(amount), rate });
  ctx.addRelation(to, id, 8);
  return { ok: true, text: `Empréstimo de ${amount} a ${ctx.stateName(to)}, a ${Math.round(rate * 1000) / 10}% ao ano.` };
}

export function setTariffWar(ctx: Ctx, id: StateId, target: StateId, on: boolean): { ok: boolean; text: string } {
  const T = ctx.s.power.trade;
  const cur = T.tariffWars.find((w) => (w.a === id && w.b === target) || (w.a === target && w.b === id));
  if (on) {
    if (!ctx.exists(target) || target === id) return { ok: false, text: 'Alvo inválido.' };
    if (cur) return { ok: false, text: 'Já há guerra tarifária.' };
    T.tariffWars.push({ a: id, b: target, since: ctx.turn });
    ctx.addRelation(id, target, ctx.bal.power.trade.tariffWarRelation);
    ctx.chronicle('news', [id, target], `Guerra tarifária: ${ctx.stateName(id)} fecha o mercado a ${ctx.stateName(target)}.`, {}, 2);
    return { ok: true, text: `Guerra tarifária contra ${ctx.stateName(target)}.` };
  }
  if (!cur) return { ok: false, text: 'Não há guerra tarifária.' };
  T.tariffWars = T.tariffWars.filter((w) => w !== cur);
  ctx.chronicle('news', [id, target], `Fim da guerra tarifária entre ${ctx.stateName(id)} e ${ctx.stateName(target)}.`, {}, 1);
  return { ok: true, text: `A guerra tarifária com ${ctx.stateName(target)} termina.` };
}

/** COM-1, COM-6..COM-8, January: regions reassigned (railways), fixed events, charters and loans tested, bounties
 *  answered, tariff wars aged */
export function tradeYearly(ctx: Ctx): void {
  const T = ctx.s.power.trade;
  const b = ctx.bal.power.trade;
  assignTradeRegions(ctx);
  const y = ctx.date.year;
  const fire = (key: string, text: string) => {
    if (T.events.includes(key)) return;
    T.events.push(key);
    ctx.chronicle('news', [], text, { trade: key }, 3);
  };
  if (y >= 1866) fire('telegraph', 'O cabo submarino liga a Europa à América: as notícias do comércio viajam em minutos, e as margens encolhem.');
  if (y >= 1877) fire('reefer', 'O primeiro navio frigorífico chega da América do Sul: a carne do Prata alcança a Europa.');
  if (y >= 1869 && ctx.s.worldFlags.suez_canal !== undefined) fire('suez', 'O Canal de Suez é aberto: o caminho da Índia e da China encurta.');
  else if (y >= 1869 && !T.events.includes('suez')) {
    const egy = ctx.s.states.EGY;
    const opener = egy && ctx.exists('EGY') ? (egy.overlord ?? 'EGY') : undefined;
    if (opener && ctx.s.states[opener] && ctx.s.states[opener].tech.industry >= 2) fire('suez', 'O Canal de Suez é aberto: o caminho da Índia e da China encurta.');
  }
  if (y >= 1914 && ctx.exists('USA') && ctx.s.states.USA.tech.industry >= 4) fire('panama', 'O Canal do Panamá liga os dois oceanos.');
  const rng = ctx.rng('trade/yearly');
  // charters: bankruptcy (less likely in a stable country)
  for (const l of T.levers.filter((x) => x.kind === 'charter').sort((a, c) => (a.id < c.id ? -1 : 1))) {
    const st = ctx.s.states[l.by];
    if (!st || !ctx.exists(l.by)) continue;
    const p = b.charterFail * (1 - Math.max(0, st.stability) / 200);
    if (rng.chance(p)) {
      st.debt = r2(st.debt + (l.amount ?? 0));
      T.levers = T.levers.filter((x) => x !== l);
      ctx.chronicle('economy.crisis', [l.by], `A companhia de ${tradeRegionName(ctx, l.region)} de ${st.name} vai à falência: o Estado assume a dívida (${l.amount}).`, {}, 2);
    }
  }
  // loans: default when the debtor cannot carry its debt
  for (const l of T.levers.filter((x) => x.kind === 'loan').sort((a, c) => (a.id < c.id ? -1 : 1))) {
    const dt = l.to ? ctx.s.states[l.to] : undefined;
    if (!dt || !l.to || !ctx.exists(l.to)) {
      T.levers = T.levers.filter((x) => x !== l);
      continue;
    }
    const load = dt.debt / Math.max(1, dt.income * 12);
    if (dt.defaulted || rng.chance(Math.min(0.5, b.loanDefault * load))) {
      T.levers = T.levers.filter((x) => x !== l);
      grantCb(ctx, l.by, l.to, 'treaty_violation', 36);
      ctx.addRelation(l.by, l.to, -15);
      ctx.chronicle('news', [l.by, l.to], `${dt.name} não paga o empréstimo de ${ctx.stateName(l.by)} (${l.amount}): o credor fala em controle financeiro.`, {}, 2);
    }
  }
  // bounties: the dominant trader of the region may answer with a tariff war (an AI decision; the player decides alone)
  for (const l of T.levers.filter((x) => x.kind === 'bounty').sort((a, c) => (a.id < c.id ? -1 : 1))) {
    const dom = dominantIn(ctx, l.region);
    if (!dom || dom === l.by || ctx.isPlayer(dom)) continue;
    if (T.tariffWars.some((w) => (w.a === dom && w.b === l.by) || (w.a === l.by && w.b === dom))) continue;
    if (rng.chance(b.bountyRetaliation)) setTariffWar(ctx, dom, l.by, true);
  }
  // tariff wars end after their term (the AI's; the player's ask a renewal by the screen)
  for (const w of T.tariffWars.slice()) if (ctx.turn - w.since >= 12 * b.tariffWarYears && !ctx.isPlayer(w.a)) setTariffWar(ctx, w.a, w.b, false);
  T.boosts = T.boosts.filter((x) => x.until > ctx.turn);
}

export function emptyTrade(): import('@mp/shared').TradeState {
  return { regionOf: {}, volume: {}, shares: {}, income: {}, levers: [], tariffWars: [], events: [], boosts: [], seq: 0 };
}
