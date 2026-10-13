import { onGroupAction } from './internal';
// Spec 0.17.0 Parte C: grudge and retaliation. Each interest group keeps a grudge (ran-1), apart from its mood: the
// memory of betrayals, which falls only with concessions, or slowly while the group is content. Past a line, and with
// the weight to act, a group climbs its ladder (ran-2, politics.json): first a threat with a fuse — the player can
// defuse it (ran-3) — then the action, whose effects enter the engine's breakdowns as parts. The army's third step is
// the pronunciamento, a coup even under a chamber (ran-4). The AI suffers the same ladders and defuses by a fixed rule
// (ran-5).
import { fuseShift, hegemonyFxOf } from './subgroups';
import { loadContent } from '@mp/content';
import type { GroupType, InterestGroup, LawId, StateId } from '@mp/shared';
import { LAW_IDS } from '@mp/shared';
import type { Ctx } from '../ctx';
import { baseGroups, changeValue, governors, groupById, idealOf, lawLevel, lawMax, lawMin, lawWeight, PRESSES, setLaw } from './factions';
import { pushSystemEvent } from './events';
import { billBlocked, proposeLaw } from './bills';
import { formCabinet } from './parliament';
import { AXIS_POS } from './parties';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

type Ladders = NonNullable<ReturnType<typeof loadContent>['politics']['ladders']>;
function ladders(): Ladders {
  const f = ladders as unknown as { cache?: Ladders };
  return (f.cache ??= loadContent().politics.ladders ?? { thresholds: [40, 60, 80], minClout: [6, 10, 14], fuse: [3, 2, 1], minMonths: [3, 3, 2], steps: {} });
}
export function ladderSteps(t: GroupType): { name: string; threat: string; fx: Record<string, number> }[] {
  return ladders().steps[t] ?? [];
}

/** the state of a group's ladder (kept on the group) */
export interface Ladder {
  /** the step lit, 1..3 */
  step: number;
  phase: 'threat' | 'action';
  /** threat: it becomes an action at this turn */
  until: number;
  since: number;
  /** a concession, a purchase: no step moves before this turn */
  suspendedUntil?: number;
  /** ran-3: the law the government opened a bill on to concede */
  concede?: LawId;
}
type G = InterestGroup & { ladder?: Ladder };

// ------------------------------------------------------------------------------------------------ ran-1 grudge

/** ran-1: add grudge with a dated line (at most 12) */
export function addGrudge(ctx: Ctx, g: InterestGroup, value: number, text: string): void {
  const v = Math.round(value);
  if (!v) return;
  g.grudge = clamp((g.grudge ?? 0) + v, 0, 100);
  if (v > 0) {
    (g.grievances ??= []).push({ turn: ctx.turn, text, value: v });
    if (g.grievances.length > 12) g.grievances.splice(0, g.grievances.length - 12);
  }
}

/** ran-1: a law moved — the groups it betrays take 15 × the distance lost; those it serves let go 10 × the distance won */
export function grudgeOnLaw(ctx: Ctx, id: StateId, law: LawId, from: number, to: number, lawName: string): void {
  const P = ctx.s.states[id]?.politics;
  if (!P) return;
  const r = ctx.bal.grudge;
  for (const g of P.groups as G[]) {
    if (g.banned || lawWeight(g, law) < r.minWeight) continue;
    const ideal = idealOf(g, law, from);
    // the distance lost (or won) toward what the group wants, in levels
    const d = Math.abs(to - ideal) - Math.abs(from - ideal);
    if (d > 0) addGrudge(ctx, g, r.lawAgainst * d, `${lawName} contra a vontade`);
    else if (d < 0) {
      const conceded = g.ladder?.concede === law;
      g.grudge = clamp((g.grudge ?? 0) + r.lawFor * d - (conceded ? r.concedeBonus : 0), 0, 100);
      if (conceded) g.ladder = undefined;
    }
  }
}

// ------------------------------------------------------------------------------------------------ ran-2 the effects

/** the effects of every action under way in a state, summed by key (ran-2; read by the engine's breakdowns) */
export function grudgeFx(ctx: Ctx, id: StateId): Record<string, number> {
  const P = ctx.s.states[id]?.politics;
  const fx: Record<string, number> = {};
  if (!P) return fx;
  for (const g of P.groups as G[]) {
    const l = g.ladder;
    if (!l || l.phase !== 'action' || g.banned) continue;
    const step = ladderSteps(g.type)[l.step - 1];
    for (const [k, v] of Object.entries(step?.fx ?? {})) fx[k] = (fx[k] ?? 0) + v;
  }
  return fx;
}
/** the actions under way, for the parts ("greve geral dos Operários") */
export function grudgeActions(ctx: Ctx, id: StateId): { group: string; name: string; step: number; fx: Record<string, number> }[] {
  const P = ctx.s.states[id]?.politics;
  const out: { group: string; name: string; step: number; fx: Record<string, number> }[] = [];
  for (const g of (P?.groups ?? []) as G[]) {
    const l = g.ladder;
    if (!l || l.phase !== 'action' || g.banned) continue;
    const step = ladderSteps(g.type)[l.step - 1];
    if (step) out.push({ group: g.id, name: `${step.name} (${g.name})`, step: l.step, fx: step.fx });
  }
  return out;
}
export function grudgeFxOf(ctx: Ctx, id: StateId, key: string): number {
  return grudgeFx(ctx, id)[key] ?? 0;
}

// ------------------------------------------------------------------------------------------------ ran-3 defusing

export interface DefuseOption {
  id: 'concede' | 'buy' | 'repress';
  label: string;
  fx: string;
  blocked?: string;
}

function wanted(ctx: Ctx, id: StateId, g: InterestGroup): { law: LawId; dir: 1 | -1; v: number } | null {
  let best: { law: LawId; dir: 1 | -1; v: number } | null = null;
  // in the fixed order of the laws (a tie must not depend on the state's key order)
  for (const law of LAW_IDS) {
    const from = lawLevel(ctx, id, law);
    for (const dir of [1, -1] as const) {
      const to = from + dir;
      if (to < lawMin(law) || to > lawMax(law)) continue;
      const v = changeValue(ctx, id, [g], law, from, to);
      // a law whose bill cannot open now (a wait, two bills already, a veto) is no concession
      if (v > 0.2 && (!best || v > best.v) && !billBlocked(ctx, id, { law, dir })) best = { law, dir, v };
    }
  }
  return best;
}
function hasPolice(ctx: Ctx, id: StateId): boolean {
  return ctx.provincesOf(id).some((p) => ctx.s.provinces[p].police) || lawLevel(ctx, id, 'policing') <= 1;
}
function canRepress(ctx: Ctx, id: StateId): boolean {
  return hasPolice(ctx, id) && grudgeFxOf(ctx, id, 'noRepression') <= 0;
}
function buyCost(ctx: Ctx, id: StateId, step: number): number {
  return Math.max(5, Math.round(Math.max(0, ctx.s.states[id].income) * (ctx.bal.grudge.buyMonths[step - 1] ?? 4)));
}

/** ran-3: the ways out of a threat (or an action), with the effect beside each */
export function defuseOptions(ctx: Ctx, id: StateId, gid: string): DefuseOption[] {
  const g = groupById(ctx, gid) as G | undefined;
  const l = g?.ladder;
  if (!g || !l) return [];
  const r = ctx.bal.grudge;
  const w = wanted(ctx, id, g);
  const cost = buyCost(ctx, id, l.step);
  const st = ctx.s.states[id];
  const noRep = grudgeFxOf(ctx, id, 'noRepression') > 0;
  return [
    { id: 'concede', label: w ? `Conceder: abrir a pauta que mais querem` : 'Conceder', fx: `ameaça suspensa ${r.concedeMonths} meses; rancor −${r.lawFor + r.concedeBonus} se a pauta passar`, blocked: w ? undefined : 'Nenhuma lei que os atenda agora.' },
    { id: 'buy', label: `Comprar (${cost})`, fx: `rancor −${r.buyGrudge}; adiado ${r.buyMonths.length ? r.buyDelay : 6} meses; os outros grupos +${r.buyOthers} de rancor`, blocked: st.treasury < cost ? 'O tesouro não cobre.' : undefined },
    { id: 'repress', label: 'Reprimir', fx: !hasPolice(ctx, id) || noRep ? `falha: rancor +${r.repressFail}` : `o degrau cai; rancor +${r.repressGrudge}; os grupos opostos se aliviam` },
  ];
}

/** ran-3: defuse (the player and the AI alike) */
export function defuse(ctx: Ctx, id: StateId, gid: string, how: 'concede' | 'buy' | 'repress'): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  const g = groupById(ctx, gid) as G | undefined;
  const l = g?.ladder;
  if (!g || !l) return { ok: false, text: 'Esse grupo não ameaça nada agora.' };
  const r = ctx.bal.grudge;
  const opt = defuseOptions(ctx, id, gid).find((o) => o.id === how);
  if (opt?.blocked) return { ok: false, text: opt.blocked };
  if (how === 'concede') {
    const w = wanted(ctx, id, g)!;
    const res = proposeLaw(ctx, id, w.law, w.dir);
    if (!res.ok) return res;
    l.concede = w.law;
    l.suspendedUntil = ctx.turn + r.concedeMonths;
    if (l.phase === 'threat') l.until = Math.max(l.until, l.suspendedUntil);
    return { ok: true, text: `${res.text} ${g.name}: ameaça suspensa por ${r.concedeMonths} meses.` };
  }
  if (how === 'buy') {
    st.treasury -= buyCost(ctx, id, l.step);
    g.grudge = clamp((g.grudge ?? 0) - r.buyGrudge, 0, 100);
    l.suspendedUntil = ctx.turn + r.buyDelay;
    if (l.phase === 'threat') l.until = Math.max(l.until, l.suspendedUntil);
    for (const o of st.politics!.groups) if (o.id !== g.id && !o.banned) addGrudge(ctx, o, r.buyOthers, `privilégio comprado por ${g.name}`);
    return { ok: true, text: `${g.name} aceitam o dinheiro: a ameaça fica para depois.` };
  }
  // repress: with police, and an army that obeys
  if (!hasPolice(ctx, id) || grudgeFxOf(ctx, id, 'noRepression') > 0) {
    addGrudge(ctx, g, r.repressFail, 'repressão fracassada');
    return { ok: false, text: `A repressão contra ${g.name.toLowerCase()} fracassa: ${!hasPolice(ctx, id) ? 'não há polícia que a faça' : 'o exército se recusa'}.` };
  }
  g.ladder = { ...l, step: Math.max(0, l.step - 1), phase: 'action', suspendedUntil: ctx.turn + r.buyDelay };
  if (g.ladder.step === 0) g.ladder = undefined;
  addGrudge(ctx, g, r.repressGrudge, 'reprimidos');
  for (const o of st.politics!.groups) if (o.id !== g.id && !o.banned && PRESSES[o.type] && PRESSES[o.type] !== PRESSES[g.type]) o.approval = clamp(o.approval + r.repressRelief, -100, 100);
  return { ok: true, text: `${g.name} são reprimidos: o degrau cai.` };
}

/** ran-5: the AI's fixed rule — concede if it can, buy if it has the treasury, else repress */
function aiDefuse(ctx: Ctx, id: StateId, g: G): void {
  for (const how of ['concede', 'buy', 'repress'] as const) {
    const opt = defuseOptions(ctx, id, g.id).find((o) => o.id === how);
    if (opt && !opt.blocked && defuse(ctx, id, g.id, how).ok) return;
  }
}

// ------------------------------------------------------------------------------------------------ ran-4 pronunciamento

function warMinisterLoyalty(ctx: Ctx, id: StateId): number {
  const min = ctx.s.states[id].cabinet?.ministers?.war;
  return min ? (ctx.s.characters[min]?.loyalty ?? 5) * 10 : 50;
}

/** ran-4: the army's third step under a chamber: a coup is tried */
function pronunciamento(ctx: Ctx, id: StateId, g: G): void {
  const st = ctx.s.states[id];
  const r = ctx.bal.grudge;
  if (!(st.legitimacy < r.coupLegitimacy || st.stability < r.coupStability)) return;
  // spec 0.17.0 sub-2: officers of the nobility are loyal to the Crown, career officers less so
  const chance = clamp((0.4 + ((g.grudge ?? 0) - 80) / 100 + (50 - st.legitimacy) / 200 - warMinisterLoyalty(ctx, id) / 200) * (1 + hegemonyFxOf(ctx, id, 'coupRisk') / 100), 0.05, 0.95);
  ctx.s.stats.pronunciamentos = (ctx.s.stats.pronunciamentos ?? 0) + 1;
  const ok = ctx.rng(`grudge/coup/${id}/${ctx.turn}`).chance(chance);
  if (ok) {
    ctx.s.stats.coups = (ctx.s.stats.coups ?? 0) + 1;
    const P = st.politics!;
    // a government of salvation: the parties of the army and of order
    const order = P.parties.filter((p) => !p.banned && (st.parliament?.seats[p.id] ?? 0) > 0 && ((p.base.military ?? 0) >= 0.3 || AXIS_POS[p.ideology] <= 3)).sort((a, b) => (st.parliament!.seats[b.id] ?? 0) - (st.parliament!.seats[a.id] ?? 0) || (a.id < b.id ? -1 : 1));
    if (st.parliament && order.length) formCabinet(ctx, id, order.slice(0, 2).map((p) => p.id), 'pronunciamento militar');
    setLaw(ctx, id, 'constitution', lawLevel(ctx, id, 'constitution') - 1, 'pronunciamento');
    setLaw(ctx, id, 'press_freedom', lawLevel(ctx, id, 'press_freedom') - 1, 'pronunciamento');
    st.stability = clamp(st.stability - 20, -100, 100);
    st.legitimacy = clamp(st.legitimacy - 15, 0, 100);
    if (st.parliament) st.parliament.nextElection = Math.max(st.parliament.nextElection, ctx.turn + r.coupNoElections);
    g.grudge = 30;
    g.ladder = undefined;
    ctx.chronicle('regime.change', [id], `Pronunciamento em ${st.name}: os quartéis impõem um governo de salvação; a constituição e a imprensa recuam.`, { coup: g.id }, 3);
    if (ctx.isPlayer(id)) ctx.ticker(`Pronunciamento! O exército impõe um governo de salvação. Eleições suspensas por ${r.coupNoElections / 12} anos.`, { kind: 'state', id }, 3, true);
    return;
  }
  g.grudge = 50;
  g.ladder = undefined;
  st.legitimacy = clamp(st.legitimacy + 10, 0, 100);
  ctx.chronicle('revolt', [id], `${st.name}: um pronunciamento fracassa; os golpistas estão presos.`, { coupFailed: g.id }, 2);
  if (ctx.isPlayer(id))
    pushSystemEvent(ctx, id, {
      id: 'system.coup_trial',
      kind: 'twist',
      title: 'Julgar os golpistas',
      text: `O pronunciamento falhou. Os oficiais presos esperam o julgamento, e o exército inteiro olha para o que o governo fará com eles.`,
      anchors: [g.id],
      choices: [
        { id: 'amnesty', label: 'Anistiar', effects: [], fx: 'rancor militar −10; legitimidade −3' },
        { id: 'purge', label: 'Expurgar', effects: [], fx: 'rancor militar +30; peso dos militares −30%; qualidade do exército −10' },
        { id: 'execute', label: 'Executar os cabeças', effects: [], fx: 'rancor militar +40; estabilidade −5; legitimidade −5' },
      ],
    } as never);
  else coupTrial(ctx, id, g.id, 'purge');
}

/** ran-4: the trial after a failed pronunciamento */
export function coupTrial(ctx: Ctx, id: StateId, gid: string, choice: string): void {
  const st = ctx.s.states[id];
  const g = groupById(ctx, gid);
  if (!st || !g) return;
  if (choice === 'amnesty') {
    g.grudge = clamp((g.grudge ?? 0) - 10, 0, 100);
    st.legitimacy = clamp(st.legitimacy - 3, 0, 100);
  } else if (choice === 'execute') {
    addGrudge(ctx, g, 40, 'golpistas executados');
    st.stability = clamp(st.stability - 5, -100, 100);
    st.legitimacy = clamp(st.legitimacy - 5, 0, 100);
  } else {
    addGrudge(ctx, g, 30, 'expurgo depois do golpe');
    g.clout = Math.round(g.clout * 0.7 * 10) / 10;
    st.army.quality = clamp(st.army.quality - 10, 5, 100);
  }
}

// ------------------------------------------------------------------------------------------------ the month

function lightStep(ctx: Ctx, g: InterestGroup): number {
  const L = ladders();
  let step = 0;
  for (let k = 0; k < 3; k++) if ((g.grudge ?? 0) >= L.thresholds[k] && g.clout >= L.minClout[k] && ladderSteps(g.type)[k]) step = k + 1;
  return step;
}

/** monthly: grudge decays while content; the year's sources; the ladders climb and fall; the actions start */
export function grudgeMonthly(ctx: Ctx): void {
  const L = ladders();
  const r = ctx.bal.grudge;
  const yearly = ctx.date.month === 1;
  const src = loadContent().politics.grudgeSources ?? {};
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    const P = st.politics;
    if (!P) continue;
    for (const g of P.groups as G[]) {
      if (g.banned) continue;
      // ran-1: time heals only the content
      if ((g.grudge ?? 0) > 0 && g.approval > 0) g.grudge = Math.max(0, (g.grudge ?? 0) - r.decay);
      if (yearly) {
        const s = src[g.type] ?? {};
        const lost = st.flags.lost_war as number | undefined;
        if (s.lostWar && lost !== undefined && ctx.turn - lost <= 12) addGrudge(ctx, g, s.lostWar, 'a guerra perdida');
        if (s.highTax12 && st.taxLevel === 'high' && st.highTaxMonths >= 12) addGrudge(ctx, g, s.highTax12, 'um ano de imposto alto');
        if (s.crisis && ctx.s.worldFlags.crisis_active !== undefined) addGrudge(ctx, g, s.crisis, 'a crise e o desemprego');
      }
      // ran-2: the ladder
      const want = lightStep(ctx, g);
      const l = g.ladder;
      const suspended = !!l?.suspendedUntil && l.suspendedUntil > ctx.turn;
      if (!l) {
        if (want > 0) startThreat(ctx, id, g, 1);
        continue;
      }
      if (l.phase === 'threat') {
        if (want < l.step) {
          g.ladder = l.step > 1 ? { step: l.step - 1, phase: 'action', until: ctx.turn, since: ctx.turn } : undefined;
          continue;
        }
        // evi-5: under exception laws every threat is repressed at once, the player's too
        // (only when it can work: without police, or with an army that refuses, it would fail and add grudge each month)
        if ((P.exceptionUntil ?? -1) > ctx.turn && !suspended && canRepress(ctx, id)) defuse(ctx, id, g.id, 'repress');
        else if (!ctx.isPlayer(id) && !suspended && l.until - ctx.turn <= 1) aiDefuse(ctx, id, g);
        const cur = g.ladder;
        if (cur && cur.phase === 'threat' && ctx.turn >= cur.until && !(cur.suspendedUntil && cur.suspendedUntil > ctx.turn)) startAction(ctx, id, g);
        continue;
      }
      // an action: it lasts while the grudge holds, at least minMonths; it climbs when the next line is passed
      if (want > l.step && !suspended) startThreat(ctx, id, g, l.step + 1);
      else if (want < l.step && ctx.turn - l.since >= (L.minMonths[l.step - 1] ?? 3)) g.ladder = l.step > 1 ? { step: l.step - 1, phase: 'action', until: ctx.turn, since: ctx.turn } : undefined;
    }
  }
}

function startThreat(ctx: Ctx, id: StateId, g: G, step: number): void {
  const L = ladders();
  const s = ladderSteps(g.type)[step - 1];
  if (!s) return;
  // spec 0.17.0 sub-4: the hegemonic subgroup's leader shortens or lengthens the fuse
  g.ladder = { step, phase: 'threat', until: ctx.turn + Math.max(1, (L.fuse[step - 1] ?? 2) + fuseShift(g)), since: ctx.turn, suspendedUntil: g.ladder?.suspendedUntil };
  const fuse = g.ladder.until - ctx.turn;
  if (ctx.isPlayer(id)) ctx.ticker(`${g.name} ${s.threat}: ${s.name} em ${fuse} ${fuse === 1 ? 'mês' : 'meses'}, se nada for feito.`, { kind: 'state', id }, step >= 2 ? 3 : 2, step >= 2);
}

function startAction(ctx: Ctx, id: StateId, g: G): void {
  const st = ctx.s.states[id];
  const l = g.ladder!;
  const s = ladderSteps(g.type)[l.step - 1];
  g.ladder = { ...l, phase: 'action', since: ctx.turn };
  ctx.s.stats.groupActions = (ctx.s.stats.groupActions ?? 0) + 1;
  if (ctx.isPlayer(id) || st.tier === 'great_power') ctx.chronicle('revolt', [id], `${st.name}: ${s.name} — ${g.name.toLowerCase()} cumprem a ameaça.`, { group: g.id, step: l.step }, ctx.isPlayer(id) ? 3 : 1);
  if (ctx.isPlayer(id)) ctx.ticker(`${g.name}: ${s.name}.`, { kind: 'state', id }, 3, true);
  onGroupAction(ctx, id, g.id, l.step);
  // one-off effects of the step
  if (s.fx.bankRun) st.treasury -= Math.round(Math.max(0, st.income) * s.fx.bankRun);
  if (s.fx.esteem && st.court) st.court.esteem = clamp(st.court.esteem + s.fx.esteem, 0, 100);
  if (s.fx.jacquerie) ctx.s.stats.jacqueries = (ctx.s.stats.jacqueries ?? 0) + 1;
  if (s.fx.coup && st.parliament) pronunciamento(ctx, id, g);
  void governors;
  void baseGroups;
}
