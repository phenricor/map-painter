// Read-only views for spec 0.5.0 § 2 (diplomacy and vassals): what each unilateral action costs, the treaties with a
// state and how to leave them, the blocs (spheres, customs unions, confederations), the proposals the player
// receives with their effects, and foreign agents. Pure: nothing here changes the state.
import { CLAUSE_PT, leakChance, treatiesOn, visibleClauses } from './systems/treaties';
import type { DiploActionKind, DiploMessage, GameState, StateId, Treaty } from '@mp/shared';
import { Ctx } from './ctx';
import { acceptance, baselineParts, diploBlocked, provincePrice, unionLedBy, unionOf } from './systems/diplomacy';
import { grievancesBetween } from './systems/grievance';
import { clauseLine, commitmentsBetween, yearOf } from './systems/commitments';
import { ownPowerScore, powerScore } from './systems/rank';
import { AUTONOMY_PT, autonomyOf, credibilityOf, influenceOf, protectionNote, sphereMembers, tributeShare } from './systems/spheres';
import { provinceProduction } from './systems/economy';
import { positionLabel } from './systems/audience';
import { disloyaltyCost } from './systems/loyalty';
import { TREATY_PT } from './rules/describe';
import { allBlocs } from './views-blocs';
import { distancePenalty, linksBetween } from './systems/links';

const n1 = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',');
const n0 = (x: number) => String(Math.round(x));

/** Relations gained by a subsidy of `amount` (the rule in executeAction). */
export function subsidyRelations(ctx: Ctx, to: StateId, amount: number): number {
  return Math.round(Math.min(20, 5 + amount / Math.max(1, ctx.s.states[to]?.income ?? 1)));
}

/** One line with the cost and the effect of an action taken alone (spec 0.5.0 dip-5). */
export function unilateralEffect(ctx: Ctx, from: StateId, to: StateId, action: DiploActionKind, params: Record<string, unknown> = {}): string {
  const A = ctx.s.states[from];
  const B = ctx.s.states[to];
  const b = ctx.bal.bonds;
  if (!A || !B) return '';
  switch (action) {
    case 'improve_relations':
      return 'relações +8 · boa vontade duradoura +5 · de novo em 6 meses';
    case 'insult':
      return 'relações −25 · prestígio +2 · eles ganham casus belli contra você por 2 anos';
    case 'subsidy': {
      const amount = Math.round(Number(params.amount ?? Math.max(5, A.income * 2)));
      return `relações +${subsidyRelations(ctx, to, amount)} · favor devido · tesouro ${n0(A.treasury)} → ${n0(A.treasury - amount)}`;
    }
    case 'fabricate_claim':
      return 'prestígio −3 · leva 12 meses · depois, casus belli por 3 anos';
    case 'support_movement': {
      const cost = Math.max(5, A.income);
      return `custa ${n0(cost)} (1 mês de receita) · força do movimento +8 · relações −15`;
    }
    case 'mission': {
      const cost = Math.max(5, Math.round(A.income * ctx.bal.spheres.missionCost * 10) / 10);
      return `custa ${n1(cost)} · influência +${ctx.bal.spheres.missionGain} · relações +3`;
    }
    case 'leave_sphere':
      return `relações com ${B.name} −${b.leaveSphereRelations} · deixa a proteção e a restrição de alianças`;
    case 'release_sphere':
      return `credibilidade −${b.releaseCredibility} · prestígio −${b.releasePrestige}`;
    case 'grant_independence': {
      const tribute = Math.max(0, B.income) * tributeShare(ctx, to);
      return `prestígio −${b.independencePrestige} · relações +${b.independenceRelations} · tributo perdido ${n1(tribute)}/mês`;
    }
    default:
      return '';
  }
}

/** What breaking a treaty of `type` with `to` costs, in the words the button shows (spec 0.5.0 dip-1). */
export function breakCost(ctx: Ctx, type: string): string[] {
  const b = ctx.bal.bonds;
  const out = [`relações −${b.breakRelations}`];
  if (type === 'alliance' || type === 'guarantee') out.push(`prestígio −${b.breakPrestige}`);
  if (type === 'non_aggression') out.push(`infâmia +${b.breakNonAggressionInfamy}`);
  if (type === 'customs_union') out.push(`perde +${Math.round(ctx.bal.economy.customsUnionBonus * 100)}% de impostos e alfândega`);
  return out;
}

const TREATY_EXPLAIN: Record<string, string> = {
  alliance: 'Cada um entra nas guerras do outro; recusar um chamado desfaz a aliança.',
  defensive_pact: 'Cada um defende o outro se for atacado.',
  non_aggression: 'Nenhum dos dois ataca o outro enquanto vale.',
  confederation: 'Defesa comum: os membros acodem quem for atacado de fora.',
};

export interface TreatyRow {
  type: string;
  label: string;
  detail: string;
  explain?: string;
  until?: string;
  /** the action that leaves it, with its cost (null when it cannot be left from here) */
  leave: { action: DiploActionKind; params?: Record<string, unknown>; label: string; cost: string[]; blocked?: string } | null;
  /** spec 0.10.0 tra-4: the term (share run, end), the clauses (a lock on the secret ones) and the yearly leak risk */
  term?: { pct: number; ends: string; years?: number };
  clauses?: { label: string; secret: boolean; leaked: boolean }[];
  leakRisk?: number;
}

/** Treaties between the player and `target`, each with how to leave it and what that costs (dip-1, dip-2, dip-3, dip-7). */
export function treatiesWith(s: GameState, target: StateId): TreatyRow[] {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const T = s.states[target];
  if (!T) return [];
  const b = ctx.bal.bonds;
  const rows: TreatyRow[] = [];
  const until = (t: Treaty) => (t.expires ? `até ${t.expires.year}` : undefined);
  for (const t of s.diplomacy.treaties) {
    if (!t.members.includes(me) || !t.members.includes(target)) continue;
    const before = rows.length;
    pushTreatyRow(t);
    const row = rows[before];
    if (row && t.type !== 'truce' && treatiesOn(ctx)) {
      if (t.expires) {
        const total = Math.max(1, (t.expires.year - t.started.year) * 12 + (t.expires.month - t.started.month));
        const run = (ctx.date.year - t.started.year) * 12 + (ctx.date.month - t.started.month);
        row.term = { pct: Math.round(Math.min(1, Math.max(0, run / total)) * 100), ends: `${String(t.expires.month).padStart(2, '0')}/${t.expires.year}`, years: t.years };
      }
      const cl = visibleClauses(t, me);
      if (cl.length) row.clauses = cl.map((c) => ({ label: `${CLAUSE_PT[c.kind]}${c.against ? `: ${ctx.stateName(c.against)}` : ''}${c.amount ? ` (${c.amount}/mês)` : ''}`, secret: !!c.secret, leaked: !!c.leaked }));
      if (cl.some((c) => c.secret && !c.leaked)) row.leakRisk = Math.round(leakChance(ctx, t) * 100);
    }
  }
  return rows;

  function pushTreatyRow(t: Treaty): void {
    const label = (TREATY_PT[t.type] ?? t.type).replace(/^./, (c) => c.toUpperCase());
    const brk = (lbl = 'Romper'): TreatyRow['leave'] => ({ action: 'break_treaty', params: { type: t.type }, label: lbl, cost: breakCost(ctx, t.type), blocked: diploBlocked(ctx, me, target, 'break_treaty', { type: t.type }) ?? undefined });
    switch (t.type) {
      case 'alliance':
      case 'defensive_pact':
      case 'non_aggression':
        rows.push({ type: t.type, label, detail: until(t) ?? 'sem prazo', explain: TREATY_EXPLAIN[t.type], until: until(t), leave: brk() });
        break;
      case 'guarantee': {
        const mine = t.members[0] === me;
        rows.push({ type: t.type, label, detail: mine ? `você garante ${T.name}` : `${T.name} garante você`, explain: mine ? `Se ${T.name} for atacado, você é chamado a defendê-lo.` : `Se você for atacado, ${T.name} é chamado a defendê-lo.`, leave: brk() });
        break;
      }
      case 'military_access': {
        const theyGrant = t.members[0] === me;
        const who = theyGrant ? T.name : 'você';
        rows.push({
          type: t.type,
          label,
          detail: `${theyGrant ? 'eles concedem' : 'você concede'}${until(t) ? ` · ${until(t)}` : ''}`,
          explain: theyGrant
            ? `Seus exércitos podem atravessar as terras de ${T.name} para abrir frentes por terra contra quem faz fronteira com elas, e as águas de ${T.name} contam como suas bases.`
            : `Os exércitos de ${T.name} podem atravessar as suas terras (concedido por ${who}) para chegar aos inimigos deles.`,
          until: until(t),
          leave: brk(),
        });
        break;
      }
      case 'customs_union':
        rows.push({ type: t.type, label: t.name ?? label, detail: `${t.members.length} membros · líder ${ctx.stateName(t.leader ?? t.members[0])}`, explain: `+${Math.round(ctx.bal.economy.customsUnionBonus * 100)}% de impostos e alfândega para cada membro.`, leave: brk('Sair da união') });
        break;
      case 'confederation':
        rows.push({ type: t.type, label: t.name ?? label, detail: `${t.members.length} membros`, explain: TREATY_EXPLAIN.confederation, leave: brk('Sair da confederação') });
        break;
      case 'sphere': {
        const iProtect = t.members[0] === me;
        rows.push({
          type: t.type,
          label,
          detail: iProtect ? `${T.name} está na sua esfera` : `você está na esfera de ${T.name}`,
          explain: iProtect ? `A sua força dissuade quem atacar ${T.name}.` : `A força de ${T.name} dissuade quem atacar você; em troca, nada de alianças com os rivais de ${T.name}.`,
          leave: iProtect
            ? { action: 'release_sphere', label: 'Liberar da esfera', cost: [`credibilidade −${b.releaseCredibility}`, `prestígio −${b.releasePrestige}`] }
            : { action: 'leave_sphere', label: 'Deixar a esfera', cost: [`relações com ${T.name} −${b.leaveSphereRelations}`] },
        });
        break;
      }
      case 'vassalage':
      case 'personal_union': {
        const iRule = t.members[0] === me;
        rows.push({
          type: t.type,
          label,
          detail: iRule ? `${T.name} é seu ${AUTONOMY_PT[autonomyOf(ctx, target)]}` : `você é ${AUTONOMY_PT[autonomyOf(ctx, me)]} de ${T.name}`,
          leave: iRule ? { action: 'grant_independence', label: 'Conceder independência', cost: [unilateralEffect(ctx, me, target, 'grant_independence')] } : null,
        });
        break;
      }
      case 'truce':
        rows.push({ type: t.type, label, detail: until(t) ?? '', explain: 'Atacar antes do fim da trégua custa infâmia +10.', leave: null });
        break;
      default:
        rows.push({ type: t.type, label, detail: until(t) ?? '', leave: null });
    }
  }
}

// ------------------------------------------------------------------ blocs (dip-8; spec 0.6.0 blk-14: views-blocs)
export interface Chip {
  icon: string;
  text: string;
  tone?: 'good' | 'bad';
}

/** The blocs screen: every bloc, and the player's place (spheres, unions, vassals, overlord). */
export function blocsView(s: GameState) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const P = s.states[me];
  if (!P) return null;
  const b = ctx.bal.bonds;
  const ask = (to: StateId, action: DiploActionKind, params: Record<string, unknown> = {}) => {
    const blocked = diploBlocked(ctx, me, to, action, params);
    const a = acceptance(ctx, me, to, action, params);
    return { blocked: blocked ?? (a.impossible ? a.reason : undefined), S: a.S, T: a.T, position: positionLabel(a.S, a.T) };
  };
  const unionGain = Math.max(0, P.income) * ctx.bal.economy.customsUnionBonus;
  // the sphere the player is in, or leads
  const protector = P.sphereOf && ctx.exists(P.sphereOf) ? P.sphereOf : undefined;
  const rivals = protector ? (s.states[protector].strategy?.contain ?? []).filter((x) => ctx.exists(x)).map((x) => ctx.stateName(x)) : [];
  const sphere = protector
    ? {
        protector,
        name: `Esfera de ${ctx.stateName(protector)}`,
        members: sphereMembers(ctx, protector).filter((x) => x !== me),
        influence: Math.round(influenceOf(ctx, protector, me)),
        credibility: Math.round(credibilityOf(ctx, protector)),
        gains: [
          { icon: 'guarantee', text: 'protegido', tone: 'good' },
          { icon: 'treasury', text: 'capital ×1,3', tone: 'good' },
        ] as Chip[],
        costs: [{ icon: 'alliance', text: rivals.length ? `sem aliança com ${rivals.slice(0, 2).join(', ')}` : 'sem aliança com rivais', tone: 'bad' }] as Chip[],
        leave: { action: 'leave_sphere' as DiploActionKind, cost: `relações com ${ctx.stateName(protector)} −${b.leaveSphereRelations}`, blocked: diploBlocked(ctx, me, protector, 'leave_sphere') ?? undefined },
      }
    : undefined;
  const protects =
    P.tier === 'great_power'
      ? sphereMembers(ctx, me).map((x) => ({ id: x, name: ctx.stateName(x), influence: Math.round(influenceOf(ctx, me, x)), release: `credibilidade −${b.releaseCredibility} · prestígio −${b.releasePrestige}` }))
      : [];
  // the player's customs union, and the others it could ask to join
  const mine = unionOf(ctx, me);
  const union = mine
    ? {
        id: mine.id,
        name: mine.name ?? 'União aduaneira',
        leader: mine.leader ?? mine.members[0],
        leaderName: ctx.stateName(mine.leader ?? mine.members[0]),
        lead: (mine.leader ?? mine.members[0]) === me,
        members: mine.members.filter((m) => m !== (mine.leader ?? mine.members[0])),
        gains: [{ icon: 'treasury', text: `+${n1(unionGain)}/mês`, tone: 'good' }] as Chip[],
        costs: [{ icon: 'customs_union', text: 'nenhuma outra união', tone: 'bad' }] as Chip[],
        leaveVia: (mine.leader ?? mine.members[0]) === me ? mine.members.find((m) => m !== me) : mine.leader ?? mine.members[0],
        leaveCost: breakCost(ctx, 'customs_union'),
      }
    : undefined;
  const candidates = s.diplomacy.treaties
    .filter((t) => t.type === 'customs_union' && !t.members.includes(me) && ctx.exists(t.leader ?? t.members[0]))
    .map((t) => {
      const leader = t.leader ?? t.members[0];
      return {
        id: t.id,
        name: t.name ?? `União aduaneira de ${ctx.stateName(leader)}`,
        leader,
        leaderName: ctx.stateName(leader),
        members: t.members.filter((m) => m !== leader),
        gains: [{ icon: 'treasury', text: `+${n1(unionGain)}/mês`, tone: 'good' }] as Chip[],
        ...ask(leader, 'join_union'),
      };
    })
    .filter((c) => !unionLedBy(ctx, me) || c.leader !== me)
    .sort((x, y) => Number(!!x.blocked) - Number(!!y.blocked) || y.S - y.T - (x.S - x.T) || (x.id < y.id ? -1 : 1));
  // vassals: satisfaction with the lines where they ask for independence and where they take up arms
  const vassals = P.vassals
    .filter((v) => ctx.exists(v) && s.states[v].overlord === me)
    .map((v) => {
      const V = s.states[v];
      return {
        id: v,
        name: V.name,
        autonomy: AUTONOMY_PT[autonomyOf(ctx, v)],
        autonomyId: autonomyOf(ctx, v),
        satisfaction: Math.round(V.satisfaction ?? 60),
        tribute: Math.round(Math.max(0, V.income) * tributeShare(ctx, v) * 10) / 10,
        power: Math.round(ownPowerScore(ctx, v)),
        grant: unilateralEffect(ctx, me, v, 'grant_independence'),
        protection: protectionNote(ctx, v),
      };
    });
  const overlord = P.overlord && ctx.exists(P.overlord)
    ? {
        id: P.overlord,
        name: ctx.stateName(P.overlord),
        autonomy: AUTONOMY_PT[autonomyOf(ctx, me)],
        satisfaction: Math.round(P.satisfaction ?? 60),
        tribute: Math.round(tributeShare(ctx, me) * 100),
        autonomyAsk: ask(P.overlord, 'request_autonomy'),
        disloyalty: disloyaltyCost(ctx, me)?.lines ?? [],
        protection: protectionNote(ctx, me),
      }
    : undefined;
  return {
    all: allBlocs(ctx),
    sphere,
    protects,
    union,
    candidates,
    canInvite: !mine || (mine.leader ?? mine.members[0]) === me,
    vassals,
    overlord,
    lines: { asks: 25, revolt: b.independenceWarSatisfaction },
  };
}

// ------------------------------------------------------------------ proposals received (dip-4, ui-6)
function monthlyRevenue(ctx: Ctx, pid: string): number {
  const p = ctx.s.provinces[pid];
  if (!p) return 0;
  const e = ctx.bal.economy;
  const prod = provinceProduction(ctx, pid);
  return (prod * e.taxRate.medium * e.moneyScale + (p.port ? prod * e.tariffRate.medium * e.moneyScale * 2 : 0)) / 12;
}

const TALK_TOPICS: DiploActionKind[] = ['alliance', 'defensive_pact', 'non_aggression', 'military_access', 'customs_union'];

/** What accepting, refusing and ignoring a proposal does, before the click. */
export function proposalDetails(ctx: Ctx, m: DiploMessage) {
  const b = ctx.bal.bonds;
  const me = m.to;
  const from = m.from;
  const F = ctx.s.states[from];
  const name = F?.name ?? from;
  const gains: string[] = [];
  const losses: string[] = [];
  let confirm: string | undefined;
  let counter: { price: number; base: number } | undefined;
  let refuseWarning: string | undefined;
  const refuse = [`relações com ${name} −${b.refuseRelations}`];
  switch (m.action) {
    case 'alliance':
      gains.push(`${name} entra nas suas guerras`);
      losses.push(`você é chamado às guerras de ${name} (recusar desfaz a aliança)`);
      break;
    case 'defensive_pact':
      gains.push(`${name} defende você se for atacado`);
      losses.push(`você defende ${name} se for atacado`);
      break;
    case 'non_aggression':
      gains.push(`${name} não ataca você por 10 anos`);
      losses.push(`nem você a ${name} (romper: infâmia +${b.breakNonAggressionInfamy})`);
      break;
    case 'customs_union': {
      const u = unionLedBy(ctx, from);
      gains.push(`+${Math.round(ctx.bal.economy.customsUnionBonus * 100)}% de impostos e alfândega (≈ +${n1(Math.max(0, ctx.s.states[me]?.income ?? 0) * ctx.bal.economy.customsUnionBonus)}/mês)`);
      losses.push(`entra na ${u?.name ?? `união de ${name}`}, liderada por ${name}; nenhuma outra união`);
      break;
    }
    case 'sphere': {
      const rivals = (F?.strategy?.contain ?? []).filter((x) => ctx.exists(x)).map((x) => ctx.stateName(x));
      gains.push(`proteção de ${name}`, `capital de ${name} mais disposto (×1,3)`);
      losses.push(`não pode se aliar a rivais de ${name}${rivals.length ? ` (${rivals.join(', ')})` : ''}`);
      confirm = `Entrar na esfera de ${name}? Você deixa de poder se aliar a ${rivals.length ? rivals.join(', ') : 'rivais dela'}. Dá para sair depois, com relações −${b.leaveSphereRelations} com ${name}.`;
      break;
    }
    case 'buy_province': {
      const pid = String(m.params?.province ?? '');
      const price = Math.round(Number(m.params?.price ?? 0));
      gains.push(`+${price} no tesouro`);
      losses.push(`${ctx.provinceName(pid)} (renda ${n1(monthlyRevenue(ctx, pid))}/mês)`, 'prestígio −2');
      confirm = `Ceder ${ctx.provinceName(pid)} a ${name} por ${price}?`;
      counter = { price, base: provincePrice(ctx, pid) };
      break;
    }
    case 'request_independence': {
      const tribute = Math.max(0, F?.income ?? 0) * tributeShare(ctx, from);
      gains.push(`relações com ${name} +20`);
      losses.push(`o vassalo ${name}`, `tributo ${n1(tribute)}/mês`);
      confirm = `Reconhecer a independência de ${name}? O vínculo acaba de vez.`;
      if ((F?.satisfaction ?? 60) < b.independenceWarSatisfaction) refuseWarning = `Com satisfação ${Math.round(F?.satisfaction ?? 60)} (abaixo de ${b.independenceWarSatisfaction}), recusar ou deixar passar leva à guerra de independência.`;
      break;
    }
    default:
      break;
  }
  return {
    gains,
    losses,
    refuse,
    ignore: [`relações com ${name} −${b.ignoreRelations}`],
    refuseWarning,
    confirm,
    counter,
    talkTopic: TALK_TOPICS.includes(m.action) ? m.action : undefined,
  };
}

// ------------------------------------------------------------------ foreign agents (dip-12)
export function agentsView(s: GameState) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  return (s.diplomacy.agents ?? [])
    .filter((r) => r.target === me && s.meta.turn - r.turn <= 6 && ctx.exists(r.by))
    .map((r) => {
      const cb = s.diplomacy.casusBelli.find((c) => c.from === me && c.to === r.by && c.type === 'subversion');
      const blocked = r.protest ? undefined : diploBlocked(ctx, me, r.by, 'protest');
      const a = r.protest || blocked ? undefined : acceptance(ctx, me, r.by, 'protest');
      return {
        id: r.id,
        by: r.by,
        byName: ctx.stateName(r.by),
        movement: r.movement,
        movementName: s.movements[r.movement]?.name ?? 'um movimento',
        from: r.from,
        to: r.to,
        months: s.meta.turn - r.turn,
        cbUntil: cb ? cb.expires.year : undefined,
        protest: r.protest,
        S: a?.S,
        T: a?.T,
        position: a ? positionLabel(a.S, a.T) : undefined,
        blocked: blocked ?? undefined,
      };
    });
}

/** spec 0.7.0 rel-10: "Por que a relação está assim" — the relation now, where it drifts and why, and the grievances */
export function relationWhy(s: GameState, target: StateId) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  if (!ctx.exists(target) || target === me || !s.states[me]) return null;
  const base = baselineParts(ctx, me, target);
  const now = Math.round(ctx.relation(me, target));
  return {
    now,
    drifts: base.total,
    /** spec 0.10.0 dip-1/dip-2: the links between the two, and the distance that weighs on treaties */
    links: linksBetween(ctx, me, target),
    distance: distancePenalty(ctx, me, target),
    // the relation moves about one point a month toward the baseline, only between states in contact
    direction: Math.abs(now - base.total) < 1 ? 'estável' : now < base.total ? 'melhora devagar' : 'piora devagar',
    parts: base.parts,
    grievances: grievancesBetween(ctx, me, target).map((g) => ({
      ...g,
      side: g.from === me ? 'você' : ctx.stateName(g.from),
      left: g.monthsLeft !== undefined ? (g.monthsLeft >= 24 ? `${Math.round(g.monthsLeft / 12)} anos` : `${g.monthsLeft} meses`) : 'enquanto durar',
    })),
  };
}

/** spec 0.7.0 cmp-5: the commitments between the player and a state — the player's and theirs — with the clauses */
export function commitmentsWith(s: GameState, target: StateId) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  if (!ctx.exists(target) || !s.states[me]) return null;
  const all = commitmentsBetween(ctx, me, target)
    .filter((c) => c.status === 'active' || (c.broken && ctx.turn - c.broken.turn < 60))
    .map((c) => ({
      id: c.id,
      mine: c.bound === me,
      text: c.text,
      source: c.source.title,
      status: c.status,
      until: yearOf(ctx, c.until),
      lines: c.clauses.map((cl) => clauseLine(ctx, c, cl, me)),
    }));
  return { mine: all.filter((c) => c.mine), theirs: all.filter((c) => !c.mine) };
}
