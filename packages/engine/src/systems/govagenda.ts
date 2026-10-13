// Spec 0.17.0 Parte I (age-1 to age-3): the government's agenda and the fit of everything the player can back or
// refuse. The agenda is a short list of weighted items (laws at a level, budget lines, the tax, a tie to a country);
// the fit of a subject is Σ(weight × alignment) with visible parts; the balance adds the effects the engine already
// predicts and gives one of three words. Pure: nothing here changes the state.
import type { BudgetPriorities, GroupType, InterestGroup, LawId, Party, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { groupById, idealOf, lawLevel, lawLevelName, partyById } from './factions';
import { lawDef, optionLocks, typeIdeal } from './lawbook';
import { governmentProgram } from './government';
import { platformOf } from './parties';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

export interface AgendaItem {
  /** law:<id>, budget:<key>, tax, ally:<state>, break:<state> */
  id: string;
  kind: 'law' | 'budget' | 'tax' | 'ally' | 'break';
  law?: LawId;
  level?: number;
  key?: keyof BudgetPriorities;
  tax?: 'low' | 'medium' | 'high';
  target?: StateId;
  weight: number;
  source: 'ambition' | 'ask' | 'directive' | 'goal' | 'program';
  text: string;
  pinned?: boolean;
}

const MAX_ITEMS = 6;
const SOURCE_ORDER = ['ambition', 'ask', 'directive', 'goal', 'program'];
const BUDGET_PT: Record<string, string> = { army: 'exército', navy: 'marinha', education: 'educação', infrastructure: 'infraestrutura', industry: 'indústria', administration: 'administração' };
const TAX_PT = { low: 'imposto baixo', medium: 'imposto médio', high: 'imposto alto' } as const;

function lawItem(law: LawId, level: number, weight: number, source: AgendaItem['source']): AgendaItem {
  const name = lawDef(law).name ?? law;
  return { id: `law:${law}`, kind: 'law', law, level, weight, source, text: `${name}: ${lawLevelName(law, level)}` };
}

/** age-1: the agenda — the leading party's program, the open demands, the ambition and the directives; at most 6 */
export function governmentAgenda(ctx: Ctx, id: StateId): AgendaItem[] {
  const st = ctx.s.states[id];
  if (!st) return [];
  const P = st.politics;
  const out: AgendaItem[] = [];
  // the ambition (weight 3)
  const amb = ctx.isPlayer(id) ? ctx.s.ambitions.player.find((a) => a.status === 'active') : ctx.s.ambitions.ai[id];
  for (const s of amb?.status === 'active' ? amb.path ?? [] : []) if (s.kind === 'law' && lawLevel(ctx, id, s.law) !== s.level) out.push({ ...lawItem(s.law, s.level, 3, 'ambition'), text: `${lawItem(s.law, s.level, 3, 'ambition').text} (ambição)` });
  // the open demands of the parties (weight 3)
  for (const a of P?.asks ?? []) {
    if (a.kind === 'budget' && a.key) out.push({ id: `budget:${a.key}`, kind: 'budget', key: a.key as keyof BudgetPriorities, weight: 3, source: 'ask', text: `Orçamento alto: ${BUDGET_PT[a.key] ?? a.key} (exigência)` });
    else if (a.target) out.push({ id: `${a.action === 'break' ? 'break' : 'ally'}:${a.target}`, kind: a.action === 'break' ? 'break' : 'ally', target: a.target, weight: 3, source: 'ask', text: `${a.action === 'break' ? 'Romper com' : 'Aliança com'} ${ctx.s.states[a.target]?.name ?? a.target} (exigência)` });
  }
  // the cabinet's directives (weight 2)
  for (const d of st.cabinet?.directives ?? []) {
    if (d.kind === 'reform' && d.target && d.level !== undefined) out.push(lawItem(d.target as LawId, d.level, 2, 'directive'));
    else if (d.kind === 'free_trade' || d.kind === 'open_markets') out.push(lawItem('tariff', 0, 2, 'directive'));
    else if (d.kind === 'protect_industry') out.push(lawItem('tariff', 2, 2, 'directive'));
    else if (d.kind === 'avoid_war') out.push(lawItem('foreign_policy', 0, 2, 'directive'));
    else if (d.kind === 'no_tax_rise') out.push({ id: 'tax', kind: 'tax', tax: 'low', weight: 2, source: 'directive', text: TAX_PT.low });
  }
  // the player's own law goals (weight 2)
  for (const g of P?.agenda ?? []) out.push(lawItem(g.law, g.target, 2, 'goal'));
  // the leading party's program (weight 1–2)
  const prog = governmentProgram(ctx, id);
  if (prog) {
    if (prog.military === 'belligerent') out.push({ ...lawItem('foreign_policy', clamp(Math.round(prog.war + 1), 2, 3), 2, 'program') });
    else if (prog.military === 'pacifist') out.push({ ...lawItem('foreign_policy', clamp(Math.round(prog.war + 1), -1, 0), 2, 'program') });
    out.push(lawItem('tariff', prog.tariff, 1, 'program'));
    if (prog.budget[0]) out.push({ id: `budget:${prog.budget[0]}`, kind: 'budget', key: prog.budget[0], weight: 1, source: 'program', text: `Orçamento alto: ${BUDGET_PT[prog.budget[0]] ?? prog.budget[0]}` });
    out.push({ id: 'tax', kind: 'tax', tax: prog.tax, weight: 1, source: 'program', text: TAX_PT[prog.tax] });
  }
  // one item per target: the heaviest (then the earlier source) wins; the player's choices remove or pin
  const off = new Set(P?.agendaOff ?? []);
  const pins = new Set(P?.agendaPins ?? []);
  const best = new Map<string, AgendaItem>();
  for (const it of out) {
    if (off.has(it.id) && it.source !== 'ask' && it.source !== 'program') continue;
    const cur = best.get(it.id);
    if (!cur || it.weight > cur.weight) best.set(it.id, it);
  }
  return [...best.values()]
    .map((it) => (pins.has(it.id) ? { ...it, pinned: true } : it))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.weight - a.weight || SOURCE_ORDER.indexOf(a.source) - SOURCE_ORDER.indexOf(b.source) || (a.id < b.id ? -1 : 1))
    .slice(0, MAX_ITEMS);
}

// ------------------------------------------------------------------------------------------------ age-2 the fit

export type FitSubject =
  | { kind: 'group'; id: string }
  | { kind: 'groupType'; type: GroupType }
  | { kind: 'party'; id: string }
  | { kind: 'law'; law: LawId; to: number }
  /** an option in itself (the law's row and modal): how close it is to the agenda's target for the law */
  | { kind: 'lawLevel'; law: LawId; level: number }
  | { kind: 'effects'; effects: unknown[] }
  | { kind: 'deal'; offer: string };

export interface FitPart {
  item: string;
  text: string;
  value: number;
}
export interface Fit {
  score: number;
  parts: FitPart[];
  /** "agenda ✓ +3", "agenda ✕ −4" or "agenda ·" */
  label: string;
}

/** how much a group type cares about a law (its weight in the content), as 0..1 */
function care(w: number): number {
  return clamp(w / 0.6, 0, 1);
}
function idealAlign(ideal: number, target: number): number {
  return clamp(1 - Math.abs(ideal - target), -1, 1);
}

const BUDGET_TYPES: Record<string, GroupType[]> = { army: ['military'], navy: ['military'], education: ['intelligentsia'], industry: ['industry', 'capital'], infrastructure: ['capital', 'landed'], administration: [] };
const TAX_LIKES: Partial<Record<GroupType, number>> = { landed: 1, capital: 1, industry: 1, workers: -1 };

function alignGroup(ctx: Ctx, id: StateId, g: { type: GroupType; ideals?: InterestGroup['ideals'] } & Partial<InterestGroup>, it: AgendaItem): number {
  if (it.kind === 'law' && it.law) {
    const ideal = g.id ? idealOf(g as InterestGroup, it.law, lawLevel(ctx, id, it.law)) : typeIdeal(g.type, it.law)[0];
    return idealAlign(ideal, it.level!) * care(typeIdeal(g.type, it.law)[1]);
  }
  if (it.kind === 'budget' && it.key) return (BUDGET_TYPES[it.key] ?? []).includes(g.type) ? 1 : 0;
  if (it.kind === 'tax') {
    const like = TAX_LIKES[g.type] ?? 0;
    return it.tax === 'low' ? like : it.tax === 'high' ? -like : 0;
  }
  return 0;
}

function alignParty(ctx: Ctx, id: StateId, p: Party, it: AgendaItem): number {
  const pl = platformOf(ctx, id, p);
  if (it.kind === 'law' && it.law) {
    if (it.law === 'foreign_policy') return idealAlign(pl.war + 1, it.level!);
    const e = pl.laws[it.law];
    return e ? idealAlign(e[0], it.level!) * care(e[1]) : 0;
  }
  if (it.kind === 'ally' || it.kind === 'break') {
    const a = (pl.affinity[it.target!] ?? 0) / 15;
    return clamp(it.kind === 'ally' ? a : -a, -1, 1);
  }
  const prog = governmentProgram(ctx, id);
  if (prog?.party === p.id) return 1;
  if (it.kind === 'budget') {
    const b = p.base;
    return (BUDGET_TYPES[it.key!] ?? []).some((t) => (b[t] ?? 0) >= 0.4) ? 1 : 0;
  }
  return 0;
}

/** a law moved from `from` to `to` against an item: toward it +1, away −1 */
function alignMove(it: AgendaItem, law: LawId, from: number, to: number): number {
  if (it.kind !== 'law' || it.law !== law) return 0;
  const d0 = Math.abs(from - it.level!);
  const d1 = Math.abs(to - it.level!);
  return d1 < d0 ? 1 : d1 > d0 ? -1 : 0;
}

function label(score: number): string {
  const s = Math.round(score);
  return s > 0 ? `agenda ✓ +${s}` : s < 0 ? `agenda ✕ −${-s}` : 'agenda ·';
}

function finish(parts: FitPart[]): Fit {
  const kept = parts.filter((p) => Math.abs(p.value) >= 0.1).map((p) => ({ ...p, value: r1(p.value) }));
  const score = r1(kept.reduce((t, p) => t + p.value, 0));
  return { score, parts: kept, label: label(score) };
}

/** age-2: the fit of anything the player can back or refuse with the government's agenda, in parts */
export function agendaFit(ctx: Ctx, id: StateId, subject: FitSubject, agenda: AgendaItem[] = governmentAgenda(ctx, id)): Fit {
  const parts: FitPart[] = [];
  const add = (it: AgendaItem, a: number) => parts.push({ item: it.id, text: it.text, value: it.weight * a });
  if (subject.kind === 'group' || subject.kind === 'groupType') {
    const g = subject.kind === 'group' ? groupById(ctx, subject.id) : { type: subject.type };
    if (g) for (const it of agenda) add(it, alignGroup(ctx, id, g as never, it));
  } else if (subject.kind === 'party') {
    const p = partyById(ctx, subject.id);
    if (p) for (const it of agenda) add(it, alignParty(ctx, id, p, it));
  } else if (subject.kind === 'law') {
    const from = lawLevel(ctx, id, subject.law);
    for (const it of agenda) add(it, alignMove(it, subject.law, from, subject.to));
  } else if (subject.kind === 'lawLevel') {
    // the option against the agenda's target for this law, and against the alliances the agenda asks for
    const allyLock = optionLocks(subject.law, subject.level).some((l) => (l.action === 'alliance' || l.action === 'defensive_pact') && !l.if);
    for (const it of agenda) {
      if (it.kind === 'law' && it.law === subject.law) add(it, idealAlign(subject.level, it.level!));
      else if (it.kind === 'ally' && allyLock) add(it, -1);
    }
  } else if (subject.kind === 'deal') {
    const [k, law, dir] = subject.offer.split(':');
    if (k === 'promise' && law) {
      const from = lawLevel(ctx, id, law as LawId);
      for (const it of agenda) add(it, alignMove(it, law as LawId, from, from + Number(dir)));
    }
  } else {
    for (const e of subject.effects) {
      if (!Array.isArray(e)) continue;
      const [op, a, v] = e as [string, unknown, unknown];
      if ((op === 'state.law' || op === 'state.reform') && typeof a === 'string' && typeof v === 'number') {
        const from = lawLevel(ctx, id, a as LawId);
        for (const it of agenda) add(it, alignMove(it, a as LawId, from, from + Math.sign(v)));
      } else if ((op === 'politics.approval' || op === 'politics.grudge') && typeof a === 'string' && typeof v === 'number' && v !== 0) {
        // favoring a group (more approval, less grudge) counts half its fit; hurting it, minus half
        const sign = (op === 'politics.approval' ? Math.sign(v) : -Math.sign(v)) * 0.5;
        for (const it of agenda) add(it, alignGroup(ctx, id, { type: a as GroupType }, it) * sign);
      }
    }
  }
  // one part per agenda item
  const by = new Map<string, FitPart>();
  for (const p of parts) {
    const cur = by.get(p.item);
    if (cur) cur.value += p.value;
    else by.set(p.item, { ...p });
  }
  return finish([...by.values()]);
}

// ------------------------------------------------------------------------------------------------ the balance

export interface Balance {
  fit: Fit;
  parts: { text: string; value: number }[];
  total: number;
  verdict: 'vantajoso' | 'neutro' | 'desvantajoso';
}

/** Pure: what the DSL effects of a choice are worth in points of the balance (the visible numbers, scaled) */
export function predictedParts(ctx: Ctx, id: StateId, effects: unknown[]): { text: string; value: number }[] {
  const st = ctx.s.states[id];
  const out: { text: string; value: number }[] = [];
  for (const e of effects) {
    if (!Array.isArray(e)) continue;
    const [op, a, v] = e as [string, unknown, unknown];
    const n = typeof v === 'number' ? v : typeof a === 'number' ? a : 0;
    if (!n) continue;
    if (op === 'state.legitimacy') out.push({ text: 'legitimidade', value: n });
    else if (op === 'state.stability') out.push({ text: 'estabilidade', value: n / 2 });
    else if (op === 'state.prestige') out.push({ text: 'prestígio', value: n / 2 });
    else if (op === 'state.treasury') out.push({ text: 'tesouro', value: clamp((n / Math.max(10, st?.income ?? 10)) * 2, -6, 6) });
    else if (op === 'politics.approval') out.push({ text: `aprovação (${a})`, value: n / 5 });
    else if (op === 'politics.grudge') out.push({ text: `rancor (${a})`, value: -n / 5 });
    else if (op === 'politics.cohesion' || op === 'politics.trust') out.push({ text: op === 'politics.trust' ? 'confiança' : 'coesão', value: n / 5 });
  }
  return out.map((p) => ({ ...p, value: r1(p.value) }));
}

/** age-2: the balance — the fit plus the predicted effects, and the verdict */
export function balanceOf(fit: Fit, predicted: { text: string; value: number }[]): Balance {
  const total = r1(fit.score + predicted.reduce((t, p) => t + p.value, 0));
  return { fit, parts: predicted, total, verdict: total >= 2 ? 'vantajoso' : total <= -2 ? 'desvantajoso' : 'neutro' };
}

/** age-3: the seal and the balance of each choice of an event; a line when the agenda and the balance disagree */
export function choiceAdvice(ctx: Ctx, id: StateId, choices: { id: string; effects: unknown[] }[]): { byChoice: Record<string, Balance>; note?: string } {
  const agenda = governmentAgenda(ctx, id);
  const byChoice: Record<string, Balance> = {};
  for (const c of choices) byChoice[c.id] = balanceOf(agendaFit(ctx, id, { kind: 'effects', effects: c.effects }, agenda), predictedParts(ctx, id, c.effects));
  const ids = Object.keys(byChoice);
  if (ids.length < 2) return { byChoice };
  const bestFit = ids.slice().sort((a, b) => byChoice[b].fit.score - byChoice[a].fit.score || (a < b ? -1 : 1))[0];
  const bestBal = ids.slice().sort((a, b) => byChoice[b].total - byChoice[a].total || (a < b ? -1 : 1))[0];
  const flat = ids.every((x) => byChoice[x].fit.score === byChoice[bestFit].fit.score);
  return { byChoice, note: !flat && bestFit !== bestBal ? 'A melhor opção pela agenda não é a melhor pelo balanço.' : undefined };
}
