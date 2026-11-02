// Spec 0.20.0 — Balanço do ano. The player's decisions with their author (bal-1), every change of the tracked numbers
// with its cause (bal-2), the verdicts (bal-3), the ranks of the period (bal-4) and the review of the period (bal-5).
//
// How a change finds its cause: the turn runs its systems inside frames (`within`). A frame measures the player's
// numbers before and after; what changed and no inner frame or explicit note claimed is the frame's own. A decision
// is a frame keyed "d:<id>"; a system is "s:<name>"; the budget lines note themselves ("b:<line>"); the numbers that
// drift toward a target note the drift ("drift:<metric>") and keep the target's parts, which the review splits by how
// each part moved in the period ("Estabilidade −7: leis −4, cansaço −3…").
import type { Decision, DecisionArea, DecisionWho, GameState, LawId, PlayerAction, Review, ReviewCause, ReviewDecision, ReviewLedger, ReviewRank, StateId, Verdict } from '@mp/shared';
import { Ctx } from '../ctx';
import { DIPLO_ACTION_PT } from '../views';
import { LAW_PT, lawLevelName } from './factions';
import { investmentGain } from './economy';
import { lawFxOf } from './lawbook';
import { RANK_CATS, RANK_CAT_PT } from './rankings';

type Snap = Record<string, number>;
interface Frame {
  key: string;
  before: Snap;
  inner: Snap;
  deep?: Snap;
}
export interface Actor {
  who: DecisionWho;
  by?: string;
  ministry?: string;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

export const METRIC_PT: Record<string, string> = {
  treasury: 'Tesouro',
  debt: 'Dívida',
  stability: 'Estabilidade',
  legitimacy: 'Legitimidade',
  prestige: 'Prestígio',
  exhaustion: 'Cansaço da guerra',
  esteem: 'Estima',
  army: 'Exército',
  navy: 'Marinha',
};

const INVEST_PT: Record<string, string> = {
  railway: 'Ferrovia',
  industry: 'Fomento industrial',
  schools: 'Escolas',
  university: 'Universidade',
  fortress: 'Fortaleza',
  port: 'Porto e estaleiro',
  mine: 'Mina',
  barracks: 'Quartel',
  arsenal: 'Arsenal',
  naval_base: 'Base naval',
  police: 'Guarda Civil',
};

const SYS_PT: Record<string, string> = {
  ai: 'Recrutamento e manutenção das forças',
  diplomacy: 'Relações com o tempo',
  rivals: 'Rivalidades',
  opinion: 'Opinião pública',
  treaties: 'Tratados em vigor',
  commitments: 'Compromissos',
  spheres: 'Esferas de influência',
  blocs: 'Blocos',
  plays: 'Crises e exigências',
  exterior: 'Mundo fora da Europa',
  colonial: 'Colônias',
  congress: 'Congressos',
  wars: 'Guerras',
  devastation: 'Devastação',
  economy: 'Economia do mês',
  markets: 'Preços do mercado mundial',
  fund: 'Fundo privado',
  factions: 'Grupos de interesse',
  parties: 'Partidos',
  grudge: 'Rancor dos grupos',
  internal: 'Política interna',
  bills: 'Pautas da Câmara',
  programs: 'Programas',
  politics: 'Política e movimentos',
  parliament: 'Câmara e eleições',
  characters: 'Personagens',
  court: 'Corte',
  research: 'Pesquisa',
  tech: 'Tecnologia',
  events: 'Eventos',
  director: 'Eventos',
  prestige: 'Prestígio do ano',
  petitions: 'Petições',
  actions: 'Outras ordens suas',
};

const BUDGET_PT: Record<string, string> = {
  impostos: 'Impostos',
  tarifas: 'Tarifas',
  colonias: 'Colônias',
  tributos: 'Tributos recebidos',
  opio: 'Ópio',
  imigracao: 'Imigração',
  remessas_do_exterior: 'Remessas do exterior',
  comercio: 'Comércio exterior',
  juros_recebidos: 'Juros recebidos',
  programas_regionais: 'Obras e socorro regionais',
  alavancas: 'Subsídios e prêmios comerciais',
  juros_emprestimos: 'Juros de empréstimos tomados',
  ambicoes_extra: 'Ambições acima da capacidade',
  exercito: 'Manutenção do exército',
  marinha: 'Manutenção da marinha',
  administracao: 'Administração',
  juros: 'Juros da dívida',
  social: 'Gastos sociais',
  socorro: 'Socorro aos pobres',
  guarnicoes: 'Guarnições',
  garantias: 'Garantias de contratos',
  remessas: 'Remessas',
  tributo: 'Tributo pago',
  obras: 'Verba de obras',
  deficit: 'Déficit coberto com dívida',
  repay: 'Pagamento automático da dívida',
};

const STAB_PART_PT: Record<string, string> = {
  legitimidade: 'Legitimidade',
  movimentos: 'Movimentos',
  exaustao: 'Cansaço da guerra',
  regioes: 'Regiões',
  ambicoes: 'Ambições fracassadas',
  impostos: 'Impostos',
  crise: 'Crise econômica',
  guerra: 'Estado de guerra',
  divida: 'Dívida alta',
  parlamento: 'Câmara',
  neutralidade: 'Neutralidade',
  leis: 'Leis',
  'grupos em revolta': 'Grupos em revolta',
  hegemonia: 'Hegemonia de um grupo',
  pacto: 'Pacto religioso',
};

/** bal-2: the ledger runs for the player's state, outside the observer mode */
export function reviewOn(ctx: Ctx): boolean {
  return !ctx.s.meta.observer && !!ctx.s.states[ctx.player] && !ctx.s.states[ctx.player].dead && ctx.bal.review.on;
}

// ---------------------------------------------------------------- the numbers
function snap(ctx: Ctx, full = false): Snap {
  const id = ctx.player;
  const st = ctx.s.states[id];
  const o: Snap = {
    treasury: st.treasury,
    debt: st.debt,
    stability: st.stability,
    legitimacy: st.legitimacy,
    prestige: st.prestige,
    exhaustion: st.warExhaustion,
    army: st.army.size,
    navy: st.navy.ships,
  };
  if (st.court) o.esteem = st.court.esteem;
  for (const g of st.politics?.groups ?? []) o[`grp:${g.id}`] = g.approval;
  // the relations: in full at the ends of a period; inside the turn, the running sums of their changes (ctx.setRelation)
  if (full) {
    for (const b of ctx.liveStates()) if (b !== id) o[`rel:${b}`] = ctx.relation(id, b);
  } else if (ctx.rev) for (const [b, v] of Object.entries(ctx.rev.rel)) o[`rel:${b}`] = v;
  return o;
}

/** the parts of the targets a decision moves directly (its impulse, bal-2) */
function deepSnap(ctx: Ctx): Snap {
  const id = ctx.player;
  const st = ctx.s.states[id];
  const o: Snap = { 'stability:impostos': st.taxLevel === 'high' ? -8 : st.taxLevel === 'low' ? 4 : 0 };
  if (st.politics) {
    o['stability:leis'] = lawFxOf(ctx, id, 'stability');
    o['legitimacy:leis'] = lawFxOf(ctx, id, 'legitimacy');
  }
  return o;
}

function diff(a: Snap, b: Snap): Snap {
  const out: Snap = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const d = (b[k] ?? 0) - (a[k] ?? 0);
    if (Math.abs(d) > 1e-6) out[k] = d;
  }
  return out;
}

// ---------------------------------------------------------------- the ledger
function state(ctx: Ctx) {
  return (ctx.s.review ??= { seq: 0, decisions: [] });
}

function ledger(ctx: Ctx): ReviewLedger {
  const r = state(ctx);
  if (!r.ledger) r.ledger = newLedger(ctx);
  return r.ledger;
}

function newLedger(ctx: Ctx): ReviewLedger {
  const pos = ctx.s.states[ctx.player].ranks?.pos;
  return { from: ctx.turn, start: snap(ctx, true), causes: {}, months: {}, parts0: {}, parts1: {}, labels: {}, ranks0: pos ? { ...pos } : undefined };
}

function add(ctx: Ctx, key: string, metric: string, amount: number): void {
  if (Math.abs(amount) < 1e-6) return;
  const L = ledger(ctx);
  const c = (L.causes[key] ??= {});
  c[metric] = (c[metric] ?? 0) + amount;
  if (key.startsWith('d:')) {
    const m = ((L.months[key] ??= {})[metric] ??= []);
    const i = Math.max(0, ctx.turn - L.from - 1);
    while (m.length <= i) m.push(0);
    m[i] += amount;
  }
}

/** the turn starts: a period starts with the player's numbers as they are now */
export function ensureLedger(ctx: Ctx): void {
  if (reviewOn(ctx)) ledger(ctx);
}

/** a change claimed by name inside the running frame (a budget line, a drift, a war's exhaustion) */
export function note(ctx: Ctx, key: string, metric: string, amount: number, label?: string): void {
  if (!ctx.rev || !reviewOn(ctx)) return;
  add(ctx, key, metric, amount);
  if (label) ledger(ctx).labels[key] ??= label;
  const f = ctx.rev.frames[ctx.rev.frames.length - 1];
  if (f) f.inner[metric] = (f.inner[metric] ?? 0) + amount;
}

/** a number moved toward its target: the drift, and the target's parts (split in the review by how each part moved) */
export function noteDrift(ctx: Ctx, metric: string, amount: number, raw: Record<string, number>): void {
  if (!ctx.rev || !reviewOn(ctx)) return;
  // some parts carry their value in the name ("prestígio 41"): the same part across the year, by its name without numbers
  const parts: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const name = k.replace(/[−+-]?\d+([.,]\d+)?%?/g, '').replace(/\s+/g, ' ').replace(/[\s:(),·-]+$/, '').trim() || k;
    parts[name] = (parts[name] ?? 0) + v;
  }
  const L = ledger(ctx);
  L.parts0[metric] ??= { ...parts };
  L.parts1[metric] = { ...parts };
  note(ctx, `drift:${metric}`, metric, amount);
}

/** runs `fn` as the cause `key`: what it changes and no inner frame claims is the key's */
export function within<T>(ctx: Ctx, key: string, fn: () => T, deep = false): T {
  if (!reviewOn(ctx)) return fn();
  ctx.rev ??= { frames: [], rel: {} };
  const f: Frame = { key, before: snap(ctx), inner: {}, deep: deep ? deepSnap(ctx) : undefined };
  ctx.rev.frames.push(f);
  try {
    return fn();
  } finally {
    ctx.rev.frames.pop();
    const d = diff(f.before, snap(ctx));
    for (const [m, v] of Object.entries(d)) add(ctx, key, m, v - (f.inner[m] ?? 0));
    for (const [m, v] of Object.entries(f.inner)) if (d[m] === undefined) add(ctx, key, m, -v);
    const parent = ctx.rev.frames[ctx.rev.frames.length - 1];
    if (parent) for (const [m, v] of Object.entries(d)) parent.inner[m] = (parent.inner[m] ?? 0) + v;
    if (f.deep && key.startsWith('d:')) {
      const imp = diff(f.deep, deepSnap(ctx));
      const dec = decisionById(ctx, Number(key.slice(2)));
      if (dec && Object.keys(imp).length) {
        dec.impulse ??= {};
        for (const [k, v] of Object.entries(imp)) dec.impulse[k] = r2((dec.impulse[k] ?? 0) + v);
      }
    }
  }
}

/** a system of the turn */
export function phase(ctx: Ctx, name: string, fn: () => void): void {
  if (!reviewOn(ctx)) return fn();
  // a war's months are its own: with one war, the war's (or its plan's) key; with several, "Guerras"
  let key = `s:${name}`;
  if (name === 'wars') {
    const mine = Object.values(ctx.s.wars).filter((w) => w.attackers.includes(ctx.player) || w.defenders.includes(ctx.player));
    const plan = ctx.s.states[ctx.player].warPlan;
    if (mine.length === 1) key = plan?.status === 'approved' && plan.decision !== undefined && plan.from <= ctx.turn && ctx.turn <= plan.until && decisionById(ctx, plan.decision) ? `d:${plan.decision}` : warKey(ctx, mine[0].id);
  }
  within(ctx, key, fn);
}

export function warKey(ctx: Ctx, warId: string): string {
  const w = ctx.s.wars[warId];
  if (w?.decision !== undefined && decisionById(ctx, w.decision)) return `d:${w.decision}`;
  const key = `war:${warId}`;
  if (w && reviewOn(ctx)) ledger(ctx).labels[key] ??= `Guerra: ${w.name}`;
  return key;
}

// ---------------------------------------------------------------- decisions
export function decisionById(ctx: Ctx, id: number): Decision | undefined {
  return ctx.s.review?.decisions.find((d) => d.id === id);
}

function newDecision(ctx: Ctx, meta: Omit<Decision, 'id' | 'turn'>): Decision {
  const r = state(ctx);
  const d: Decision = { id: ++r.seq, turn: ctx.turn, ...meta };
  r.decisions.push(d);
  return d;
}

/** a decision taken outside the player's input (a minister, the automation, the Commission, a program, a deadline) */
export function decide<T>(ctx: Ctx, meta: Omit<Decision, 'id' | 'turn'>, fn: (d: Decision | undefined) => T): T {
  if (!reviewOn(ctx) || insideDecision(ctx)) return fn(undefined);
  const d = newDecision(ctx, meta);
  const before = refsNow(ctx);
  const r = within(ctx, `d:${d.id}`, () => fn(d), true);
  captureRefs(ctx, d, before);
  dropIfIdle(ctx, d);
  return r;
}

function refsNow(ctx: Ctx) {
  return { wars: new Set(Object.keys(ctx.s.wars)), inv: new Set((ctx.s.states[ctx.player].investments ?? []).map((i) => i.id)) };
}

/** the lasting thing a decision made: the war, the work (with the cost and the gain the game showed) */
function captureRefs(ctx: Ctx, d: Decision, before: ReturnType<typeof refsNow>): void {
  const w = Object.values(ctx.s.wars).find((x) => !before.wars.has(x.id) && (x.attackers.includes(ctx.player) || x.defenders.includes(ctx.player)));
  if (w) {
    w.decision = d.id;
    d.ref = `war:${w.id}`;
  }
  const inv = (ctx.s.states[ctx.player].investments ?? []).find((i) => !before.inv.has(i.id));
  if (inv) {
    inv.decision = d.id;
    d.ref = `inv:${inv.id}`;
    d.preview = { treasury: -inv.cost, gain: r2(investmentGain(ctx, ctx.player, inv.kind, inv.province)) };
  }
}

/** the decision a lasting thing points to (a program, a bill): made once, on first use */
export function decisionFor(ctx: Ctx, ref: string, meta: Omit<Decision, 'id' | 'turn' | 'ref'>): Decision | undefined {
  if (!reviewOn(ctx)) return undefined;
  return state(ctx).decisions.find((d) => d.ref === ref) ?? newDecision(ctx, { ...meta, ref });
}

function insideDecision(ctx: Ctx): boolean {
  return !!ctx.rev?.frames.some((f) => f.key.startsWith('d:'));
}

function dropIfIdle(ctx: Ctx, d: Decision): void {
  const L = ctx.s.review?.ledger;
  if (d.ref || d.impulse || (L && L.causes[`d:${d.id}`])) return;
  const r = state(ctx);
  r.decisions = r.decisions.filter((x) => x !== d);
}

/** what an action is, for the record: its area and a title (null: not a decision — settings, notes, texts) */
export function describeAction(ctx: Ctx, a: PlayerAction): { area: DecisionArea; title: string } | null {
  const name = (id: string | undefined) => (id ? ctx.stateName(id) : '');
  const prov = (pid: string) => ctx.s.provinces[pid]?.name ?? pid;
  const x = a as PlayerAction & Record<string, unknown>;
  switch (a.type) {
    case 'invest':
      return { area: 'eco', title: `${INVEST_PT[a.kind] ?? a.kind} em ${prov(a.province)}` };
    case 'invest.cancel':
      return { area: 'eco', title: 'Obra cancelada' };
    case 'budget.set':
      return { area: 'eco', title: 'Prioridades do orçamento' };
    case 'tax.set':
      return { area: 'eco', title: `Impostos: ${x.level === 'high' ? 'altos' : x.level === 'low' ? 'baixos' : 'normais'}` };
    case 'tariff.set':
      return { area: 'eco', title: 'Tarifas' };
    case 'debt.borrow':
      return { area: 'eco', title: `Empréstimo de ${Math.round(Number(x.amount) || 0)}` };
    case 'debt.repay':
      return { area: 'eco', title: `Pagamento de ${Math.round(Number(x.amount) || 0)} da dívida` };
    case 'debt.renegotiate':
      return { area: 'eco', title: 'Renegociação da dívida' };
    case 'fund.incentive':
      return { area: 'eco', title: 'Incentivo ao fundo privado' };
    case 'immigration.focus':
    case 'immigration.prefer':
    case 'immigration.purpose':
      return { area: 'eco', title: 'Política de imigração' };
    case 'colony.establish':
    case 'colony.claim':
      return { area: 'eco', title: `Colônia: ${prov(String(x.province ?? x.colony ?? ''))}` };
    case 'colony.abandon':
    case 'colony.sell':
    case 'colony.regime':
    case 'colony.extraction':
    case 'colony.garrison':
      return { area: 'eco', title: 'Governo das colônias' };
    case 'offer.accept':
      return { area: 'eco', title: 'Oferta aceita' };
    case 'reform.propose':
    case 'politics.decree':
      return { area: 'law', title: lawTitle(x.law as LawId | undefined, x.level as number | undefined) ?? 'Reforma' };
    case 'bill.open':
      return { area: 'law', title: `Pauta: ${lawTitle(x.law as LawId | undefined, x.level as number | undefined) ?? 'nova lei'}` };
    case 'bill.decide':
      return { area: 'law', title: x.decision === 'veto' || x.veto ? 'Veto a uma pauta' : 'Sanção de uma pauta' };
    case 'politics.ban':
      return { area: 'law', title: 'Partido banido' };
    case 'politics.repress':
    case 'movement.repress':
      return { area: 'law', title: 'Repressão' };
    case 'movement.support':
      return { area: 'law', title: 'Apoio a um movimento' };
    case 'politics.deal':
      return { area: 'law', title: 'Acordo político' };
    case 'parliament.dissolve':
      return { area: 'law', title: 'Câmara dissolvida' };
    case 'parliament.cabinet':
    case 'cabinet.appoint':
      return { area: 'law', title: 'Gabinete nomeado' };
    case 'group.coopt':
      return { area: 'law', title: 'Grupo cooptado' };
    case 'culture.accept':
      return { area: 'law', title: 'Cultura aceita' };
    case 'regime.decide':
    case 'decision.take':
      return { area: 'law', title: 'Decisão de Estado' };
    case 'capital.move':
      return { area: 'law', title: 'Mudança da capital' };
    case 'court.agenda':
    case 'court.match':
    case 'court.heir':
    case 'court.abdicate':
      return { area: 'law', title: 'Corte' };
    case 'petition.answer':
      return { area: 'event', title: 'Resposta a uma petição' };
    case 'event.choose': {
      const ev = ctx.s.pendingEvents.find((e) => e.uid === a.uid)?.event;
      const ch = ev?.choices.find((c) => c.id === a.choiceId);
      return { area: 'event', title: ev ? `${ev.title}${ch?.label ? `: ${ch.label}` : ''}` : 'Escolha num evento' };
    }
    case 'intervention.apply':
      return { area: 'event', title: 'Proposta da Crônica' };
    case 'diplo':
      return { area: 'diplo', title: `${DIPLO_ACTION_PT[a.action] ?? a.action}: ${name(a.target)}` };
    case 'diplo.reply':
      return { area: 'diplo', title: 'Resposta a uma proposta' };
    case 'play.start':
      return { area: 'diplo', title: `Exigência a ${name(String(x.target))}` };
    case 'play.concede':
      return { area: 'diplo', title: 'Concessão numa crise' };
    case 'play.withdraw':
      return { area: 'diplo', title: 'Exigência retirada' };
    case 'crisis.act':
      return { area: 'diplo', title: 'Lance numa crise' };
    case 'ambition.declare':
      return { area: 'diplo', title: 'Ambição declarada' };
    case 'ambition.abandon':
      return { area: 'diplo', title: 'Ambição abandonada' };
    case 'spheres.propose':
      return { area: 'diplo', title: `Acordo de esferas proposto a ${name(String(x.target))}` };
    case 'region.works':
      return { area: 'eco', title: x.on ? 'Obras públicas abertas' : 'Obras públicas encerradas' };
    case 'region.relief':
      return { area: 'eco', title: x.on ? 'Socorro na região' : 'Socorro encerrado' };
    case 'localgov.replace':
    case 'localgov.deal':
    case 'localgov.concession':
    case 'localgov.visit':
    case 'localgov.siege':
      return { area: 'law', title: 'Governo local' };
    case 'trade.subsidy':
    case 'trade.bounty':
    case 'trade.charter':
    case 'trade.loan':
      return { area: 'eco', title: 'Comércio' };
    case 'trade.tariffWar':
      return { area: 'diplo', title: `Guerra tarifária: ${name(String(x.target))}` };
    case 'bloc.found':
    case 'bloc.invite':
    case 'bloc.leave':
    case 'bloc.expel':
    case 'bloc.dissolve':
      return { area: 'diplo', title: 'Bloco' };
    case 'congress.propose':
    case 'congress.request':
    case 'congress.vote':
    case 'congress.lobby':
    case 'concert.convene':
      return { area: 'diplo', title: 'Congresso' };
    case 'dependency.autonomy':
    case 'empire.release':
    case 'unequal.demand':
    case 'unequal.revise':
    case 'nation.form':
      return { area: 'diplo', title: a.type === 'nation.form' ? 'Nação proclamada' : 'Dependências' };
    case 'audience.apply':
      return { area: 'diplo', title: 'Audiência' };
    case 'war.declare':
      return { area: 'war', title: `Guerra declarada a ${name(String(x.target))}` };
    case 'war.join':
    case 'war.intervene':
      return { area: 'war', title: 'Entrada numa guerra' };
    case 'war.call':
      return { area: 'war', title: 'Chamado aos aliados' };
    case 'peace.propose':
    case 'peace.offer':
    case 'peace.general':
      return { area: 'war', title: 'Paz' };
    case 'war.plan':
      return { area: 'war', title: 'Plano de guerra do trimestre' };
    case 'war.devastate':
      return { area: 'war', title: 'Terra arrasada' };
    case 'war.mobilize':
      return { area: 'army', title: x.mobilize ? 'Mobilização' : 'Desmobilização' };
    case 'army.maneuvers':
      return { area: 'army', title: 'Manobras do exército' };
    case 'limits.rearm':
      return { area: 'army', title: 'Rearmamento' };
    case 'order.issue':
      return { area: 'eco', title: 'Ordem da Administração' };
    default:
      return null;
  }
}

function lawTitle(law: LawId | undefined, level: number | undefined): string | undefined {
  if (!law || !LAW_PT[law]) return undefined;
  return level === undefined ? LAW_PT[law] : `${LAW_PT[law]}: ${lawLevelName(law, level)}`;
}

/** bal-1: a player action (or one a minister applies through the same path), recorded as a decision */
export function recordAction<R extends { ok: boolean }>(ctx: Ctx, a: PlayerAction, run: () => R): R {
  if (!reviewOn(ctx) || insideDecision(ctx)) return run();
  const desc = describeAction(ctx, a);
  if (!desc) return within(ctx, 's:actions', run);
  const actor = ctx.actor ?? { who: 'player' as const };
  const d = newDecision(ctx, { ...desc, ...actor, action: a.type });
  const before = refsNow(ctx);
  const r = within(ctx, `d:${d.id}`, run, true);
  if (!r.ok) {
    dropIfIdle(ctx, d);
    return r;
  }
  captureRefs(ctx, d, before);
  // a plan put in force by the player (or the Commission's, adopted): its quarter's war is judged on it
  const plan = ctx.s.states[ctx.player].warPlan;
  if (a.type === 'war.plan' && plan) {
    plan.decision = d.id;
    d.ref = `plan:${plan.from}`;
    if (plan.by === 'commission') Object.assign(d, { who: 'commission', by: 'Comissão de Guerra' });
  }
  if ((a.type === 'reform.propose' || a.type === 'politics.decree' || a.type === 'bill.open') && (a as { law?: string }).law) d.ref ??= `law:${(a as { law: string }).law}`;
  dropIfIdle(ctx, d);
  return r;
}

/** bal-2: a finished work's yield, claimed from the taxes it raises, month by month */
export function workYield(ctx: Ctx, decision: number | undefined, gain: number): void {
  if (decision === undefined || !reviewOn(ctx) || !decisionById(ctx, decision)) return;
  const d = decisionById(ctx, decision)!;
  d.preview = { ...(d.preview ?? {}), gain: r2(gain) };
  const ys = (state(ctx).yields ??= []);
  if (!ys.some((y) => y.decision === decision)) ys.push({ decision, gain: r2(gain), until: ctx.turn + ctx.bal.review.yieldMonths });
}

/** the budget lines of the player's month (economy.ts), with the yields of the finished works taken from the taxes */
export function noteBudget(ctx: Ctx, income: Record<string, number>, expenses: Record<string, number>): void {
  if (!ctx.rev || !reviewOn(ctx)) return;
  const R = state(ctx);
  R.yields = (R.yields ?? []).filter((y) => y.until > ctx.turn && decisionById(ctx, y.decision));
  let tax = income.impostos ?? 0;
  for (const y of R.yields) {
    const g = Math.min(Math.max(0, tax), y.gain);
    if (g <= 0) continue;
    tax -= g;
    y.paid = r2((y.paid ?? 0) + g);
    note(ctx, `d:${y.decision}`, 'treasury', g);
  }
  for (const [k, v] of Object.entries({ ...income, impostos: tax })) note(ctx, `b:${k}`, 'treasury', v, BUDGET_PT[k] ?? k);
  for (const [k, v] of Object.entries(expenses)) note(ctx, `b:${k}`, 'treasury', -v, BUDGET_PT[k] ?? k);
}

export function noteDebtRoll(ctx: Ctx, key: 'deficit' | 'repay', treasury: number, debt: number): void {
  note(ctx, `b:${key}`, 'treasury', treasury, BUDGET_PT[key]);
  note(ctx, `b:${key}`, 'debt', debt, BUDGET_PT[key]);
}

// ---------------------------------------------------------------- the review of a period (bal-3..bal-5)
const W = (ctx: Ctx, metric: string): number => {
  const w = ctx.bal.review.weights as Record<string, number>;
  if (metric.startsWith('grp:')) return w.group;
  if (metric.startsWith('rel:')) return w.relation;
  return w[metric] ?? 0;
};

/** a change in common units (a point of stability is 1): how much it mattered, with its sign */
function worth(ctx: Ctx, fx: Record<string, number>): number {
  return Object.entries(fx).reduce((a, [m, v]) => a + v * W(ctx, m), 0);
}
function mainMetric(ctx: Ctx, fx: Record<string, number>): string | undefined {
  let best: string | undefined;
  let bv = 0;
  for (const [m, v] of Object.entries(fx)) {
    const x = Math.abs(v * W(ctx, m));
    if (x > bv) [best, bv] = [m, x];
  }
  return best;
}

export function metricLabel(ctx: Ctx, m: string): string {
  if (m.startsWith('rel:')) return `Relação com ${ctx.stateName(m.slice(4))}`;
  if (m.startsWith('grp:')) {
    const g = ctx.s.states[ctx.player].politics?.groups.find((x) => x.id === m.slice(4));
    return g ? `Apoio: ${g.name}` : 'Apoio de um grupo';
  }
  return METRIC_PT[m] ?? m;
}

/** the parts of a drifting number, each with its share of the drift */
function splitDrift(L: ReviewLedger, metric: string, total: number): [string, number][] {
  const p0 = L.parts0[metric] ?? {};
  const p1 = L.parts1[metric] ?? {};
  const moves = [...new Set([...Object.keys(p0), ...Object.keys(p1)])].map((k) => [k, (p1[k] ?? 0) - (p0[k] ?? 0)] as [string, number]).filter(([, v]) => Math.abs(v) > 0.05);
  const sum = moves.reduce((a, [, v]) => a + v, 0);
  if (!moves.length || Math.abs(sum) < 0.1 || Math.sign(sum) !== Math.sign(total)) return [['', total]];
  return moves.map(([k, v]) => [k, (total * v) / sum]);
}

/** a part of a target: who moved it (the period's law decisions by their impulse, the wars by their exhaustion) */
function resolvePart(ctx: Ctx, L: ReviewLedger, decisions: Decision[], metric: string, part: string, value: number, out: Map<string, number>, exhaustion?: Map<string, number>): void {
  const put = (k: string, v: number) => out.set(k, (out.get(k) ?? 0) + v);
  const base = metric.split(':')[0];
  const isLaw = part === 'leis' || Object.values(LAW_PT).some((n) => part.includes(n));
  if (isLaw) {
    const lawKey = `${base === 'legitimacy' ? 'legitimacy' : 'stability'}:leis`;
    const named = Object.entries(LAW_PT).find(([, n]) => part.includes(n))?.[0];
    const who = decisions.filter((d) => d.area === 'law' && d.turn > L.from && (named ? d.ref === `law:${named}` : !!d.impulse?.[lawKey] || d.ref?.startsWith('law:')));
    const tot = who.reduce((a, d) => a + Math.abs(d.impulse?.[lawKey] ?? 1), 0);
    if (who.length && tot > 0) {
      for (const d of who) put(`d:${d.id}`, (value * Math.abs(d.impulse?.[lawKey] ?? 1)) / tot);
      return;
    }
  }
  if (part === 'impostos') {
    const who = decisions.filter((d) => d.action === 'tax.set' && d.turn > L.from);
    if (who.length) {
      for (const d of who) put(`d:${d.id}`, value / who.length);
      return;
    }
  }
  // the war's weight: by what raised the exhaustion in the period (each war notes its own)
  if ((part === 'exaustao' || part === 'guerra') && exhaustion) {
    const ex = [...exhaustion.entries()].filter(([, v]) => v > 0);
    const tot = ex.reduce((a, [, v]) => a + v, 0);
    if (tot > 0) {
      for (const [k, v] of ex) put(k, (value * v) / tot);
      return;
    }
  }
  const key = `p:${base}:${part}`;
  L.labels[key] ??= part === '' ? 'Volta ao equilíbrio' : (STAB_PART_PT[part] ?? part.charAt(0).toUpperCase() + part.slice(1));
  put(key, value);
}

function whoOf(ctx: Ctx, key: string): DecisionWho | 'world' {
  if (key.startsWith('d:')) return decisionById(ctx, Number(key.slice(2)))?.who ?? 'world';
  return 'world';
}

/** the causes of every tracked metric in the period, the drift split by parts */
function causesOf(ctx: Ctx, L: ReviewLedger): Map<string, Map<string, number>> {
  const decisions = ctx.s.review?.decisions ?? [];
  const byMetric = new Map<string, Map<string, number>>();
  const at = (m: string) => byMetric.get(m) ?? byMetric.set(m, new Map()).get(m)!;
  // the budget's lines are one cause, the month-by-month balance (its lines are kept apart, in "budget")
  const lineKey = (key: string) => (key.startsWith('b:') && key !== 'b:deficit' && key !== 'b:repay' ? 'b:net' : key);
  L.labels['b:net'] = 'Saldo do orçamento, mês a mês';
  for (const [key, ms] of Object.entries(L.causes))
    if (!key.startsWith('drift:'))
      for (const [m, v] of Object.entries(ms)) {
        at(m).set(lineKey(key), (at(m).get(lineKey(key)) ?? 0) + v);
        if (lineKey(key) === 'b:net') at('budget').set(key, (at('budget').get(key) ?? 0) + v);
      }
  const exhaustion = byMetric.get('exhaustion');
  for (const [key, ms] of Object.entries(L.causes)) if (key.startsWith('drift:')) for (const [m, v] of Object.entries(ms)) for (const [part, pv] of splitDrift(L, m, v)) resolvePart(ctx, L, decisions, m, part, pv, at(m), exhaustion);
  return byMetric;
}

function labelOf(ctx: Ctx, L: ReviewLedger, key: string): string {
  if (key.startsWith('d:')) return decisionById(ctx, Number(key.slice(2)))?.title ?? 'Decisão';
  if (L.labels[key]) return L.labels[key];
  if (key.startsWith('s:')) return SYS_PT[key.slice(2)] ?? key.slice(2);
  if (key.startsWith('b:')) return BUDGET_PT[key.slice(2)] ?? key.slice(2);
  return key;
}

function verdictOf(ctx: Ctx, d: Decision, fx: Record<string, number>, end: number): { verdict: Verdict; why: string } {
  const b = ctx.bal.review;
  const months = end - d.turn;
  const inv = d.ref?.startsWith('inv:') ? (ctx.s.states[ctx.player].investments ?? []).find((i) => `inv:${i.id}` === d.ref) : undefined;
  if (inv) return { verdict: 'early', why: `A obra ainda está em construção: faltam ${inv.monthsLeft} meses.` };
  if (d.preview?.gain && d.ref?.startsWith('inv:')) {
    const y = ctx.s.review?.yields?.find((x) => x.decision === d.id);
    const paid = d.preview.treasury && y?.paid ? Math.min(100, Math.round((y.paid / -d.preview.treasury) * 100)) : undefined;
    return { verdict: 'yielding', why: `Rende ${String(d.preview.gain).replace('.', ',')} por mês${paid !== undefined && paid > 0 ? `; já devolveu ${paid}% do custo` : ''}.` };
  }
  const significant = Object.entries(fx).some(([m, v]) => Math.abs(v * W(ctx, m)) >= b.minEffect);
  if (!significant) return { verdict: 'none', why: 'Nenhum número mudou de forma visível.' };
  if (months < b.earlyMonths) return { verdict: 'early', why: `Tomada há ${months} ${months === 1 ? 'mês' : 'meses'}: os efeitos ainda estão chegando.` };
  const main = mainMetric(ctx, fx)!;
  const exp = d.preview?.[main];
  if (exp !== undefined && Math.sign(exp) !== Math.sign(fx[main]) && Math.abs(fx[main] * W(ctx, main)) >= b.minEffect) return { verdict: 'costly', why: `${metricLabel(ctx, main)} veio ao contrário do previsto.` };
  const cost = d.preview?.treasury;
  if (cost !== undefined && cost < 0 && (fx.treasury ?? 0) < cost * (1 + b.costOver)) return { verdict: 'costly', why: `Custou ${Math.round(-(fx.treasury ?? 0))}, mais de ${Math.round(b.costOver * 100)}% acima da prévia (${Math.round(-cost)}).` };
  const v = worth(ctx, fx);
  return v >= 0 ? { verdict: 'paid', why: 'O saldo dos efeitos foi positivo.' } : { verdict: 'costly', why: `O saldo dos efeitos foi negativo, puxado por ${metricLabel(ctx, mainMetric(ctx, Object.fromEntries(Object.entries(fx).filter(([, x]) => x < 0))) ?? main).toLowerCase()}.` };
}

const TOP = ['treasury', 'stability', 'prestige', 'debt', 'legitimacy'];

/** bal-5: the review of the period that ends now; the ledger starts again */
export function compileReview(ctx: Ctx, half?: 1 | 2): Review | undefined {
  if (!reviewOn(ctx) || !ctx.s.review?.ledger) return undefined;
  const L = ctx.s.review.ledger;
  const end = snap(ctx, true);
  const st = ctx.s.states[ctx.player];
  const year = half === 1 ? ctx.date.year : ctx.date.year - 1;
  const byMetric = causesOf(ctx, L);
  const metricCauses = (m: string): ReviewCause[] =>
    [...(byMetric.get(m) ?? new Map<string, number>()).entries()]
      .filter(([, v]) => Math.abs(v) >= 0.05)
      .map(([key, value]) => ({ key, label: labelOf(ctx, L, key), who: whoOf(ctx, key), value: r1(value), decision: key.startsWith('d:') ? Number(key.slice(2)) : undefined }))
      .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  // the relation that moved most
  const rels = Object.keys(end).filter((k) => k.startsWith('rel:'));
  const relTop = rels.sort((a, b) => Math.abs((end[b] ?? 0) - (L.start[b] ?? 0)) - Math.abs((end[a] ?? 0) - (L.start[a] ?? 0)))[0];
  const topKeys = [...TOP, ...(relTop ? [relTop] : [])];
  const numbers: Record<string, ReviewCause[]> = {};
  for (const m of [...topKeys, 'army', 'navy', 'exhaustion', 'esteem', 'budget']) if (byMetric.has(m)) numbers[m] = metricCauses(m);
  // every decision with an effect in the period
  const fxOf = new Map<number, Record<string, number>>();
  for (const [m, causes] of byMetric) for (const [key, v] of causes) if (key.startsWith('d:')) ((fxOf.get(Number(key.slice(2))) ?? fxOf.set(Number(key.slice(2)), {}).get(Number(key.slice(2))))!)[m] = v;
  const decisions: ReviewDecision[] = [];
  for (const d of ctx.s.review.decisions) {
    const fx = Object.fromEntries(Object.entries(fxOf.get(d.id) ?? {}).map(([m, v]) => [m, r1(v)]).filter(([, v]) => Math.abs(v as number) >= 0.05)) as Record<string, number>;
    const mine = d.turn > L.from;
    if (!mine && !Object.keys(fx).length) continue;
    const { verdict, why } = verdictOf(ctx, d, fx, ctx.turn);
    const main = mainMetric(ctx, fx);
    const months = main ? L.months[`d:${d.id}`]?.[main] : undefined;
    let acc = 0;
    decisions.push({
      id: d.id,
      turn: d.turn,
      area: d.area,
      who: d.who,
      by: d.by,
      ministry: d.ministry,
      title: d.title,
      fx,
      curve: main && months ? { metric: main, points: months.map((v) => r1((acc += v))) } : undefined,
      preview: d.preview,
      verdict,
      why,
      old: !mine || undefined,
    });
  }
  decisions.sort((a, b) => a.turn - b.turn);
  // what came from outside: the big causes that are not decisions
  const world = new Map<string, Record<string, number>>();
  for (const m of topKeys)
    for (const c of numbers[m] ?? [])
      if (c.who === 'world' && !c.key.startsWith('b:') && !c.key.startsWith('s:actions') && Math.abs(c.value * W(ctx, m)) >= ctx.bal.review.minEffect) {
        const fx = world.get(c.label) ?? {};
        fx[m] = c.value;
        world.set(c.label, fx);
      }
  // the share of the change explained by decisions
  let dec = 0;
  let all = 0;
  for (const m of topKeys)
    for (const c of numbers[m] ?? []) {
      const v = Math.abs(c.value * W(ctx, m));
      all += v;
      if (c.decision !== undefined) dec += v;
    }
  // authors
  const authors = new Map<string, Review['authors'][number]>();
  for (const d of decisions) {
    if (d.old) continue;
    const k = `${d.who}|${d.by ?? ''}|${d.ministry ?? ''}`;
    const a = authors.get(k) ?? { who: d.who, by: d.by, ministry: d.ministry, decisions: [], fx: {} };
    a.decisions.push(d.id);
    for (const [m, v] of Object.entries(d.fx)) a.fx[m] = r1((a.fx[m] ?? 0) + v);
    authors.set(k, a);
  }
  // highlights
  const scored = decisions.filter((d) => !d.old).map((d) => ({ d, v: worth(ctx, d.fx) }));
  const best = scored.filter((x) => x.d.verdict === 'paid' || x.d.verdict === 'yielding').sort((a, b) => b.v - a.v)[0];
  const worst = scored.filter((x) => x.d.verdict === 'costly').sort((a, b) => a.v - b.v)[0] ?? scored.filter((x) => x.v < 0).sort((a, b) => a.v - b.v)[0];
  const review: Review = {
    id: half ? `${year}-${half}` : String(year),
    year,
    half,
    from: L.from,
    to: ctx.turn,
    state: ctx.player,
    top: topKeys.map((k) => ({ key: k, label: metricLabel(ctx, k), from: r1(L.start[k] ?? 0), to: r1(end[k] ?? 0) })),
    numbers,
    decisions,
    world: [...world.entries()].slice(0, 6).map(([label, fx]) => ({ label, fx })),
    explained: all > 0 ? Math.round((dec / all) * 100) / 100 : 0,
    ranks: ranksOf(ctx, L, byMetric),
    authors: [...authors.values()],
    best: best?.d.id,
    worst: worst && worst.d.id !== best?.d.id ? worst.d.id : undefined,
    hooks: hooksOf(ctx),
    metrics: {},
  };
  for (const m of new Set([...Object.keys(numbers), ...decisions.flatMap((d) => Object.keys(d.fx)), ...[...world.values()].flatMap((fx) => Object.keys(fx))])) review.metrics[m] = m === 'budget' ? 'Orçamento' : metricLabel(ctx, m);
  review.verdict = verdictSentence(ctx, review);
  // bal-7: the chronicler writes the sentence, on the routine model; the engine's stays until it comes
  if (ctx.s.settings.models.routine !== 'off' && ctx.s.worldFlags.llm_available !== undefined) {
    const fx = (d?: ReviewDecision) => (d ? `${d.title} (${Object.entries(d.fx).slice(0, 2).map(([m, v]) => `${review.metrics[m] ?? m} ${v > 0 ? '+' : ''}${v}`).join(', ')})` : undefined);
    ctx.out.llmRequests.push({
      id: `rev_${review.id}`,
      fn: 'review.verdict',
      turn: ctx.turn,
      payload: {
        state: ctx.stateName(ctx.player),
        period: half ? `${half}º semestre de ${year}` : `ano de ${year}`,
        numbers: review.top.map((t) => `${t.label}: ${Math.round(t.from)} → ${Math.round(t.to)}`),
        best: fx(decisions.find((d) => d.id === review.best)),
        worst: fx(decisions.find((d) => d.id === review.worst)),
        ranks: review.ranks.filter((x) => x.from !== undefined && x.from !== x.to).slice(0, 4).map((x) => `${x.key === 'power' ? 'Poder' : x.key === 'score' ? 'Pontuação' : (RANK_CAT_PT[x.key as keyof typeof RANK_CAT_PT] ?? x.key)}: ${x.from}º → ${x.to}º`),
        world: review.world.slice(0, 3).map((w) => w.label),
        model: ctx.s.settings.models.routine,
      },
    });
  }
  const reviews = (ctx.s.reviews ??= []);
  reviews.push(review);
  // the old ones keep the top, the highlights and the sentence
  for (const r of reviews.slice(0, Math.max(0, reviews.length - ctx.bal.review.keepFull))) slim(r);
  // the next period; the decisions still pointed to stay
  ctx.s.review.ledger = newLedger(ctx);
  const keep = new Set((ctx.s.review.yields ?? []).map((y) => y.decision));
  for (const w of Object.values(ctx.s.wars)) if (w.decision !== undefined) keep.add(w.decision);
  for (const i of st.investments ?? []) if (i.decision !== undefined) keep.add(i.decision);
  ctx.s.review.decisions = ctx.s.review.decisions.filter((d) => d.turn > ctx.turn - ctx.bal.review.keepMonths || keep.has(d.id));
  ctx.ticker(`Balanço de ${review.id.replace('-1', ' (1º semestre)').replace('-2', ' (2º semestre)')} pronto.`, undefined, 2);
  return review;
}

/** bal-7: the chronicler's sentence arrived */
export function setReviewText(ctx: Ctx, requestId: string, text: string): string | null {
  const r = ctx.s.reviews?.find((x) => `rev_${x.id}` === requestId);
  if (!r) return 'Balanço não encontrado.';
  if (text?.trim()) {
    r.verdict = String(text).trim().slice(0, 400);
    r.verdictLlm = true;
  }
  return null;
}

function slim(r: Review): void {
  if (r.slim) return;
  const keep = new Set([r.best, r.worst].filter((x) => x !== undefined));
  r.decisions = r.decisions.filter((d) => keep.has(d.id));
  r.numbers = {};
  r.ranks = [];
  r.world = [];
  r.authors = [];
  r.slim = true;
}

/** bal-4: the ranks from the start of the period to now; the grade's change split by the causes behind it */
function ranksOf(ctx: Ctx, L: ReviewLedger, byMetric: Map<string, Map<string, number>>): ReviewRank[] {
  const me = ctx.s.states[ctx.player];
  const r = me.ranks;
  if (!r) return [];
  const h = me.rankHistory ?? [];
  const prev = h.length >= 2 ? h[h.length - 2] : undefined;
  const p0 = L.ranks0 ?? r.prevPos ?? {};
  // who passed whom: by the places of the two Januaries, in each ranking
  const lines = (id: string) => ctx.s.states[id]?.rankHistory ?? [];
  const placeOf = (id: string, key: string, back: number): number | undefined => {
    const hs = lines(id);
    const line = hs[hs.length - 1 - back];
    if (!line) return undefined;
    if (key === 'power') return line.power;
    if (key === 'score') return line.scorePos;
    const i = RANK_CATS.indexOf(key as (typeof RANK_CATS)[number]);
    return line.pos?.[i] || undefined;
  };
  const others = ctx.liveStates().filter((x) => x !== ctx.player);
  const underlying: Record<string, string> = { army: 'army', navy: 'navy', stability: 'stability', influence: 'prestige' };
  const notes0 = prev?.notes;
  const out: ReviewRank[] = [];
  for (const key of ['power', 'score', ...RANK_CATS]) {
    const to = r.pos[key];
    if (to === undefined) continue;
    const from = p0[key];
    const ci = RANK_CATS.indexOf(key as (typeof RANK_CATS)[number]);
    const noteTo = key === 'power' ? r.power : key === 'score' ? r.score : Math.round(r.note[key as (typeof RANK_CATS)[number]]);
    const noteFrom = key === 'power' ? undefined : key === 'score' ? prev?.score : ci >= 0 && notes0 ? notes0[ci] : undefined;
    const causes: ReviewCause[] = [];
    const u = underlying[key];
    if (u && noteFrom !== undefined && byMetric.has(u)) {
      const dn = noteTo - noteFrom;
      const cs = [...byMetric.get(u)!.entries()];
      const tot = cs.reduce((a, [, v]) => a + v, 0);
      if (Math.abs(tot) > 1e-6 && Math.abs(dn) >= 0.5 && Math.sign(tot) === Math.sign(dn)) for (const [k, v] of cs) if (Math.abs((dn * v) / tot) >= 0.3) causes.push({ key: k, label: labelOf(ctx, L, k), who: whoOf(ctx, k), value: r1((dn * v) / tot), decision: k.startsWith('d:') ? Number(k.slice(2)) : undefined });
      causes.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    }
    const passed: StateId[] = [];
    const passedBy: StateId[] = [];
    if (from !== undefined)
      for (const o of others) {
        const a0 = placeOf(o, key, 1);
        const a1 = placeOf(o, key, 0);
        if (a0 === undefined || a1 === undefined) continue;
        if (a0 < from && a1 > to) passed.push(o);
        if (a0 > from && a1 < to) passedBy.push(o);
      }
    out.push({ key, from, to, noteFrom: noteFrom !== undefined ? r1(noteFrom) : undefined, noteTo: r1(noteTo), causes: causes.slice(0, 8), passed, passedBy });
  }
  return out;
}

/** three hooks for the next period, by rule */
function hooksOf(ctx: Ctx): string[] {
  const st = ctx.s.states[ctx.player];
  const out: string[] = [];
  const soon = (st.investments ?? []).filter((i) => !i.private && i.monthsLeft <= 12).sort((a, b) => a.monthsLeft - b.monthsLeft)[0];
  if (soon) out.push(`${INVEST_PT[soon.kind] ?? soon.kind} em ${ctx.s.provinces[soon.province]?.name ?? soon.province} fica pronta em ${soon.monthsLeft} ${soon.monthsLeft === 1 ? 'mês' : 'meses'}.`);
  const interest = st.expenseBreakdown?.juros ?? 0;
  if (st.income > 0 && interest / st.income >= ctx.bal.review.interestShare) out.push(`Os juros da dívida já comem ${Math.round((interest / st.income) * 100)}% da receita.`);
  const low = (st.politics?.groups ?? []).filter((g) => !g.banned && g.clout >= 10).sort((a, b) => a.approval - b.approval)[0];
  if (low && low.approval <= ctx.bal.review.lowApproval) out.push(`O apoio de ${low.name} está em ${Math.round(low.approval)}, perto do ponto em que o grupo se revolta.`);
  const foe = ctx
    .liveStates()
    .filter((x) => x !== ctx.player && ctx.neighbors(ctx.player).includes(x))
    .map((x) => [x, ctx.relation(ctx.player, x)] as const)
    .sort((a, b) => a[1] - b[1])[0];
  if (foe && foe[1] <= ctx.bal.review.lowRelation) out.push(`A relação com ${ctx.stateName(foe[0])} está em ${Math.round(foe[1])}: perto de uma guerra.`);
  return out.slice(0, 3);
}

/** bal-7: the opening sentence without the LLM — the biggest gain and the biggest loss of the period */
function verdictSentence(ctx: Ctx, r: Review): string {
  const name = ctx.stateName(r.state);
  const moves = r.top.map((t) => ({ t, d: (t.to - t.from) * W(ctx, t.key) * (t.key === 'debt' ? -1 : 1) }));
  const up = moves.filter((m) => m.d > 0).sort((a, b) => b.d - a.d)[0];
  const down = moves.filter((m) => m.d < 0).sort((a, b) => a.d - b.d)[0];
  const power = r.ranks.find((x) => x.key === 'power');
  const p = power && power.from !== undefined && power.from !== power.to ? `${name} ${power.to < power.from ? 'subiu' : 'caiu'} para ${power.to}º em Poder` : `${name} ficou em ${power?.to ?? '?'}º em Poder`;
  const fmt = (m: { t: Review['top'][number] }) => `${m.t.label.toLowerCase()} ${m.t.to > m.t.from ? 'subiu' : 'caiu'} de ${Math.round(m.t.from)} para ${Math.round(m.t.to)}`;
  return `${p}${up ? `; ${fmt(up)}` : ''}${down ? `, mas ${fmt(down)}` : ''}.`;
}

/** January (and July in the half-year mode): the review of the period that ended */
export function reviewMonthly(ctx: Ctx): void {
  if (!reviewOn(ctx)) return;
  const half = ctx.s.settings.reviewEvery === 6;
  const L = ledger(ctx);
  const m = ctx.date.month;
  if (L.from === ctx.turn) return;
  if (m === 1) compileReview(ctx, half ? 2 : undefined);
  else if (half && m === 7) compileReview(ctx, 1);
}

/** for tests and tools: the causes of a metric in the running period */
export function runningCauses(s: GameState, metric: string): ReviewCause[] {
  const ctx = new Ctx(s);
  const L = s.review?.ledger;
  if (!L) return [];
  return [...(causesOf(ctx, L).get(metric) ?? new Map()).entries()].map(([key, value]) => ({ key, label: labelOf(ctx, L, key), who: whoOf(ctx, key), value: r1(value) }));
}

export { RANK_CAT_PT };
