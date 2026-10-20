// Spec 0.11.0 pau-1..pau-6: bills debated month by month. A bill moves a law a level (a law bill) or carries effects in
// the Director's DSL (a free bill). It is debated in the chamber (the parties vote by seats) or at court (the groups
// vote by clout, the circle of power weighing double). Each voter has a lean that walks toward a target every month:
// where it starts (the platform, the stances), the base's mood with the government, the campaigns, the movements of
// its family and the month's noise. At the end the chamber votes, and the ruler sanctions or vetoes (when it passed)
// or accepts or imposes it (when it failed). No political capital anywhere: the votes decide.
import { note, within } from './review';
import { governmentBillFailed } from './internal';
import { addCohesion, disciplineOf, forceVote, HARD_SUFFIX, leaderTerm, partyAnswer, platformValue, ruptureRisk, wingSeats } from './parties';
import type { Bill, BillCampaign, BillDraft, BillOrigin, InterestGroup, LawId, Party, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { missingRequirement } from './lawbook';
import { applyEffects } from '../rules/effects';
import { describeEffects } from '../rules/describe';
import { compileEffects, dslErrorPt, FORBIDDEN_IN_BILL } from '../rules/compile';
import { worldIndex } from '../director/validate';
import { baseGroups, changeValue, FAMILY_MOVEMENT, governors, lawLevel, lawLevelName, lawMax, lawMin, lawName, lawVeto, pledged, PRESSES, setLaw, vetoMode } from './factions';
import { pressVote } from './press';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

/** spec 0.17.0 leg-6: the level a law bill asks for (one step, or the option of a jump) */
export function billTarget(ctx: Ctx, id: StateId, b: Pick<Bill, 'law' | 'dir' | 'to'>): number {
  const from = lawLevel(ctx, id, b.law!);
  return b.to ?? clamp(from + (b.dir ?? 0), lawMin(b.law!), lawMax(b.law!));
}

/** the laws whose debate takes the long time (spec 0.11.0 pau-2) */
const REGIME_LAWS: LawId[] = ['constitution', 'suffrage', 'serfdom_abolition', 'regional_autonomy'];

export interface BillVoter {
  id: string;
  name: string;
  kind: 'party' | 'group';
  /** seats in the chamber, or clout (× the circle's weight) at court */
  weight: number;
  /** in the government (cabinet party, or a group of the circle of power) */
  inGov: boolean;
  party?: Party;
  group?: InterestGroup;
  /** spec 0.17.0 par-5: a party votes by wing; the hard wing is a voter of its own (id "<party>#hard") */
  wing?: 'hard';
}

export function billVenue(ctx: Ctx, id: StateId): 'chamber' | 'court' {
  return ctx.s.states[id]?.parliament ? 'chamber' : 'court';
}

export function openBills(ctx: Ctx, id: StateId): Bill[] {
  return ctx.s.states[id]?.politics?.bills ?? [];
}

export function billById(ctx: Ctx, id: StateId, bid: string): Bill | undefined {
  return openBills(ctx, id).find((b) => b.id === bid);
}

/** a bill named by the AI: its id, its title (any case and accents), or "*" for the oldest in debate */
export function findBill(ctx: Ctx, id: StateId, ref: string): Bill | undefined {
  const list = openBills(ctx, id);
  if (ref === '*') return list[0];
  return list.find((b) => b.id === ref) ?? list.find((b) => slug(b.title) === slug(ref)) ?? list.find((b) => slug(b.title).startsWith(slug(ref)));
}

/** who votes: the parties with seats, or the groups with a place at court */
export function billVoters(ctx: Ctx, id: StateId): BillVoter[] {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!P) return [];
  const bb = ctx.bal.politics.bills;
  const gov = governors(ctx, id);
  if (st.parliament) {
    const cab = new Set(st.parliament.cabinet);
    const out: BillVoter[] = [];
    for (const p of P.parties) {
      const seats = st.parliament.seats[p.id] ?? 0;
      if (p.banned || seats <= 0) continue;
      const w = wingSeats(p, seats);
      out.push({ id: p.id, name: p.short, kind: 'party', weight: w.moderate, inGov: cab.has(p.id), party: p });
      if (w.hard) out.push({ id: p.id + HARD_SUFFIX, name: `${p.short} (ala dura)`, kind: 'party', weight: w.hard, inGov: cab.has(p.id), party: p, wing: 'hard' });
    }
    return out;
  }
  const circle = new Set(gov.kind === 'court' ? gov.groups.map((g) => g.id) : []);
  return P.groups
    .filter((g) => !g.banned && g.type !== 'peasantry' && g.type !== 'workers' && (g.clout >= bb.courtMinClout || circle.has(g.id)))
    .map((g) => ({ id: g.id, name: g.name, kind: 'group' as const, weight: r1(g.clout * (circle.has(g.id) ? bb.circleWeight : 1)), inGov: circle.has(g.id), group: g }));
}

/** a free bill's stance of a group (−2..2), with the amendments that are on */
export function groupStance(b: Bill, g: InterestGroup): number {
  if (!b.stances) return 0;
  const hit = b.stances.find((x) => x.group === g.id) ?? b.stances.find((x) => x.group === g.type);
  let v = hit?.stance ?? 0;
  for (const c of b.clauses ?? []) if (c.on) for (const sh of c.stanceShift) if (sh.group === g.id || sh.group === g.type) v += sh.delta;
  return clamp(v, -2, 2);
}

/** which way a movement pushes a bill: +1 it wants it, −1 it fights it, 0 it does not care */
export function movementWants(ctx: Ctx, id: StateId, b: Bill, kind: string): number {
  if (b.law && b.dir) {
    const reform = b.law !== 'tariff' && b.law !== 'foreign_policy' && b.law !== 'conscription' && b.law !== 'immigration' && b.law !== 'emigration';
    if (kind === 'liberal' && reform) return b.dir;
    if (kind === 'socialist' && (b.law === 'labor_laws' || b.law === 'suffrage')) return b.dir;
    if ((kind === 'nationalist' || kind === 'separatist') && b.law === 'regional_autonomy') return b.dir;
    if (kind === 'nationalist' && b.law === 'foreign_policy') return b.dir;
    if ((kind === 'reactionary' || kind === 'clerical') && reform) return -b.dir as number;
    return 0;
  }
  // a free bill: the stance of the groups that press this kind of movement
  const P = ctx.s.states[id]?.politics;
  const gs = (P?.groups ?? []).filter((g) => PRESSES[g.type] === kind);
  const sum = gs.reduce((t, g) => t + groupStance(b, g), 0);
  return Math.sign(sum);
}

/** pau-3: where a voter starts — the platform (a law) or the stances (a free bill), discipline, pledges */
export function startLean(ctx: Ctx, id: StateId, b: Bill, v: BillVoter): { value: number; parts: Record<string, number> } {
  const P = ctx.s.states[id].politics!;
  const bb = ctx.bal.politics.bills;
  const parts: Record<string, number> = {};
  let base = 0;
  if (b.law && b.dir) {
    const from = lawLevel(ctx, id, b.law);
    const to = billTarget(ctx, id, b);
    base = (v.party ? platformValue(ctx, id, v.party, b.law, from, to, v.wing === 'hard') : changeValue(ctx, id, [v.group!], b.law, from, to)) * bb.lawLean;
    // leg-6: who loses by a jump opposes it the more, the longer the jump
    const jump = Math.abs(to - from);
    if (base < 0 && jump > 1) base *= jump;
    parts['plataforma'] = Math.round(base);
  } else if (v.party) {
    let tot = 0;
    let w = 0;
    for (const g of P.groups) {
      const k = (v.party.base[g.type] ?? 0) * g.clout;
      if (k <= 0 || g.banned) continue;
      tot += k * groupStance(b, g);
      w += k;
    }
    base = w ? (tot / w) * bb.stanceLean * (v.wing === 'hard' ? ctx.bal.parties.hardWeight : 1) : 0;
    parts['a base'] = Math.round(base);
  } else {
    base = groupStance(b, v.group!) * bb.stanceLean;
    parts['posição'] = Math.round(base);
  }
  let value = base;
  // par-5: the discipline of a cabinet party follows its cohesion; a party that freed its deputies (par-6) has none
  const freed = !!v.party && !!b.answer && b.answer.party === v.party.id && b.answer.choice !== 'follow';
  const disc = v.party ? (freed ? 0 : disciplineOf(ctx, v.party)) : bb.discipline;
  if (b.government && v.inGov && base > bb.disciplineFloor && disc) {
    value += disc;
    parts[v.kind === 'party' ? `governo (coesão ${Math.round(v.party?.cohesion ?? 70)})` : 'círculo do poder'] = disc;
  }
  // par-3: the leader's loyalty to the government, on the government's bills
  if (b.government && v.party) {
    const lt = leaderTerm(ctx, v.party);
    if (lt) {
      value += lt;
      parts['líder'] = lt;
    }
  }
  // spec 0.17.0 neg-1: a trade of votes — the cabinet backs a bill its partner in the deal wants
  if (!b.government && v.inGov && b.law && b.dir) {
    const from = lawLevel(ctx, id, b.law);
    const to = billTarget(ctx, id, b);
    for (const [pid, until] of Object.entries(P.swaps ?? {}).sort()) {
      const sp = until > ctx.turn ? P.parties.find((x) => x.id === pid) : undefined;
      if (sp && platformValue(ctx, id, sp, b.law, from, to) > 0) {
        value += ctx.bal.deals.swapLean;
        parts[`troca com ${sp.short}`] = ctx.bal.deals.swapLean;
        break;
      }
    }
  }
  const voterId = v.party?.id ?? v.id;
  if (b.law && b.dir && pledged(P, voterId, b.law, b.dir, ctx.turn)) {
    value += bb.pledge;
    parts['compromisso'] = bb.pledge;
  }
  return { value, parts };
}

/** pau-3: the target a voter's lean walks toward this month (without the month's noise) */
export function leanTarget(ctx: Ctx, id: StateId, b: Bill, v: BillVoter): { value: number; parts: Record<string, number> } {
  const bb = ctx.bal.politics.bills;
  const st = ctx.s.states[id];
  const { value: start, parts } = startLean(ctx, id, b, v);
  let value = start;
  // the base's mood with the government: content voters follow the government's bills, angry ones fight them
  const groups = v.party ? baseGroups(ctx, id, v.party.id) : [v.group!];
  if (groups.length) {
    const mood = groups.reduce((t, g) => t + g.approval, 0) / groups.length / bb.approvalDiv;
    const m = Math.round(mood * (b.government ? 1 : -1));
    if (m) parts['humor'] = m;
    value += m;
  }
  // the movements of the voter's family
  let mv = 0;
  for (const mid of st.movements) {
    const m = ctx.s.movements[mid];
    if (!m || m.dead) continue;
    const mine = v.party ? FAMILY_MOVEMENT[v.party.ideology] === m.kind : PRESSES[v.group!.type] === m.kind;
    if (mine) mv += movementWants(ctx, id, b, m.kind) * (m.strength / bb.movementDiv);
  }
  if (Math.round(mv)) parts['movimentos'] = Math.round(mv);
  value += mv;
  // spec 0.16.0 jor-4: a year of the newspapers on this law
  if (b.law && b.dir && v.party) {
    const pr = pressVote(ctx, id, b.law, b.dir, v.party.id);
    if (Math.round(pr)) parts['imprensa'] = Math.round(pr);
    value += pr;
  }
  // the campaigns
  let cp = 0;
  for (const c of b.campaigns) cp += c.fx[v.id] ?? (v.wing && v.party ? c.fx[v.party.id] ?? 0 : 0);
  if (cp) parts['campanhas'] = Math.round(cp);
  value += cp;
  return { value: clamp(value, -100, 100), parts };
}

export interface BillCount {
  yes: number;
  no: number;
  undecided: number;
  total: number;
  /** the final vote, by the sign of the lean */
  yesFinal: number;
  passes: boolean;
}
/** the count now: yes/no beyond ±undecided, the rest undecided; the final vote goes by the sign */
export function countBill(ctx: Ctx, id: StateId, b: Bill, leans: Record<string, number> = b.leans): BillCount {
  const u = ctx.bal.politics.bills.undecided;
  let yes = 0;
  let no = 0;
  let und = 0;
  let total = 0;
  let yesFinal = 0;
  for (const v of billVoters(ctx, id)) {
    const l = leans[v.id] ?? 0;
    total += v.weight;
    if (l >= u) yes += v.weight;
    else if (l <= -u) no += v.weight;
    else und += v.weight;
    if (l > 0) yesFinal += v.weight;
  }
  const norm = (x: number) => (total ? Math.round((x * 100) / total) : 0);
  return { yes: norm(yes), no: norm(no), undecided: norm(und), total: Math.round(total), yesFinal: norm(yesFinal), passes: yesFinal * 2 > total };
}

/** where the count would settle if every lean reached its target (the projection the previews compare) */
export function projectBill(ctx: Ctx, id: StateId, b: Bill): BillCount {
  const leans: Record<string, number> = {};
  for (const v of billVoters(ctx, id)) leans[v.id] = leanTarget(ctx, id, b, v).value;
  return countBill(ctx, id, b, leans);
}

/** a law bill as it would open now (not stored): its count at the start and where it would settle */
export function previewLawBill(ctx: Ctx, id: StateId, law: LawId, dir: 1 | -1, target?: number): { title: string; start: BillCount; settle: BillCount; venue: 'chamber' | 'court' } | null {
  if (!ctx.s.states[id]?.politics) return null;
  const from = lawLevel(ctx, id, law);
  const to = target ?? from + dir;
  if (to < lawMin(law) || to > lawMax(law) || to === from) return null;
  const b: Bill = { id: 'preview', title: lawBillTitle(law, from, to), law, dir: to > from ? 1 : -1, to: Math.abs(to - from) > 1 ? to : undefined, origin: 'player', government: true, opened: ctx.turn, ends: ctx.turn, leans: {}, campaigns: [], tally: [] };
  for (const v of billVoters(ctx, id)) b.leans[v.id] = startLean(ctx, id, b, v).value;
  return { title: b.title, start: countBill(ctx, id, b), settle: projectBill(ctx, id, b), venue: billVenue(ctx, id) };
}

function lawBillTitle(law: LawId, from: number, to: number): string {
  return `${lawName(law)}: ${lawLevelName(law, from)} → ${lawLevelName(law, to)}`;
}

/** why a bill cannot open now, if it cannot */
export function billBlocked(ctx: Ctx, id: StateId, spec: { law?: LawId; dir?: 1 | -1; to?: number; title?: string }): string | null {
  const st = ctx.s.states[id];
  if (!st?.politics) return 'Este Estado não tem vida política organizada.';
  const bb = ctx.bal.politics.bills;
  const open = openBills(ctx, id);
  if (open.length >= bb.max) return `Já há ${bb.max} pautas em debate; espere uma terminar.`;
  if (spec.law && spec.dir) {
    const from = lawLevel(ctx, id, spec.law);
    const to = spec.to ?? from + spec.dir;
    if (to < lawMin(spec.law) || to > lawMax(spec.law)) return 'A lei já está no limite.';
    if (to === from) return 'A lei já está nessa opção.';
    const req = missingRequirement(ctx, id, spec.law, to);
    if (req) return `${lawLevelName(spec.law, to)}: ${req}.`;
    if (open.some((b) => b.law === spec.law)) return 'Essa lei já está em debate.';
    const wait = cooldownLeft(ctx, id, `law:${spec.law}`);
    if (wait > 0) return `Essa lei foi derrotada há pouco; de novo em ${wait} ${wait === 1 ? 'mês' : 'meses'}.`;
    // pau-6: in the parliamentary regimes the cabinet's veto keeps the bill from the floor
    if (vetoMode(st.government) === 'hard') {
      const veto = lawVeto(ctx, id, spec.law, spec.dir, to);
      if (veto) return `${veto.name} veta: ${lawName(spec.law).toLowerCase()} → ${lawLevelName(spec.law, to)}. Troque o governo ou negocie.`;
    }
    return null;
  }
  const key = `free:${slug(spec.title ?? '')}`;
  if (open.some((b) => !b.law && slug(b.title) === slug(spec.title ?? ''))) return 'Essa pauta já está em debate.';
  const wait = cooldownLeft(ctx, id, key);
  if (wait > 0) return `Essa pauta foi derrotada há pouco; de novo em ${wait} ${wait === 1 ? 'mês' : 'meses'}.`;
  return null;
}

function slug(t: string): string {
  return t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40);
}
function cooldownLeft(ctx: Ctx, id: StateId, key: string): number {
  const last = ctx.s.states[id]?.flags[`bill_cd:${key}`] as number | undefined;
  return last === undefined ? 0 : Math.max(0, ctx.bal.politics.bills.cooldown - (ctx.turn - last));
}
/** the months before a defeated (or vetoed) bill on `law` may open again (0: it may) */
export function lawCooldown(ctx: Ctx, id: StateId, law: LawId): number {
  return cooldownLeft(ctx, id, `law:${law}`);
}

/** pau-1/pau-6: open a bill (a law, or a free bill already checked by checkDraft) */
export function openBill(
  ctx: Ctx,
  id: StateId,
  spec: { law?: LawId; dir?: 1 | -1; to?: number; draft?: BillDraft; origin: BillOrigin; government?: boolean },
): { ok: boolean; text: string; bill?: Bill } {
  const st = ctx.s.states[id];
  const why = billBlocked(ctx, id, { law: spec.law, dir: spec.dir, to: spec.to, title: spec.draft?.title });
  if (why) return { ok: false, text: why };
  const P = st.politics!;
  const bb = ctx.bal.politics.bills;
  const bid = `${id}.bill_${ctx.turn}_${ctx.s.meta.nextUid++}`;
  let b: Bill;
  if (spec.law && spec.dir) {
    const from = lawLevel(ctx, id, spec.law);
    const to = spec.to ?? from + spec.dir;
    const jump = Math.abs(to - from);
    // leg-6: a jump is debated a month longer for every level past the first
    const months = (REGIME_LAWS.includes(spec.law) ? bb.months.regime : bb.months.law) + Math.max(0, jump - 1);
    b = { id: bid, title: lawBillTitle(spec.law, from, to), law: spec.law, dir: to > from ? 1 : -1, ...(jump > 1 ? { to } : {}), origin: spec.origin, government: spec.government ?? true, opened: ctx.turn, ends: ctx.turn + months, leans: {}, campaigns: [], tally: [] };
  } else if (spec.draft) {
    const d = spec.draft;
    const def = bb.months[d.size];
    const months = clamp(Math.round(d.months ?? def), Math.max(2, def - 2), def + 3);
    b = {
      id: bid,
      title: d.title,
      summary: d.summary,
      size: d.size,
      effects: d.effects,
      stances: d.stances.map((x) => ({ group: x.group, stance: clamp(Math.round(x.stance), -2, 2), why: x.why })),
      clauses: (d.clauses ?? []).map((c) => ({ id: c.id, label: c.label, effects: c.effects, stanceShift: (c.stanceShift ?? []).map((x) => ({ group: x.group, delta: clamp(Math.round(x.delta), -1, 1) })), on: false })),
      origin: spec.origin,
      government: spec.government ?? spec.origin !== 'director',
      opened: ctx.turn,
      ends: ctx.turn + months,
      leans: {},
      campaigns: [],
      tally: [],
    };
  } else return { ok: false, text: 'Pauta sem conteúdo.' };
  for (const v of billVoters(ctx, id)) b.leans[v.id] = r1(startLean(ctx, id, b, v).value);
  const c = countBill(ctx, id, b);
  b.tally.push({ turn: ctx.turn, yes: c.yes, no: c.no, undecided: c.undecided });
  (P.bills ??= []).push(b);
  const venue = billVenue(ctx, id) === 'chamber' ? 'na câmara' : 'na corte';
  if (ctx.isPlayer(id)) ctx.chronicle('reform', [id], `${st.name}: entra em debate ${venue} "${b.title}".`, { bill: b.id }, 1);
  if (ctx.isPlayer(id)) ctx.ticker(`Pauta aberta ${venue}: ${b.title} (votação em ${b.ends - ctx.turn} meses).`, { kind: 'state', id }, 1);
  ctx.s.stats.billsOpened = (ctx.s.stats.billsOpened ?? 0) + 1;
  return { ok: true, text: `Pauta aberta ${venue}: ${b.title}. Votação em ${b.ends - ctx.turn} meses.`, bill: b };
}

/** pau-6: "propose a law" opens a law bill (the player, the cabinet, the automation and the AI alike) */
export function proposeLaw(ctx: Ctx, id: StateId, law: LawId, dir: 1 | -1, origin: BillOrigin = ctx.isPlayer(id) ? 'player' : 'ai', to?: number): { ok: boolean; text: string } {
  const r = openBill(ctx, id, { law, dir, to, origin, government: true });
  return { ok: r.ok, text: r.text };
}

// ------------------------------------------------------------------------------------------------ free bills

/**
 * pau-9: check (and normalize, in place) a free bill the AI wrote. Returns why not in pt-BR, or null. The engine
 * keeps the last word on the stances: a group the bill weakens never starts in favour.
 */
export function checkDraft(ctx: Ctx, id: StateId, d: BillDraft): string | null {
  const P = ctx.s.states[id]?.politics;
  if (!P) return 'Este Estado não tem vida política organizada.';
  if (!d || typeof d !== 'object') return 'Pauta malformada.';
  if (typeof d.title !== 'string' || d.title.trim().length < 3 || d.title.length > 80) return 'O título da pauta precisa de 3 a 80 caracteres.';
  if (d.summary !== undefined && (typeof d.summary !== 'string' || d.summary.length > 400)) return 'O resumo passa de 400 caracteres.';
  if (!['small', 'medium', 'large'].includes(d.size)) return 'O tamanho da pauta é pequena, média ou grande.';
  if (!Array.isArray(d.effects) || d.effects.length === 0 || d.effects.length > 8) return 'A pauta precisa de 1 a 8 efeitos.';
  if (!Array.isArray(d.stances)) return 'Faltam as posições dos grupos.';
  if ((d.clauses ?? []).length > 2) return 'No máximo 2 emendas.';
  const idx = worldIndex(ctx);
  const scale = ctx.bal.politics.bills.capScale[d.size];
  const all = [...d.effects, ...(d.clauses ?? []).flatMap((c) => (Array.isArray(c.effects) ? c.effects : []))];
  for (const e of all) {
    const name = Array.isArray(e) ? String(e[0]) : '';
    if (FORBIDDEN_IN_BILL.test(name)) return `Uma pauta não pode ter este efeito (${name}): guerra, tratados, fronteiras, regime e leis têm caminho próprio.`;
    if ((name === 'group.transform' || name === 'group.split') && d.size !== 'large') return 'Transformar ou dividir um grupo só numa pauta grande.';
  }
  try {
    compileEffects(d.effects, idx, { director: true, enforceCaps: true, allowPlaceholders: true, capScale: scale });
    for (const c of d.clauses ?? []) {
      if (typeof c.id !== 'string' || typeof c.label !== 'string' || !c.label.trim() || c.label.length > 80) return 'Emenda sem nome.';
      compileEffects(Array.isArray(c.effects) ? c.effects : [], idx, { director: true, enforceCaps: true, allowPlaceholders: true, capScale: scale });
    }
  } catch (e) {
    const err = e as { message: string; code?: string };
    return `Efeito recusado: ${dslErrorPt(err.message, err.code)}.`;
  }
  // stances: groups of this state, by id or type; at most 3 at ±2
  const known = (g: string) => P.groups.some((x) => x.id === g || x.type === g);
  for (const x of d.stances) {
    if (!x || typeof x.group !== 'string' || !known(x.group)) return `Grupo desconhecido nas posições: ${String(x?.group)}.`;
    if (typeof x.stance !== 'number' || !Number.isFinite(x.stance)) return 'Posição sem número.';
    x.stance = clamp(Math.round(x.stance), -2, 2);
    x.why = typeof x.why === 'string' ? x.why.slice(0, 160) : '';
  }
  for (const c of d.clauses ?? []) for (const sh of c.stanceShift ?? []) if (!known(sh.group)) return `Grupo desconhecido na emenda: ${sh.group}.`;
  if (d.stances.filter((x) => Math.abs(x.stance) === 2).length > 3) return 'No máximo 3 grupos com posição forte (±2).';
  // a group the bill weakens (loses clout or approval) never starts in favour
  for (const e of d.effects) {
    if (!Array.isArray(e) || (e[0] !== 'group.clout' && e[0] !== 'group.approval') || !(Number(e[2]) < 0)) continue;
    const g = P.groups.find((x) => x.id === e[1]);
    if (!g) continue;
    const hit = d.stances.find((x) => x.group === g.id) ?? d.stances.find((x) => x.group === g.type);
    if (!hit) d.stances.push({ group: g.id, stance: -1, why: 'perde com a pauta' });
    else if (hit.stance > -1) hit.stance = -1;
  }
  const def = ctx.bal.politics.bills.months[d.size];
  if (d.months !== undefined) d.months = clamp(Math.round(Number(d.months) || def), Math.max(2, def - 2), def + 3);
  return null;
}

// ------------------------------------------------------------------------------------------------ mov-1

const OPPOSED: Record<string, string[]> = { liberal: ['reactionary', 'clerical'], socialist: ['reactionary', 'clerical'], reactionary: ['liberal', 'socialist'], clerical: ['liberal', 'socialist'] };

export function supportWait(ctx: Ctx, mid: string): number {
  const m = ctx.s.movements[mid];
  const last = m ? (ctx.s.states[m.state]?.flags[`support_cd:${mid}`] as number | undefined) : undefined;
  return last === undefined ? 0 : Math.max(0, ctx.bal.politics.support.cooldown - (ctx.turn - last));
}

/** mov-1: why the government cannot support this movement now, if it cannot */
export function supportBlocked(ctx: Ctx, id: StateId, mid: string): string | null {
  const m = ctx.s.movements[mid];
  const st = ctx.s.states[id];
  if (!m || m.dead || m.state !== id) return 'Esse movimento não é do seu país.';
  if (m.kind === 'separatist' || m.goal === 'independence') return 'O Estado não financia a própria secessão.';
  const wait = supportWait(ctx, mid);
  if (wait > 0) return `O apoio ainda corre; de novo em ${wait} ${wait === 1 ? 'mês' : 'meses'}.`;
  const cost = Math.round(Math.max(5, st.income) * ctx.bal.politics.support.costMonths);
  if (st.treasury < cost) return `O tesouro não cobre (${cost}).`;
  return null;
}

/** mov-1: what supporting a movement gains and costs (the preview) */
export function supportPreview(ctx: Ctx, id: StateId, mid: string): { gains: string[]; losses: string[]; blocked?: string } {
  const m = ctx.s.movements[mid];
  const st = ctx.s.states[id];
  const sp = ctx.bal.politics.support;
  const n = (x: number) => String(x).replace('-', '−');
  const fit = !!m && FAMILY_MOVEMENT[st.rulingIdeology] === m.kind;
  const opp = m ? (st.politics?.groups ?? []).filter((g) => (OPPOSED[m.kind] ?? []).includes(PRESSES[g.type] ?? '')) : [];
  const bills = m ? openBills(ctx, id).filter((b) => !b.result && movementWants(ctx, id, b, m.kind) !== 0) : [];
  return {
    gains: [`força +${sp.strength} já`, `tende a +${sp.target} por ${sp.months} meses`, `radicalismo ${n(sp.radicalism)}`, ...(fit ? [`legitimidade +${sp.legitimacyFit}`] : []), ...bills.map((b) => `faz campanha na pauta "${b.title}"`)],
    losses: [`${Math.round(Math.max(5, st.income) * sp.costMonths)} do tesouro`, ...(fit ? [] : [`legitimidade ${n(sp.legitimacyMisfit)}`]), ...(opp.length ? [`${opp.map((g) => g.name.toLowerCase()).join(', ')}: humor ${n(sp.opposedApproval)}`] : [])],
    blocked: supportBlocked(ctx, id, mid) ?? undefined,
  };
}

/** mov-1: the government supports (finances) one of its movements */
export function supportMovement(ctx: Ctx, id: StateId, mid: string): { ok: boolean; text: string } {
  const why = supportBlocked(ctx, id, mid);
  if (why) return { ok: false, text: why };
  const m = ctx.s.movements[mid];
  const st = ctx.s.states[id];
  const sp = ctx.bal.politics.support;
  st.treasury -= Math.round(Math.max(5, st.income) * sp.costMonths);
  st.flags[`support_cd:${mid}`] = ctx.turn;
  m.strength = clamp(m.strength + sp.strength, 0, 100);
  m.radicalism = clamp(m.radicalism + sp.radicalism, 0, 100);
  (m.mods ??= []).push({ value: sp.target, until: ctx.turn + sp.months, why: 'apoio do governo' });
  const fit = FAMILY_MOVEMENT[st.rulingIdeology] === m.kind;
  st.legitimacy = clamp(st.legitimacy + (fit ? sp.legitimacyFit : sp.legitimacyMisfit), 0, 100);
  for (const g of st.politics?.groups ?? []) if ((OPPOSED[m.kind] ?? []).includes(PRESSES[g.type] ?? '')) g.approval = clamp(g.approval + sp.opposedApproval, -100, 100);
  movementCampaign(ctx, id, mid);
  if (ctx.isPlayer(id)) ctx.chronicle('revolt', [id], `${st.name}: o governo passa a apoiar ${m.name.toLowerCase()}.`, { movement: mid }, 1);
  return { ok: true, text: `Apoio a ${m.name}: força +${sp.strength}.` };
}

// ------------------------------------------------------------------------------------------------ campaigns

export interface CampaignOption {
  kind: 'speeches' | 'patronage' | 'crown' | 'force';
  label: string;
  cost: string;
  blocked?: string;
  /** patronage: the voters it can target */
  targets?: { id: string; name: string; lean: number }[];
}

function isMonarchy(gov: string): boolean {
  return gov.includes('monarchy');
}

/** the campaigns the government can still run on a bill, with their cost and why not */
export function campaignOptions(ctx: Ctx, id: StateId, b: Bill): CampaignOption[] {
  const st = ctx.s.states[id];
  const cc = ctx.bal.politics.bills.campaigns;
  const used = new Set(b.campaigns.filter((c) => c.by === 'gov').map((c) => c.kind));
  const income = Math.max(5, st.income);
  const money = (m: number) => Math.round(income * m);
  const done = b.result ? 'A votação já aconteceu.' : undefined;
  const out: CampaignOption[] = [
    { kind: 'speeches', label: 'Discursos e imprensa oficial', cost: `${money(cc.speechesCost)} do tesouro`, blocked: done ?? (used.has('speeches') ? 'Já em campanha.' : st.treasury < money(cc.speechesCost) ? 'O tesouro não cobre.' : undefined) },
    {
      kind: 'patronage',
      label: 'Cargos e favores',
      cost: `${money(cc.patronageCost)} do tesouro`,
      blocked: done ?? (used.has('patronage') ? 'Já em campanha.' : st.treasury < money(cc.patronageCost) ? 'O tesouro não cobre.' : undefined),
      targets: billVoters(ctx, id).map((v) => ({ id: v.id, name: v.name, lean: Math.round(b.leans[v.id] ?? 0) })),
    },
  ];
  // par-6: the preferred party is against: force its vote, at a price
  if (b.law && b.government && ctx.isPlayer(id) && !b.result) {
    const risk = ruptureRisk(ctx, id, b.law, billTarget(ctx, id, b));
    if (risk) {
      const f = ctx.bal.parties.force;
      out.push({ kind: 'force', label: `Forçar o voto: ${risk.name}`, cost: `confiança ${f.trust}, coesão ${f.cohesion}`.replace(/-/g, '−'), blocked: b.forced ? 'O voto já foi forçado.' : undefined });
    }
  }
  if (isMonarchy(st.government) || billVenue(ctx, id) === 'court') out.push({ kind: 'crown', label: billVenue(ctx, id) === 'court' ? 'Pressão do trono' : 'Pressão da Coroa', cost: `legitimidade ${cc.crownLegitimacy}`.replace('-', '−'), blocked: done ?? (used.has('crown') ? 'Já em campanha.' : undefined) });
  return out;
}

/** pau-4: the government campaigns for its bill (or against one it did not open) */
export function campaignBill(ctx: Ctx, id: StateId, bid: string, kind: 'speeches' | 'patronage' | 'crown' | 'force', target?: string): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  const b = billById(ctx, id, bid);
  if (!b) return { ok: false, text: 'Essa pauta não está em debate.' };
  if (kind === 'force') return forceVote(ctx, id, b);
  const opt = campaignOptions(ctx, id, b).find((o) => o.kind === kind);
  if (!opt) return { ok: false, text: 'Essa campanha não cabe neste regime.' };
  if (opt.blocked) return { ok: false, text: opt.blocked };
  const cc = ctx.bal.politics.bills.campaigns;
  const income = Math.max(5, st.income);
  const voters = billVoters(ctx, id);
  // the government campaigns toward yes on its own bills, toward no on the others
  const sign = b.government ? 1 : -1;
  const fx: Record<string, number> = {};
  const u = ctx.bal.politics.bills.undecided;
  if (kind === 'speeches') {
    st.treasury -= Math.round(income * cc.speechesCost);
    for (const v of voters) fx[v.id] = sign * (Math.abs(b.leans[v.id] ?? 0) < u ? cc.speechesUndecided : cc.speeches);
  } else if (kind === 'patronage') {
    const v = voters.find((x) => x.id === target);
    if (!v) return { ok: false, text: 'Escolha a quem oferecer os cargos.' };
    st.treasury -= Math.round(income * cc.patronageCost);
    fx[v.id] = sign * cc.patronage;
    // the others resent the favours
    for (const o of voters) {
      if (o.id === v.id) continue;
      if (o.party) o.party.trust = clamp(o.party.trust + cc.patronageOthers, 0, 100);
      else if (o.group) o.group.approval = clamp(o.group.approval + cc.patronageOthers, -100, 100);
    }
  } else {
    st.legitimacy = clamp(st.legitimacy + cc.crownLegitimacy, 0, 100);
    for (const v of voters) if (v.inGov) fx[v.id] = sign * cc.crown;
  }
  // a brilliant ruler or head of government makes the campaigns land harder (what used to be an extra initiative)
  const brilliant = [st.ruler, st.headOfGovernment].some((c) => c && ctx.s.characters[c] && !ctx.s.characters[c].died && ctx.s.characters[c].traits.includes('brilliant'));
  if (brilliant) for (const k of Object.keys(fx)) fx[k] = r1(fx[k] * ctx.bal.politics.bills.brilliantCampaign);
  const label = kind === 'patronage' ? `${opt.label}: ${voters.find((x) => x.id === target)!.name}` : opt.label;
  b.campaigns.push({ kind, by: 'gov', label, turn: ctx.turn, fx });
  return { ok: true, text: `Campanha: ${label}.` };
}

/** mov-1 within a bill: a supported movement campaigns for the bills it wants */
export function movementCampaign(ctx: Ctx, id: StateId, mid: string): void {
  const m = ctx.s.movements[mid];
  if (!m) return;
  const cc = ctx.bal.politics.bills.campaigns;
  for (const b of openBills(ctx, id)) {
    if (b.result || b.campaigns.some((c) => c.kind === 'movement' && c.by === mid)) continue;
    const w = movementWants(ctx, id, b, m.kind);
    if (!w) continue;
    const fx: Record<string, number> = {};
    for (const v of billVoters(ctx, id)) {
      const fam = v.party ? FAMILY_MOVEMENT[v.party.ideology] : PRESSES[v.group!.type];
      if (fam === m.kind) fx[v.id] = w * cc.movementFamily;
      else if (fam && movementWants(ctx, id, b, fam) === -w) fx[v.id] = w * cc.movementOpposite;
    }
    if (Object.keys(fx).length) b.campaigns.push({ kind: 'movement', by: mid, label: `${m.name} faz campanha`, turn: ctx.turn, fx });
  }
}

/** Director effect bill.sway: an event moves a voter's target (cap ±20) */
export function swayBill(ctx: Ctx, id: StateId, bid: string, voter: string, value: number, label = 'Acontecimento'): boolean {
  const bills = bid === '*' ? openBills(ctx, id).filter((b) => !b.result) : [findBill(ctx, id, bid)].filter((b): b is Bill => !!b && !b.result);
  let any = false;
  for (const b of bills) {
    if (!billVoters(ctx, id).some((v) => v.id === voter || v.party?.id === voter)) continue;
    b.campaigns.push({ kind: 'director', by: 'director', label, turn: ctx.turn, fx: { [voter]: clamp(value, -20, 20) } });
    any = true;
  }
  return any;
}

/** pau-2: the government extends its bill once */
export function extendBill(ctx: Ctx, id: StateId, bid: string): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  const b = billById(ctx, id, bid);
  const bb = ctx.bal.politics.bills;
  if (!b || b.result) return { ok: false, text: 'Essa pauta não está em debate.' };
  if (!b.government) return { ok: false, text: 'Só quem abriu a pauta pode prorrogá-la.' };
  if (b.extended) return { ok: false, text: 'Essa pauta já foi prorrogada uma vez.' };
  b.extended = true;
  b.ends += bb.extendMonths;
  st.legitimacy = clamp(st.legitimacy + bb.extendLegitimacy, 0, 100);
  return { ok: true, text: `Votação adiada para daqui a ${b.ends - ctx.turn} meses.` };
}

/** pau-9: the player turns an amendment on or off until the vote */
export function toggleClause(ctx: Ctx, id: StateId, bid: string, cid: string, on: boolean): { ok: boolean; text: string } {
  const b = billById(ctx, id, bid);
  if (!b || b.result) return { ok: false, text: 'Essa pauta não está em debate.' };
  if (!b.government) return { ok: false, text: 'Só quem abriu a pauta muda as emendas.' };
  const c = b.clauses?.find((x) => x.id === cid);
  if (!c) return { ok: false, text: 'Emenda desconhecida.' };
  c.on = on;
  return { ok: true, text: `${on ? 'Emenda incluída' : 'Emenda retirada'}: ${c.label}.` };
}

// ------------------------------------------------------------------------------------------------ the month

/** pau-3/pau-4/pau-5: each month the leans walk, the groups campaign, and the bills that end are voted */
export function billsMonthly(ctx: Ctx, id: StateId): void {
  const P = ctx.s.states[id]?.politics;
  if (!P?.bills?.length) return;
  const bb = ctx.bal.politics.bills;
  for (const b of [...P.bills]) {
    if (b.result) {
      // the ruler had the month to decide: what is not decided takes the default
      if (ctx.turn >= b.result.turn) decideBill(ctx, id, b.id, b.result.passed ? 'sanction' : 'accept', true);
      continue;
    }
    const voters = billVoters(ctx, id);
    groupCampaigns(ctx, id, b, voters);
    const rng = ctx.rng(`bill/${b.id}/${ctx.turn}`);
    for (const v of voters) {
      // par-3: a party's month-to-month noise is its leader's temper
      const noise = v.party ? (v.party.temper ?? 60) / ctx.bal.parties.temperNoise : bb.noise;
      const t = leanTarget(ctx, id, b, v).value + (rng.next() * 2 - 1) * noise;
      const cur = b.leans[v.id] ?? startLean(ctx, id, b, v).value;
      b.leans[v.id] = r1(clamp(cur + (t - cur) * bb.drift, -100, 100));
    }
    for (const k of Object.keys(b.leans)) if (!voters.some((v) => v.id === k)) delete b.leans[k];
    if (!ctx.isPlayer(id)) aiCampaign(ctx, id, b);
    // par-6: in the month of the vote the preferred party answers a bill against its platform
    if (ctx.turn + 1 >= b.ends && b.law && b.government) {
      const ans = partyAnswer(ctx, id, b);
      if (ans && ans.choice !== 'follow') {
        const p = voters.find((v) => v.party?.id === ans.party)?.party;
        if (p) for (const v of voters) if (v.party?.id === p.id && b.leans[v.id] !== undefined) b.leans[v.id] = r1(clamp(b.leans[v.id] - disciplineOf(ctx, p), -100, 100));
      }
    }
    const c = countBill(ctx, id, b);
    // the tick closes month `turn`; the count is the one the next month opens with
    b.tally.push({ turn: ctx.turn + 1, yes: c.yes, no: c.no, undecided: c.undecided });
    if (b.tally.length > 16) b.tally.splice(0, b.tally.length - 16);
    if (ctx.turn + 1 >= b.ends) {
      // voted at the close of the last month; the ruler decides during the month that opens
      b.result = { yes: c.yesFinal, no: 100 - c.yesFinal, passed: c.passes, turn: ctx.turn + 1 };
      afterVote(ctx, id, b, voters);
      const venue = billVenue(ctx, id) === 'chamber' ? 'A câmara' : 'A corte';
      if (ctx.isPlayer(id)) ctx.ticker(`${venue} ${c.passes ? 'aprova' : 'rejeita'} "${b.title}" (${c.yesFinal} a ${100 - c.yesFinal}). Decida: ${c.passes ? 'sancionar ou vetar' : 'aceitar ou impor'}.`, { kind: 'state', id }, 2);
      else decideBill(ctx, id, b.id, aiDecision(ctx, id, b), true);
    }
  }
}

/** par-4/par-5: after the vote, the cabinet's deputies who voted against their government (rebels), and the parties
 *  that voted against their own platform, lose cohesion; the rebels' party tires of the government */
function afterVote(ctx: Ctx, id: StateId, b: Bill, voters: BillVoter[]): void {
  if (b.government) {
    ctx.s.stats.govBillsVoted = (ctx.s.stats.govBillsVoted ?? 0) + 1;
    if (!b.result?.passed) {
      ctx.s.stats.govBillsFailed = (ctx.s.stats.govBillsFailed ?? 0) + 1;
      governmentBillFailed(ctx, id);
    }
  }
  const pc = ctx.bal.parties.cohesion;
  const rebels: Record<string, number> = {};
  const against = new Set<string>();
  for (const v of voters) {
    if (!v.party) continue;
    const lean = b.leans[v.id] ?? 0;
    if (b.government && v.inGov && lean <= 0) rebels[v.party.id] = (rebels[v.party.id] ?? 0) + v.weight;
    if (!v.wing && b.law && lean > 0) {
      const from = lawLevel(ctx, id, b.law);
      if (platformValue(ctx, id, v.party, b.law, from, billTarget(ctx, id, b)) < 0) against.add(v.party.id);
    }
  }
  for (const pid of Object.keys(rebels).sort()) {
    const p = voters.find((v) => v.party?.id === pid)!.party!;
    addCohesion(ctx, p, pc.rebellion);
    p.trust = clamp(p.trust + ctx.bal.parties.rebelTrust, 0, 100);
  }
  for (const pid of [...against].sort()) addCohesion(ctx, voters.find((v) => v.party?.id === pid)!.party!, pc.againstPlatform);
  if (Object.keys(rebels).length) b.rebels = Object.fromEntries(Object.entries(rebels).map(([k, n]) => [k, Math.round(n)]));
  // neg-1: a trade of votes is spent on the bill it served
  const P = ctx.s.states[id].politics!;
  if (!b.government && b.law && P.swaps)
    for (const v of voters) if (v.inGov && Object.keys(startLean(ctx, id, b, v).parts).some((k) => k.startsWith('troca com '))) {
      for (const k of Object.keys(P.swaps)) if (startLean(ctx, id, b, v).parts[`troca com ${P.parties.find((x) => x.id === k)?.short}`]) delete P.swaps[k];
      break;
    }
}

/** pau-4: the groups campaign on their own, once a bill */
function groupCampaigns(ctx: Ctx, id: StateId, b: Bill, voters: BillVoter[]): void {
  const P = ctx.s.states[id].politics!;
  const bb = ctx.bal.politics.bills;
  const rng = ctx.rng(`billgroups/${b.id}/${ctx.turn}`);
  for (const g of P.groups) {
    if (g.banned || b.campaigns.some((c) => c.kind === 'group' && c.by === g.id)) continue;
    const stance = b.law && b.dir ? Math.round(clamp((changeValue(ctx, id, [g], b.law, lawLevel(ctx, id, b.law), billTarget(ctx, id, b)) * bb.lawLean) / bb.stanceLean, -2, 2)) : groupStance(b, g);
    if (!(Math.abs(stance) >= 2 || (Math.abs(stance) >= 1 && g.clout >= bb.groupCampaignClout))) continue;
    if (!rng.chance(bb.groupCampaignChance)) continue;
    const sign = Math.sign(stance);
    const fx: Record<string, number> = {};
    for (const v of voters) {
      if (v.party && (v.party.base[g.type] ?? 0) >= bb.groupCampaignBase) fx[v.id] = sign * bb.groupCampaign;
      else if (v.group && v.group.id !== g.id) fx[v.id] = (sign * bb.groupCampaign) / 2;
    }
    if (!Object.keys(fx).length) continue;
    b.campaigns.push({ kind: 'group', by: g.id, label: `${g.name} faz campanha ${sign > 0 ? 'a favor' : 'contra'}`, turn: ctx.turn, fx });
  }
}

/** pau-6: the AI campaigns for its bill when it is close, with the money to do it */
function aiCampaign(ctx: Ctx, id: StateId, b: Bill): void {
  if (!b.government || b.campaigns.some((c) => c.by === 'gov')) return;
  const st = ctx.s.states[id];
  const p = projectBill(ctx, id, b);
  if (p.passes || p.yesFinal < 40) return;
  if (st.treasury > Math.max(5, st.income) * 3) campaignBill(ctx, id, b.id, 'speeches');
}

function aiDecision(ctx: Ctx, id: StateId, b: Bill): 'sanction' | 'veto' | 'accept' | 'impose' {
  const st = ctx.s.states[id];
  const gov = governors(ctx, id);
  if (b.result!.passed) {
    // the government vetoes only what its circle hates (a bill it did not open)
    if (b.government || !b.law || !b.dir) return 'sanction';
    const from = lawLevel(ctx, id, b.law);
    const to = billTarget(ctx, id, b);
    const v = gov.kind === 'court' ? changeValue(ctx, id, gov.groups, b.law, from, to) : gov.parties.length ? Math.min(...gov.parties.map((p) => changeValue(ctx, id, p, b.law!, from, to))) : 0;
    return v <= ctx.bal.factions.veto ? 'veto' : 'sanction';
  }
  // the AI imposes its own failed bill outside the parliamentary regimes, as it used to decree past a veto: at court
  // when the circle is content, under a constitutional crown when its legitimacy can bear it
  const mode = vetoMode(st.government);
  if (!b.government || mode === 'hard') return 'accept';
  const rng = ctx.rng(`billimpose/${b.id}`);
  if (mode === 'court') {
    const mood = gov.kind === 'court' && gov.groups.length ? gov.groups.reduce((t, g) => t + g.approval, 0) / gov.groups.length : -100;
    return mood >= 0 && rng.chance(ctx.bal.internal.aiDecreeChance) ? 'impose' : 'accept';
  }
  return st.legitimacy >= ctx.bal.politics.bills.aiImposeLegitimacy && rng.chance(ctx.bal.internal.aiDecreeChance) ? 'impose' : 'accept';
}

// ------------------------------------------------------------------------------------------------ the end

export interface DecisionOption {
  choice: 'sanction' | 'veto' | 'accept' | 'impose';
  label: string;
  gains: string[];
  losses: string[];
  blocked?: string;
}

/** ui-pau-2: what the ruler can do with a voted bill, and what each choice costs */
export function decisionOptions(ctx: Ctx, id: StateId, b: Bill): DecisionOption[] {
  const st = ctx.s.states[id];
  if (!b.result) return [];
  const bb = ctx.bal.politics.bills;
  const mode = vetoMode(st.government);
  const n = (x: number) => String(x).replace('-', '−');
  if (b.result.passed) {
    const override = mode === 'hard' && b.result.yes >= bb.veto.override * 100;
    return [
      { choice: 'sanction', label: 'Sancionar', gains: [`${b.title} vira lei`], losses: [] },
      {
        choice: 'veto',
        label: 'Vetar',
        gains: override ? [] : ['a pauta cai'],
        losses: [`legitimidade ${n(bb.veto.legitimacy)}`, `quem votou sim: ${n(bb.veto.trust)} de ${billVenue(ctx, id) === 'chamber' ? 'confiança' : 'humor'}`, ...(override ? [`com ${b.result.yes}% de sim, a câmara derruba o veto (legitimidade ${n(bb.veto.overrideLegitimacy)} a mais)`] : [])],
      },
    ];
  }
  const impose: DecisionOption =
    mode === 'hard'
      ? { choice: 'impose', label: 'Impor por decreto', gains: [], losses: [], blocked: 'Num regime parlamentar o Estado não decreta contra a câmara.' }
      : mode === 'decree'
        ? { choice: 'impose', label: 'Impor por decreto', gains: [`${b.title} vira lei`], losses: [`legitimidade ${n(bb.impose.crownLegitimacy)}`, `quem votou não: ${n(bb.impose.crownTrust)} de confiança`] }
        : { choice: 'impose', label: 'Impor por decreto', gains: [`${b.title} vira lei`], losses: [`legitimidade ${n(bb.impose.courtLegitimacy)}`, `os grupos que votaram não: humor ${n(bb.impose.courtApproval)}`, 'um grupo furioso pode conspirar'] };
  return [{ choice: 'accept', label: 'Aceitar a derrota', gains: [], losses: b.government ? [`estabilidade ${n(bb.failedGovStability)}`] : [] }, impose];
}

/** pau-5: the ruler's decision on a voted bill */
export function decideBill(ctx: Ctx, id: StateId, bid: string, choice: 'sanction' | 'veto' | 'accept' | 'impose', auto = false): { ok: boolean; text: string } {
  const st = ctx.s.states[id];
  const P = st?.politics;
  const b = billById(ctx, id, bid);
  if (!P || !b) return { ok: false, text: 'Essa pauta não está mais em debate.' };
  if (!b.result) return { ok: false, text: 'A votação ainda não aconteceu.' };
  const opt = decisionOptions(ctx, id, b).find((o) => o.choice === choice);
  if (!opt) return { ok: false, text: b.result.passed ? 'A pauta passou: sancione ou vete.' : 'A pauta não passou: aceite ou imponha.' };
  if (opt.blocked) return { ok: false, text: opt.blocked };
  const bb = ctx.bal.politics.bills;
  const voters = billVoters(ctx, id);
  const close = () => {
    P.bills = (P.bills ?? []).filter((x) => x.id !== b.id);
  };
  const cooldown = () => {
    st.flags[`bill_cd:${b.law ? `law:${b.law}` : `free:${slug(b.title)}`}`] = ctx.turn;
    // 0.17.2: a demand for this law leaves the desk with the failed bill (no penalty: the government tried); no new
    // demand for it before the bill's wait is over
    // (only a bill that moved the law the way the demand asks: a bill the other way leaves the demand standing)
    if (b.law && P.demand && P.demand.law === b.law && Math.sign(billTarget(ctx, id, b) - lawLevel(ctx, id, b.law)) === P.demand.dir) {
      const who = P.parties.find((x) => x.id === P.demand!.by)?.short ?? P.groups.find((x) => x.id === P.demand!.by)?.name;
      P.demand = undefined;
      P.demandAfter = Math.max(P.demandAfter ?? 0, ctx.turn + 12);
      if (ctx.isPlayer(id) && who) ctx.ticker(`${who}: a pauta caiu; a exigência sai da mesa e a lei só volta em ${bb.cooldown} meses.`, { kind: 'state', id }, 1);
    }
  };
  const venue = billVenue(ctx, id) === 'chamber' ? 'a câmara' : 'a corte';
  let text: string;
  if (choice === 'sanction') {
    applyBill(ctx, id, b, `aprovada por ${b.result.yes} a ${b.result.no}`);
    text = `Sancionada: ${b.title}.`;
  } else if (choice === 'veto') {
    st.legitimacy = clamp(st.legitimacy + bb.veto.legitimacy, 0, 100);
    for (const v of voters) if ((b.leans[v.id] ?? 0) > 0) hurt(v, bb.veto.trust);
    if (vetoMode(st.government) === 'hard' && b.result.yes >= bb.veto.override * 100) {
      st.legitimacy = clamp(st.legitimacy + bb.veto.overrideLegitimacy, 0, 100);
      applyBill(ctx, id, b, `a câmara derrubou o veto, ${b.result.yes} a ${b.result.no}`);
      text = `A câmara derruba o veto: ${b.title} vira lei.`;
    } else {
      cooldown();
      ctx.chronicle('reform', [id], `${st.name}: o governo veta "${b.title}", aprovada por ${venue}.`, { bill: b.id }, ctx.isPlayer(id) ? 2 : 1);
      text = `Vetada: ${b.title}.`;
    }
  } else if (choice === 'accept') {
    if (b.government) st.stability = clamp(st.stability + bb.failedGovStability, -100, 100);
    cooldown();
    if (ctx.isPlayer(id)) ctx.chronicle('reform', [id], `${st.name}: ${venue} rejeita "${b.title}" (${b.result.yes} a ${b.result.no}).`, { bill: b.id }, 2);
    text = `Derrota aceita: ${b.title}.`;
  } else {
    const mode = vetoMode(st.government);
    if (mode === 'decree') {
      st.legitimacy = clamp(st.legitimacy + bb.impose.crownLegitimacy, 0, 100);
      for (const v of voters) if ((b.leans[v.id] ?? 0) <= 0) hurt(v, bb.impose.crownTrust);
    } else {
      st.legitimacy = clamp(st.legitimacy + bb.impose.courtLegitimacy, 0, 100);
      for (const v of voters) if ((b.leans[v.id] ?? 0) <= 0) hurt(v, bb.impose.courtApproval);
    }
    ctx.s.stats.decrees = (ctx.s.stats.decrees ?? 0) + 1;
    applyBill(ctx, id, b, `por decreto, contra ${venue}`);
    text = `Imposta por decreto: ${b.title}.`;
  }
  close();
  if (!auto && ctx.isPlayer(id)) ctx.ticker(text, { kind: 'state', id }, 1, false);
  return { ok: true, text };
}

function hurt(v: BillVoter, n: number): void {
  if (v.wing) return;
  if (v.party) v.party.trust = clamp(v.party.trust + n, 0, 100);
  else if (v.group) v.group.approval = clamp(v.group.approval + n, -100, 100);
}

/** a bill becomes law: the law moves (setLaw) or the effects apply, and the groups take the stances to heart */
function applyBill(ctx: Ctx, id: StateId, b: Bill, how: string): void {
  // spec 0.20.0 bal-2: a law the player put on the agenda is the player's decision; any other, the Chamber's
  if (!ctx.isPlayer(id)) return applyBillNow(ctx, id, b, how);
  const mine = b.law ? [...(ctx.s.review?.decisions ?? [])].reverse().find((d) => d.ref === `law:${b.law}` && d.turn >= ctx.turn - 36) : undefined;
  if (mine) return void within(ctx, `d:${mine.id}`, () => applyBillNow(ctx, id, b, how), true);
  const key = `bill:${b.id}`;
  note(ctx, key, 'stability', 0, `Lei aprovada: ${b.title}`);
  within(ctx, key, () => applyBillNow(ctx, id, b, how));
}

function applyBillNow(ctx: Ctx, id: StateId, b: Bill, how: string): void {
  const st = ctx.s.states[id];
  ctx.s.stats.billsPassed = (ctx.s.stats.billsPassed ?? 0) + 1;
  if (b.law && b.dir) {
    setLaw(ctx, id, b.law, billTarget(ctx, id, b), how);
    return;
  }
  const effects = [...(b.effects ?? []), ...(b.clauses ?? []).filter((c) => c.on).flatMap((c) => c.effects)];
  applyEffects(effects, ctx, id, { $THIS: id, $PLAYER: ctx.s.meta.playerState }, { source: 'system', label: b.title });
  const bb = ctx.bal.politics.bills;
  for (const g of st.politics?.groups ?? []) {
    const s = groupStance(b, g);
    if (s) g.approval = clamp(g.approval + s * bb.stanceApproval, -100, 100);
  }
  ctx.chronicle('reform', [id], `${st.name}: ${b.title} (${how}).`, { bill: b.id, law: b.law, dir: b.dir, enacted: true }, ctx.isPlayer(id) ? 2 : 1);
}

// ------------------------------------------------------------------------------------------------ the view

const ORIGIN_PT: Record<string, string> = { player: 'do governo', cabinet: 'do gabinete', ai: 'do governo', director: 'da oposição', advisor: 'do governo, sugerida pelo Conselheiro', intervention: 'do governo' };

/** ui-pau-1: the bills in debate, for the Pautas sub-tab and its detail */
export function billsView(ctx: Ctx, id: StateId) {
  const st = ctx.s.states[id];
  if (!st?.politics) return undefined;
  const bb = ctx.bal.politics.bills;
  const venue = billVenue(ctx, id);
  const unit = venue === 'chamber' ? 'cadeiras' : '% da corte';
  const list = openBills(ctx, id).map((b) => {
    const now = countBill(ctx, id, b);
    const prev = b.tally.length > 1 ? b.tally[b.tally.length - 2] : undefined;
    const settle = projectBill(ctx, id, b);
    const need = Math.floor(now.total ? 50 : 0) + 1 - now.yesFinal;
    const hook = b.result
      ? `${b.result.passed ? 'Aprovada' : 'Rejeitada'} por ${b.result.yes} a ${b.result.no}: decida`
      : now.passes
        ? now.yesFinal >= 60
          ? 'Passa com folga'
          : 'Passa por pouco'
        : `Faltam ${need} ${unit} para passar`;
    const voters = billVoters(ctx, id).map((v) => {
      const lean = Math.round(b.leans[v.id] ?? 0);
      const t = leanTarget(ctx, id, b, v);
      return { id: v.id, name: v.name, weight: v.weight, inGov: v.inGov, lean, target: Math.round(t.value), vote: lean >= bb.undecided ? ('yes' as const) : lean <= -bb.undecided ? ('no' as const) : ('undecided' as const), parts: t.parts, color: v.party?.color };
    });
    const groupName = (g: string) => st.politics!.groups.find((x) => x.id === g)?.name ?? st.politics!.groups.find((x) => x.type === g)?.name ?? g;
    return {
      id: b.id,
      title: b.title,
      summary: b.summary,
      kind: b.law ? ('law' as const) : ('free' as const),
      origin: ORIGIN_PT[b.origin] ?? 'do governo',
      government: b.government,
      venue,
      unit,
      opened: b.opened,
      monthsLeft: Math.max(0, b.ends - ctx.turn),
      extended: !!b.extended,
      canExtend: b.government && !b.extended && !b.result,
      extendCost: `legitimidade ${String(bb.extendLegitimacy).replace('-', '−')}`,
      count: { yes: now.yes, no: now.no, undecided: now.undecided, yesFinal: now.yesFinal, passes: now.passes },
      change: prev ? { yes: now.yes - prev.yes, no: now.no - prev.no } : undefined,
      settle: { yesFinal: settle.yesFinal, passes: settle.passes },
      hook,
      voters,
      campaigns: b.campaigns.map((c) => ({ label: c.label, by: c.by, kind: c.kind, turn: c.turn, mine: c.by === 'gov' })),
      campaignOptions: b.result ? [] : campaignOptions(ctx, id, b),
      tally: b.tally.map((t) => ({ turn: t.turn, yes: t.yes, no: t.no, undecided: t.undecided })),
      effects: b.law ? [] : describeEffects(b.effects ?? [], ctx, id, { $THIS: id }).split(/;\s*/).filter(Boolean),
      stances: (b.stances ?? []).map((x) => ({ group: groupName(x.group), stance: x.stance, why: x.why })),
      clauses: (b.clauses ?? []).map((c) => ({ id: c.id, label: c.label, on: c.on, effects: describeEffects(c.effects, ctx, id, { $THIS: id }), shifts: c.stanceShift.map((x) => `${groupName(x.group)} ${x.delta > 0 ? '+' : '−'}${Math.abs(x.delta)}`) })),
      result: b.result,
      decisions: decisionOptions(ctx, id, b),
    };
  });
  return { list, max: bb.max, venue, full: list.length >= bb.max };
}
