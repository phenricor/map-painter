// Proposal validation (docs/04 § 8). The LLM proposes; the engine validates and applies — or rejects.
// INVARIANT: no path lets LLM output change state without passing through validateProposal.
import type { CommitmentClause, GameEvent, ProposalRecord, StateId, Theme } from '@mp/shared';
import { THEMES, sortedIds } from '@mp/shared';
import { leadAmbition } from '../systems/ambitions';
import type { Ctx } from '../ctx';
import { compileCondition, compileEffects, DslError, type WorldIndex } from '../rules/compile';
import { quarterBudget, spendBudget } from './budget';
import { describeEffects } from '../rules/describe';
import { congressPlan, disputeBetween } from '../systems/mediation';

export type RejectCode =
  | 'schema'
  | 'dsl'
  | 'unknown_id'
  | 'cap_exceeded'
  | 'forbidden_effect'
  | 'budget'
  | 'choice_invariant'
  | 'anchors'
  | 'dedupe'
  | 'anachronism'
  | 'expiry'
  | 'no_substance';

export interface ProposalChoice {
  id: string;
  label: string;
  effects: unknown[];
  requires?: unknown;
  /** spec 0.7.0 cmp-4 */
  commitment?: { bound: string; party: string; text: string; clauses: CommitmentClause[]; months?: number };
}
export interface ProposalItem {
  kind: 'opportunity' | 'complication' | 'twist';
  title: string;
  text: string;
  anchors: string[];
  choices: ProposalChoice[];
  expiresInTurns?: number;
  theme?: Theme;
  image?: GameEvent['image'];
}
export interface DirectorProposal {
  opportunities?: ProposalItem[];
  complications?: ProposalItem[];
  twists?: ProposalItem[];
  characters?: { spec: Record<string, unknown>; reason?: string }[];
  aiNudges?: { state: StateId; ambition: string; reason: string }[];
  notes?: string;
}

export interface Rejection {
  code: RejectCode;
  reason: string;
  item?: string;
}

export function worldIndex(ctx: Ctx): WorldIndex {
  const s = ctx.s;
  return {
    states: new Set(sortedIds(s.states).filter((id) => !s.states[id].dead)),
    provinces: new Set(sortedIds(s.provinces)),
    provinceAliases: ctx.content.aliases,
    characters: new Set(sortedIds(s.characters).filter((id) => !s.characters[id].died)),
    movements: new Set(sortedIds(s.movements).filter((id) => !s.movements[id].dead)),
    nations: new Set(ctx.content.nations.map((n) => n.id)),
    cultures: new Set(ctx.content.cultures.map((c) => c.id)),
    religions: new Set(ctx.content.religions.map((r) => r.id)),
    colonies: new Set(sortedIds(s.exterior.colonies)),
    externalPowers: new Set(sortedIds(s.exterior.powers)),
    events: new Set(ctx.content.events.map((e) => e.id)),
    groups: new Set(sortedIds(s.states).flatMap((id) => (s.states[id].politics?.groups ?? []).map((g) => g.id))),
    parties: new Set(sortedIds(s.states).flatMap((id) => (s.states[id].politics?.parties ?? []).map((p) => p.id))),
  };
}

function wordCount(t: string): number {
  return t.trim().split(/\s+/).filter(Boolean).length;
}

export function signature(item: { kind: string; anchors: string[]; theme?: string }): string {
  return `${item.kind}|${[...item.anchors].sort().join(',')}|${item.theme ?? ''}`;
}

export function findAnachronisms(ctx: Ctx, text: string): string[] {
  const year = ctx.date.year;
  const low = text.toLowerCase();
  return ctx.bal.anachronisms.filter((a) => year < a.from && low.includes(a.word)).map((a) => a.word);
}

const DEVELOPMENT = new Set(['province.development', 'province.industry', 'province.infrastructure', 'province.literacy']);
/** why the effects of an item promise something that is not there (null: they do not) */
export function substanceProblem(ctx: Ctx, item: ProposalItem): string | null {
  const player = ctx.player;
  const id = (v: unknown) => (v === '$THIS' || v === '$PLAYER' ? player : String(v));
  for (const c of item.choices) {
    for (const e of c.effects) {
      if (!Array.isArray(e)) continue;
      const [name, ...args] = e as [string, ...unknown[]];
      if (name === 'diplo.convokeCongress') {
        const o = (args[2] ?? {}) as { war?: string; subject?: string };
        const members = Array.isArray(args[1]) ? (args[1] as unknown[]).map(id) : [];
        const plan = congressPlan(ctx, String(args[0]), members, player, { war: o.war, subject: o.subject ? id(o.subject) : undefined });
        if (!('kind' in plan)) return `congresso sem substância: ${plan.why}`;
      }
      if (name === 'diplo.mediate' && !disputeBetween(ctx, id(args[0]), id(args[1])))
        return `mediação sem disputa entre ${ctx.stateName(id(args[0]))} e ${ctx.stateName(id(args[1]))}`;
      if (DEVELOPMENT.has(name)) {
        const p = ctx.s.provinces[ctx.resolveProvince(id(args[0]))];
        if (p && p.owner !== player) return `${name} em província alheia (${p.name})`;
      }
    }
  }
  return null;
}

/** Validates one item; returns its effect weight or a rejection. */
export function validateItem(ctx: Ctx, idx: WorldIndex, item: ProposalItem): { weight: number } | Rejection {
  // 1. schema-level checks
  if (!item || typeof item !== 'object') return { code: 'schema', reason: 'item ausente' };
  if (typeof item.title !== 'string' || item.title.length === 0 || item.title.length > 80) return { code: 'schema', reason: 'título vazio ou > 80 caracteres', item: item.title };
  if (typeof item.text !== 'string' || wordCount(item.text) > 180) return { code: 'schema', reason: 'texto > 180 palavras', item: item.title };
  if (!Array.isArray(item.choices) || item.choices.length < 1 || item.choices.length > 4) return { code: 'schema', reason: '1 a 4 escolhas', item: item.title };
  for (const c of item.choices) if (typeof c.label !== 'string' || c.label.length > 60 || typeof c.id !== 'string') return { code: 'schema', reason: 'rótulo de escolha inválido (> 60)', item: item.title };
  if (item.theme && !THEMES.includes(item.theme)) return { code: 'schema', reason: `tema inválido ${item.theme}`, item: item.title };
  if (item.kind !== 'twist' && item.expiresInTurns !== undefined && item.expiresInTurns < 3) return { code: 'expiry', reason: 'expira em menos de 3 turnos', item: item.title };
  // 2–4. DSL compile, ids, caps, forbidden effects
  let weight = 0;
  try {
    for (const c of item.choices) {
      const w = compileEffects(c.effects, idx, { director: true, enforceCaps: true, allowPlaceholders: true });
      weight = Math.max(weight, w);
      if (c.requires !== undefined) compileCondition(c.requires, idx, { allowPlaceholders: true });
      // spec 0.7.0 cmp-4: a commitment's clauses compile like any effect; war is never one of them
      for (const cl of c.commitment?.clauses ?? []) {
        if (cl.if !== undefined) compileCondition(cl.if, idx, { allowPlaceholders: true, forbidRandom: true });
        if (JSON.stringify(cl.then ?? []).includes('"diplo.declareWar"')) throw new DslError('diplo.declareWar is forbidden in a commitment', 'forbidden_effect');
        compileEffects(cl.then ?? [], idx, { director: true, enforceCaps: true, allowPlaceholders: true });
      }
    }
  } catch (e) {
    const err = e as DslError;
    const code: RejectCode = err.code === 'unknown_id' ? 'unknown_id' : err.code === 'cap_exceeded' ? 'cap_exceeded' : err.code === 'forbidden_effect' ? 'forbidden_effect' : 'dsl';
    return { code, reason: err.message, item: item.title };
  }
  // 4b. substance (spec 0.5.0 usr-1, evt-1, evt-2): congresses about something live, mediations of a real dispute,
  // development only in the player's own provinces
  const sub = substanceProblem(ctx, item);
  if (sub) return { code: 'no_substance', reason: sub, item: item.title };
  // 5. choice invariants (docs/04 § 6)
  if (item.kind === 'opportunity') {
    if (item.choices.length < 2) return { code: 'choice_invariant', reason: 'oportunidade precisa de ≥ 2 escolhas', item: item.title };
    if (!item.choices.some((c) => c.effects.length === 0 || c.effects.every((e) => Array.isArray(e) && e[0] === 'chronicle.note')))
      return { code: 'choice_invariant', reason: 'oportunidade precisa de uma escolha "recusar" sem penalidade', item: item.title };
  }
  if (item.kind === 'complication') {
    if (item.choices.length < 2) return { code: 'choice_invariant', reason: 'complicação precisa de ≥ 2 escolhas (uma que mitigue)', item: item.title };
  }
  // 6. anchors
  const anchorsOk = Array.isArray(item.anchors) && item.anchors.some((a) => idx.states.has(a) || idx.provinces.has(a) || !!idx.provinceAliases?.[a] || idx.characters.has(a) || idx.movements.has(a));
  if (!anchorsOk) return { code: 'anchors', reason: 'nenhuma âncora válida do estado do jogo', item: item.title };
  for (const a of item.anchors) {
    if (!(idx.states.has(a) || idx.provinces.has(a) || !!idx.provinceAliases?.[a] || idx.characters.has(a) || idx.movements.has(a) || a.startsWith('tr_') || a.startsWith('war_')))
      return { code: 'unknown_id', reason: `âncora inexistente ${a}`, item: item.title };
  }
  const sig = signature({ kind: item.kind, anchors: item.anchors, theme: item.theme });
  const recent = ctx.s.director.proposals.filter((p) => ctx.turn - p.turn <= ctx.bal.director.dedupeMonths);
  if (recent.some((p) => p.signature === sig)) return { code: 'dedupe', reason: 'mesma assinatura de proposta recente', item: item.title };
  return { weight };
}

export interface ValidationResult {
  accepted: { item: ProposalItem; weight: number; anachronisms: string[] }[];
  rejections: Rejection[];
  totals: { opportunities: number; complications: number };
}

/** Full proposal validation. Budget overflow rejects the whole proposal (docs/04 § 6). */
export function validateProposal(ctx: Ctx, raw: unknown): ValidationResult {
  const res: ValidationResult = { accepted: [], rejections: [], totals: { opportunities: 0, complications: 0 } };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    res.rejections.push({ code: 'schema', reason: 'resposta vazia ou não-objeto' });
    return res;
  }
  const p = raw as DirectorProposal;
  const allowedKeys = new Set(['opportunities', 'complications', 'twists', 'characters', 'aiNudges', 'notes', 'memory']);
  for (const k of Object.keys(p)) if (!allowedKeys.has(k)) {
    res.rejections.push({ code: 'schema', reason: `campo extra "${k}"` });
    return res;
  }
  const idx = worldIndex(ctx);
  // the most recent active ambition (ui-1); none → reconstruction mode, base budget. The budget is the quarter's,
  // minus what the Director already spent in it (evt-12)
  const amb = leadAmbition(ctx, ctx.player);
  const budget = quarterBudget(ctx, amb);
  const lists: [ProposalItem[] | undefined, 'opportunity' | 'complication' | 'twist'][] = [
    [p.opportunities, 'opportunity'],
    [p.complications, 'complication'],
    [p.twists, 'twist'],
  ];
  const tmp: ValidationResult['accepted'] = [];
  for (const [list, kind] of lists) {
    if (list === undefined) continue;
    if (!Array.isArray(list)) {
      res.rejections.push({ code: 'schema', reason: `${kind}s não é lista` });
      return res;
    }
    for (const it of list) {
      const item = { ...it, kind };
      const r = validateItem(ctx, idx, item);
      if ('code' in r) {
        res.rejections.push(r);
        continue;
      }
      const ana = findAnachronisms(ctx, `${item.title} ${item.text} ${item.choices.map((c) => c.label).join(' ')}`);
      tmp.push({ item, weight: r.weight, anachronisms: ana });
      if (kind === 'opportunity') res.totals.opportunities += r.weight;
      else res.totals.complications += r.weight;
    }
  }
  if (res.totals.opportunities > budget.opportunities + 1e-6) {
    res.rejections.push({ code: 'budget', reason: `soma de pesos ${res.totals.opportunities.toFixed(1)} acima do orçamento ${budget.opportunities} (restante no trimestre)` });
    return res;
  }
  if (res.totals.complications > Math.max(budget.complications * 1.5, budget.complications + 6) + 1e-6) {
    res.rejections.push({ code: 'budget', reason: `complicações somam ${res.totals.complications.toFixed(1)} (orçamento ${budget.complications})` });
    return res;
  }
  if ((p.twists?.length ?? 0) > 0 && ctx.s.director.lastTwistYear === ctx.date.year) {
    res.rejections.push({ code: 'schema', reason: 'no máximo 1 twist por ano' });
    res.accepted = tmp.filter((x) => x.item.kind !== 'twist');
    return res;
  }
  res.accepted = tmp;
  return res;
}

/** Turns validated items into delivered events (with engine-generated tooltips). */
export function materialize(ctx: Ctx, accepted: ValidationResult['accepted'], source: 'director' | 'fallback', bindings: Record<string, string> = {}): GameEvent[] {
  const player = ctx.player;
  const out: GameEvent[] = [];
  for (const { item, anachronisms, weight } of accepted) {
    const id = `${source}.${ctx.uid('d')}`;
    spendBudget(ctx, item.kind, weight);
    const binds = { $THIS: player, $PLAYER: player, ...bindings };
    const choices = item.choices.map((c, i) => ({
      id: c.id,
      label: c.label,
      effects: c.effects as never,
      requires: c.requires as never,
      tooltipEffects: [describeEffects(c.effects, ctx, player, binds), c.commitment ? `compromisso: ${c.commitment.text}` : ''].filter(Boolean).join(' · '),
      default: i === item.choices.length - 1 || item.choices.length === 1,
      ...(c.commitment ? { commitment: c.commitment } : {}),
    }));
    // the default is the most neutral: the decline/empty choice when present
    const neutral = choices.findIndex((c) => (c.effects as unknown[]).length === 0);
    choices.forEach((c, i) => (c.default = neutral >= 0 ? i === neutral : i === choices.length - 1));
    const ev: GameEvent = {
      id,
      source,
      kind: item.kind,
      target: player,
      title: item.title,
      text: anachronisms.length ? item.text : item.text,
      image: item.image,
      anchors: item.anchors,
      choices,
      expiresInTurns: item.kind === 'twist' ? 3 : Math.max(3, item.expiresInTurns ?? 4),
      theme: item.theme,
    };
    if (ctx.s.director.lastWhy) ev.why = ctx.s.director.lastWhy;
    const rec: ProposalRecord = { id, turn: ctx.turn, kind: item.kind, title: item.title, anchors: item.anchors, theme: item.theme, signature: (item as ProposalItem & { _sig?: string })._sig ?? signature(item), source };
    ctx.s.director.proposals.push(rec);
    if (item.theme) ctx.s.director.themeCounts[item.theme] = (ctx.s.director.themeCounts[item.theme] ?? 0) + 1;
    if (item.kind === 'twist') ctx.s.director.lastTwistYear = ctx.date.year;
    ctx.chronicle('director.offer', [player, ...item.anchors.filter((a) => ctx.s.states[a])], `${item.kind === 'opportunity' ? 'Oportunidade' : item.kind === 'complication' ? 'Complicação' : 'Reviravolta'}: ${item.title}.`, { event: id, anchors: item.anchors }, 1, source === 'fallback');
    out.push(ev);
  }
  return out;
}
