// Economy views of spec 0.5.0 § 3 (eco-5, eco-6, eco-7, eco-9, eco-12): what works deliver and cost before the
// click, works in progress with what cancelling gives back, and the tax and tariff levels with their gains and
// losses computed by the engine on a copy of the state. Reads only.
import type { GameState, Investment, InvestmentKind, StateId } from '@mp/shared';
import { Ctx } from './ctx';
import { Desk, groupShort } from './systems/desk';
import { borrowBlocked } from './systems/debt';
import { cancelBlocked, cancelRefund, computeEconomy, investmentAllowed, investmentBlocked, investmentCost, investmentGain, investmentMonths, investmentName, oreOf, schoolsAfter, schoolsToReach } from './systems/economy';
import { GOOD_PT, type Good } from './systems/markets';
import { approvalTarget, lawLevel } from './systems/factions';
import { investmentClimate } from './systems/opportunities';
import { researchPoints } from './systems/research';
import { subregionName, subregionOf } from './systems/regions';

const r1 = (x: number) => Math.round(x * 10) / 10;
const f1 = (x: number) => String(r1(x)).replace('.', ',');
const pct = (x: number) => `${Math.round(x * 100)}%`;
const LITERACY_FOR_INDUSTRY = 0.3;

/** Pure: what one more work of `kind` delivers in a province, in words (schools, university, fortress; spec 0.5.0 eco-9). */
export function worksEffect(ctx: Ctx, id: StateId, kind: InvestmentKind, pid: string): string | undefined {
  const p = ctx.s.provinces[pid];
  if (!p) return undefined;
  if (kind === 'schools') {
    const after = schoolsAfter(p);
    let s = `alfabetização ${pct(p.literacy)} → ${pct(after)} em ${investmentMonths(ctx, id, 'schools')} meses`;
    if (p.literacy < LITERACY_FOR_INDUSTRY) {
      const n = schoolsToReach(p, LITERACY_FOR_INDUSTRY);
      s += n === null ? '; os 30% que liberam a indústria ficam longe (mais de 20 programas)' : `; faltam ~${n} programa${n === 1 ? '' : 's'} para os 30% que liberam a indústria`;
    }
    return s;
  }
  if (kind === 'university') {
    // research with one more university, on a copy of the province
    const s2: GameState = { ...ctx.s, provinces: { ...ctx.s.provinces, [pid]: { ...p, university: (p.university ?? 0) + 1 } } };
    const d = researchPoints(new Ctx(s2), id) - researchPoints(ctx, id);
    return `+${f1(Math.max(0, d))} de pesquisa por mês`;
  }
  // spec 0.8.0 paz-1: the peacetime works, in the engine's numbers
  const b = ctx.bal.peaceWorks;
  if (kind === 'barracks') return `nível ${p.barracks ?? 0} → ${(p.barracks ?? 0) + 1}: agitação da província −${b.barracksUnrest} · recrutamento do país +${Math.round(b.barracksManpowerPer * 100)}% (até +${Math.round(b.barracksManpowerMax * 100)}%)`;
  if (kind === 'arsenal') return `meta de qualidade do exército +${b.arsenalQuality} (um por Estado)`;
  if (kind === 'naval_base') return `meta de qualidade da marinha +${b.navalBaseQuality} · transporte de tropas +${Math.round(b.navalBaseTransport * 100)}% (até ${b.navalBaseMax} bases)`;
  if (kind === 'police') return `agitação da província −${b.policeUnrest} · reprimir um movimento com a maioria das províncias guarnecidas custa metade da legitimidade`;
  if (kind === 'mine') {
    const lv = p.mines ?? 0;
    const ores = oreOf(ctx, pid).map((t) => GOOD_PT[t as Good].toLowerCase()).join(', ');
    return `minas nível ${lv} → ${lv + 1} (de ${ctx.bal.mines.max}): extração de ${ores} +${Math.round(ctx.bal.mines.perLevel * 100)}%`;
  }
  if (kind === 'fortress') {
    // a siege takes level + 1 months (half with siege artillery); the front's defence gains 12% a level
    const l = p.fortLevel;
    return l === 0 ? 'nível 0 → 1: um cerco de até 2 meses antes de cair · defesa da frente +12%' : `nível ${l} → ${l + 1}: o cerco leva até ${l + 2} meses (hoje ${l + 1}) · defesa da frente +12%`;
  }
  return undefined;
}

/** The works of one province for the province panel: cost, gain or effect, what is missing, the loan shortcut,
 *  and works in progress with what cancelling gives back. */
export function provinceWorks(ctx: Ctx, player: StateId, pid: string) {
  const s = ctx.s;
  const p = s.provinces[pid];
  const mine = p.owner === player;
  const st = s.states[player];
  const owner = s.states[p.owner];
  // spec 0.10.1 rec-3: mines only where there is ore
  const kinds: InvestmentKind[] = ['railway', 'industry', 'schools', 'university', 'fortress', 'port', 'barracks', 'arsenal', 'naval_base', 'police', ...(oreOf(ctx, pid).length ? (['mine'] as const) : [])];
  return kinds.map((k) => {
    const inv = owner?.investments.find((i) => i.province === pid && i.kind === k);
    const cost = mine ? investmentCost(ctx, player, k, pid) : 0;
    const blocked = mine ? investmentBlocked(ctx, player, k, pid) : 'Província não é sua';
    // short of money only: take the difference as a loan and invest, if the bankers lend it
    const missing = mine && st && !investmentAllowed(ctx, player, k, pid) ? Math.ceil(Math.max(0, cost - st.treasury)) : 0;
    const borrow = missing > 0 && !borrowBlocked(ctx, player, missing + 1) ? missing : undefined;
    return {
      kind: k,
      blocked,
      cost,
      missing: missing || undefined,
      borrow,
      inProgress: inv?.monthsLeft,
      work: inv && mine ? workItem(ctx, player, inv) : undefined,
      // what it adds to the treasury per month once finished (railways: with the network effect)
      gain: mine && (k === 'railway' || k === 'industry' || k === 'port' || k === 'mine') ? Math.round(investmentGain(ctx, player, k, pid) * 100) / 100 : undefined,
      effect: mine ? worksEffect(ctx, player, k, pid) : undefined,
      months: mine ? investmentMonths(ctx, player, k, pid) : undefined,
    };
  });
}

/** 0.19.6: the works that pay (their gain is money a month); the others deliver what worksEffect says */
const PAYING: InvestmentKind[] = ['railway', 'industry', 'port', 'mine'];
const PLANNER_KINDS: InvestmentKind[] = ['railway', 'industry', 'port', 'mine', 'schools', 'university', 'fortress', 'barracks', 'police', 'naval_base', 'arsenal'];

/** 0.19.6 "Onde investir": every work the player can start in any of its provinces, with cost, months, the gain a
 *  month (works that pay) or the effect (the rest), how long it takes to pay back, and what the treasury lacks with
 *  the loan shortcut. Works already under way, at their maximum or not allowed there are left out. */
export function worksPlanner(s: GameState) {
  const id = s.meta.playerState;
  const st = s.states[id];
  if (!st) return null;
  const ctx = new Ctx(s);
  const rows: {
    province: string;
    name: string;
    region: string;
    kind: InvestmentKind;
    cost: number;
    months: number;
    gain?: number;
    paybackYears: number | null;
    effect?: string;
    missing?: number;
    borrow?: number;
  }[] = [];
  for (const pid of ctx.provincesOf(id)) {
    const p = s.provinces[pid];
    for (const k of PLANNER_KINDS) {
      if (k === 'mine' && !oreOf(ctx, pid).length) continue;
      if (investmentAllowed(ctx, id, k, pid)) continue;
      const cost = investmentCost(ctx, id, k, pid);
      const pays = PAYING.includes(k);
      const gain = pays ? Math.round(investmentGain(ctx, id, k, pid) * 100) / 100 : undefined;
      const missing = Math.ceil(Math.max(0, cost - st.treasury));
      const sr = subregionOf(ctx, pid);
      rows.push({
        province: pid,
        name: p.name,
        region: sr ? subregionName(ctx, sr) : '',
        kind: k,
        cost,
        months: investmentMonths(ctx, id, k, pid),
        gain,
        paybackYears: gain !== undefined && gain > 0 ? r1(cost / gain / 12) : null,
        effect: pays ? undefined : worksEffect(ctx, id, k, pid),
        missing: missing || undefined,
        borrow: missing > 0 && !borrowBlocked(ctx, id, missing + 1) ? missing : undefined,
      });
    }
  }
  return { treasury: Math.round(st.treasury), inProgress: st.investments.length, rows };
}

/** One work in progress: time done and total (for the ring), and cancelling with its gain and loss (spec 0.5.0 eco-5). */
export function workItem(ctx: Ctx, id: StateId, i: Investment) {
  const total = Math.max(i.monthsLeft, i.months ?? ctx.bal.economy.investMonths[i.kind]);
  const refund = cancelRefund(ctx, i);
  return {
    id: i.id,
    kind: i.kind,
    name: investmentName(i.kind),
    province: i.province,
    provinceName: ctx.s.provinces[i.province]?.name,
    monthsLeft: i.monthsLeft,
    total,
    cost: i.cost,
    auto: !!i.auto,
    offer: !!i.offer,
    cancel: {
      blocked: cancelBlocked(ctx, id, i.id),
      refund,
      gains: [`+${f1(refund)} de volta (${Math.round(ctx.bal.economy.cancelRefund * 100)}% do que falta gastar)`],
      losses: [`os ${f1(i.cost - refund)} não devolvidos`, 'a obra'],
    },
  };
}

/** Pure: the state's net per month (income − expenses) computed dry on a copy with `patch` applied. */
function dryNet(d: Desk, id: StateId, patch: (s: GameState) => void): { net: number; income: number; sh: GameState } {
  const sh = d.shadow();
  patch(sh);
  const c = new Ctx(sh);
  computeEconomy(c, true, id);
  const st = sh.states[id];
  return { net: st.income - st.expenses, income: st.income, sh };
}

const LEVELS = ['low', 'medium', 'high'] as const;
type Level = (typeof LEVELS)[number];
const LEVEL_NAME: Record<'tax' | 'tariff', Record<Level, string>> = { tax: { low: 'Baixos', medium: 'Normais', high: 'Altos' }, tariff: { low: 'Baixa', medium: 'Média', high: 'Alta' } };

/** Taxes and tariff with a preview per level (spec 0.5.0 eco-7): revenue computed dry, the groups' humor, unrest
 *  after 24 months and the investors; the tariff goes to the chamber, one level at a time. */
export function taxPreview(s: GameState) {
  const id = s.meta.playerState;
  const st = s.states[id];
  if (!st) return null;
  const d = new Desk(s, id);
  const ctx = d.ctx;
  const b = ctx.bal.economy;
  const base = dryNet(d, id, () => undefined);
  const climateNow = investmentClimate(ctx, id);
  const investors = (sh: GameState, gains: string[], losses: string[]) => {
    const c1 = investmentClimate(new Ctx(sh), id);
    const sum = (c: typeof c1) => c.origins.local.factor + c.origins.national.factor + c.origins.foreign.factor;
    const ratio = sum(climateNow) > 0 ? sum(c1) / sum(climateNow) : 1;
    if (Math.abs(ratio - 1) >= 0.02) (ratio > 1 ? gains : losses).push(`investidores ×${String(Math.round(ratio * 100) / 100).replace('.', ',')}`);
  };
  const moodLines = (sh: GameState, gains: string[], losses: string[]) => {
    if (!st.politics) return;
    const c1 = new Ctx(sh);
    const groups = sh.states[id].politics!.groups;
    const byDelta = new Map<number, string[]>();
    const nonMil = groups.filter((g) => g.type !== 'military');
    const deltas = new Map<string, number>();
    for (const g of groups) {
      const g0 = st.politics!.groups.find((x) => x.id === g.id);
      if (!g0) continue;
      const dd = Math.round(approvalTarget(c1, id, g).value - approvalTarget(ctx, id, g0).value);
      deltas.set(g.id, dd);
      if (dd) byDelta.set(dd, [...(byDelta.get(dd) ?? []), groupShort(g.name)]);
    }
    const one = nonMil.length > 1 && nonMil.every((g) => deltas.get(g.id) === deltas.get(nonMil[0].id)) && groups.filter((g) => g.type === 'military').every((g) => !deltas.get(g.id));
    if (one && deltas.get(nonMil[0].id)) {
      const dd = deltas.get(nonMil[0].id)!;
      (dd > 0 ? gains : losses).push(`todos os grupos, menos os militares: humor ${dd > 0 ? '+' : '−'}${Math.abs(dd)}`);
      return;
    }
    for (const [dd, names] of [...byDelta.entries()].sort((a, c) => c[0] - a[0])) (dd > 0 ? gains : losses).push(`${names.join(', ')}: humor ${dd > 0 ? '+' : '−'}${Math.abs(dd)}`);
  };
  const money = (net: number, gains: string[], losses: string[], what = '') => {
    const dn = r1(net - base.net);
    if (Math.abs(dn) >= 0.05) (dn > 0 ? gains : losses).push(`${what}${dn > 0 ? '+' : '−'}${f1(Math.abs(dn))}/mês`);
  };

  const tax = LEVELS.map((lv) => {
    const gains: string[] = [];
    const losses: string[] = [];
    if (lv === st.taxLevel) return { level: lv, label: LEVEL_NAME.tax[lv], current: true, net: r1(base.net), gains, losses };
    const after = dryNet(d, id, (x) => {
      x.states[id].taxLevel = lv;
    });
    money(after.net, gains, losses);
    moodLines(after.sh, gains, losses);
    if (lv === 'high') losses.push(`após ${b.highTaxUnrestMonths} meses: agitação +10 nas províncias pobres`);
    if (st.taxLevel === 'high') gains.push(st.highTaxMonths > b.highTaxUnrestMonths ? 'acaba a agitação dos impostos altos' : 'sem o risco de agitação dos impostos altos');
    if (lv === 'low') gains.push('população cresce +0,1% ao ano');
    investors(after.sh, gains, losses);
    return { level: lv, label: LEVEL_NAME.tax[lv], current: false, net: r1(after.net), gains, losses };
  });

  const cur = lawLevel(ctx, id, 'tariff');
  const tariff = LEVELS.map((lv, to) => {
    const gains: string[] = [];
    const losses: string[] = [];
    if (to === cur) return { level: lv, label: LEVEL_NAME.tariff[lv], current: true, gains, losses };
    const neighbour = Math.abs(to - cur) === 1;
    if (st.politics && !neighbour) return { level: lv, label: LEVEL_NAME.tariff[lv], current: false, blocked: 'Um nível por vez: a câmara vota um passo de cada vez.', gains, losses };
    const after = dryNet(d, id, (x) => {
      x.states[id].tariffLevel = lv;
    });
    money(after.net, gains, losses, 'alfândega ');
    moodLines(after.sh, gains, losses);
    investors(after.sh, gains, losses);
    let chamber: string | undefined;
    let blocked: string | undefined;
    if (st.politics) {
      const dir = (to > cur ? 1 : -1) as 1 | -1;
      const opt = d.lawOptions('tariff', dir);
      const propose = opt?.options.find((o) => o.key.startsWith('propose:'));
      if (propose?.outcome) {
        // the bill itself (spec 0.11.0: it opens a debate); humor and revenue are already above
        const extra = (x: string) => !/humor|alfândega|^Tarifa/i.test(x);
        for (const g of propose.outcome.gains) if (!gains.includes(g) && extra(g)) gains.push(g);
        for (const l of propose.outcome.losses) if (!losses.includes(l) && extra(l)) losses.push(l);
      }
      const force = opt?.options.find((o) => o.key.startsWith('force:'));
      if (opt?.veto && !force) {
        chamber = `${opt.veto} veta a mudança: negocie ou troque o governo, na Política interna.`;
        blocked = chamber;
      } else chamber = `Abre uma pauta ${st.parliament ? 'na câmara' : 'na corte'}: ${propose?.badge ?? force?.badge ?? 'votação mês a mês'}${opt?.veto ? `; ${opt.veto} veta, e no fim você pode impor` : ''}. Um nível por vez.`;
      if (!blocked && propose?.blocked) blocked = propose.blocked;
    }
    return { level: lv, label: st.politics ? `Abrir pauta: ${LEVEL_NAME.tariff[lv].toLowerCase()}` : LEVEL_NAME.tariff[lv], current: false, net: r1(after.net), gains, losses, chamber, blocked };
  });
  return { tax, tariff, taxLevel: st.taxLevel, tariffLevel: st.tariffLevel, net: r1(base.net) };
}
