// Debt the player can act on (docs/specs/0.4.2 § 2): pay part or all of it, borrow up to the credit limit, and
// renegotiate with the bankers (a longer term at a lower rate, or a voluntary creditor commission). The debt stays
// abstract (owed to "London and Paris"): loans between states are a later step.
import { grudgeFxOf } from './grudge';
import { lawFxOf } from './lawbook';
import type { StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { collectReach, commissionUntil, defaultSince, interestParts, turnDatePt } from './economy';
import { stateGdp } from './gdp';

const r1 = (x: number) => Math.round(x * 10) / 10;
const fmt = (x: number) => String(r1(x)).replace('.', ',');

/** what the bankers will lend in all: years of income (the restructuring threshold) */
export function debtLimit(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  // spec 0.10.0 pib-15: a share of the GDP the state reaches
  // spec 0.17.0 leg-1: the banking law (metallic money lends less)
  const laws = Math.max(0.2, 1 + lawFxOf(ctx, id, 'loanCap') / 100);
  if (ctx.bal.features.gdp) return Math.max(5, Math.round(stateGdp(ctx, id).total * 12 * collectReach(ctx, id) * ctx.bal.economy.debtLimitGdp * laws));
  return Math.max(5, Math.max(0, st.income) * 12 * ctx.bal.economy.debtLimitYears * laws);
}

/** a renegotiated term lowers the rate for a while (read by the monthly rate) */
export function rateCut(ctx: Ctx, id: StateId): number {
  const until = ctx.s.states[id]?.flags.rate_cut_until;
  return typeof until === 'number' && until > ctx.turn ? ctx.bal.economy.renegotiateRateCut : 0;
}

export function repayDebt(ctx: Ctx, id: StateId, amount: number): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  if (!st) return { ok: false, text: 'Estado inexistente.' };
  if (st.debt <= 0) return { ok: false, text: 'Não há dívida a pagar.' };
  const pay = r1(Math.min(Math.max(0, amount), st.debt, st.treasury));
  if (pay <= 0) return { ok: false, text: 'O tesouro está vazio.' };
  st.debt = r1(st.debt - pay);
  st.treasury = r1(st.treasury - pay);
  return { ok: true, text: `Pagos ${fmt(pay)} da dívida; restam ${fmt(st.debt)}. Juros: −${fmt((pay * st.interestRate) / 12)}/mês.` };
}

export function borrowBlocked(ctx: Ctx, id: StateId, amount: number): string | null {
  const st = ctx.s.states[id];
  if (!st) return 'Estado inexistente.';
  if (st.tier === 'insurgent') return 'Insurgentes não têm crédito.';
  // after a default the bankers keep their doors shut for a while (spec 0.5.0 eco-3)
  const since = defaultSince(ctx, id);
  const shut = ctx.bal.economy.defaultNoCreditMonths;
  if (since !== undefined && ctx.turn - since < shut) return `Os banqueiros não emprestam a quem deu calote há menos de ${Math.round(shut / 12)} anos: de novo em ${turnDatePt(ctx, since + shut)}.`;
  if (!(amount > 0)) return 'Valor inválido.';
  // spec 0.17.0 ran-2: the bankers boycott the bonds
  if (grudgeFxOf(ctx, id, 'noLoans') > 0) return 'Os banqueiros boicotam os títulos: nenhum empréstimo enquanto o boicote durar.';
  const room = debtLimit(ctx, id) - st.debt;
  if (room <= 0) return `Os banqueiros não emprestam mais: a dívida já está no teto (${fmt(debtLimit(ctx, id))}).`;
  if (amount > room + 1e-9) return `Acima do teto: os banqueiros emprestam no máximo mais ${fmt(room)}.`;
  return null;
}

export function borrow(ctx: Ctx, id: StateId, amount: number): { ok: boolean; text: string } {
  const why = borrowBlocked(ctx, id, amount);
  if (why) return { ok: false, text: why };
  const st = ctx.s.states[id];
  st.debt = r1(st.debt + amount);
  st.treasury = r1(st.treasury + amount);
  return { ok: true, text: `Empréstimo de ${fmt(amount)} a ${fmt(st.interestRate * 100)}% ao ano: +${fmt((amount * st.interestRate) / 12)}/mês de juros.` };
}

/** Why a voluntary creditor commission cannot be asked for: one already sits on the customs (spec 0.5.0 eco-4). */
export function commissionBlocked(ctx: Ctx, id: StateId): string | null {
  const until = commissionUntil(ctx, id);
  return until !== undefined && until >= ctx.turn ? `As alfândegas já estão sob comissão até ${turnDatePt(ctx, until)}.` : null;
}

export function renegotiateBlocked(ctx: Ctx, id: StateId, option?: 'extend' | 'commission'): string | null {
  const st = ctx.s.states[id];
  const b = ctx.bal.economy;
  if (!st) return 'Estado inexistente.';
  if (st.debt <= 0) return 'Não há dívida a renegociar.';
  if (option === 'commission') {
    const c = commissionBlocked(ctx, id);
    if (c) return c;
  }
  const rep = st.flags.repudiated;
  if (typeof rep === 'number' && ctx.turn - rep < 120) return `Os banqueiros não esqueceram o calote: só em ${120 - (ctx.turn - rep)} meses.`;
  const last = st.flags.renegotiated;
  if (typeof last === 'number' && ctx.turn - last < b.renegotiateCooldown) return `Renegociada há pouco: de novo em ${b.renegotiateCooldown - (ctx.turn - last)} meses.`;
  return null;
}

export function renegotiate(ctx: Ctx, id: StateId, option: 'extend' | 'commission'): { ok: boolean; text: string } {
  const why = renegotiateBlocked(ctx, id, option);
  if (why) return { ok: false, text: why };
  const st = ctx.s.states[id];
  const b = ctx.bal.economy;
  st.flags.renegotiated = ctx.turn;
  if (option === 'extend') {
    st.flags.rate_cut_until = ctx.turn + b.renegotiateRateMonths;
    st.prestige = Math.max(0, st.prestige - b.renegotiatePrestige);
    return { ok: true, text: `Prazo alongado: juros ${fmt(b.renegotiateRateCut * 100)} ponto(s) menores por ${b.renegotiateRateMonths / 12} anos.` };
  }
  const cut = r1(st.debt * b.commissionWriteOff);
  st.debt = r1(st.debt - cut);
  // the commission halves the customs while it sits; the flag expires 120 months after its stamp, so a voluntary
  // commission is stamped back-dated to last `commissionMonths`
  st.flags.creditor_commission = ctx.turn - (b.restructuringCommissionMonths - b.commissionMonths);
  st.prestige = Math.max(0, st.prestige - b.commissionPrestige);
  ctx.chronicle('economy.crisis', [id], `${st.name} aceita uma comissão de credores sobre suas alfândegas em troca de um abatimento da dívida.`, {}, 2);
  return { ok: true, text: `Dívida abatida em ${fmt(cut)}; as alfândegas rendem a metade por ${b.commissionMonths / 12} anos.` };
}

/** Everything the Economy tab shows about the debt, with gain and loss before each click. */
export function debtView(ctx: Ctx, id: StateId) {
  const st = ctx.s.states[id];
  const b = ctx.bal.economy;
  const rate = st.interestRate;
  const monthly = (st.debt * rate) / 12;
  const limit = debtLimit(ctx, id);
  const room = Math.max(0, limit - st.debt);
  const reserve = Math.max(0, st.expenses) * 3;
  const repay = [0.25, 0.5, 1].map((f) => {
    const amount = r1(Math.min(st.debt * f, st.treasury));
    const after = st.treasury - amount;
    return {
      label: f === 1 ? 'Pagar o que der' : `Pagar ${f * 100}%`,
      amount,
      gains: [`economiza ${fmt((amount * rate) / 12)}/mês de juros`, ...(amount >= st.debt - 0.05 ? ['fica sem dívida'] : [])],
      losses: [`tesouro fica em ${fmt(after)}`, ...(after < reserve ? ['caixa curto: menos de 3 meses de despesa'] : [])],
      blocked: st.debt <= 0 ? 'Não há dívida.' : amount <= 0 ? 'O tesouro está vazio.' : null,
    };
  });
  // with a small treasury the steps collapse into one amount: keep only distinct ones (the largest label wins)
  const repayDistinct = repay.filter((o, i) => !repay.slice(i + 1).some((x) => x.amount === o.amount));
  const autoRepay = !!ctx.s.settings.autoRepay;
  const income = Math.max(0, st.income);
  const keepAbove = income * b.autoRepayAboveMonths;
  const borrowOpts = [Math.min(room, Math.max(5, income * 6)), room]
    .map((x) => r1(x))
    .filter((x, i, a) => x > 0 && a.indexOf(x) === i)
    .map((amount) => {
      const top = amount >= room - 0.05;
      const after = st.treasury + amount;
      // what the automatic amortization would send back next month (spec 0.5.0 eco-1)
      const back = autoRepay && after > Math.max(10, keepAbove) ? Math.min(st.debt + amount, after - income * b.autoRepayKeepMonths) : 0;
      const reserve = st.expenses > 0 ? Math.floor(after / st.expenses) : null;
      return {
        label: top ? 'Tomar até o teto' : `Tomar ${fmt(amount)}`,
        amount,
        gains: [
          back > 0 ? `+${fmt(amount)} no tesouro` : `+${fmt(amount)} no tesouro, e ele fica lá até você usar ou pagar`,
          ...(top && reserve !== null ? [`reserva de guerra de ${reserve} meses`] : []),
        ],
        losses: [
          `+${fmt((amount * rate) / 12)}/mês de juros`,
          `taxa ${fmt(rate * 100)}% ao ano`,
          ...(back > 0 ? [`a amortização automática devolve ${fmt(back)} no mês seguinte`] : []),
          ...(top ? ['perto do teto, a reestruturação fica a um passo'] : []),
        ],
      };
    });
  const reneg = renegotiateBlocked(ctx, id);
  const blockedNow = borrowBlocked(ctx, id, Math.max(1e-6, Math.min(1, room)));
  const parts = interestParts(ctx, id);
  const pct = (x: number) => r1(x * 1000) / 10;
  const since = defaultSince(ctx, id);
  const ratePartsList = [
    { label: `base pela estabilidade (${String(Math.round(st.stability)).replace('-', '−')})`, value: pct(parts.base) },
    ...(Math.abs(parts.prestige) >= 0.0005 ? [{ label: `prestígio ${Math.round(st.prestige)}`, value: pct(parts.prestige) }] : []),
    ...(parts.defaulted ? [{ label: since !== undefined ? `marca de calote (até ${turnDatePt(ctx, since + b.defaultMemoryMonths).replace(/^.* de /, '')})` : 'marca de calote', value: pct(parts.defaulted) }] : []),
    ...(parts.renegotiated ? [{ label: 'prazo renegociado', value: pct(parts.renegotiated) }] : []),
    ...(parts.bank ? [{ label: 'banco nacional', value: pct(parts.bank) }] : []),
  ];
  const sumParts = ratePartsList.reduce((t, x) => t + x.value, 0);
  const total = pct(parts.total);
  // the floor and the ceiling of the market
  if (Math.abs(sumParts - total) >= 0.05) ratePartsList.push({ label: total > sumParts ? 'piso do mercado' : 'teto do mercado', value: r1((total - sumParts) * 10) / 10 });
  const commission = commissionBlocked(ctx, id);
  return {
    debt: r1(st.debt),
    rate: r1(rate * 1000) / 10,
    monthly: r1(monthly),
    limit: r1(limit),
    room: r1(room),
    rateCut: rateCut(ctx, id) > 0,
    /** spec 0.5.0 eco-3: where the rate comes from, in percentage points */
    rateParts: ratePartsList,
    rateTotal: total,
    /** spec 0.5.0 eco-1: the player's automatic amortization */
    autoRepay,
    autoRepayAbove: b.autoRepayAboveMonths,
    repay: repayDistinct,
    borrow: blockedNow ? [] : borrowOpts,
    borrowBlocked: blockedNow,
    renegotiate: {
      blocked: reneg,
      options: [
        { id: 'extend' as const, label: 'Alongar o prazo', gains: [`juros −${fmt(b.renegotiateRateCut * 100)} ponto(s) por ${b.renegotiateRateMonths / 12} anos (≈ −${fmt((st.debt * b.renegotiateRateCut) / 12)}/mês)`], losses: [`prestígio −${b.renegotiatePrestige}`], blocked: reneg },
        { id: 'commission' as const, label: 'Comissão de credores', gains: [`dívida −${Math.round(b.commissionWriteOff * 100)}% (−${fmt(st.debt * b.commissionWriteOff)})`], losses: [`alfândegas rendem a metade por ${b.commissionMonths / 12} anos`, `prestígio −${b.commissionPrestige}`], blocked: st.debt > 0 ? (commission ?? reneg) : reneg },
      ],
    },
  };
}
