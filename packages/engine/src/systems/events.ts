// Events (docs/04 § 9): scripted events with condition + MTTH, system events, pending events and choices.
import { decide } from './review';
import { makeCommitment } from './commitments';
import type { Choice, GameEvent, PendingEvent, ScriptedEventDef, StateId } from '@mp/shared';
import { MONTHS_PT } from '@mp/shared';
import type { Ctx } from '../ctx';
import { bind, evaluate, type Bindings } from '../rules/evaluate';
import { applyEffects } from '../rules/effects';
import { describeEffects } from '../rules/describe';
import { onEventChosen } from './hooks';
import { conditionGuide } from './guide';
import { rivalsOf } from './rivals';

export const MIN_EXPIRY = 3; // INVARIANT docs/03 § 1.3

export function bindingsFor(ctx: Ctx, target: StateId, extra: Bindings = {}): Bindings {
  // spec 0.5.0 evt-5/evt-7: the target's ruler, heir and head of government by role (only the living)
  const st = ctx.s.states[target];
  const alive = (id: string | undefined) => (id && ctx.s.characters[id] && !ctx.s.characters[id].died ? id : undefined);
  const roles: Bindings = {};
  if (st) {
    if (alive(st.ruler)) roles.$RULER = st.ruler;
    if (alive(st.heir)) roles.$HEIR = st.heir;
    if (alive(st.headOfGovernment)) roles.$MINISTER = st.headOfGovernment;
  }
  return { $THIS: target, $PLAYER: ctx.player, $TARGET: target, ...roles, ...extra };
}

const rivalUse = new WeakMap<object, boolean>();
function usesRival(def: object): boolean {
  let v = rivalUse.get(def);
  if (v === undefined) rivalUse.set(def, (v = JSON.stringify(def).includes('$RIVAL')));
  return v;
}
function rivalBinding(ctx: Ctx, target: StateId): Bindings {
  const r = rivalsOf(ctx, target).find((x) => ctx.exists(x));
  return r ? { $RIVAL: r } : {};
}

/** Builds a concrete event for a target from a scripted definition. */
export function instantiate(ctx: Ctx, def: Omit<ScriptedEventDef, 'trigger' | 'meanTimeToHappenMonths' | 'once' | 'historical'> & Partial<ScriptedEventDef>, target: StateId, source: GameEvent['source'], b?: Bindings): GameEvent {
  const binds = b ?? bindingsFor(ctx, target);
  const choices: Choice[] = def.choices.map((c) => ({
    id: c.id,
    label: c.label,
    effects: c.effects as never,
    aiWeight: c.aiWeight,
    requires: c.requires as never,
    default: c.default,
    tooltipEffects: describeEffects(c.effects as unknown[], ctx, target, binds),
  }));
  if (choices.length > 0 && !choices.some((c) => c.default)) choices[0].default = true;
  return {
    id: def.id,
    source,
    kind: def.kind,
    target,
    title: def.title,
    text: def.text,
    image: def.image,
    anchors: def.anchors ?? [],
    choices,
    expiresInTurns: Math.max(choices.length > 1 ? MIN_EXPIRY : 1, def.expiresInTurns ?? 6),
    theme: def.theme as GameEvent["theme"],
  };
}

/** Delivers an event: player → pending queue; AI → resolved immediately. */
export function deliverEvent(ctx: Ctx, ev: GameEvent, b?: Bindings): void {
  const target = ev.target;
  if (ctx.isPlayer(target)) {
    conservativeDefault(ctx, ev, b ?? bindingsFor(ctx, target));
    const expires = ctx.turn + Math.max(MIN_EXPIRY, ev.expiresInTurns);
    const pe: PendingEvent = { uid: ctx.uid('ev'), event: ev, firedTurn: ctx.turn, expiresTurn: expires };
    ctx.s.pendingEvents.push(pe);
    ctx.out.interrupts.push(ev.title);
    ctx.ticker(`Evento: ${ev.title}`, { kind: 'event', id: pe.uid }, 2, true);
    if (b) pe.bindings = b as Record<string, string>;
    return;
  }
  // AI pick
  const binds = b ?? bindingsFor(ctx, target);
  const rng = ctx.rng(`aichoice/${ev.id}/${target}`);
  const valid = ev.choices.filter((c) => !c.requires || evaluate(c.requires, ctx, binds));
  const choice = rng.weighted(valid.length ? valid : ev.choices, (c) => c.aiWeight ?? 1) ?? ev.choices[0];
  if (!choice) return;
  applyEffects(choice.effects, ctx, target, binds, { source: ev.source === 'director' ? 'director' : ev.source === 'fallback' ? 'fallback' : 'scripted', label: ev.title });
  if (ev.kind !== 'news' && (ctx.s.states[target]?.tier === 'great_power' || ev.kind === 'crisis')) {
    ctx.chronicle('news', [target], `${ctx.stateName(target)}: ${ev.title} — ${choice.label}.`, { event: ev.id, choice: choice.id }, ev.kind === 'crisis' ? 2 : 1);
  }
  onEventChosen(ctx, ev, choice, target);
}

export function chooseEvent(ctx: Ctx, uid: string, choiceId: string, byDefault = false): string | null {
  const idx = ctx.s.pendingEvents.findIndex((p) => p.uid === uid);
  if (idx < 0) return 'Evento não encontrado';
  const pe = ctx.s.pendingEvents[idx];
  const ev = pe.event;
  const choice = ev.choices.find((c) => c.id === choiceId);
  if (!choice) return 'Escolha inválida';
  const binds = (pe.bindings as Bindings | undefined) ?? bindingsFor(ctx, ev.target);
  if (choice.requires && !evaluate(choice.requires, ctx, binds)) return 'Requisito não atendido';
  ctx.s.pendingEvents.splice(idx, 1);
  applyEffects(choice.effects, ctx, ev.target, binds, { source: ev.source === 'director' ? 'director' : ev.source === 'fallback' ? 'fallback' : 'scripted', label: ev.title });
  // evt-8: a choice the deadline made is told as such, in the chronicle and in the ticker
  const omitted = byDefault ? ' (decidido por omissão)' : '';
  const data = byDefault ? { event: ev.id, choice: choice.id, byDefault: true } : { event: ev.id, choice: choice.id };
  if (ev.source === 'director' || ev.source === 'fallback') {
    const rec = ctx.s.director.proposals.find((p) => p.id === ev.id);
    if (rec) rec.choice = choice.id;
    ctx.chronicle('director.choice', [ev.target], `${ev.title}: ${choice.label}${omitted}.`, data, 1, ev.source === 'fallback');
  } else if (ev.kind !== 'news' || (byDefault && ev.choices.length > 1)) {
    ctx.chronicle('news', [ev.target], `${ev.title} — ${choice.label}${omitted}.`, data, 1);
  }
  if (byDefault && ev.choices.length > 1) ctx.ticker(`Decidido por omissão: “${ev.title}”, ${lowerFirst(choice.label)}${choice.tooltipEffects ? ` (${choice.tooltipEffects})` : ''}.`, undefined, 2);
  // spec 0.7.0 cmp-4: a choice may bind its chooser (or another) to a commitment, which the engine then keeps
  if (choice.commitment) {
    const c = choice.commitment;
    makeCommitment(ctx, { bound: String(bind(c.bound, binds)), party: String(bind(c.party, binds)), text: c.text, clauses: c.clauses, months: c.months, source: { kind: 'event', title: ev.title } });
  }
  onEventChosen(ctx, ev, choice, ev.target);
  return null;
}

export function expirePending(ctx: Ctx): void {
  for (const pe of ctx.s.pendingEvents.slice()) {
    if (ctx.turn >= pe.expiresTurn) {
      // the marked default; if its requirement is not met, the first choice that is (never a stuck event)
      const binds = (pe.bindings as Bindings | undefined) ?? bindingsFor(ctx, pe.event.target);
      const usable = (c: Choice) => !c.requires || evaluate(c.requires, ctx, binds);
      const def = [pe.event.choices.find((c) => c.default), ...pe.event.choices].find((c) => c && usable(c));
      // spec 0.20.0 bal-1: the deadline decided for the player
      const pick = () => !def || chooseEvent(ctx, pe.uid, def.id, true);
      const mine = pe.event.target === ctx.player || pe.event.target === undefined;
      if (mine && def ? decide(ctx, { area: 'event', who: 'auto', by: 'Prazo do evento', title: `${pe.event.title}: ${def.label}` }, pick) : pick()) ctx.s.pendingEvents = ctx.s.pendingEvents.filter((x) => x !== pe);
    }
  }
}

function lowerFirst(t: string): string {
  return t && t[0] !== t[0].toLowerCase() && t[1] !== t[1]?.toUpperCase() ? t[0].toLowerCase() + t.slice(1) : t;
}

/** effects that end the target state or change its regime (evt-8): such a choice is never the silent default */
export function drasticFor(ctx: Ctx, effects: unknown, target: StateId, binds: Bindings, scope: StateId = target): string | null {
  if (!Array.isArray(effects)) return null;
  for (const e of effects as unknown[]) {
    if (!Array.isArray(e) || typeof e[0] !== 'string') continue;
    const arg = (i: number) => {
      const v = e[i];
      return typeof v === 'string' && v.startsWith('$') ? String((binds as Record<string, unknown>)[v] ?? v) : String(v);
    };
    if (e[0] === 'as') {
      const r = drasticFor(ctx, e.slice(2), target, binds, arg(1));
      if (r) return r;
    } else if (e[0] === 'state.annex' && arg(1) === target) return 'ends';
    else if (e[0] === 'state.government' && scope === target && ctx.s.states[target] && ctx.s.states[target].government !== arg(1)) return 'regime';
  }
  return null;
}

/** evt-8: for the player, the default of an event never ends the state or changes the regime when a conservative
 * choice exists: the first choice without such effects (and whose requirement is met) becomes the default. */
export function conservativeDefault(ctx: Ctx, ev: GameEvent, binds: Bindings): void {
  const def = ev.choices.find((c) => c.default);
  if (!def || !drasticFor(ctx, def.effects, ev.target, binds)) return;
  const safe = ev.choices.find((c) => c !== def && !drasticFor(ctx, c.effects, ev.target, binds) && (!c.requires || evaluate(c.requires, ctx, binds)));
  if (!safe) return;
  for (const c of ev.choices) c.default = c === safe;
}

/** ui-2: why a choice cannot be taken now, in one pt-BR line (undefined when it can) */
export function choiceBlocked(ctx: Ctx, c: Choice, binds: Bindings): string | undefined {
  if (!c.requires || evaluate(c.requires, ctx, binds)) return undefined;
  // dates first: "Disponível a partir de 1854" (or of a month)
  const dates: string[] = [];
  const walk = (x: unknown) => {
    if (!Array.isArray(x)) return;
    if (x[0] === 'dateAfter' && typeof x[1] === 'string') dates.push(x[1]);
    else if (x[0] === 'and') x.slice(1).forEach(walk);
  };
  walk(c.requires);
  for (const d of dates) {
    const [y, m] = d.split('-').map(Number);
    if (ctx.date.year < y || (ctx.date.year === y && ctx.date.month < (m || 1))) return `Disponível a partir de ${(m || 1) === 1 ? y : `${MONTHS_PT[(m || 1) - 1]} de ${y}`}.`;
  }
  const own = String(binds.$THIS ?? ctx.player);
  const miss = conditionGuide(ctx, c.requires, own).filter((l) => !l.ok && l.icon !== 'dot');
  if (!miss.length) return 'Requisito não atendido.';
  return `Exige: ${miss
    .slice(0, 2)
    .map((l) => `${l.text}${l.progress ? ` (${l.progress})` : ''}`)
    .join('; ')}.`;
}

/** evt-12: "Por que agora" for a scripted event: the parts of its trigger that hold now, in words */
export function scriptedWhy(ctx: Ctx, def: ScriptedEventDef, target: StateId): string | undefined {
  const lines = conditionGuide(ctx, def.trigger, target).filter((l) => l.ok && l.icon !== 'dot' && !l.any);
  const parts = lines.slice(0, 3).map((l) => l.text);
  const head = def.historical ? `acontecimento histórico de ${ctx.date.year}` : 'as condições do evento se cumpriram';
  return parts.length ? `${head}: ${parts.join(' · ')}.` : `${head}.`;
}

export interface SystemEventSpec {
  id: string;
  kind: GameEvent['kind'];
  title: string;
  text: string;
  image?: GameEvent['image'];
  /** fx: what the choice does beyond its DSL effects (engine hooks), shown with them before the click */
  choices: { id: string; label: string; effects: unknown[]; default?: boolean; aiWeight?: number; requires?: unknown; fx?: string }[];
  expiresInTurns?: number;
  anchors?: string[];
  why?: string;
}

export function pushSystemEvent(ctx: Ctx, target: StateId, spec: SystemEventSpec, b?: Bindings): void {
  const ev = instantiate(ctx, { ...spec, target, anchors: spec.anchors ?? [], expiresInTurns: spec.expiresInTurns ?? 6, choices: spec.choices as never } as never, target, 'system', b);
  spec.choices.forEach((c, i) => {
    if (c.fx && ev.choices[i]) ev.choices[i].tooltipEffects = [ev.choices[i].tooltipEffects, c.fx].filter(Boolean).join(' · ');
  });
  if (spec.why) ev.why = spec.why;
  deliverEvent(ctx, ev, b);
}

/** does a condition mention the target binding or a random draw? */
function targetFree(c: unknown): boolean {
  if (typeof c === 'string') return c !== '$THIS' && c !== '$TARGET';
  if (!Array.isArray(c)) return true;
  if (c[0] === 'random') return false;
  return c.every(targetFree);
}
const prefixCache = new WeakMap<object, unknown[]>();
/** leading conjuncts of a trigger that are the same for every candidate (dates, world flags, named states) */
function sharedPrefix(def: ScriptedEventDef): unknown[] {
  let p = prefixCache.get(def);
  if (!p) {
    p = [];
    const t = def.trigger as unknown;
    const parts = Array.isArray(t) && t[0] === 'and' ? t.slice(1) : [t];
    for (const x of parts) {
      if (!targetFree(x)) break;
      p.push(x);
    }
    prefixCache.set(def, p);
  }
  return p;
}

/** Scripted events: condition + mean time to happen (docs/04 § 9). */
export function scriptedEventsMonthly(ctx: Ctx): void {
  const rng = ctx.rng('scripted');
  const fid = ctx.s.settings.historicalFidelity / 100;
  for (const def of ctx.content.events) {
    if (def.once && ctx.s.firedEvents[def.id] !== undefined) continue;
    const candidates: StateId[] =
      def.target === '$ANY' ? (def.candidates === 'all' || !def.candidates ? ctx.liveStates() : def.candidates.filter((c) => ctx.exists(c))) : ctx.exists(def.target) ? [def.target] : [];
    // docs/11 § 4.4: a false target-free prefix (e.g. a date) rules out every candidate at once; only scheduled
    // candidates still need their turn (the schedule is consumed even when the trigger fails)
    const prefix = candidates.length > 1 ? sharedPrefix(def) : [];
    const shut = prefix.length > 0 && !prefix.every((x) => evaluate(x, ctx, bindingsFor(ctx, candidates[0])));
    for (const target of candidates) {
      const schedKey = `sched:${def.id}:${target}`;
      const sched = ctx.s.worldFlags[schedKey];
      if (shut && typeof sched !== 'number') continue;
      // spec 0.10.0 opi-4/riv-6: $RIVAL, the target's first declared rival, only for the events that name it
      const binds = bindingsFor(ctx, target, usesRival(def) ? rivalBinding(ctx, target) : {});
      let fire = false;
      if (typeof sched === 'number') {
        if (ctx.turn < sched) continue;
        delete ctx.s.worldFlags[schedKey];
        fire = evaluate(def.trigger, ctx, binds, rng);
      } else {
        // 0.17.3: a repeatable event waits 24 months per target, and the monthly draw comes before the trigger — the
        // same chance (the two are independent), with the trigger evaluated only for the drawn few
        if (!def.once) {
          const last = ctx.s.firedEvents[`${def.id}:${target}`];
          if (last !== undefined && ctx.turn - last < 24) continue;
        }
        const mtth = def.meanTimeToHappenMonths;
        const mult = def.historical ? 0.5 + fid : 1;
        if (mtth > 0 && !rng.chance(Math.min(1, mult / mtth))) continue;
        fire = evaluate(def.trigger, ctx, binds, rng);
      }
      if (!fire) continue;
      if (!def.once) {
        const last = ctx.s.firedEvents[`${def.id}:${target}`];
        if (last !== undefined && ctx.turn - last < 24) continue;
        ctx.s.firedEvents[`${def.id}:${target}`] = ctx.turn;
      }
      ctx.s.firedEvents[def.id] = ctx.turn;
      const ev = instantiate(ctx, def, target, 'scripted', binds);
      if (ctx.isPlayer(target)) ev.why = scriptedWhy(ctx, def, target);
      deliverEvent(ctx, ev, binds);
      if (def.once) break;
    }
  }
}
