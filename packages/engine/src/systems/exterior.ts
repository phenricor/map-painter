// The world outside the map (docs/03 § 9): colonies as assets, scramble, external powers.
import { ambitionsOf } from './ambitions';
import { sortedIds } from '@mp/shared';
import type { StateId } from '@mp/shared';
import { grantCb } from './diplomacy';
import type { Ctx } from '../ctx';

/** The scramble for North Africa and the Eastern question (docs/07 § 1.3): from these years the great power
 * holds a standing claim and its AI treats the target as colonial prey. Historical windows, not scripts:
 * whether the war happens depends on strength, alliances and the Concert. */
const SCRAMBLE: { from: StateId; to: StateId; year: number }[] = [
  { from: 'FRA', to: 'TUN', year: 1875 },
  { from: 'FRA', to: 'MOR', year: 1895 },
  { from: 'GBR', to: 'EGY', year: 1878 },
  { from: 'ESP', to: 'MOR', year: 1855 },
  { from: 'AUS', to: 'OTT', year: 1870 },
  { from: 'RUS', to: 'OTT', year: 1850 },
  { from: 'RUS', to: 'PER', year: 1860 },
];

function scrambleYearly(ctx: Ctx): void {
  for (const sc of SCRAMBLE) {
    if (ctx.date.year < sc.year || !ctx.exists(sc.from) || !ctx.exists(sc.to) || ctx.isPlayer(sc.from)) continue;
    const key = `scramble:${sc.from}:${sc.to}`;
    if (ctx.s.worldFlags[key] === undefined) ctx.s.worldFlags[key] = ctx.turn;
    grantCb(ctx, sc.from, sc.to, 'core', 24);
  }
}

export function exteriorYearly(ctx: Ctx): void {
  scrambleYearly(ctx);
  const rng = ctx.rng('exterior');
  const ext = ctx.s.exterior;
  // colony unrest and value drift
  for (const cid of sortedIds(ext.colonies)) {
    const c = ext.colonies[cid];
    if (!c.owner) continue;
    if (!ctx.exists(c.owner)) {
      c.owner = null;
      delete c.garrison;
      continue;
    }
    // the year's reading, for the trend on the Colonies tab
    const h = (c.history ??= { value: [], unrest: [] });
    h.value = [...h.value, Math.round(c.value * 100) / 100].slice(-8);
    h.unrest = [...h.unrest, Math.round(c.unrest)].slice(-8);
    c.unrest = Math.max(0, Math.min(100, c.unrest + rng.range(-4, 5)));
    if (ctx.date.year > 1860) c.value = Math.round((c.value * (1 + rng.range(0, 0.03))) * 100) / 100;
    if (c.unrest > 80 && rng.chance(0.2)) {
      ctx.chronicle('colony', [c.owner], `Revolta em ${c.name} contra ${ctx.stateName(c.owner)}.`, { colony: cid }, 2);
      c.value *= 0.8;
      c.unrest = 40;
    }
  }
  // scramble for Africa (docs/03 § 9) from 1875 ± 5
  if (ctx.s.worldFlags.scramble_year === undefined) ctx.s.worldFlags.scramble_year = 1875 + Math.round(rng.range(-5, 5));
  if (ctx.date.year >= (ctx.s.worldFlags.scramble_year as number)) {
    if (!ext.scramble) {
      ext.scramble = true;
      ctx.s.worldFlags.scramble_for_africa = ctx.date.year;
      ctx.chronicle('colony', [], 'Começa a corrida pela África: as potências disputam o interior do continente.', {}, 3);
    }
    const free = sortedIds(ext.colonies).filter((cid) => !ext.colonies[cid].owner && (ext.colonies[cid].claimableFrom ?? 0) <= ctx.date.year);
    // the player and the AI meet the same bar (spec 0.5.0 con-11)
    const claimants = ctx
      .liveStates()
      .filter((id) => claimReqs(ctx, id).every((r) => r.ok))
      .sort((a, b) => ctx.s.states[b].prestige - ctx.s.states[a].prestige || (a < b ? -1 : 1));
    for (const id of claimants) {
      if (!free.length) break;
      if (ctx.isPlayer(id)) continue; // the player claims through the Colonies panel
      const st = ctx.s.states[id];
      const colonial = ambitionsOf(ctx, id).some((a) => a.field === 'colonial') ? 0.6 : 0.3;
      if (!rng.chance(colonial)) continue;
      const cid = free.splice(rng.int(free.length), 1)[0];
      claimColony(ctx, id, cid);
      void st;
    }
  }
  // external powers grow; emigration feeds the Americas
  for (const pid of sortedIds(ext.powers)) {
    const p = ext.powers[pid];
    const growth = pid === 'EXT_USA' ? 0.025 : pid === 'EXT_JAPAN' && ctx.date.year > 1868 ? 0.03 : pid === 'EXT_CHINA' ? -0.005 : 0.012;
    p.power = Math.round(p.power * (1 + growth) * 100) / 100;
  }
}

export interface ClaimReq {
  key: 'ships' | 'prestige' | 'peace' | 'tier' | 'treasury';
  label: string;
  icon: string;
  have: string;
  need?: string;
  ok: boolean;
}

/** What claiming a colony beyond the map asks, for the AI and the player alike (spec 0.5.0 con-11): a fleet,
 * prestige, peace, a great or secondary power, and the claim's cost in the treasury. */
export function claimReqs(ctx: Ctx, id: StateId): ClaimReq[] {
  const st = ctx.s.states[id];
  const b = ctx.bal.concertPaths;
  if (!st) return [{ key: 'tier', label: 'Estado', icon: 'tier', have: '—', ok: false }];
  const war = ctx.atWar(id);
  const tierOk = st.tier === 'great_power' || st.tier === 'secondary';
  return [
    { key: 'ships', label: 'navios', icon: 'ship', have: String(st.navy.ships), need: String(b.claimShips), ok: st.navy.ships >= b.claimShips },
    { key: 'prestige', label: 'prestígio', icon: 'prestige', have: String(Math.round(st.prestige)), need: String(b.claimPrestige), ok: st.prestige >= b.claimPrestige },
    { key: 'peace', label: 'em paz', icon: 'swords', have: war ? 'em guerra' : 'em paz', ok: !war },
    { key: 'tier', label: 'potência grande ou secundária', icon: 'great_power', have: tierOk ? 'sim' : 'não', ok: tierOk },
    { key: 'treasury', label: 'tesouro', icon: 'treasury', have: String(Math.round(st.treasury)), need: String(b.claimCost), ok: st.treasury >= b.claimCost },
  ];
}

/** why `id` cannot claim colony `cid` now (null: it can) */
export function claimBlocked(ctx: Ctx, id: StateId, cid: string): string | null {
  const c = ctx.s.exterior.colonies[cid];
  if (!ctx.s.exterior.scramble || !c || c.owner || (c.claimableFrom ?? 0) > ctx.date.year) return 'Colônia indisponível.';
  const miss = claimReqs(ctx, id).filter((r) => !r.ok);
  if (!miss.length) return null;
  return `Falta: ${miss.map((r) => (r.need ? `${r.label} ${r.need} (tem ${r.have})` : r.label)).join(', ')}.`;
}

export function claimColony(ctx: Ctx, stateId: string, cid: string): boolean {
  const c = ctx.s.exterior.colonies[cid];
  const st = ctx.s.states[stateId];
  if (!c || c.owner || !st) return false;
  st.treasury -= ctx.bal.concertPaths.claimCost;
  c.owner = stateId;
  c.unrest = 30;
  if (!st.colonies.includes(cid)) st.colonies.push(cid);
  st.prestige += 4;
  // rival claims sour relations
  for (const other of ctx.liveStates()) {
    if (other === stateId) continue;
    const ost = ctx.s.states[other];
    if (ost.colonies.some((x) => ctx.s.exterior.colonies[x]?.region === c.region) && ost.tier === 'great_power') ctx.addRelation(stateId, other, -5);
  }
  ctx.chronicle('colony', [stateId], `${st.name} reivindica ${c.name}.`, { colony: cid }, 2);
  return true;
}

// ------------------------------------------------------------------ garrison and sale (spec 0.5.0 con-11)
/** monthly cost of a garrison and administration on a colony: a share of what it yields */
export function garrisonCost(ctx: Ctx, cid: string): number {
  const c = ctx.s.exterior.colonies[cid];
  if (!c) return 0;
  return Math.max(0.5, Math.round(c.value * ctx.bal.economy.colonyIncomePerValue * ctx.bal.concertPaths.garrisonCostPerValue * 10) / 10);
}

export function setGarrison(ctx: Ctx, id: StateId, cid: string, on: boolean): string | null {
  const c = ctx.s.exterior.colonies[cid];
  if (!c || c.owner !== id) return 'A colônia não é sua.';
  if (on && c.garrison) return 'A guarnição já está lá.';
  if (!on && !c.garrison) return 'Não há guarnição.';
  if (on && ctx.s.states[id].treasury < garrisonCost(ctx, cid)) return `Tesouro insuficiente (${garrisonCost(ctx, cid)} por mês).`;
  if (on) c.garrison = true;
  else delete c.garrison;
  return null;
}

/** Monthly: garrisons are paid and calm their colony; one that cannot be paid goes home. */
export function exteriorMonthly(ctx: Ctx): void {
  const ext = ctx.s.exterior;
  for (const cid of sortedIds(ext.colonies)) {
    const c = ext.colonies[cid];
    if (!c.garrison) continue;
    const st = c.owner ? ctx.s.states[c.owner] : undefined;
    if (!st || !c.owner || !ctx.exists(c.owner)) {
      delete c.garrison;
      continue;
    }
    const cost = garrisonCost(ctx, cid);
    if (st.treasury < cost) {
      delete c.garrison;
      if (ctx.isPlayer(c.owner)) ctx.ticker(`Sem dinheiro para pagá-la, a guarnição de ${c.name} volta para casa.`, undefined, 2);
      continue;
    }
    st.treasury -= cost;
    c.unrest = Math.max(0, c.unrest - ctx.bal.concertPaths.garrisonUnrest);
  }
}

/** what a power pays for a colony: some years of what it yields */
export function colonyPrice(ctx: Ctx, cid: string): number {
  const c = ctx.s.exterior.colonies[cid];
  if (!c) return 0;
  return Math.max(10, Math.round(c.value * ctx.bal.economy.colonyIncomePerValue * (1 - c.unrest / 200) * ctx.bal.concertPaths.saleMonths));
}

/** the powers that would buy colony `cid` from `seller` now, best payer first */
export function colonyBuyers(ctx: Ctx, seller: StateId, cid: string): { id: StateId; price: number }[] {
  const c = ctx.s.exterior.colonies[cid];
  if (!c || c.owner !== seller) return [];
  const price = colonyPrice(ctx, cid);
  return ctx
    .liveStates()
    .filter((x) => {
      if (x === seller || ctx.isPlayer(x)) return false;
      const X = ctx.s.states[x];
      if ((X.tier !== 'great_power' && X.tier !== 'secondary') || X.flags.rebel || X.overlord) return false;
      if (ctx.atWarWith(x, seller) || ctx.relation(x, seller) < 0 || X.treasury < price) return false;
      // interested: a colonial ambition, colonies in the same region, or a fleet that can hold it
      const near = X.colonies.some((y) => ctx.s.exterior.colonies[y]?.region === c.region);
      return ambitionsOf(ctx, x).some((a) => a.field === 'colonial') || near || X.navy.ships >= ctx.bal.concertPaths.claimShips;
    })
    .sort((a, b) => ctx.relation(seller, b) - ctx.relation(seller, a) || (a < b ? -1 : 1))
    .slice(0, 4)
    .map((x) => ({ id: x, price }));
}

export function sellColony(ctx: Ctx, seller: StateId, cid: string, to: StateId): string | null {
  const c = ctx.s.exterior.colonies[cid];
  if (!c || c.owner !== seller) return 'A colônia não é sua.';
  const offer = colonyBuyers(ctx, seller, cid).find((b) => b.id === to);
  if (!offer) return `${ctx.stateName(to)} não quer comprar ${c.name} agora.`;
  const S = ctx.s.states[seller];
  const B = ctx.s.states[to];
  B.treasury -= offer.price;
  S.treasury += offer.price;
  c.owner = to;
  delete c.garrison;
  S.colonies = S.colonies.filter((x) => x !== cid);
  if (!B.colonies.includes(cid)) B.colonies.push(cid);
  S.prestige = Math.max(0, S.prestige - ctx.bal.concertPaths.salePrestige);
  B.prestige += 2;
  ctx.addRelation(seller, to, 5);
  ctx.chronicle('colony', [seller, to], `${S.name} vende ${c.name} a ${B.name} por ${offer.price}.`, { colony: cid }, 2);
  return null;
}
