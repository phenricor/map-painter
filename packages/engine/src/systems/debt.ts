// Debt the player can act on (docs/specs/0.4.2 § 2): pay part or all of it, borrow up to the credit limit, and
// renegotiate with the bankers (a longer term at a lower rate, or a voluntary creditor commission). The debt stays
// abstract (owed to "London and Paris"): loans between states are a later step.
import type { StateId } from '@mp/shared';
import type { Ctx } from '../ctx';

const r1 = (x: number) => Math.round(x * 10) / 10;
const fmt = (x: number) => String(r1(x)).replace('.', ',');

/** what the bankers will lend in all: years of income (the restructuring threshold) */
export function debtLimit(ctx: Ctx, id: StateId): number {
  const st = ctx.s.states[id];
  return Math.max(5, Math.max(0, st.income) * 12 * ctx.bal.economy.debtLimitYears);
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
  if (!(amount > 0)) return 'Valor inválido.';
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

export function renegotiateBlocked(ctx: Ctx, id: StateId): string | null {
  const st = ctx.s.states[id];
  const b = ctx.bal.economy;
  if (!st) return 'Estado inexistente.';
  if (st.debt <= 0) return 'Não há dívida a renegociar.';
  const rep = st.flags.repudiated;
  if (typeof rep === 'number' && ctx.turn - rep < 120) return `Os banqueiros não esqueceram o calote: só em ${120 - (ctx.turn - rep)} meses.`;
  const last = st.flags.renegotiated;
  if (typeof last === 'number' && ctx.turn - last < b.renegotiateCooldown) return `Renegociada há pouco: de novo em ${b.renegotiateCooldown - (ctx.turn - last)} meses.`;
  return null;
}

export function renegotiate(ctx: Ctx, id: StateId, option: 'extend' | 'commission'): { ok: boolean; text: string } {
  const why = renegotiateBlocked(ctx, id);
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
  st.flags.creditor_commission = ctx.turn - (120 - b.commissionMonths);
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
  const borrowOpts = [Math.min(room, Math.max(5, Math.max(0, st.income) * 6)), room]
    .map((x) => r1(x))
    .filter((x, i, a) => x > 0 && a.indexOf(x) === i)
    .map((amount) => ({
      label: amount >= room - 0.05 ? 'Tomar até o teto' : `Tomar ${fmt(amount)}`,
      amount,
      gains: [`+${fmt(amount)} no tesouro`],
      losses: [`+${fmt((amount * rate) / 12)}/mês de juros`, `taxa ${fmt(rate * 100)}% ao ano`],
    }));
  const reneg = renegotiateBlocked(ctx, id);
  return {
    debt: r1(st.debt),
    rate: r1(rate * 1000) / 10,
    monthly: r1(monthly),
    limit: r1(limit),
    room: r1(room),
    rateCut: rateCut(ctx, id) > 0,
    repay: repayDistinct,
    borrow: borrowOpts,
    borrowBlocked: room <= 0 ? borrowBlocked(ctx, id, 1) : null,
    renegotiate: {
      blocked: reneg,
      options: [
        { id: 'extend' as const, label: 'Alongar o prazo', gains: [`juros −${fmt(b.renegotiateRateCut * 100)} ponto(s) por ${b.renegotiateRateMonths / 12} anos (≈ −${fmt((st.debt * b.renegotiateRateCut) / 12)}/mês)`], losses: [`prestígio −${b.renegotiatePrestige}`] },
        { id: 'commission' as const, label: 'Comissão de credores', gains: [`dívida −${Math.round(b.commissionWriteOff * 100)}% (−${fmt(st.debt * b.commissionWriteOff)})`], losses: [`alfândegas rendem a metade por ${b.commissionMonths / 12} anos`, `prestígio −${b.commissionPrestige}`] },
      ],
    },
  };
}
