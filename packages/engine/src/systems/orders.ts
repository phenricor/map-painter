// Spec 0.12.0 ord-1..ord-5, prg-1..prg-3: the government's orders. An order is a list of DSL effects the Session wrote;
// the engine knows no "kinds of order": it checks where each effect lands and who governs there (ord-1), what an
// order may never do (ord-2), prices it by weight, scales it by the state's efficacy (ord-3) and adds the reactions
// that follow from the effects themselves (ord-4), the same numbers in the preview and in the application.
// A program is an order repeated every month for a term.
import { decisionFor, within } from './review';
import type { AutonomyLevel, GroupType, Ministry, OrderDraft, Program, StateId } from '@mp/shared';
import { EFFECT_ORDERS, EFFECTS } from '@mp/shared';
import type { Ctx } from '../ctx';
import { compileEffects, DslError, dslErrorPt } from '../rules/compile';
import { applyEffects, cultureName, religionName } from '../rules/effects';
import { describeEffect } from '../rules/describe';
import { bind } from '../rules/evaluate';
import { materialize, validateItem, worldIndex, findAnachronisms, type ProposalItem } from '../director/validate';
import { deliverEvent } from './events';
import { AUTONOMY_PT, autonomyOf } from './spheres';
import { stateCapacity } from './economy';
import { groupById, ideologyBase, partyById } from './factions';
import { MINISTRY_PT, record } from './cabinet';
import { subregionProvinces } from './regions';

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** what part of a state an effect touches (ord-1) */
type Area = 'province' | 'politics' | 'government' | 'law' | 'army' | 'state' | 'gesture' | 'own' | 'free';
type Rung = 'own' | AutonomyLevel;

/** ord-1: who governs where, by area and rung */
const REACH: Record<Area, Rung[]> = {
  province: ['own', 'vassal', 'protectorate', 'protected', 'company'],
  politics: ['own', 'vassal', 'protectorate'],
  government: ['vassal', 'protectorate'],
  law: ['own', 'vassal', 'protectorate', 'protected', 'company', 'dominion'],
  army: ['vassal', 'protectorate', 'protected', 'company'],
  state: ['own', 'vassal', 'protectorate'],
  gesture: ['vassal', 'protectorate', 'protected', 'company', 'dominion'],
  own: ['own'],
  free: [],
};
const AREA_PT: Record<Area, string> = {
  province: 'as províncias',
  politics: 'os grupos, partidos e movimentos',
  government: 'o governo',
  law: 'as leis',
  army: 'as tropas',
  state: 'o tesouro, a estabilidade e a legitimidade',
  gesture: 'a relação com o suserano',
  own: 'isso',
  free: '',
};

function areaOf(name: string): Area {
  const policy = EFFECT_ORDERS[name];
  if (policy === 'own') return 'own';
  if (policy === 'subject-government') return 'government';
  if (name === 'chronicle.note') return 'free';
  if (name === 'bill.open') return 'law';
  if (name === 'state.garrison') return 'army';
  if (name === 'state.satisfaction') return 'gesture';
  if (name.startsWith('province.')) return 'province';
  if (/^(group|party|movement|character)\./.test(name)) return 'politics';
  return 'state';
}

/** effects whose number is a count, not an intensity: the efficacy does not scale them */
const NO_SCALE = new Set(['state.garrison', 'state.satisfaction', 'chronicle.note', 'bill.open']);

const name$ = (ctx: Ctx, id: StateId) => ctx.s.states[id]?.name ?? id;

/** the states one effect lands in (ord-1: the owner of the province, the state of the group, party, movement or
 * character, the target of `as`), or a refusal */
function landsIn(ctx: Ctx, e: unknown[], scope: StateId, player: StateId, b: Record<string, string>): { states: StateId[]; err?: string } {
  const [name, ...a] = e as [string, ...unknown[]];
  const arg = (i: number) => String(bind(a[i], b));
  const s = ctx.s;
  if (name === 'chronicle.note') return { states: [] };
  if (name === 'province.settle') {
    if (arg(0) !== player) return { states: [], err: 'Os colonos saem do seu próprio Estado.' };
    const p = s.provinces[ctx.resolveProvince(arg(1))];
    return { states: p ? [p.owner] : [] };
  }
  if (name.startsWith('province.')) {
    const ids = Array.isArray(a[0]) ? (a[0] as unknown[]).map((x) => String(bind(x, b))) : [arg(0)];
    return { states: [...new Set(ids.map((id) => s.provinces[ctx.resolveProvince(id)]?.owner).filter((x): x is string => !!x))] };
  }
  if (name.startsWith('movement.')) return { states: [s.movements[arg(0)]?.state].filter((x): x is string => !!x) };
  if (name.startsWith('group.')) return { states: [groupById(ctx, arg(0)) ? arg(0).split('.')[0] : ''].filter(Boolean) };
  if (name.startsWith('party.')) return { states: [partyById(ctx, arg(0)) ? arg(0).split('.')[0] : ''].filter(Boolean) };
  if (name === 'character.spawn') return { states: [String(bind((a[0] as { state?: unknown })?.state, b))] };
  if (name.startsWith('character.')) return { states: [s.characters[arg(0)]?.state].filter((x): x is string => !!x) };
  if (name === 'state.garrison' || name === 'state.satisfaction') {
    if (scope !== player) return { states: [], err: 'Só o suserano dá essa ordem.' };
    return { states: [arg(0)] };
  }
  if (name === 'state.flag' || name === 'state.rename') return { states: [arg(0)] };
  return { states: [scope] };
}

/** the rung of a state for the player: its own, one of its dependencies, or out of reach */
function rungOf(ctx: Ctx, player: StateId, t: StateId): Rung | null {
  if (t === player) return 'own';
  const st = ctx.s.states[t];
  return st?.overlord === player && ctx.exists(t) ? autonomyOf(ctx, t) : null;
}

/** ord-3: what the state manages to do of what it orders, in its own land or in a dependency */
export function efficacyIn(ctx: Ctx, player: StateId, t: StateId): number {
  const own = 0.5 + 0.5 * stateCapacity(ctx, player);
  const rung = rungOf(ctx, player, t);
  if (rung === 'own') return r2(own);
  return rung ? r2(own * ctx.bal.orders.rungEfficacy[rung]) : 0;
}

/** the effect with its number scaled by the efficacy */
function scale(e: unknown[], k: number): unknown[] {
  const [name, ...a] = e as [string, ...unknown[]];
  if (NO_SCALE.has(name) || k >= 1) return e;
  const i = name === 'movement.target' ? 1 : a.map((x) => typeof x === 'number').lastIndexOf(true);
  if (i < 0) return e;
  const v = a[i] as number;
  const cap = EFFECTS[name]?.cap ?? 10;
  const out = [...a];
  out[i] = cap < 1 ? Math.round(v * k * 1000) / 1000 : r1(v * k);
  return [name, ...out];
}

export interface OrderPreview {
  ok: boolean;
  /** the refusal, in pt-BR */
  text?: string;
  kind: 'action' | 'program';
  /** the share of what was asked that the state manages (the lowest among the places it touches) */
  efficacy: number;
  /** money: now (an action) or per month (a program) */
  cost: number;
  weight: number;
  /** the effects as they will apply (scaled), and the reactions (ord-4), with scope the player */
  effects: unknown[];
  reactions: unknown[];
  lines: string[];
  reactionLines: string[];
  /** the dependencies touched and what each loses in satisfaction */
  subjects: { state: StateId; name: string; rung: string; loss: number }[];
  consequences: { title: string; invalid?: string }[];
}

/** spec 0.12.2 dsl-6: does an effect run in the scope `as` names (a state.* effect without a state argument, or a
 * bill), or does it name its own target (a province, group, movement, character, or a state in its arguments)? */
const SCOPED = (name: string) => name === 'bill.open' || (name.startsWith('state.') && EFFECTS[name]?.args[0] !== 'state');

/**
 * spec 0.12.2 dsl-6: the AI's usual slips, fixed before the check — an effect that names its own target inside `as`
 * comes out of it, a list of effects where one was expected is flattened, a number written as text becomes a number,
 * and an effect written as an object ({effect, args}) becomes a list. Anything else is left for the check to refuse.
 */
export function normalizeOrderEffects(raw: unknown[]): unknown[] {
  const out: unknown[] = [];
  const num = (x: unknown, i: number) => (i > 0 && typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x.trim()) ? Number(x) : x);
  const fix = (e: unknown): unknown => {
    if (e && typeof e === 'object' && !Array.isArray(e)) {
      const o = e as Record<string, unknown>;
      const name = o.effect ?? o.name ?? o.op;
      const args = Array.isArray(o.args) ? o.args : Array.isArray(o.params) ? o.params : [];
      return typeof name === 'string' ? [name, ...args].map(num) : e;
    }
    return Array.isArray(e) && typeof e[0] === 'string' ? e.map(num) : e;
  };
  const walk = (e: unknown, into: unknown[]) => {
    if (Array.isArray(e) && e.length && e.every((x) => Array.isArray(x) || (x && typeof x === 'object'))) {
      for (const x of e) walk(x, into);
      return;
    }
    into.push(fix(e));
  };
  for (const e0 of raw) {
    const e = fix(e0);
    if (Array.isArray(e) && e[0] === 'as') {
      const inner: unknown[] = [];
      for (const x of e.slice(2)) walk(x, inner);
      const scoped = inner.filter((x) => Array.isArray(x) && typeof x[0] === 'string' && SCOPED(x[0]));
      const loose = inner.filter((x) => !scoped.includes(x));
      if (scoped.length) out.push(['as', e[1], ...scoped]);
      out.push(...loose);
    } else walk(e, out);
  }
  return out;
}

/**
 * spec 0.14.0 geo-2: a province argument written "region:<id>" stands for the provinces of that region the orderer holds,
 * or its dependents hold (at most geography.regionEffectMax). With none in reach, the effect stays as written and the
 * check refuses it with its reason.
 */
export function expandRegionEffects(ctx: Ctx, by: StateId, effects: unknown[]): unknown[] {
  const out: unknown[] = [];
  const reach = (pid: string) => {
    const o = ctx.s.provinces[pid]?.owner;
    return !!o && (o === by || ctx.s.states[o]?.overlord === by);
  };
  for (const e of effects) {
    if (Array.isArray(e) && e[0] === 'as') {
      out.push(['as', e[1], ...expandRegionEffects(ctx, by, e.slice(2))]);
      continue;
    }
    const i = Array.isArray(e) && typeof e[0] === 'string' ? (EFFECTS[e[0]]?.args ?? []).indexOf('province') : -1;
    const v = i >= 0 ? (e as unknown[])[i + 1] : undefined;
    if (typeof v !== 'string' || !v.startsWith('region:')) {
      out.push(e);
      continue;
    }
    const pids = subregionProvinces(ctx, v.slice('region:'.length)).filter(reach).slice(0, ctx.bal.geography.regionEffectMax);
    if (!pids.length) out.push(e);
    for (const p of pids) {
      const c = [...(e as unknown[])];
      c[i + 1] = p;
      out.push(c);
    }
  }
  return out;
}

const fail = (kind: 'action' | 'program', text: string): OrderPreview => ({ ok: false, text, kind, efficacy: 0, cost: 0, weight: 0, effects: [], reactions: [], lines: [], reactionLines: [], subjects: [], consequences: [] });

/** effects a program may repeat: those with a number to scale (a regime, a bill or a character is a one-off action) */
const PROGRAM_OK = (name: string) => EFFECTS[name]?.cap !== undefined && name !== 'state.garrison';

/**
 * ord-1..ord-5: checks an order and computes, without touching the game, what it does: the effects scaled by the
 * efficacy, the cost, the reactions and the consequences. `month` checks a program's month (no action quota).
 */
export function checkOrder(ctx: Ctx, player: StateId, draft: OrderDraft, opts: { month?: boolean } = {}): OrderPreview {
  const kind = draft?.kind === 'program' ? 'program' : 'action';
  const st = ctx.s.states[player];
  const ob = ctx.bal.orders;
  if (!st || !ctx.exists(player)) return fail(kind, 'Estado inexistente.');
  if (typeof draft?.title !== 'string' || !draft.title.trim()) return fail(kind, 'A ordem precisa de um título.');
  const written = normalizeOrderEffects(Array.isArray(draft.effects) ? draft.effects : []);
  if (!written.length) return fail(kind, 'A ordem não tem efeitos.');
  if (written.length > 10) return fail(kind, 'No máximo 10 efeitos por ordem.');
  // spec 0.14.0 geo-2: an effect on a region stands for its provinces in reach
  const effects = expandRegionEffects(ctx, player, written);
  if (kind === 'program') {
    const m = Number(draft.months);
    if (!opts.month && !(m >= ob.programMonths.min && m <= ob.programMonths.max)) return fail(kind, `Um programa dura de ${ob.programMonths.min} a ${ob.programMonths.max} meses.`);
    if (!opts.month && (st.programs ?? []).length >= ob.maxPrograms) return fail(kind, `Já há ${ob.maxPrograms} programas em curso: encerre um antes.`);
  } else if (!opts.month && st.ordersMonth?.turn === ctx.turn && st.ordersMonth.n >= ob.actionsPerMonth) return fail(kind, `No máximo ${ob.actionsPerMonth} ações por mês: o governo já despachou as deste mês.`);
  const b = { $THIS: player, $PLAYER: player };
  // ord-2: what an order never does; and a program repeats only what has a number
  const flat: { e: unknown[]; scope: StateId }[] = [];
  for (const raw of effects) {
    if (!Array.isArray(raw) || typeof raw[0] !== 'string') return fail(kind, `Ordem recusada: o ${effects.indexOf(raw) + 1}º efeito não está no formato ["nome", argumentos…].`);
    const inner = raw[0] === 'as' ? (raw.slice(2) as unknown[][]).map((x) => ({ e: x, scope: String(bind(raw[1], b)) })) : [{ e: raw as unknown[], scope: player }];
    for (const x of inner) {
      const n = String(x.e?.[0]);
      const policy = EFFECT_ORDERS[n];
      if (n === 'province.mortality' || n === 'state.mortality') return fail(kind, 'Nenhuma ordem mata gente por decreto.');
      if (!policy || policy === 'never') return fail(kind, `${EFFECTS[n] ? n : 'Efeito desconhecido'}: isso não se faz por ordem (guerra, paz, tratados, fronteiras e o que só o Diretor faz têm caminho próprio).`);
      if (kind === 'program' && !PROGRAM_OK(n)) return fail(kind, 'Um programa só repete efeitos com número (agitação, conversão, povoamento, humor…): o resto é uma ação.');
      flat.push(x);
    }
  }
  // the DSL itself: ids, arguments, caps (a program: a share of the caps, per month)
  const idx = worldIndex(ctx);
  let weight: number;
  try {
    weight = compileEffects(effects, idx, { director: true, enforceCaps: true, allowPlaceholders: true, capScale: kind === 'program' ? ob.programCapShare : 1 });
  } catch (err) {
    // spec 0.12.2 dsl-6: say which effect, and why
    const opts = { director: true, enforceCaps: true, allowPlaceholders: true, capScale: kind === 'program' ? ob.programCapShare : 1 };
    for (let i = 0; i < effects.length; i++) {
      try {
        compileEffects([effects[i]], idx, opts);
      } catch (e2) {
        let what = '';
        try {
          what = describeEffect(effects[i], ctx, player, b);
        } catch {
          /* undescribable: the position is enough */
        }
        return fail(kind, `Ordem recusada no ${i + 1}º efeito${what ? ` (${what})` : ''}: ${dslErrorPt((e2 as DslError).message, (e2 as DslError).code)}.`);
      }
    }
    return fail(kind, `Ordem recusada: ${dslErrorPt((err as DslError).message, (err as DslError).code)}.`);
  }
  // ord-1: where each effect lands, and who governs there
  const perState = new Map<StateId, { weight: number; government: boolean }>();
  const scaled: unknown[] = [];
  let efficacy = 1;
  for (const { e, scope } of flat) {
    const n = String(e[0]);
    const area = areaOf(n);
    const where = landsIn(ctx, e, scope, player, b);
    if (where.err) return fail(kind, where.err);
    let k = 1;
    for (const t of where.states) {
      const rung = rungOf(ctx, player, t);
      if (!rung) return fail(kind, `${name$(ctx, t)} não é seu nem depende de você: ${AREA_PT[area] || 'isso'} de lá não ${area === 'politics' || area === 'province' ? 'são' : 'é'} seu.`);
      if (!REACH[area].includes(rung)) {
        if (rung === 'own') return fail(kind, area === 'government' ? 'O seu próprio regime muda pelos caminhos do jogo (pautas, decretos, ideologia), não por ordem.' : area === 'army' ? 'Guarnição é para os dependentes; o seu exército muda na Militar.' : 'Isso não se ordena no seu próprio Estado.');
        const via = REACH.law.includes(rung) ? '; abra uma pauta na câmara ou na corte de lá' : '';
        return fail(kind, `${name$(ctx, t)} é ${AUTONOMY_PT[rung as AutonomyLevel]}: ${AREA_PT[area] || 'isso'} de lá não ${area === 'politics' || area === 'province' ? 'são' : 'é'} seu${via}.`);
      }
      k = Math.min(k, efficacyIn(ctx, player, t));
      if (t !== player) {
        let w = 0;
        try {
          w = compileEffects([e], idx, { director: true, allowPlaceholders: true });
        } catch {
          /* compiled above */
        }
        const cur = perState.get(t) ?? { weight: 0, government: false };
        perState.set(t, { weight: cur.weight + w, government: cur.government || area === 'government' });
      }
    }
    const done = NO_SCALE.has(n) ? e : scale(e, k);
    if (!NO_SCALE.has(n)) efficacy = Math.min(efficacy, k);
    scaled.push(scope === player ? done : ['as', scope, done]);
  }
  // ord-3: the price, in months of income
  const cost = r1(weight * ob.costPerWeight * Math.max(5, st.income));
  if (!opts.month && st.treasury < cost) return fail(kind, `O tesouro não cobre (${Math.round(cost)}${kind === 'program' ? ' por mês' : ''}).`);
  // ord-4: the reactions
  const reactions = reactionsOf(ctx, player, scaled, perState);
  const subjects = [...perState.entries()].map(([t, v]) => {
    const rung = autonomyOf(ctx, t);
    return { state: t, name: name$(ctx, t), rung: AUTONOMY_PT[rung], loss: r1(v.weight * ob.subjectSatisfactionPerWeight[rung] * (v.government ? ob.subjectGovernmentFactor : 1)) };
  });
  // ord-5: up to 2 consequences, validated like the Director's
  const consequences = (draft.consequences ?? []).map((raw, i) => {
    const item = { ...(raw as ProposalItem) };
    item.kind = item.kind === 'opportunity' ? 'opportunity' : 'complication';
    if (i >= 2) return { title: String(item.title ?? ''), invalid: 'no máximo 2 consequências' };
    const r = validateItem(ctx, idx, item);
    return 'code' in r ? { title: String(item.title ?? ''), invalid: r.reason } : { title: item.title };
  });
  const describe = (list: unknown[]) => list.map((e) => describeEffect(e, ctx, player, b)).filter((x): x is string => !!x);
  return { ok: true, kind, efficacy: r2(efficacy), cost, weight: r1(weight), effects: scaled, reactions, lines: describe(scaled), reactionLines: describe(reactions), subjects, consequences };
}

/** ord-4: who reacts, from the effects themselves (no rule per kind of request) */
function reactionsOf(ctx: Ctx, player: StateId, scaled: unknown[], perState: Map<StateId, { weight: number; government: boolean }>): unknown[] {
  const s = ctx.s;
  const ob = ctx.bal.orders;
  const out: unknown[] = [];
  const b = { $THIS: player, $PLAYER: player };
  const idx = worldIndex(ctx);
  let hard = 0;
  const lost = { cultures: new Set<string>(), religions: new Set<string>() };
  const hurt = new Map<StateId, Set<GroupType>>();
  const hurtGroup = (gid: string) => {
    const g = groupById(ctx, gid);
    if (!g) return;
    const t = gid.split('.')[0];
    hurt.set(t, (hurt.get(t) ?? new Set()).add(g.type));
    // the parties that stand on that group lose trust in the Crown
    for (const p of s.states[t]?.politics?.parties ?? []) if (!p.banned && (p.base[g.type] ?? 0) >= 0.5) out.push(['party.trust', p.id, ob.partyTrustLoss]);
  };
  const weightOf = (e: unknown[]) => {
    try {
      return compileEffects([e], idx, { director: true, allowPlaceholders: true });
    } catch {
      return 0;
    }
  };
  const flat = scaled.flatMap((e) => ((e as unknown[])[0] === 'as' ? ((e as unknown[]).slice(2) as unknown[][]) : [e as unknown[]]));
  for (const e of flat) {
    const [n, ...a] = e as [string, ...unknown[]];
    const arg = (i: number) => String(bind(a[i], b));
    // 1. a people that loses: its culture or faith pushed back against the majority, or settlers on its land
    if (n === 'province.convert' || n === 'province.culture' || n === 'province.settle') {
      const pid = ctx.resolveProvince(arg(n === 'province.settle' ? 1 : 0));
      const p = s.provinces[pid];
      if (!p) continue;
      const owner = s.states[p.owner];
      const amount = Number(a[2]);
      if (!(amount > 0)) continue;
      let share: number;
      let culture: string | undefined;
      let religion: string | undefined;
      if (n === 'province.convert') {
        if (p.religion === arg(1)) continue;
        religion = p.religion;
        share = amount;
      } else if (n === 'province.culture') {
        if (p.culture === arg(1)) continue;
        culture = p.culture;
        share = amount;
      } else {
        if (p.culture === s.states[player].primaryCulture) continue;
        culture = p.culture;
        share = amount / Math.max(1, p.population);
      }
      hard += weightOf(e);
      const unrest = n === 'province.settle' ? amount * ob.settleUnrestPerK : share * ob.forcedUnrestPerShare;
      out.push(['province.unrest', pid, r1(unrest)]);
      // the people's own movement grows: its nation, or the clergy of the faith of the state
      const people = culture ?? p.culture;
      const mov =
        religion && owner && religion === owner.stateReligion
          ? Object.values(s.movements).find((m) => !m.dead && m.state === p.owner && m.kind === 'clerical')
          : Object.values(s.movements).find((m) => !m.dead && m.state === p.owner && m.culture === people && (m.kind === 'nationalist' || m.kind === 'separatist' || m.kind === 'pan_national'));
      if (mov) out.push(['movement.strength', mov.id, r1(share * ob.forcedMovement)]);
      if (religion && owner && religion === owner.stateReligion) {
        const clergy = owner.politics?.groups.find((g) => g.type === 'clergy' && !g.banned);
        if (clergy) {
          out.push(['group.approval', clergy.id, r1(ob.clergyLoss * Math.min(1, share / 0.15))]);
          hurtGroup(clergy.id);
        }
      }
      if (culture) lost.cultures.add(culture);
      if (religion) lost.religions.add(religion);
    }
    if (n === 'province.unrest' && Number(a[1]) > 0) hard += weightOf(e);
    // 2. a group made weaker loses mood with the government
    if ((n === 'group.clout' || n === 'group.approval') && Number(a[1]) < 0) {
      if (n === 'group.clout') out.push(['group.approval', arg(0), r1(Number(a[1]) * ob.groupMoodPerClout)]);
      hurtGroup(arg(0));
    }
  }
  // 3. the dependency: every order on it costs satisfaction
  for (const [t, v] of perState) {
    const rung = autonomyOf(ctx, t);
    const loss = r1(v.weight * ob.subjectSatisfactionPerWeight[rung] * (v.government ? ob.subjectGovernmentFactor : 1));
    if (loss > 0) out.push(['state.satisfaction', t, -loss]);
  }
  // 4. the world: hard orders give infamy, and the kin of the people struck turn cold
  if (hard > 0) {
    out.push(['state.infamy', r1(hard * ob.forcedInfamyPerWeight)]);
    const owners = new Set(flat.map((e) => s.provinces[ctx.resolveProvince(String(bind((e as unknown[])[(e as unknown[])[0] === 'province.settle' ? 2 : 1], b)))]?.owner));
    const kin = ctx
      .liveStates()
      .filter((x) => x !== player && !owners.has(x) && (lost.cultures.has(s.states[x].primaryCulture) || lost.religions.has(s.states[x].stateReligion)))
      .sort((x, y) => ctx.population(y) - ctx.population(x) || (x < y ? -1 : 1))
      .slice(0, 5);
    const rel = r1(ob.forcedRelations * Math.min(1, hard / 5));
    if (rel < 0) for (const x of kin) out.push(['state.relations', x, rel]);
  }
  // 5. legitimacy: an order against the groups the government stands on
  for (const [t, types] of hurt) {
    const st = s.states[t];
    if (!st) continue;
    const base = ideologyBase(st.rulingIdeology);
    if ([...types].some((g) => (base[g] ?? 0) >= 0.5)) out.push(t === player ? ['state.legitimacy', ob.ideologyLegitimacy] : ['as', t, ['state.legitimacy', ob.ideologyLegitimacy]]);
  }
  return out;
}

/** a culture's or religion's share in the provinces an order moves, for the program's hook */
function tracksOf(ctx: Ctx, player: StateId, effects: unknown[]): NonNullable<Program['tracks']> {
  const b = { $THIS: player, $PLAYER: player };
  const out: NonNullable<Program['tracks']> = [];
  for (const raw of effects.flatMap((e) => ((e as unknown[])[0] === 'as' ? ((e as unknown[]).slice(2) as unknown[][]) : [e as unknown[]]))) {
    const [n, ...a] = raw as [string, ...unknown[]];
    const arg = (i: number) => String(bind(a[i], b));
    const pid = ctx.resolveProvince(arg(n === 'province.settle' ? 1 : 0));
    const p = ctx.s.provinces[pid];
    if (!p) continue;
    const t =
      n === 'province.convert'
        ? { kind: 'religion' as const, id: arg(1), from: p.religions[arg(1)] ?? 0 }
        : n === 'province.culture'
          ? { kind: 'culture' as const, id: arg(1), from: p.cultures[arg(1)] ?? 0 }
          : n === 'province.settle'
            ? { kind: 'culture' as const, id: ctx.s.states[player].primaryCulture, from: p.cultures[ctx.s.states[player].primaryCulture] ?? 0 }
            : undefined;
    if (t && !out.some((x) => x.province === pid && x.kind === t.kind && x.id === t.id)) out.push({ province: pid, ...t, from: Math.round(t.from * 1000) / 1000 });
  }
  return out.slice(0, 3);
}

/** the hook of a program: "cultura japonesa em Busan: 4% → 11%" */
export function programHook(ctx: Ctx, pr: Program): string[] {
  return (pr.tracks ?? []).map((t) => {
    const p = ctx.s.provinces[t.province];
    const now = (t.kind === 'culture' ? p?.cultures[t.id] : p?.religions[t.id]) ?? 0;
    const label = t.kind === 'culture' ? `cultura ${cultureName(ctx, t.id)}` : religionName(ctx, t.id);
    return `${label} em ${ctx.provinceName(t.province)}: ${Math.round(t.from * 100)}% → ${Math.round(now * 100)}%`;
  });
}

function applyChecked(ctx: Ctx, player: StateId, pv: OrderPreview, label: string): void {
  const b = { $THIS: player, $PLAYER: player };
  applyEffects(pv.effects, ctx, player, b, { source: 'system', label });
  applyEffects(pv.reactions, ctx, player, b, { source: 'system', label });
  ctx.s.states[player].treasury = r1(ctx.s.states[player].treasury - pv.cost);
  ctx.invalidate();
}

/** ord-1..ord-5: the player's order, checked again, then applied (an action) or started (a program) */
export function issueOrder(ctx: Ctx, player: StateId, draft: OrderDraft): { ok: boolean; text: string; program?: string } {
  const pv = checkOrder(ctx, player, draft);
  if (!pv.ok) return { ok: false, text: pv.text ?? 'Ordem recusada.' };
  const bad = pv.consequences.find((c) => c.invalid);
  if (bad) return { ok: false, text: `Consequência inválida (${bad.title}): ${bad.invalid}` };
  const st = ctx.s.states[player];
  const title = draft.title.trim().slice(0, 80);
  const ministry = draft.ministry && MINISTRY_PT[draft.ministry] ? draft.ministry : undefined;
  if (pv.kind === 'program') {
    const id = `prg_${ctx.turn}_${(st.programs ?? []).length + 1}_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`;
    const pr: Program = { id, title, ...(ministry ? { ministry } : {}), effects: expandRegionEffects(ctx, player, normalizeOrderEffects(structuredClone(draft.effects))), months: Math.round(Number(draft.months)), done: 0, started: ctx.turn, spent: 0, tracks: tracksOf(ctx, player, expandRegionEffects(ctx, player, normalizeOrderEffects(draft.effects))), history: [], ...(draft.why ? { why: String(draft.why).slice(0, 200) } : {}) };
    (st.programs ??= []).push(pr);
    ctx.chronicle('news', [player], `${st.name} lança um programa: ${title} (${pr.months} meses).`, { program: id }, 2);
    if (ministry) record(ctx, player, ministry, `Programa lançado: ${title}.`);
    deliverConsequences(ctx, draft);
    return { ok: true, text: `Programa lançado: ${title}. Começa no fim do mês.`, program: id };
  }
  applyChecked(ctx, player, pv, title);
  st.ordersMonth = { turn: ctx.turn, n: st.ordersMonth?.turn === ctx.turn ? st.ordersMonth.n + 1 : 1 };
  ctx.chronicle('news', [player, ...pv.subjects.map((x) => x.state)], `${st.name} ordena: ${title}.`, { order: title }, 2);
  if (ministry) record(ctx, player, ministry, `Ordem cumprida: ${title} (${Math.round(pv.efficacy * 100)}% do pedido).`);
  deliverConsequences(ctx, draft);
  return { ok: true, text: `Ordem dada: ${title}. O Estado conseguiu ${Math.round(pv.efficacy * 100)}% do pedido.` };
}

function deliverConsequences(ctx: Ctx, draft: OrderDraft): void {
  const list = (draft.consequences ?? []).slice(0, 2);
  if (!list.length) return;
  const idx = worldIndex(ctx);
  const accepted = list
    .map((raw) => {
      const item = { ...(raw as ProposalItem) };
      item.kind = item.kind === 'opportunity' ? 'opportunity' : 'complication';
      const r = validateItem(ctx, idx, item);
      return 'code' in r ? undefined : { item, weight: r.weight, anachronisms: findAnachronisms(ctx, `${item.title} ${item.text}`) };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  for (const ev of materialize(ctx, accepted, 'director')) deliverEvent(ctx, ev);
}

/** prg-3: pause, resume, end */
export function pauseProgram(ctx: Ctx, player: StateId, id: string, pause: boolean): { ok: boolean; text: string } {
  const pr = ctx.s.states[player]?.programs?.find((x) => x.id === id);
  if (!pr) return { ok: false, text: 'Programa não encontrado.' };
  if (pause) pr.paused = 'player';
  else delete pr.paused;
  return { ok: true, text: pause ? `Programa pausado: ${pr.title}.` : `Programa retomado: ${pr.title}.` };
}
export function endProgram(ctx: Ctx, player: StateId, id: string, why = 'encerrado pelo governo'): { ok: boolean; text: string } {
  const st = ctx.s.states[player];
  const pr = st?.programs?.find((x) => x.id === id);
  if (!st || !pr) return { ok: false, text: 'Programa não encontrado.' };
  st.programs = st.programs!.filter((x) => x.id !== id);
  if (!st.programs.length) delete st.programs;
  const hook = programHook(ctx, pr);
  ctx.chronicle('news', [player], `Programa ${why}: ${pr.title} (${pr.done} de ${pr.months} meses${hook.length ? `; ${hook.join('; ')}` : ''}).`, { program: id }, 2);
  if (pr.ministry) record(ctx, player, pr.ministry, `Programa ${why}: ${pr.title}.`);
  return { ok: true, text: `Programa ${why}: ${pr.title}.` };
}

/** prg-2: every month, each program applies its month × the efficacy, pays, and its reactions follow */
export function programsMonthly(ctx: Ctx, id: StateId): void {
  const st = ctx.s.states[id];
  if (!st?.programs?.length) return;
  for (const pr of [...st.programs]) {
    if (pr.paused) continue;
    const draft: OrderDraft = { kind: 'program', title: pr.title, effects: pr.effects, months: pr.months };
    const pv = checkOrder(ctx, id, draft, { month: true });
    if (!pv.ok) {
      endProgram(ctx, id, pr.id, `interrompido (${(pv.text ?? '').replace(/\.$/, '')})`);
      if (ctx.isPlayer(id)) ctx.ticker(`Programa interrompido: ${pr.title}. ${pv.text ?? ''}`, undefined, 2);
      continue;
    }
    if (st.treasury < pv.cost) {
      pr.paused = 'money';
      (pr.history ??= []).unshift({ turn: ctx.turn, text: 'Pausado: o tesouro não cobre o mês.' });
      if (ctx.isPlayer(id)) ctx.ticker(`Programa pausado por falta de dinheiro: ${pr.title}.`, undefined, 2);
      continue;
    }
    // spec 0.20.0 bal-1: a program is a decision of its own, judged month by month
    const dec = ctx.isPlayer(id) ? decisionFor(ctx, `prog:${pr.id}`, { area: 'eco', who: 'program', by: pr.title, title: pr.title }) : undefined;
    if (dec) within(ctx, `d:${dec.id}`, () => applyChecked(ctx, id, pv, pr.title));
    else applyChecked(ctx, id, pv, pr.title);
    pr.done += 1;
    pr.spent = r1(pr.spent + pv.cost);
    pr.history = [{ turn: ctx.turn, text: `${Math.round(pv.efficacy * 100)}% do pedido, custo ${Math.round(pv.cost)}` }, ...(pr.history ?? [])].slice(0, 12);
    if (pr.done >= pr.months) endProgram(ctx, id, pr.id, 'concluído');
  }
}

/** ses-4: the programs, one line each, for the minutes and the screen */
export function programLines(ctx: Ctx, id: StateId): { ministry: Ministry; text: string }[] {
  return (ctx.s.states[id]?.programs ?? []).map((pr) => {
    const hook = programHook(ctx, pr);
    const state = pr.paused ? (pr.paused === 'money' ? 'pausado por falta de dinheiro' : 'pausado') : `${pr.months - pr.done} meses restantes`;
    return { ministry: pr.ministry ?? 'interior', text: `${pr.title}: ${state}${hook.length ? `; ${hook[0]}` : ''}.` };
  });
}
