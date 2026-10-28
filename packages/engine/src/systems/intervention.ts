// Conversational intervention (docs/DECISIONS.md "Intervenção conversada"): the player asks in words, the LLM
// proposes either a DECREE (editor operations: it happens now) or a NUDGE (Director-capped effects that set up
// the conditions, the world decides), plus a narration and up to 2 consequences. The engine previews everything
// on a copy, the player unticks what they don't want and confirms each consequence; only then is it applied,
// as one logged action (replayable without the LLM).
import type { EditorOp, GameState, MemoryNoteInput, StateId } from '@mp/shared';
import { LAW_IDS, sortedIds } from '@mp/shared';
import { lawLevel } from './factions';
import { Ctx } from '../ctx';
import { applyEditorOp, EDITOR_OP_PT } from './editor';
import { blocList, blocMembers, blocName, rungOf } from './blocs';
import { peoplesIn } from './dominion';
import { applyEffects } from '../rules/effects';
import { compileEffects, DslError, dslErrorPt } from '../rules/compile';

/** the codes of a DSL compile error (the validator's own codes carry Portuguese reasons already) */
const DSL_CODES = new Set(['unknown_id', 'bad_enum', 'bad_arg', 'bad_arity', 'unknown_effect', 'unknown_op', 'forbidden_effect', 'cap_exceeded', 'random_forbidden', 'bad_path', 'bad_value', 'bad_shape']);
import { TREATY_PT, describeEffects } from '../rules/describe';
import { worldIndex, validateItem, materialize, findAnachronisms, type ProposalItem } from '../director/validate';
import { deAnachronize } from '../director/director';
import { deliverEvent } from './events';
import { addMemoryNotes } from './memory';
import { COMMON_NAMES } from '../stateNames';
import { applyPrice, testProposal } from './story';

export type InterventionMode = 'decree' | 'nudge';
export const INTERVENTION_LIMITS = { ops: 10, effects: 8, harsher: 4, consequences: 2, narration: 1200, request: 400 };

export interface InterventionBundle {
  mode: InterventionMode;
  request: string;
  narration: string;
  ops: EditorOp[];
  effects: unknown[];
  consequences: unknown[];
  /** the chronicler's harsher price (capped DSL effects): in either mode, apart from the nudge's effects */
  harsher?: unknown[];
  memory?: MemoryNoteInput[];
  /** spec 0.15.0 cro-5: a Crônica proposal pays its price (the logged actions of older saves did not) */
  priced?: boolean;
}

export interface PreviewItem {
  index: number;
  label: string;
  invalid?: string;
}
export interface InterventionPreview {
  ops: PreviewItem[];
  effects: PreviewItem[];
  harsher: PreviewItem[];
  consequences: (PreviewItem & { title: string; text: string; choices: string[]; kind: string })[];
  narration: string;
}

function opLabel(op: EditorOp): string {
  return EDITOR_OP_PT[op.op] ?? 'operação';
}

/** Pure: what the bundle would do, item by item, computed on a copy of the state. */
export function previewIntervention(s: GameState, b: InterventionBundle): InterventionPreview {
  const copy = structuredClone(s);
  const ctx = new Ctx(copy);
  const player = s.meta.playerState;
  const out: InterventionPreview = { ops: [], effects: [], harsher: [], consequences: [], narration: String(b.narration ?? '').slice(0, INTERVENTION_LIMITS.narration) };
  (b.ops ?? []).forEach((op, i) => {
    if (i >= INTERVENTION_LIMITS.ops) return out.ops.push({ index: i, label: opLabel(op), invalid: `no máximo ${INTERVENTION_LIMITS.ops} operações` });
    if (b.mode !== 'decree') return out.ops.push({ index: i, label: opLabel(op), invalid: 'operações diretas só no modo decreto' });
    const n = copy.chronicle.length;
    let err: string | null;
    try {
      err = applyEditorOp(ctx, op);
    } catch (e) {
      err = (e as Error).message;
    }
    ctx.invalidate();
    const diff = copy.chronicle.length > n ? copy.chronicle[copy.chronicle.length - 1].text : opLabel(op);
    out.ops.push(err ? { index: i, label: opLabel(op), invalid: err } : { index: i, label: diff });
  });
  const idx = worldIndex(new Ctx(s));
  const real = new Ctx(s);
  const effectItem = (e: unknown, i: number, max: number, what: string, modeOk: boolean): PreviewItem => {
    let label = 'efeito';
    try {
      label = describeEffects([e], real, player, { $THIS: player, $PLAYER: player });
    } catch {
      /* described below as invalid */
    }
    if (i >= max) return { index: i, label, invalid: `no máximo ${max} ${what}` };
    if (!modeOk) return { index: i, label, invalid: 'efeitos de empurrão só no modo empurrão' };
    try {
      compileEffects([e], idx, { director: true, enforceCaps: true });
      return { index: i, label };
    } catch (err) {
      return { index: i, label, invalid: dslErrorPt((err as DslError).message, (err as DslError).code) };
    }
  };
  (b.effects ?? []).forEach((e, i) => out.effects.push(effectItem(e, i, INTERVENTION_LIMITS.effects, 'efeitos', b.mode === 'nudge')));
  (b.harsher ?? []).forEach((e, i) => out.harsher.push(effectItem(e, i, INTERVENTION_LIMITS.harsher, 'agravantes', true)));
  (b.consequences ?? []).forEach((raw, i) => {
    const item = raw as ProposalItem;
    const kind = item?.kind === 'opportunity' ? 'opportunity' : 'complication';
    const base = { index: i, title: String(item?.title ?? ''), text: String(item?.text ?? ''), choices: (item?.choices ?? []).map((c) => `${c.label}: ${describeEffects(c.effects ?? [], real, player, { $THIS: player, $PLAYER: player })}`), kind };
    if (i >= INTERVENTION_LIMITS.consequences) return out.consequences.push({ ...base, label: base.title, invalid: `no máximo ${INTERVENTION_LIMITS.consequences} consequências` });
    const r = validateItem(real, idx, { ...item, kind });
    // spec 0.6.3: the player reads the refusal in Portuguese (a DSL error keeps its English for the Director's log)
    out.consequences.push('code' in r ? { ...base, label: base.title, invalid: DSL_CODES.has(r.code) && (r.code !== 'unknown_id' || / not found/.test(r.reason)) ? dslErrorPt(r.reason, r.code) : r.reason } : { ...base, label: base.title });
  });
  return out;
}

/** Applies a confirmed bundle (only the items the player kept). All-or-nothing: any invalid item refuses it. */
export function applyIntervention(ctx: Ctx, requestId: string, b: InterventionBundle): { ok: boolean; text: string } {
  if (b.mode !== 'decree' && b.mode !== 'nudge') return { ok: false, text: 'Modo inválido.' };
  const ops = (b.ops ?? []).slice();
  const effects = (b.effects ?? []).slice();
  const consequences = (b.consequences ?? []).slice();
  if (!ops.length && !effects.length && !consequences.length) return { ok: false, text: 'Nada a aplicar.' };
  const pv = previewIntervention(ctx.s, b);
  const bad = [...pv.ops, ...pv.effects, ...pv.harsher, ...pv.consequences].find((x) => x.invalid);
  if (bad) return { ok: false, text: `Item inválido (${bad.label}): ${bad.invalid}` };
  const player = ctx.player;
  const request = String(b.request ?? '').replace(/\s+/g, ' ').trim().slice(0, INTERVENTION_LIMITS.request);
  let narration = String(b.narration ?? '').replace(/\s+/g, ' ').trim().slice(0, INTERVENTION_LIMITS.narration);
  const ana = findAnachronisms(ctx, narration);
  if (ana.length) narration = deAnachronize(narration, ana);
  // spec 0.15.0 cro-5: the price, from the world as it is now and what the proposal makes of it
  const price = b.priced ? testProposal(ctx.s, b).price : [];
  const actors = new Set<StateId>([player]);
  const firstEntry = ctx.s.chronicle.length;
  for (const op of ops) {
    const err = applyEditorOp(ctx, op);
    ctx.invalidate();
    if (err) return { ok: false, text: `Operação recusada: ${err}` }; // unreachable after the preview
  }
  if (effects.length) {
    applyEffects(effects, ctx, player, { $THIS: player, $PLAYER: player }, { source: 'editor', label: 'Intervenção' });
    ctx.invalidate();
  }
  if (b.harsher?.length) {
    applyEffects(b.harsher, ctx, player, { $THIS: player, $PLAYER: player }, { source: 'editor', label: 'Intervenção' });
    ctx.invalidate();
  }
  // the structured log keeps what the player decreed or nudged, already narrated (no separate retcon)
  for (let i = firstEntry; i < ctx.s.chronicle.length; i++) {
    const e = ctx.s.chronicle[i];
    if (e.kind === 'editor.intervention') {
      e.data = { ...e.data, retcon: requestId };
      for (const a of e.actors) actors.add(a);
    }
  }
  if (b.mode === 'nudge')
    ctx.chronicle('editor.intervention', [player], `Empurrão: ${request || 'intervenção conversada'}.`, { retcon: requestId, mode: 'nudge', effects: effects.length }, 2);
  for (const op of ops) for (const k of ['state', 'to'] as const) if (k in op && typeof (op as Record<string, unknown>)[k] === 'string') actors.add((op as Record<string, string>)[k]);
  if (narration) ctx.chronicle('news', sortedIds(Object.fromEntries([...actors].filter((a) => ctx.s.states[a]).map((a) => [a, 1]))), narration, { intervention: requestId, mode: b.mode }, 2);
  // consequences the player confirmed one by one: delivered as Director events (normal validation, no budget)
  if (consequences.length) {
    const idx = worldIndex(ctx);
    const accepted = consequences
      .map((raw) => {
        const item = { ...(raw as ProposalItem) };
        item.kind = item.kind === 'opportunity' ? 'opportunity' : 'complication';
        const r = validateItem(ctx, idx, item);
        return 'code' in r ? undefined : { item, weight: r.weight, anachronisms: findAnachronisms(ctx, `${item.title} ${item.text}`) };
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
    for (const ev of materialize(ctx, accepted, 'director')) deliverEvent(ctx, ev);
  }
  if (b.memory?.length) addMemoryNotes(ctx, b.memory, 'director');
  applyPrice(ctx, price);
  ctx.invalidate();
  const n = ops.length + effects.length;
  return { ok: true, text: `Intervenção aplicada: ${n} ${b.mode === 'decree' ? 'mudança(s)' : 'empurrão(ões)'}${consequences.length ? `, ${consequences.length} consequência(s)` : ''}.` };
}

// ------------------------------------------------------------------ context for the LLM
const norm = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
// 0.17.5: words every other title carries ("Reino do Havaí", "Estados Unidos") match nothing on their own; the
// full name still matches as a phrase ("Reino Unido")
const GENERIC = new Set(['reino', 'imper', 'repub', 'estad', 'ducad', 'princ', 'sulta', 'emira', 'confe', 'canat', 'feder', 'unido', 'unida', 'grand', 'ilhas', 'costa', 'livre', 'norte', 'oeste', 'leste', 'centr']);
const stems = (t: string) => new Set(norm(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 5).map((w) => w.slice(0, 5)).filter((w) => !GENERIC.has(w)));
const words = (t: string) => ` ${norm(t).split(/[^a-z0-9]+/).filter(Boolean).join(' ')} `;

/** Ids the intervention may need, chosen by what the request (and the conversation) mentions. Pure. */
export function interventionMenu(s: GameState, text: string): string {
  const ctx = new Ctx(s);
  const player = s.meta.playerState;
  const said = stems(text);
  const saidWords = words(text);
  const hit = (name: string) => {
    if (!name) return false;
    const w = words(name);
    if (w.trim().split(' ').length > 1 && saidWords.includes(w)) return true;
    return [...stems(name)].some((x) => said.has(x));
  };
  const states = ctx.liveStates();
  const mentioned = new Set<StateId>([player]);
  for (const id of states) {
    const st = s.states[id];
    // spec 0.12.3 nom-1: the common names too ("China" for the Qing empire)
    if (hit(st.name) || hit(st.adjective ?? '') || hit(st.shortName ?? '') || (COMMON_NAMES[id] ?? []).some(hit) || said.has(norm(id).slice(0, 5))) mentioned.add(id);
  }
  const provs = new Set<string>();
  for (const pid of sortedIds(s.provinces)) if (hit(s.provinces[pid].name)) provs.add(pid);
  for (const nat of ctx.content.nations) if (hit(nat.name)) for (const p of ctx.content.provinces.filter((x) => nat.cultures.includes(x.culture)).map((x) => x.id)) provs.add(p);
  for (const pid of [...provs]) mentioned.add(s.provinces[pid].owner);
  // spec 0.12.3 nom-3: the other states named come before the player's own (the request is about them), and a state
  // that does not fit says so, with the tool to list it
  // 0.17.5: 160 provinces (was 260), the ones of the states the request names; the player's own are in the
  // briefing's anchors; the rest through the lookup tools
  const cap = 160;
  const order = [...mentioned].filter((id) => id !== player);
  const cut: string[] = [];
  for (const id of order) {
    const own = ctx.provincesOf(id);
    for (const pid of own) if (provs.size < cap) provs.add(pid);
    if (own.some((pid) => !provs.has(pid))) cut.push(`${id} (${s.states[id].name}) tem ${own.length} províncias`);
  }
  const lines: string[] = [];
  // what the request is about first (a window cut short keeps it): the states named, then their provinces, then all
  lines.push(`Estados citados: ${[...mentioned].map((id) => `${id} (${s.states[id].name}, ${ctx.provincesOf(id).length} províncias)`).join('; ')}.`);
  lines.push(`Províncias relevantes: ${[...provs].slice(0, cap).map((p) => `${p} (${s.provinces[p].name}, ${s.provinces[p].owner}, ${s.provinces[p].culture})`).join('; ')}.`);
  if (cut.length) lines.push(`Lista incompleta: ${cut.join('; ')}. Use a ferramenta de listar províncias (por Estado, cultura ou região) para ver todas antes de dividir, ceder ou criar Estados.`);
  // 0.17.5: the states in play, the great powers and the player's neighbours; any other through the lookup tools
  const near = new Set<StateId>();
  for (const pid of ctx.provincesOf(player)) for (const n of ctx.adjacency(pid)) if (s.provinces[n] && s.provinces[n].owner !== player) near.add(s.provinces[n].owner);
  const listed = states.filter((id) => mentioned.has(id) || near.has(id) || s.states[id].tier === 'great_power');
  lines.push(`Estados: ${listed.map((id) => `${id} (${s.states[id].name}${COMMON_NAMES[id]?.length ? `, também ${COMMON_NAMES[id].join('/')}` : ''})`).join('; ')}${states.length > listed.length ? `; e mais ${states.length - listed.length} (ids pela ferramenta de consultar Estado)` : ''}.`);
  const chars = sortedIds(s.characters)
    .map((c) => s.characters[c])
    .filter((c) => !c.died && mentioned.has(c.state) && c.role !== 'none')
    .slice(0, 24);
  if (chars.length) lines.push(`Personagens: ${chars.map((c) => `${c.id} (${c.name}, ${c.role}, ${c.state})`).join('; ')}.`);
  const mvs = sortedIds(s.movements)
    .map((m) => s.movements[m])
    .filter((m) => !m.dead && mentioned.has(m.state));
  if (mvs.length) lines.push(`Movimentos: ${mvs.map((m) => `${m.id} (${m.name}, força ${Math.round(m.strength)})`).join('; ')}.`);
  const wars = sortedIds(s.wars).map((w) => s.wars[w]);
  if (wars.length) lines.push(`Guerras: ${wars.map((w) => `${w.id} (${w.name})`).join('; ')}.`);
  const treaties = s.diplomacy.treaties.filter((t) => t.members.some((m) => mentioned.has(m)) && t.type !== 'truce').slice(0, 30);
  // spec 0.5.0 bug-3: treaties by kind and members (the id is only for the ops), who is whose vassal, the relations
  if (treaties.length) lines.push(`Tratados (id só para as operações; ao jogador, diga o tipo e os membros): ${treaties.map((t) => `${t.id} = ${TREATY_PT[t.type] ?? t.type}${t.name ? ` "${t.name}"` : ''} entre ${t.members.map((m) => s.states[m]?.name ?? m).join(', ')}`).join('; ')}.`);
  const bonds = [...mentioned].flatMap((id) => {
    const st = s.states[id];
    const out: string[] = [];
    if (st?.overlord) out.push(`${id} é vassalo de ${st.overlord}`);
    for (const v of st?.vassals ?? []) if (!mentioned.has(v)) out.push(`${v} é vassalo de ${id}`);
    return out;
  });
  if (bonds.length) lines.push(`Suserania: ${[...new Set(bonds)].join('; ')}.`);
  // spec 0.6.0 blk-13: every bloc by name, with members and rungs; the peoples with a possible state in play
  const blocs = blocList(ctx);
  if (blocs.length)
    lines.push(
      `Blocos (id só para as operações; ao jogador, diga o nome): ${blocs
        .map((b) => {
          const members = blocMembers(ctx, b);
          const shown = members.slice(0, 14).map((m) => (b.kind === 'empire' ? `${m} ${rungOf(ctx, m) ?? 'sphere'}` : m));
          return `${b.id} = "${blocName(ctx, b)}" (${b.kind}${b.identity ? ` ${b.identity}` : ''}), líder ${b.leader}, membros ${shown.join(', ') || 'nenhum'}${members.length > 14 ? ` e mais ${members.length - 14}` : ''}${b.cohesion !== undefined ? `, coesão ${Math.round(b.cohesion)}` : ''}${b.agenda ? `, agenda ${b.agenda.stance}` : ''}`;
        })
        .join('; ')}.`,
    );
  const peoples = [...mentioned].filter((id) => ctx.exists(id)).slice(0, 8).flatMap((id) => peoplesIn(ctx, id).map((p) => `${p.nation} (${p.name}) em ${id}, ${p.provinces.length} províncias${p.movement ? `, movimento ${p.movement.strength}` : ''}`));
  if (peoples.length) lines.push(`Povos com Estado possível (release_dominion): ${peoples.slice(0, 20).join('; ')}.`);
  // spec 0.7.0 cmp-4: the commitments in force, for commitment_remove and to know what is promised
  const cmts = (s.diplomacy.commitments ?? []).filter((c) => c.status === 'active').slice(0, 30);
  if (cmts.length) lines.push(`[COMPROMISSOS] ${cmts.map((c) => `${c.id} = ${c.bound} com ${c.party}: "${c.text}"`).join('; ')}.`);
  const ment = [...mentioned].filter((id) => ctx.exists(id)).slice(0, 8);
  const rels: string[] = [];
  for (let i = 0; i < ment.length; i++) for (let j = i + 1; j < ment.length; j++) rels.push(`${ment[i]}–${ment[j]} ${Math.round(ctx.relation(ment[i], ment[j]))}`);
  if (rels.length) lines.push(`Relações: ${rels.join('; ')}.`);
  const cultures = new Set<string>();
  for (const pid of provs) cultures.add(s.provinces[pid].culture);
  lines.push(`Culturas: ${[...cultures].sort().join(', ')}. Religiões: ${ctx.content.religions.map((r) => r.id).join(', ')}.`);
  // internal politics (docs/03 § 3.7.8): the groups and parties of the states in play
  for (const id of [...mentioned].slice(0, 4)) {
    const P = s.states[id]?.politics;
    if (!P) continue;
    lines.push(`Política de ${id}: grupos ${P.groups.map((g) => `${g.id} (${g.name}, influência ${Math.round(g.clout)}, aprovação ${Math.round(g.approval)}${g.banned ? ', banido' : ''})`).join('; ')}.${P.parties.length ? ` Partidos ${P.parties.map((p) => `${p.id} (${p.name}, ${p.ideology}, ${s.states[id].parliament?.seats[p.id] ?? 0} cadeiras${p.banned ? ', banido' : ''})`).join('; ')}.` : ''}${s.states[id].parliament ? ` Gabinete: ${s.states[id].parliament!.cabinet.join(' + ') || 'em formação'}.` : ''} Leis: ${LAW_IDS.map((l) => `${l} ${lawLevel(ctx, id, l)}`).join(', ')}.`);
  }
  const events = ctx.content.events.filter((e) => e.target === '$ANY' || mentioned.has(e.target)).slice(0, 25);
  if (events.length) lines.push(`Eventos que podem ser forçados: ${events.map((e) => `${e.id} (${e.title})`).join('; ')}.`);
  return lines.join('\n');
}

const MOVEMENT_KIND_WORD: Record<string, string> = { liberal: 'liberal', nationalist: 'nacionalista', separatist: 'separatista', socialist: 'socialista', reactionary: 'reacionário', clerical: 'clerical', pan_national: 'pan-nacional', pretenders: 'legitimista' };

/** spec 0.5.0 bug-3: text shown to the player never carries an internal id. A treaty id drops out (the prose names
 * the treaty's kind next to it); movement, character, war and state ids become their names. */
export function humanizeIds(s: GameState, text: string): string {
  const treaties = new Set(s.diplomacy.treaties.map((t) => t.id));
  const name = (tok: string): string | undefined => {
    if (s.movements[tok]) return s.movements[tok].name;
    if (s.characters[tok]) return s.characters[tok].name;
    if (s.wars[tok]) return s.wars[tok].name;
    if (/^[A-Z]{3}$/.test(tok) && s.states[tok]) return s.states[tok].name;
    return undefined;
  };
  // bloc ids (emp:GBR, pc:tr_4, pc_1a…) become the bloc's name
  const blocs = s.diplomacy.blocs ?? [];
  let bctx: Ctx | undefined;
  const blocWord = (id: string) => {
    const b = blocs.find((x) => x.id === id);
    if (!b) return undefined;
    bctx ??= new Ctx(s);
    return blocName(bctx, b);
  };
  // dotted ids (movements "JAP.liberal_55_1067", pretenders "FRA.pretenders_40"): the name, or the movement's kind when
  // it is gone, never the id
  const dotted = (tok: string): string => {
    const n = name(tok);
    if (n) return n;
    const m = /^[A-Z]{3}\.([a-z]+(?:_[a-z]+)*)_\d+(?:_\d+)?$/.exec(tok);
    if (!m) return tok;
    const kind = MOVEMENT_KIND_WORD[m[1]] ?? m[1].replace(/_/g, ' ');
    return `o movimento ${kind}${s.states[tok.slice(0, 3)] ? ` de ${s.states[tok.slice(0, 3)].name}` : ''}`;
  };
  return text
    .replace(/\b[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+\b/g, dotted)
    .replace(/\b(?:emp|lg|pc):[A-Za-z0-9_]+|\bpc_[a-z0-9]+\b/g, (tok) => blocWord(tok) ?? tok)
    .replace(/\s*\(?\b([A-Za-z]{1,4}_[A-Za-z0-9_]+)\b\)?/g, (m, tok: string) => (treaties.has(tok) ? '' : m))
    .replace(/\b[A-Za-z][A-Za-z0-9_]*\b/g, (tok) => name(tok) ?? tok);
}
