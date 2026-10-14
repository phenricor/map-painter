// Conversational diplomacy mechanics (docs/05): delta bands, repeated arguments, promises, memory.
// INVARIANT: the LLM never decides acceptance; it only proposes a bounded delta that the engine clamps.
import { makeCommitment } from './commitments';
import { compileCondition } from '../rules/compile';
import { worldIndex } from '../director/validate';
import type { CharacterId, Concession, DiploActionKind, MemoryEntry, PeaceTerm, PlayerAction, StateId } from '@mp/shared';
import { addMonths, compareDates, sortedIds } from '@mp/shared';
import { addMemoryNotes } from './memory';
import type { Ctx } from '../ctx';
import { acceptance, addGoodwill, addTreaty, breakTreaty, diploBlocked, executeAction, refuseSubjection, warBetween } from './diplomacy';
import { transferProvince } from './territory';
import { joinWar, sideOf } from './war';
import { blocHead, concludePeaceWith, evaluateEnemyPeace } from './peace';
import { evaluate } from '../rules/evaluate';
import { TREATY_PT } from '../rules/describe';
import { INTEGRATION_LEVELS } from './integration';
import { packageAsks } from './agenda';
import { DIPLO_ACTION_PT } from '../views';
import type { ActionResult } from '../tick';
import { addCongressPledge, pledgesMonthly } from './favors';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function audienceKey(from: StateId, to: StateId, topic: DiploActionKind): string {
  return `${from}:${to}:${topic}`;
}

/** Can the player hold an audience with this state this month? */
export function audienceAvailable(ctx: Ctx, target: StateId): { ok: boolean; reason: string } {
  if (!ctx.exists(target) || target === ctx.player) return { ok: false, reason: 'Estado inválido' };
  const last = ctx.s.audiences.lastTurn[target];
  if (last !== undefined && last >= ctx.turn) return { ok: false, reason: 'Já houve uma audiência com este Estado neste mês' };
  // spec 0.16.0 est-2: the ruler is travelling the provinces; the court receives no envoys
  const away = ctx.s.states[ctx.player].court?.away;
  if (away && away > ctx.turn) return { ok: false, reason: `O governante está em viagem pelas províncias até ${away - ctx.turn} ${away - ctx.turn === 1 ? 'mês' : 'meses'}` };
  if (ctx.atWarWith(ctx.player, target)) return { ok: true, reason: 'Em guerra com você: só se fala de paz' };
  const ruler = ctx.s.characters[ctx.s.states[target].ruler];
  if (ruler && (ruler.traits.includes('offended') || (ruler.traits.includes('proud') && ctx.relation(ctx.player, target) < -40)))
    return { ok: false, reason: `${ruler.name} recusa-se a receber o enviado` };
  return { ok: true, reason: '' };
}

/** Who receives the player (etiquette: a minor is not received by the tsar). */
export function interlocutors(ctx: Ctx, target: StateId): CharacterId[] {
  const st = ctx.s.states[target];
  const me = ctx.s.states[ctx.player];
  const out: CharacterId[] = [];
  const tierRank = { great_power: 3, secondary: 2, minor: 1, insurgent: 0 } as const;
  const canSeeRuler = tierRank[me.tier] >= tierRank[st.tier] || ctx.relation(ctx.player, target) > 50;
  if (canSeeRuler) out.push(st.ruler);
  if (st.headOfGovernment) out.push(st.headOfGovernment);
  if (st.foreignMinister && st.foreignMinister !== st.headOfGovernment) out.push(st.foreignMinister);
  if (!out.length) out.push(st.ruler);
  return out.filter((c) => ctx.s.characters[c] && !ctx.s.characters[c].died);
}

/** Audience agendas, in menu order. */
export const AUDIENCE_TOPICS: DiploActionKind[] = ['alliance', 'defensive_pact', 'non_aggression', 'military_access', 'customs_union', 'dynastic_marriage', 'guarantee', 'join_war', 'buy_province', 'request_independence', 'request_autonomy', 'integrate', 'offer_subjection', 'open_agenda'];

/** Pure: which agendas make sense with `target` now, and why the others do not. Independence and autonomy only for a
 * vassal; with an enemy at war, only peace (spec 0.5.0 dip-13). */
export function audienceTopics(ctx: Ctx, target: StateId): { id: DiploActionKind; ok: boolean; reason?: string }[] {
  const me = ctx.s.states[ctx.player];
  if (ctx.atWarWith(ctx.player, target)) {
    const acc = acceptance(ctx, ctx.player, target, 'propose_peace');
    return [acc.impossible && acc.reason ? { id: 'propose_peace', ok: false, reason: acc.reason } : { id: 'propose_peace', ok: true }];
  }
  return AUDIENCE_TOPICS.filter((t) => (t !== 'request_independence' && t !== 'request_autonomy') || me?.overlord === target).map((t) => {
    // buy_province is judged per province: the menu only needs to know that some province can be discussed
    if (t === 'buy_province') {
      const any = ctx.provincesOf(target).some((p) => !cessionBlockedFor(ctx, target, p));
      return any ? { id: t, ok: true } : { id: t, ok: false, reason: 'Nenhuma província negociável.' };
    }
    // the open agenda is framed later, from the player's own words
    if (t === 'open_agenda') return { id: t, ok: true };
    // integration is open when at least one level can be discussed
    if (t === 'integrate') {
      const accs = INTEGRATION_LEVELS.map((level) => acceptance(ctx, ctx.player, target, t, { level, terms: 'plebiscite' }));
      return accs.some((a) => !a.impossible) ? { id: t, ok: true } : { id: t, ok: false, reason: accs[0].reason ?? 'Inegociável.' };
    }
    const acc = acceptance(ctx, ctx.player, target, t);
    return acc.impossible ? { id: t, ok: false, reason: acc.reason ?? 'Inegociável.' } : { id: t, ok: true };
  });
}
function cessionBlockedFor(ctx: Ctx, target: StateId, pid: string): boolean {
  return !!acceptance(ctx, ctx.player, target, 'buy_province', { province: pid }).impossible;
}

export function positionLabel(S: number, T: number): string {
  if (T >= 999) return 'inegociável';
  const gap = T - S;
  if (gap <= 0) return 'favorável';
  if (gap <= 10) return 'inclinado';
  if (gap <= 25) return 'relutante';
  return 'muito relutante';
}

export interface ReplyClamp {
  delta: number;
  reason: string;
  repeated: boolean;
}

/** Applies the per-reply cap (±5), the repeated-argument rule and the session/year bands (docs/05 § 2). */
export function clampReplyDelta(ctx: Ctx, target: StateId, topic: DiploActionKind, rawDelta: number, tags: string[], sessionSoFar: number): ReplyClamp {
  const cap = ctx.bal.audience.deltaCapPerReply;
  let d = Math.round(clamp(Number.isFinite(rawDelta) ? rawDelta : 0, -cap, cap));
  const used = new Set(ctx.s.audiences.used[`${ctx.player}:${target}`] ?? []);
  const repeated = tags.length > 0 && tags.every((t) => used.has(t));
  if (d > 0 && (repeated || tags.length === 0)) d = 0;
  // session band ±15
  const band = ctx.bal.audience.deltaPerAudience;
  d = clamp(sessionSoFar + d, -band, band) - sessionSoFar;
  // yearly positive band +25 per topic
  if (d > 0) {
    const ykey = `${audienceKey(ctx.player, target, topic)}:${ctx.date.year}`;
    const usedYear = ctx.s.audiences.yearlyDelta[ykey] ?? 0;
    d = Math.min(d, Math.max(0, ctx.bal.audience.deltaPerYear - usedYear - Math.max(0, sessionSoFar)));
  }
  return { delta: d, reason: repeated ? 'argumento repetido' : '', repeated };
}

/** End of an audience: persists the clamped delta into S, memory and promises. */
export function applyAudience(ctx: Ctx, a: Extract<PlayerAction, { type: 'audience.apply' }>): ActionResult {
  const target = a.target;
  const avail = audienceAvailable(ctx, target);
  if (!avail.ok) return { action: a.type, ok: false, text: avail.reason };
  const band = ctx.bal.audience.deltaPerAudience;
  let delta = clamp(Math.round(a.delta), -band, band);
  const ykey = `${audienceKey(ctx.player, target, a.topic)}:${ctx.date.year}`;
  if (delta > 0) {
    const usedYear = ctx.s.audiences.yearlyDelta[ykey] ?? 0;
    delta = Math.min(delta, Math.max(0, ctx.bal.audience.deltaPerYear - usedYear));
    ctx.s.audiences.yearlyDelta[ykey] = usedYear + delta;
  }
  const key = audienceKey(ctx.player, target, a.topic);
  ctx.s.audiences.sOffsets[key] = clamp((ctx.s.audiences.sOffsets[key] ?? 0) + delta, -60, 60);
  ctx.s.audiences.lastTurn[target] = ctx.turn;
  const usedKey = `${ctx.player}:${target}`;
  const used = ctx.s.audiences.used[usedKey] ?? [];
  for (const t of a.argumentTags) if (!used.includes(t)) used.push(t);
  ctx.s.audiences.used[usedKey] = used.slice(-60);
  // relations move a little with tone, and a good conversation is remembered
  ctx.addRelation(ctx.player, target, delta / 3);
  addGoodwill(ctx, ctx.player, target, delta / 4);
  const ch = a.characterId ? ctx.s.characters[a.characterId] : undefined;
  if (ch) {
    remember(ctx, ch.id, {
      date: { ...ctx.date },
      kind: 'audience',
      summary: `Audiência com ${ctx.stateName(ctx.player)} sobre ${(DIPLO_ACTION_PT[a.topic] ?? a.topic).toLowerCase()}${delta > 0 ? ': saiu inclinado' : delta < 0 ? ': saiu irritado' : ''}.`,
      sentiment: delta >= 6 ? 2 : delta > 0 ? 1 : delta <= -6 ? -2 : delta < 0 ? -1 : 0,
      withState: ctx.player,
    });
    if (a.promise) {
      // spec 0.7.0 cmp-1: the condition is validated like any DSL; one that does not compile is dropped (the promise fades)
      let condition: unknown = a.promise.condition;
      if (condition !== undefined) {
        try {
          compileCondition(condition, worldIndex(ctx), { director: true, allowPlaceholders: true, forbidRandom: true });
        } catch {
          condition = undefined;
        }
      }
      remember(ctx, ch.id, {
        date: { ...ctx.date },
        kind: 'promise',
        summary: a.promise.summary.slice(0, 200),
        sentiment: 1,
        withState: ctx.player,
        condition: condition as never,
        deadline: addMonths(ctx.date, 24),
      });
    }
  }
  // what the interlocutor wants remembered: only about itself, the two states or open threads
  if (a.memory?.length) {
    const ok = new Set([`state:${target}`, `state:${ctx.player}`, 'thread', ...(a.characterId ? [`character:${a.characterId}`] : [])]);
    addMemoryNotes(ctx, a.memory, 'audience', { allowedScopes: (sc) => ok.has(sc) });
  }
  const acc = acceptance(ctx, ctx.player, target, a.topic, a.params ?? {});
  const position = `Posição de ${ctx.stateName(target)}: ${acc.S}/${acc.T >= 999 ? '∞' : acc.T} (${positionLabel(acc.S, acc.T)}).`;
  // spec 0.5.0 ui-audiencias: the chronicle keeps how each audience ended
  const about = `Audiência com ${ctx.stateName(target)} (${(DIPLO_ACTION_PT[a.topic] ?? a.topic).toLowerCase()})`;
  if (!a.conclude) {
    ctx.chronicle('news', [ctx.player, target], `${about}: terminou sem acordo.`, { audience: a.topic }, 2);
    return { action: a.type, ok: true, text: position };
  }
  // closing the deal at the table: what was said becomes a treaty (or a refusal), the engine decides
  const offer = concessionsValue(ctx, target, a.concessions ?? []);
  if (offer.invalid) return { action: a.type, ok: false, text: `${position} Contrapartida inválida: ${offer.invalid}` };
  if (acc.impossible || acc.S + offer.value < acc.T) {
    ctx.addRelation(ctx.player, target, -2);
    if (a.topic === 'offer_subjection' && !acc.impossible) refuseSubjection(ctx, ctx.player, target);
    ctx.chronicle('news', [ctx.player, target], `${about}: ${ctx.stateName(target)} não fechou o acordo.`, { audience: a.topic }, 2);
    return { action: a.type, ok: false, text: `${position}${offer.value ? ` Com as contrapartidas: ${acc.S + offer.value}.` : ''} ${ctx.stateName(target)} não fecha o acordo.` };
  }
  const given = (a.concessions ?? []).map((c) => applyConcession(ctx, target, c, a.characterId));
  const done = concludeTopic(ctx, target, a.topic, a.params ?? {});
  // spec 0.7.0 cmp-4: what the deal promises, on either side, becomes a commitment the engine keeps
  const made: string[] = [];
  for (const c of (a.commitments ?? []).slice(0, 2)) {
    const bound = c.bound === 'them' ? target : ctx.player;
    const party = bound === target ? ctx.player : target;
    const r = makeCommitment(ctx, { bound, party, text: c.text, clauses: c.clauses, months: c.months, source: { kind: 'audience', title: `${about}, ${ctx.date.year}` } });
    if (r.commitment) made.push(`${bound === ctx.player ? 'você se compromete' : `${ctx.stateName(target)} se compromete`}: ${r.commitment.text}`);
  }
  if (ch) remember(ctx, ch.id, { date: { ...ctx.date }, kind: 'audience', summary: `Fechou com ${ctx.stateName(ctx.player)}: ${done}`, sentiment: 1, withState: ctx.player });
  return { action: a.type, ok: true, text: `${done}${given.length ? ` Em troca: ${given.join('; ')}.` : ''}${made.length ? ` ${made.join('; ')}.` : ''}` };
}

/** Executes an audience topic once agreed. join_war needs the war machinery, the rest is ordinary diplomacy. */
export function concludeTopic(ctx: Ctx, target: StateId, topic: DiploActionKind, params: Record<string, unknown>): string {
  if (topic === 'open_agenda') {
    const out: string[] = [];
    for (const a of packageAsks(params)) {
      if (!ctx.exists(target)) break; // an annexation ends the package
      out.push(concludeTopic(ctx, target, a.action, a.params ?? {}));
    }
    return out.join(' ');
  }
  if (topic === 'propose_peace') {
    // peace agreed in the audience: the same treaty the peace table signs (spec 0.5.0 dip-13)
    const w = warBetween(ctx, ctx.player, target);
    if (!w) return 'A guerra já terminou.';
    const terms = Array.isArray(params.terms) && params.terms.length ? (params.terms as PeaceTerm[]) : ([{ kind: 'white_peace' }] as PeaceTerm[]);
    // spec 0.18.0 paz-12: the audience negotiates with this enemy's bloc only (a member's audience is a separate peace)
    const x = blocHead(ctx, w, target);
    const r = evaluateEnemyPeace(ctx, w, ctx.player, x, terms.filter((t) => t.kind !== 'white_peace'));
    if (!r.accept) return r.reason;
    return concludePeaceWith(ctx, w, ctx.player, x, terms.filter((t) => t.kind !== 'white_peace'));
  }
  if (topic === 'join_war') {
    const w = ctx.warsOf(ctx.player).find((x) => !sideOf(x, target));
    if (!w) return 'Não há guerra em curso para a qual chamá-lo.';
    const side = sideOf(w, ctx.player)!;
    joinWar(ctx, w.id, target, side, 'acordo em audiência');
    return `${ctx.stateName(target)} entra na ${w.name.toLowerCase()} ao nosso lado.`;
  }
  return executeAction(ctx, ctx.player, target, topic, params);
}

// ------------------------------------------------------------------ concessions (the interlocutor's "asks")
const TREATY_VALUE: Record<string, number> = { non_aggression: 5, military_access: 5, guarantee: 8, defensive_pact: 8, alliance: 10 };
const CONCESSION_CAP = 30;

function concessionValue(ctx: Ctx, target: StateId, c: Concession): { value: number; invalid?: string } {
  const me = ctx.s.states[ctx.player];
  const them = ctx.s.states[target];
  switch (c.kind) {
    case 'subsidy': {
      const amount = Math.round(Number(c.amount));
      if (!(amount > 0)) return { value: 0, invalid: 'subsídio sem valor' };
      if (me.treasury < amount) return { value: 0, invalid: `tesouro insuficiente para ${amount}` };
      return { value: Math.min(15, Math.round(3 + (amount / Math.max(1, them.income)) * 2)) };
    }
    case 'province': {
      const p = ctx.s.provinces[c.id];
      if (!p || p.owner !== ctx.player || p.capitalOf || me.capital === c.id) return { value: 0, invalid: 'essa província não pode ser cedida' };
      if (ctx.provincesOf(ctx.player).length <= 1) return { value: 0, invalid: 'seria a última província' };
      return { value: 25 };
    }
    case 'colony': {
      const col = ctx.s.exterior.colonies[c.id];
      if (!col || col.owner !== ctx.player) return { value: 0, invalid: 'essa colônia não é sua' };
      return { value: 15 };
    }
    case 'marriage': {
      if (![me, them].every((x) => x.government.includes('monarchy'))) return { value: 0, invalid: 'casamento só entre monarquias' };
      const why = diploBlocked(ctx, ctx.player, target, 'dynastic_marriage');
      return why ? { value: 0, invalid: why } : { value: 8 };
    }
    case 'military_access':
      return ctx.hasTreaty(ctx.player, target, 'military_access') ? { value: 0, invalid: 'o acesso militar já existe' } : { value: 5 };
    case 'treaty': {
      const name = TREATY_PT[c.type] ?? c.type;
      if (c.type === 'customs_union') {
        const same = ctx.s.diplomacy.treaties.some((t) => t.type === 'customs_union' && t.members.includes(ctx.player) && t.members.includes(target));
        return same ? { value: 0, invalid: `${me.name} e ${them.name} já estão na mesma união aduaneira` } : { value: 6 };
      }
      if (!(c.type in TREATY_VALUE)) return { value: 0, invalid: `${name} não pode ser oferecida como contrapartida` };
      if (ctx.hasTreaty(ctx.player, target, c.type)) return { value: 0, invalid: `já existe ${name} entre ${me.name} e ${them.name}` };
      if (c.type === 'guarantee') {
        const g = acceptance(ctx, ctx.player, target, 'guarantee');
        if (g.impossible && g.reason && !g.reason.startsWith('Já')) return { value: 0, invalid: g.reason };
      }
      return { value: TREATY_VALUE[c.type] };
    }
    case 'break_treaty': {
      const has = ctx.hasTreaty(ctx.player, c.withState, 'alliance') || ctx.hasTreaty(ctx.player, c.withState, 'defensive_pact');
      return has ? { value: 12 } : { value: 0, invalid: `não há aliança com ${ctx.stateName(c.withState)}` };
    }
    case 'reform':
      return { value: 6 };
    case 'support_in_congress':
      return { value: 4 };
  }
  return { value: 0, invalid: 'contrapartida desconhecida' };
}

/** Pure: value or reason for each ask on its own (the interlocutor may ask for things that cannot be given). */
export function concessionsCheck(ctx: Ctx, target: StateId, cs: Concession[]): { value: number; invalid?: string }[] {
  return cs.slice(0, 4).map((c) => concessionValue(ctx, target, c));
}

/** Pure: total bonus to S of a set of concessions (capped), or the first invalid one. */
export function concessionsValue(ctx: Ctx, target: StateId, cs: Concession[]): { value: number; invalid?: string; each: number[] } {
  let value = 0;
  const each: number[] = [];
  for (const c of cs.slice(0, 4)) {
    const v = concessionValue(ctx, target, c);
    if (v.invalid) return { value: 0, invalid: v.invalid, each };
    each.push(v.value);
    value += v.value;
  }
  return { value: Math.min(CONCESSION_CAP, value), each };
}

function applyConcession(ctx: Ctx, target: StateId, c: Concession, characterId?: CharacterId): string {
  const me = ctx.player;
  const A = ctx.s.states[me];
  const B = ctx.s.states[target];
  const promise = (summary: string, condition?: unknown) => {
    if (!characterId) return;
    remember(ctx, characterId, { date: { ...ctx.date }, kind: 'promise', summary, sentiment: 1, withState: me, condition: condition as never, deadline: addMonths(ctx.date, 24) });
  };
  switch (c.kind) {
    case 'subsidy': {
      const amount = Math.round(c.amount);
      A.treasury -= amount;
      B.treasury += amount;
      return `subsídio de ${amount}`;
    }
    case 'province': {
      const name = ctx.provinceName(c.id);
      transferProvince(ctx, c.id, target, { consensual: true });
      ctx.chronicle('treaty', [me, target], `${A.name} cede ${name} a ${B.name}.`, { province: c.id }, 2);
      return `cessão de ${name}`;
    }
    case 'colony': {
      const col = ctx.s.exterior.colonies[c.id];
      col.owner = target;
      return `cessão da colônia ${col.name}`;
    }
    case 'marriage':
      return executeAction(ctx, me, target, 'dynastic_marriage');
    case 'military_access':
      addTreaty(ctx, 'military_access', [target, me], addMonths(ctx.date, 60));
      return 'acesso militar';
    case 'treaty': {
      if (c.type === 'customs_union') return executeAction(ctx, target, me, 'customs_union');
      const months = c.months && c.months > 0 ? c.months : c.type === 'non_aggression' ? 120 : undefined;
      addTreaty(ctx, c.type, c.type === 'guarantee' ? [me, target] : [me, target], months ? addMonths(ctx.date, months) : undefined);
      return c.type === 'guarantee' ? `garantia de ${B.name}` : (TREATY_PT[c.type] ?? c.type);
    }
    case 'break_treaty':
      breakTreaty(ctx, me, c.withState, 'alliance');
      breakTreaty(ctx, me, c.withState, 'defensive_pact');
      return `rompimento com ${ctx.stateName(c.withState)}`;
    case 'reform':
      promise(`Prometeu a reforma ${c.id} (nível ${c.level}).`, ['reform', me, c.id, c.level]);
      return `promessa de reforma (${c.id})`;
    case 'support_in_congress':
      promise(`Prometeu apoio no congresso: ${c.topic}.`);
      // the word becomes a pledged vote in the next congress both attend (spec 0.5.0 con-4)
      addCongressPledge(ctx, me, target);
      return 'apoio no próximo congresso';
  }
  return '';
}

export function remember(ctx: Ctx, charId: CharacterId, m: MemoryEntry): void {
  const c = ctx.s.characters[charId];
  if (!c) return;
  c.memory.push(m);
  if (c.memory.length > 40) {
    // compress the 15 oldest into one long-term entry (the routine model may rewrite the summary)
    const old = c.memory.splice(0, 15);
    const avg = old.reduce((t, x) => t + x.sentiment, 0) / old.length;
    c.memory.unshift({
      date: old[old.length - 1].date,
      kind: 'longterm',
      summary: `Lembranças antigas de ${old.length} contatos, em geral ${avg > 0.3 ? 'favoráveis' : avg < -0.3 ? 'amargas' : 'mistas'}.`,
      sentiment: (avg > 0.5 ? 1 : avg < -0.5 ? -1 : 0) as MemoryEntry['sentiment'],
      withState: old[0].withState,
    });
  }
}

/** Promise checking (docs/05 § 2): a broken promise costs relations −20, opinion −30 and leaves a betrayal. */
export function promisesMonthly(ctx: Ctx): void {
  pledgesMonthly(ctx);
  for (const cid of sortedIds(ctx.s.characters)) {
    const c = ctx.s.characters[cid];
    if (c.died) continue;
    for (const m of c.memory) {
      if (m.kind !== 'promise' || m.resolved || !m.deadline) continue;
      // spec 0.7.0 cmp-1: judged at the deadline, not the first month it happens to hold (a promise *not* to do
      // something held from the start and was counted as kept at once)
      if (compareDates(ctx.date, m.deadline) < 0) continue;
      m.resolved = true;
      if (!m.condition) continue; // unverifiable promises just fade
      if (evaluate(m.condition, ctx, { $THIS: m.withState, $PLAYER: ctx.player })) {
        c.opinionOf[m.withState] = clamp((c.opinionOf[m.withState] ?? 0) + 10, -100, 100);
        continue;
      }
      ctx.addRelation(c.state, m.withState, -20);
      c.opinionOf[m.withState] = clamp((c.opinionOf[m.withState] ?? 0) - 30, -100, 100);
      remember(ctx, cid, { date: { ...ctx.date }, kind: 'betrayal', summary: `${ctx.stateName(m.withState)} não cumpriu: ${m.summary}`, sentiment: -2, withState: m.withState });
      ctx.chronicle('news', [c.state, m.withState], `${c.name} acusa ${ctx.stateName(m.withState)} de quebrar sua palavra.`, { character: cid }, 2);
    }
  }
}
