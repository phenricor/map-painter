// Private investment offers (docs/03 § 2.6): from time to time local notables, the country's own bankers or
// foreign capital propose works — a railway line, a factory, a port — paying most of the cost themselves.
// Offers are sized to what the treasury can raise before they expire; how often they come depends on the
// investment climate (stability, war, crisis, debt, institutions, tariffs, offers turned down).
import { grudgeFxOf } from './grudge';
import { programInvestors } from './government';
import { lawFxOf } from './lawbook';
import type { ConcessionKind, InvestConcession, InvestContract, InvestOffer, InvestmentKind, InvestorOrigin, ProvinceId, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import type { Rng } from '../rng';
import { fiscalOf, investmentAllowed, investmentCost, marginalRevenue, provinceProduction, worksGain } from './economy';
import { provinceVa } from './gdp';
import { eraOfLevel } from './tech';
import { concessionBonus, hasConcession } from './concessions';
import { researchPoints, techBonus } from './research';

export const ORIGIN_PT: Record<InvestorOrigin, string> = { local: 'Capital local', national: 'Capital nacional', foreign: 'Capital estrangeiro' };
const ORIGINS: InvestorOrigin[] = ['local', 'national', 'foreign'];
const KINDS: Record<InvestorOrigin, { kind: InvestmentKind; w: number }[]> = {
  local: [
    { kind: 'railway', w: 1 },
    { kind: 'port', w: 1 },
    { kind: 'industry', w: 1 },
  ],
  national: [
    { kind: 'railway', w: 2 },
    { kind: 'industry', w: 1.5 },
  ],
  foreign: [
    { kind: 'railway', w: 3 },
    { kind: 'industry', w: 1.2 },
    { kind: 'port', w: 1 },
  ],
};

export interface ClimateFactor {
  label: string;
  /** multiplier (1 = neutral) */
  factor: number;
}
export interface InvestmentClimate {
  /** chance per month of a new offer */
  chance: number;
  /** why no offer can come now (deficit, offers full) */
  blocked?: string;
  factors: ClimateFactor[];
  origins: Record<InvestorOrigin, { factor: number; why: string[] }>;
  /** what investors project the treasury gains per month */
  netTrend: number;
}

function snubCount(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  const n = Number(st.flags.invest_snub ?? 0);
  if (!n) return 0;
  const since = ctx.turn - Number(st.flags.invest_snub_turn ?? ctx.turn);
  return Math.max(0, n - Math.floor(since / ctx.bal.opportunities.snubDecayMonths));
}

function snub(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  st.flags.invest_snub = Math.min(6, snubCount(ctx, id) + 1);
  st.flags.invest_snub_turn = ctx.turn;
}

/** Great powers whose bankers would lend to `id`. */
function foreignInvestors(ctx: Ctx, id: StateId): StateId[] {
  return ctx.liveStates().filter((gp) => gp !== id && ctx.s.states[gp].tier === 'great_power' && !ctx.atWarWith(id, gp) && ctx.relation(id, gp) >= 0);
}

/** Pure: how attractive the state is to investors right now, factor by factor. */
export function investmentClimate(ctx: Ctx, id: StateId): InvestmentClimate {
  const b = ctx.bal.opportunities;
  const st = ctx.s.states[id];
  const factors: ClimateFactor[] = [];
  const add = (label: string, factor: number) => {
    if (Math.abs(factor - 1) > 0.005) factors.push({ label, factor: Math.round(factor * 100) / 100 });
  };
  add(st.stability >= 0 ? 'Estabilidade' : 'Instabilidade', 1 + st.stability / 200);
  if (ctx.atWar(id)) add('Em guerra', 0.4);
  if (ctx.s.worldFlags.crisis_active !== undefined) add('Crise financeira', 0.4);
  const yearIncome = Math.max(1, st.income * 12);
  if (st.debt > yearIncome * 4) add('Dívida muito alta', 0.4);
  else if (st.debt > yearIncome * 2) add('Dívida alta', 0.6);
  if (st.defaulted || st.flags.repudiated !== undefined) add('Calote no passado', 0.5);
  if (st.flags.creditor_commission !== undefined) add('Comissão de credores', 0.8);
  add('Constituição e leis', (1 + 0.1 * (st.reforms.constitution ?? 0)) * (1 + lawFxOf(ctx, id, 'investors') / 100));
  // spec 0.17.0 gov-1: the economic line of the leading party
  const line = programInvestors(ctx, id);
  if (line) add(line > 0 ? 'Governo de base industrial' : 'Governo de base agrária', 1 + line);
  // spec 0.17.0 ran-2: capital flight
  const flight = grudgeFxOf(ctx, id, 'investors');
  if (flight) add('Fuga de capitais', Math.max(0, 1 + flight / 100));
  const snubs = snubCount(ctx, id);
  if (snubs) add(`Propostas recusadas ou ignoradas (${snubs})`, Math.pow(b.snubFactor, snubs));

  const dev = ctx.avgDevelopment(id);
  const lit = ctx.avgLiteracy(id);
  const origins = {} as InvestmentClimate['origins'];
  {
    const why: string[] = [];
    let f = Math.max(0.5, Math.min(1.5, dev / 7));
    why.push(`desenvolvimento médio ${dev.toFixed(1).replace('.', ',')}`);
    if (st.taxLevel === 'high') {
      f *= 0.7;
      why.push('impostos altos');
    }
    origins.local = { factor: f, why };
  }
  {
    const why: string[] = [];
    let f = 0.5 + lit;
    why.push(`alfabetização ${Math.round(lit * 100)}%`);
    if (st.tariffLevel === 'high') {
      f *= 1.3;
      why.push('tarifas altas protegem a indústria nacional');
    } else if (st.tariffLevel === 'low') {
      f *= 0.85;
      why.push('tarifas baixas');
    }
    origins.national = { factor: f, why };
  }
  {
    const why: string[] = [];
    const lenders = foreignInvestors(ctx, id);
    let f = lenders.length ? 1 : 0;
    if (!lenders.length) why.push('nenhuma grande potência amiga para emprestar');
    else {
      if (st.tariffLevel === 'low') {
        f *= 1.3;
        why.push('tarifas baixas atraem capital de fora');
      } else if (st.tariffLevel === 'high') {
        f *= 0.75;
        why.push('tarifas altas');
      }
      if (st.sphereOf && lenders.includes(st.sphereOf)) {
        f *= 1.3;
        why.push(`na esfera de ${ctx.stateName(st.sphereOf)}`);
      }
      if (st.defaulted || st.flags.repudiated !== undefined) {
        f *= 0.6;
        why.push('calote lembrado em Londres e Paris');
      }
    }
    origins.foreign = { factor: f, why };
  }
  const common = factors.reduce((a, x) => a * x.factor, 1);
  const originMean = (origins.local.factor + origins.national.factor + origins.foreign.factor) / 3;
  const netTrend = st.netTrend ?? st.income - st.expenses;
  // a rich treasury attracts investors: more and bigger proposals
  const rich = wealthFactor(ctx, id);
  if (rich > 1) factors.push({ label: 'tesouro farto', factor: Math.round((1 + (rich - 1) * 0.4) * 100) / 100 });
  const common2 = rich > 1 ? common * (1 + (rich - 1) * 0.4) : common;
  let chance = Math.min(b.maxChance, b.baseChance * common2 * originMean);
  const maxOpen = b.maxOpen + (rich >= 2 ? 2 : rich > 1 ? 1 : 0);
  let blocked: string | undefined;
  if (netTrend <= 0) blocked = 'Com o saldo mensal negativo, nenhum investidor faz propostas.';
  else if ((st.offers?.length ?? 0) >= maxOpen) blocked = `Já há ${maxOpen} propostas abertas.`;
  if (blocked) chance = 0;
  return { chance: Math.round(chance * 1000) / 1000, blocked, factors, origins, netTrend };
}

interface Candidate {
  kind: InvestmentKind;
  provinces: ProvinceId[];
  total: number;
  gain: number;
}

function topProvinces(ctx: Ctx, id: StateId, kind: InvestmentKind, taken: Set<string>, n: number): ProvinceId[] {
  return ctx
    .provincesOf(id)
    .filter((pid) => !taken.has(`${kind}:${pid}`) && !investmentAllowed(ctx, id, kind, pid))
    .map((pid) => [pid, provinceProduction(ctx, pid)] as const)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, n)
    .map(([pid]) => pid);
}

function candidates(ctx: Ctx, id: StateId, kind: InvestmentKind, maxProv: number, taken: Set<string>): Candidate[] {
  const out: Candidate[] = [];
  const cand = (provinces: ProvinceId[]) => {
    let total = 0;
    for (const p of provinces) total += investmentCost(ctx, id, kind, p);
    // a line is worth more than its stations: the network gain counts every province it joins to the capital
    out.push({ kind, provinces, total, gain: worksGain(ctx, id, kind, provinces) });
  };
  const starts = topProvinces(ctx, id, kind, taken, Math.max(6, maxProv));
  if (kind !== 'railway' || maxProv === 1) {
    for (const p of starts) cand([p]);
    // a programme: the same works in the best provinces at once (mills in every textile town, a chain of ports)
    if (maxProv > 1 && kind !== 'railway') for (let k = 2; k <= Math.min(maxProv, starts.length); k++) cand(starts.slice(0, k));
    return out;
  }
  // a line: from a busy province, on through the busiest neighbours that still need rails
  for (const start of starts) {
    const line = [start];
    while (line.length < maxProv) {
      const last = line[line.length - 1];
      const next = ctx
        .adjacency(last)
        .filter((n) => ctx.s.provinces[n]?.owner === id && !line.includes(n) && !taken.has(`railway:${n}`) && !investmentAllowed(ctx, id, 'railway', n))
        .map((n) => [n, provinceProduction(ctx, n)] as const)
        .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
      if (!next) break;
      line.push(next[0]);
    }
    for (let k = 1; k <= line.length; k++) cand(line.slice(0, k));
  }
  return out;
}

function investorName(ctx: Ctx, id: StateId, origin: InvestorOrigin, kind: InvestmentKind, pid: ProvinceId, foreign?: StateId): string {
  const year = ctx.date.year;
  if (origin === 'local') {
    const place = ctx.provinceName(pid);
    return kind === 'port' ? `Câmara de comércio de ${place}` : kind === 'industry' ? `Fabricantes de ${place}` : `Notáveis de ${place}`;
  }
  if (origin === 'national') {
    const cap = ctx.provinceName(ctx.s.states[id].capital);
    return kind === 'industry' ? `Capitalistas de ${cap}` : `Banqueiros de ${cap}`;
  }
  const f = foreign!;
  const named: Record<string, string | undefined> = {
    GBR: 'Banqueiros da City de Londres',
    FRA: year < 1852 ? 'Casa Rothschild de Paris' : 'Crédit Mobilier (Paris)',
    AUS: year < 1855 ? 'Casa Rothschild de Viena' : 'Creditanstalt (Viena)',
    PRU: year < 1870 ? 'Banqueiros de Berlim' : 'Deutsche Bank (Berlim)',
    GER: 'Deutsche Bank (Berlim)',
  };
  return named[f] ?? `Banqueiros de ${ctx.provinceName(ctx.s.states[f].capital)}`;
}

function projectName(ctx: Ctx, id: StateId, kind: InvestmentKind, provinces: ProvinceId[]): string {
  const a = ctx.provinceName(provinces[0]);
  if (kind === 'railway') return provinces.length > 1 ? `Ferrovia ${a}–${ctx.provinceName(provinces[provinces.length - 1])}` : `Ferrovia de ${a}`;
  if (kind === 'port') return `Porto e estaleiro de ${a}`;
  const era = eraOfLevel(ctx.s.states[id].tech.industry);
  return [`Fiação e tecelagem em ${a}`, `Fundição e oficinas em ${a}`, `Siderúrgica em ${a}`, `Indústria química em ${a}`, `Usina elétrica e fábricas em ${a}`][Math.min(4, era)];
}

/** 1 for an ordinary treasury; up to 3 when savings pass a year of income (bigger projects, more offers) */
export function wealthFactor(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  const months = st.treasury / Math.max(1, st.income);
  return months <= 12 ? 1 : Math.min(3, 1 + (months - 12) / 18);
}

/** Pure: the months the treasury needs to raise `share` at the projected net (the offer's lifetime). */
export function monthsToRaise(treasury: number, share: number, netTrend: number): number {
  const missing = Math.max(0, share - treasury);
  return missing <= 0 ? 0 : netTrend > 0 ? Math.ceil(missing / netTrend) : Infinity;
}

/** Draw one offer for `id` (or none if nothing fits what the state can pay). Pure apart from `rng`. */
export function drawOffer(ctx: Ctx, id: StateId, rng: Rng, climate = investmentClimate(ctx, id)): InvestOffer | null {
  const b = ctx.bal.opportunities;
  const st = ctx.s.states[id];
  const netTrend = climate.netTrend;
  if (netTrend <= 0) return null;
  const origin = rng.weighted(ORIGINS, (o) => climate.origins[o].factor);
  if (!origin) return null;
  let foreign: StateId | undefined;
  if (origin === 'foreign') {
    const lenders = foreignInvestors(ctx, id);
    foreign = rng.weighted(lenders, (gp) => Math.max(1, ctx.s.states[gp].income) * (1 + ctx.relation(id, gp) / 100) * (st.sphereOf === gp ? 2 : 1));
    if (!foreign) return null;
  }
  if (ctx.isPlayer(id) && rng.chance(b.concessionChance)) {
    const c = drawConcession(ctx, id, rng, origin, foreign, netTrend);
    if (c) return c;
  }
  const taken = new Set((st.offers ?? []).filter((o) => !o.concession).flatMap((o) => o.provinces.map((p) => `${o.kind}:${p}`)));
  const share = b.share[origin];
  // savings: a rich treasury draws bigger works (longer lines, industrial programmes)
  const rich = wealthFactor(ctx, id);
  const maxProv = Math.round(b.maxProvinces[origin] * rich) + (rich > 1 && origin === 'local' ? 1 : 0);
  const feasible = KINDS[origin]
    .flatMap(({ kind }) => candidates(ctx, id, kind, maxProv, taken))
    .filter((c) => c.gain > 0)
    .map((c) => {
      const kind = c.kind;
      const pay = Math.round(c.total * share);
      const months = ctx.bal.economy.investMonths[kind] + b.extraMonthsPerProvince * (c.provinces.length - 1);
      let obligation: InvestOffer['obligation'];
      if (origin === 'national') obligation = { kind: 'guarantee', perMonth: round2((c.total - pay) * b.guaranteeRate / 12), months: b.guaranteeYears * 12 };
      if (origin === 'foreign') obligation = { kind: 'remit', perMonth: round2(c.gain * b.remitShare), months: b.remitYears * 12 };
      return { c, pay, months, obligation };
    })
    // investors only propose what the treasury can raise before the offer lapses, and obligations it can carry
    .filter((x) => monthsToRaise(st.treasury, x.pay, netTrend) <= b.maxExpiry && (!x.obligation || x.obligation.perMonth <= netTrend * b.obligationCap))
    // and only deals that pay the state back within a generation
    .filter((x) => {
      // the gain as the offer will show it (rounded), so the offer keeps the promise it is filtered by
      const pb = offerPayback({ share: x.pay, months: x.months, gain: round2(x.c.gain), obligation: x.obligation }).paybackMonths;
      return pb !== null && pb <= b.maxPaybackYears * 12;
    });
  // the bigger the economy, the bigger the project: weight by what it yields (and by what this capital prefers)
  const pick = rng.weighted(feasible, (x) => x.c.gain * (KINDS[origin].find((k) => k.kind === x.c.kind)?.w ?? 1) * (rich > 1 ? Math.sqrt(x.c.provinces.length) : 1));
  if (!pick) return null;
  const kind = pick.c.kind;
  // the offer stays open for as long as the projected net takes to pay the share (savings aside)
  const lifetime = Math.max(b.minExpiry, Math.min(b.maxExpiry, Math.ceil(pick.pay / netTrend)));
  const provinces = pick.c.provinces;
  return {
    id: ctx.uid('offer'),
    origin,
    investor: investorName(ctx, id, origin, kind, provinces[0], foreign),
    investorState: foreign,
    kind,
    provinces,
    name: projectName(ctx, id, kind, provinces),
    total: Math.round(pick.c.total),
    share: pick.pay,
    months: pick.months,
    gain: round2(pick.c.gain),
    obligation: pick.obligation,
    created: ctx.turn,
    // the player decides from next month: `lifetime` full months to raise the money and sign
    expires: ctx.turn + lifetime + 1,
  };
}

/** Why an offer cannot be signed now, or null. */
export function offerBlocked(ctx: Ctx, id: StateId, o: InvestOffer): string | null {
  const st = ctx.s.states[id];
  if (ctx.turn > o.expires) return 'A proposta expirou.';
  if (o.investorState && ctx.atWarWith(id, o.investorState)) return `Em guerra com ${ctx.stateName(o.investorState)}.`;
  if (o.concession) {
    const no = concessionInvalid(ctx, id, o.concession, o.provinces[0]);
    if (no) return no;
    return st.treasury < o.share ? `Faltam ${Math.ceil(o.share - st.treasury)} no tesouro.` : null;
  }
  const ok = o.provinces.filter((p) => !investmentAllowed(ctx, id, o.kind, p));
  if (!ok.length) return 'As obras já não são possíveis nessas províncias.';
  if (st.treasury < o.share) return `Faltam ${Math.ceil(o.share - st.treasury)} no tesouro.`;
  return null;
}

/** Sign an offer: pay the share, start the works, register the obligation. */
export function acceptOffer(ctx: Ctx, id: StateId, o: InvestOffer): string | null {
  const why = offerBlocked(ctx, id, o);
  if (why) return why;
  if (o.concession) return signConcession(ctx, id, o);
  const b = ctx.bal.opportunities;
  const st = ctx.s.states[id];
  const provinces = o.provinces.filter((p) => !investmentAllowed(ctx, id, o.kind, p));
  st.treasury -= o.share;
  const each = Math.round((o.share / provinces.length) * 100) / 100;
  for (const p of provinces) st.investments.push({ id: ctx.uid('inv'), kind: o.kind, province: p, monthsLeft: o.months, cost: each, offer: o.id, months: o.months });
  if (o.obligation) {
    const c: InvestContract = {
      id: ctx.uid('contract'),
      offer: o.id,
      name: o.name,
      investor: o.investor,
      investorState: o.investorState,
      kind: o.obligation.kind,
      perMonth: o.obligation.perMonth,
      startsIn: o.months,
      monthsLeft: o.obligation.months,
      provinces,
    };
    st.contracts = [...(st.contracts ?? []), c];
  }
  if (o.investorState) ctx.addRelation(id, o.investorState, b.foreignRelation);
  st.offers = (st.offers ?? []).filter((x) => x.id !== o.id);
  if (ctx.isPlayer(id)) ctx.ticker(`Contrato assinado: ${o.name}, com ${o.investor}.`, { kind: 'province', id: provinces[0] }, 1);
  return null;
}

export function declineOffer(ctx: Ctx, id: StateId, offerId: string): boolean {
  const st = ctx.s.states[id];
  if (!st.offers?.some((o) => o.id === offerId)) return false;
  st.offers = st.offers.filter((o) => o.id !== offerId);
  snub(ctx, id);
  return true;
}

/** Pure: the gain the state keeps per month while the obligation lasts, and the months until the deal pays off. */
export function offerPayback(o: Pick<InvestOffer, 'share' | 'months' | 'gain' | 'obligation'>, gain = o.gain): { netDuring: number; paybackMonths: number | null } {
  const ob = o.obligation;
  const netDuring = gain - (ob?.perMonth ?? 0);
  let acc = -o.share;
  for (let m = 1; m <= 600; m++) {
    if (m > o.months) acc += m - o.months <= (ob?.months ?? 0) ? netDuring : gain;
    if (acc >= 0) return { netDuring, paybackMonths: m };
  }
  return { netDuring, paybackMonths: null };
}

/** AI: sign when the gain over its horizon beats the share and everything it owes, and the treasury keeps a cushion. */
function aiWants(ctx: Ctx, id: StateId, o: InvestOffer): boolean {
  const st = ctx.s.states[id];
  if (st.treasury - o.share < Math.max(5, st.income * 2)) return false;
  const h = ctx.bal.opportunities.aiHorizonMonths - o.months;
  const owed = o.obligation ? o.obligation.perMonth * Math.min(h, o.obligation.months) : 0;
  return o.gain * h - owed - o.share > 0;
}

/** Monthly (after the economy): expire offers, draw new ones; the AI decides on the spot. */
export function opportunitiesMonthly(ctx: Ctx): void {
  const b = ctx.bal.opportunities;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier === 'insurgent') continue;
    const player = ctx.isPlayer(id);
    if (st.offers?.length) {
      const lapsed = st.offers.filter((o) => ctx.turn >= o.expires || (o.concession ? !!concessionInvalid(ctx, id, o.concession, o.provinces[0]) : o.provinces.every((p) => investmentAllowed(ctx, id, o.kind, p))));
      for (const o of lapsed) {
        if (ctx.turn >= o.expires) snub(ctx, id);
        if (player) ctx.ticker(`A proposta "${o.name}" (${o.investor}) expirou.`, undefined, 1);
      }
      st.offers = st.offers.filter((o) => !lapsed.includes(o));
    }
    const rng = ctx.rng(`offers/${id}`);
    const climate = investmentClimate(ctx, id);
    if (!rng.chance(climate.chance * (player ? 1 : b.aiChanceFactor))) continue;
    const o = drawOffer(ctx, id, rng, climate);
    if (!o) continue;
    if (player) {
      st.offers = [...(st.offers ?? []), o];
      ctx.ticker(`Nova proposta de investimento: ${o.name} (${o.investor}).`, { kind: 'province', id: o.provinces[0] }, 2);
    } else if (aiWants(ctx, id, o)) {
      st.offers = [...(st.offers ?? []), o];
      acceptOffer(ctx, id, o);
    }
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ------------------------------------------------------------------ concessions (spec 0.5.0 eco-6)
// What the state does not build by itself: mines worked by foreign capital, a national bank, a telegraph line, a
// shipping company. Each has its own effect (concessions.ts) and a political price paid on signing.

/** who brings each concession */
const CONCESSION_ORIGINS: Record<ConcessionKind, InvestorOrigin[]> = { mining: ['foreign'], bank: ['national'], telegraph: ['foreign', 'national'], shipping: ['national', 'local'] };
const PERMANENT = 12 * 1000;

/** Why a concession of `kind` no longer makes sense here (taken, lost, nothing to gain), or null. */
export function concessionInvalid(ctx: Ctx, id: StateId, kind: ConcessionKind, pid?: ProvinceId): string | null {
  const st = ctx.s.states[id];
  if (kind === 'mining') {
    const p = pid ? ctx.s.provinces[pid] : undefined;
    if (!p || p.owner !== id) return 'A província das minas não é mais sua.';
    return hasConcession(ctx, id, 'mining', pid) ? 'As minas já estão concedidas.' : null;
  }
  if (hasConcession(ctx, id, kind)) return kind === 'bank' ? 'Já há um banco nacional.' : kind === 'telegraph' ? 'A linha telegráfica já foi concedida.' : 'Já há uma companhia de navegação.';
  if (kind === 'shipping' && !(st.incomeBreakdown?.tarifas ?? 0) && !(st.incomeBreakdown?.colonias ?? 0)) return 'Sem portos nem colônias, não há comércio a levar.';
  return null;
}

/** the base colonial income (before the techs and the shipping company) */
function colonyBase(ctx: Ctx, id: StateId): number {
  return (ctx.s.states[id].incomeBreakdown?.colonias ?? 0) / (1 + techBonus(ctx, id, 'colonyIncome'));
}

/** what a mining concession lifts: with the GDP, the province's extraction (pib-2); before, its whole production */
function mineBase(ctx: Ctx, pid: ProvinceId): number {
  if (!ctx.bal.features.gdp) return provinceProduction(ctx, pid);
  const { base, drag } = provinceVa(ctx, pid);
  return base.va.ext * drag * fiscalOf(ctx, ctx.s.provinces[pid].owner);
}

/** Pure: the money a concession yields per month now (mines: taxes on the extra ore; bank: interest saved; shipping:
 *  colonial trade; telegraph: none, it pays in research and in war). */
export function concessionGain(ctx: Ctx, id: StateId, kind: ConcessionKind, pid?: ProvinceId): number {
  const b = ctx.bal.opportunities;
  const st = ctx.s.states[id];
  if (kind === 'mining') return pid && ctx.s.provinces[pid]?.owner === id ? round2(marginalRevenue(ctx, id, pid, mineBase(ctx, pid) * b.miningBoost)) : 0;
  if (kind === 'bank') return round2((st.debt * b.bankRateCut) / 12);
  if (kind === 'shipping') return round2(colonyBase(ctx, id) * b.shippingColonyIncome + ((st.incomeBreakdown?.tarifas ?? 0) / (1 + concessionBonus(ctx, id, 'tariff'))) * b.shippingTariff);
  return 0;
}

/** Pure: research points a month the telegraph adds */
export function telegraphResearch(ctx: Ctx, id: StateId): number {
  return round2(researchPoints(ctx, id) * ctx.bal.opportunities.telegraphResearch / (1 + techBonus(ctx, id, 'research') + 0.04 * ((ctx.s.states[id].reforms.press_freedom ?? 0) + (ctx.s.states[id].reforms.public_education ?? 0))));
}

/** the landed group (the national bank's price), if the state has organised politics */
function landedGroup(ctx: Ctx, id: StateId) {
  return ctx.s.states[id].politics?.groups.find((g) => g.type === 'landed' && !g.banned);
}

/** Pure: what a concession offer gains and loses, for the card (pt-BR). */
export function concessionEffects(ctx: Ctx, id: StateId, o: InvestOffer): { gains: string[]; losses: string[] } {
  const b = ctx.bal.opportunities;
  const k = o.concession!;
  const gains: string[] = [];
  const losses: string[] = [];
  const f = (x: number) => String(round2(x)).replace('.', ',');
  const yrs = `${b.concessionYears} anos`;
  const gain = concessionGain(ctx, id, k, o.provinces[0]);
  const who = o.investorState ? ctx.stateName(o.investorState) : undefined;
  if (k === 'mining') {
    gains.push(`+${f(gain)}/mês por ${yrs}`, `${ctx.bal.features.gdp ? 'extração' : 'produção'} de ${ctx.provinceName(o.provinces[0])} +${Math.round(b.miningBoost * 100)}%`);
    if (!o.share) gains.push('sem custo para o tesouro');
    losses.push(`${Math.round(b.miningProfitShare * 100)}% do lucro vai para ${who ?? 'o investidor'} (${f(o.obligation?.perMonth ?? 0)}/mês)`);
    if (who) losses.push(`influência de ${who} +${b.miningInfluence} (puxa para a esfera dele)`);
  } else if (k === 'bank') {
    gains.push(`juros −${f(b.bankRateCut * 100)} ponto, para sempre (≈ −${f(gain)}/mês hoje)`);
    losses.push(`${f(o.share)} do tesouro para o capital do banco`);
    if (landedGroup(ctx, id)) losses.push(`${landedGroup(ctx, id)!.name}: humor ${b.bankLandedMood} por 5 anos (o crédito muda de mãos)`);
  } else if (k === 'telegraph') {
    gains.push(`pesquisa +${f(telegraphResearch(ctx, id))}/mês`, `ordens e suprimento mais rápidos na guerra (+${Math.round(b.telegraphSupply * 100)}% nas frentes)`);
    losses.push(`${f(o.share)} do tesouro`);
    if (o.obligation) losses.push(`${o.obligation.kind === 'remit' ? 'tarifas da linha para' : 'garantia aos'} ${who ?? 'investidores'}: ${f(o.obligation.perMonth)}/mês por ${yrs}`);
    if (who) losses.push(`influência de ${who} +5`);
  } else {
    gains.push(`alfândegas +${Math.round(b.shippingTariff * 100)}% e comércio colonial +${Math.round(b.shippingColonyIncome * 100)}% (+${f(gain)}/mês) por ${yrs}`);
    losses.push(`${f(o.share)} do tesouro`, `subvenção postal: ${f(o.obligation?.perMonth ?? 0)}/mês por ${yrs}`);
  }
  return { gains, losses };
}

function capitalName(ctx: Ctx, id: StateId): string {
  return ctx.provinceName(ctx.s.states[id].capital);
}

/** Draw a concession offer for `id` from `origin` (null when none fits); `only` limits the kinds (tests). */
export function drawConcession(ctx: Ctx, id: StateId, rng: Rng, origin: InvestorOrigin, foreign: StateId | undefined, netTrend: number, only?: ConcessionKind): InvestOffer | null {
  const st = ctx.s.states[id];
  const b = ctx.bal.opportunities;
  const income = Math.max(0, st.income);
  const open = new Set((st.offers ?? []).map((o) => o.concession).filter(Boolean));
  const kinds = (Object.keys(CONCESSION_ORIGINS) as ConcessionKind[]).filter((k) => CONCESSION_ORIGINS[k].includes(origin) && !open.has(k) && !(k === 'telegraph' && ctx.date.year < 1846) && (!only || k === only));
  const options: InvestOffer[] = [];
  const months = b.concessionYears * 12;
  for (const k of kinds) {
    let pid: ProvinceId = st.capital;
    if (k === 'mining') {
      // with the GDP, a mine needs ore: a province with an extraction share (coal, iron, saltpeter, rubber)
      const gdpOn = !!ctx.bal.features.gdp;
      const mines = ctx
        .provincesOf(id)
        .filter((p) => (gdpOn || ctx.s.provinces[p].terrain === 'mountains' || ctx.s.provinces[p].terrain === 'hills') && ctx.s.provinces[p].controller === id && !concessionInvalid(ctx, id, 'mining', p))
        .map((p) => [p, mineBase(ctx, p)] as const)
        .filter((x) => x[1] > 0)
        .sort((a, c) => c[1] - a[1] || (a[0] < c[0] ? -1 : 1))
        .slice(0, 3);
      if (!mines.length) continue;
      pid = mines[rng.int(mines.length)][0];
    } else if (concessionInvalid(ctx, id, k)) continue;
    if (k === 'shipping') pid = ctx.s.provinces[st.capital]?.port ? st.capital : (ctx.provincesOf(id).find((p) => ctx.s.provinces[p].port) ?? st.capital);
    if (k === 'bank' && st.debt <= 0) continue;
    const gain = concessionGain(ctx, id, k, pid);
    if (k !== 'telegraph' && gain <= 0) continue;
    const share = k === 'mining' ? 0 : Math.round(income * (k === 'bank' ? b.bankShareMonths : k === 'telegraph' ? b.telegraphShareMonths * (origin === 'foreign' ? 0.5 : 1) : b.shippingShareMonths));
    let obligation: InvestOffer['obligation'];
    if (k === 'mining') obligation = { kind: 'remit', perMonth: round2(gain * b.miningProfitShare), months };
    if (k === 'telegraph') obligation = origin === 'foreign' ? { kind: 'remit', perMonth: round2(income * 0.01), months } : { kind: 'guarantee', perMonth: round2(income * 0.008), months };
    if (k === 'shipping') obligation = { kind: 'guarantee', perMonth: round2(income * b.shippingSubsidyShare), months };
    if (monthsToRaise(st.treasury, share, netTrend) > b.maxExpiry) continue;
    if (obligation && obligation.perMonth > Math.max(netTrend, 0) * b.obligationCap + (k === 'mining' ? gain : 0)) continue;
    const place = ctx.provinceName(pid);
    const fcap = foreign ? capitalName(ctx, foreign) : '';
    const name = k === 'mining' ? `Concessão das minas de ${place}` : k === 'bank' ? 'Banco nacional de emissão' : k === 'telegraph' ? `Linha telegráfica de ${capitalName(ctx, id)}` : `Companhia de navegação de ${place}`;
    const investor =
      origin === 'foreign' ? (k === 'mining' ? `Companhia mineira de ${fcap}` : `Companhia telegráfica de ${fcap}`) : origin === 'local' ? `Armadores de ${place}` : `Banqueiros de ${capitalName(ctx, id)}`;
    const lifetime = Math.max(b.minExpiry, Math.min(b.maxExpiry, share > 0 && netTrend > 0 ? Math.ceil(share / netTrend) : b.minExpiry + 2));
    options.push({
      id: '',
      origin,
      investor,
      investorState: foreign,
      kind: k === 'shipping' ? 'port' : 'industry',
      concession: k,
      provinces: [pid],
      name,
      total: share,
      share,
      months: k === 'telegraph' ? b.telegraphMonths : 0,
      gain,
      obligation,
      created: ctx.turn,
      expires: ctx.turn + lifetime + 1,
    });
  }
  const pick = options.length ? options[rng.int(options.length)] : undefined;
  if (!pick) return null;
  return { ...pick, id: ctx.uid('offer') };
}

/** Sign a concession: pay the share, register it and its obligation, pay the political price. */
function signConcession(ctx: Ctx, id: StateId, o: InvestOffer): string | null {
  const b = ctx.bal.opportunities;
  const st = ctx.s.states[id];
  const k = o.concession!;
  const months = b.concessionYears * 12;
  st.treasury -= o.share;
  const from = ctx.turn + o.months;
  const c: InvestConcession = { id: ctx.uid('conc'), kind: k, offer: o.id, name: o.name, investor: o.investor, investorState: o.investorState, province: k === 'mining' ? o.provinces[0] : undefined, from, until: k === 'bank' ? from + PERMANENT : from + months };
  st.concessions = [...(st.concessions ?? []), c];
  if (o.obligation) {
    // the mines pay the investor his share of what they yield now
    const perMonth = k === 'mining' ? round2(concessionGain(ctx, id, 'mining', o.provinces[0]) * b.miningProfitShare) : o.obligation.perMonth;
    st.contracts = [...(st.contracts ?? []), { id: ctx.uid('contract'), offer: o.id, name: o.name, investor: o.investor, investorState: o.investorState, kind: o.obligation.kind, perMonth, startsIn: o.months, monthsLeft: o.obligation.months, provinces: [...o.provinces] }];
  }
  if (o.investorState) {
    const inf = (st.influence ??= {});
    inf[o.investorState] = Math.min(100, (inf[o.investorState] ?? 0) + (k === 'mining' ? b.miningInfluence : 5));
    ctx.addRelation(id, o.investorState, b.foreignRelation);
  }
  const landed = k === 'bank' ? landedGroup(ctx, id) : undefined;
  if (landed) (st.politics!.mods ??= []).push({ group: landed.id, value: b.bankLandedMood, until: ctx.turn + 60, why: 'banco nacional' });
  st.offers = (st.offers ?? []).filter((x) => x.id !== o.id);
  if (ctx.isPlayer(id)) ctx.ticker(`Concessão assinada: ${o.name}, com ${o.investor}.`, { kind: 'state', id }, 1);
  return null;
}
