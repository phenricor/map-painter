// Ambition progress (docs/04 § 2, § 9.3): milestones evaluated monthly for the player and the AIs.
import type { Ambition, ConditionExpr, Milestone, StateId } from '@mp/shared';
import { addMonths, compareDates, sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { evaluate } from '../rules/evaluate';
import { pushSystemEvent } from './events';
import { ambitionFromDef } from '../state/create';
import { nationDef } from './nations';

function milestoneReady(a: Ambition, id: string): boolean {
  const m = a.milestones.find((x) => x.id === id);
  if (!m) return false;
  return m.requires.every((r) => a.milestones.find((x) => x.id === r)?.achievedOn);
}

function evaluateAmbition(ctx: Ctx, a: Ambition, owner: StateId, isPlayer: boolean): void {
  if (a.status !== 'active') return;
  for (const m of a.milestones) {
    if (m.achievedOn || !milestoneReady(a, m.id)) continue;
    if (evaluate(m.condition, ctx, { $THIS: owner, $PLAYER: ctx.player })) {
      m.achievedOn = { ...ctx.date };
      if (isPlayer) {
        ctx.chronicle('milestone', [owner], `Marco atingido: ${m.title}.`, { ambition: a.id, milestone: m.id }, 3);
        pushSystemEvent(ctx, owner, {
          id: `milestone.${a.id}.${m.id}`,
          kind: 'milestone',
          title: m.title,
          text: `${m.description || m.title}. ${a.milestones.every((x) => x.achievedOn) ? 'A ambição está cumprida.' : 'O caminho segue.'}`,
          image: 'palace',
          choices: [{ id: 'ok', label: 'Seguir adiante', effects: [['state.prestige', 3]], default: true }],
          expiresInTurns: 3,
        });
        ctx.s.director.pendingTriggers.push({ kind: 'milestone', turn: ctx.turn, detail: m.id });
      } else if (ctx.s.states[owner]?.tier === 'great_power') {
        ctx.chronicle('milestone', [owner], `${ctx.stateName(owner)} alcança: ${m.title}.`, { ambition: a.id, milestone: m.id, ai: true }, 1);
      }
    }
  }
  const done = a.milestones.filter((m) => m.achievedOn).length;
  a.progress = Math.round((done / Math.max(1, a.milestones.length)) * 100) / 100;
  const last = a.milestones[a.milestones.length - 1];
  if (last?.achievedOn) {
    a.status = 'achieved';
    a.endedOn = { ...ctx.date };
    ctx.chronicle('milestone', [owner], `${ctx.stateName(owner)} realiza sua ambição: ${a.title}.`, { ambition: a.id, final: true }, 3);
    if (!isPlayer) chooseNextAiAmbition(ctx, owner, a);
    return;
  }
  if (a.deadline && compareDates(ctx.date, a.deadline) > 0) {
    a.status = 'failed';
    a.endedOn = { ...ctx.date };
    if (isPlayer) {
      ctx.chronicle('milestone', [owner], `O prazo da ambição "${a.title}" se esgota sem que ela se cumpra.`, { ambition: a.id, failed: true }, 3);
      failedAmbitionEvent(ctx, a, owner);
      ctx.s.director.pendingTriggers.push({ kind: 'ambition_failed', turn: ctx.turn, detail: a.id });
    } else chooseNextAiAmbition(ctx, owner, a);
  }
}

/** evt-10: a failed ambition offers three ways on — insist five more years, a revenge drawn from what went wrong, or
 * a new ambition (the default: the declare screen opens since none is active). */
function failedAmbitionEvent(ctx: Ctx, a: Ambition, owner: StateId): void {
  const b = ctx.bal.ambitionFlow;
  const open = a.milestones.filter((m) => !m.achievedOn);
  const ants = a.antagonists.map((x) => (x.state ? ctx.stateName(x.state) : '')).filter(Boolean);
  pushSystemEvent(ctx, owner, {
    id: 'system.ambition_failed',
    kind: 'news',
    title: 'Um sonho adiado',
    text: `O prazo de “${a.title}” passou${open.length ? ` sem ${open.map((m) => `“${m.title}”`).join(', ')}` : ''}. A história não terminou: pode-se insistir, mudar de rumo ou escrever uma nova ambição.`,
    image: 'court',
    anchors: [a.id],
    why: `o prazo da ambição “${a.title}” venceu.`,
    choices: [
      { id: 'extend', label: `Insistir por mais ${b.extendYears} anos`, effects: [['state.prestige', -b.extendPrestige]], fx: 'o Diretor mantém o roteiro' },
      { id: 'revenge', label: 'Mudar de rumo: revanche', effects: [], fx: `nova ambição a partir do que deu errado${ants.length ? ` (${ants.slice(0, 2).join(' e ')})` : ''}, prazo de ${b.revengeYears} anos` },
      { id: 'declare', label: 'Declarar outra ambição', effects: [['state.stability', b.failStability]], fx: 'abre a escolha de ambição', default: true },
    ],
    expiresInTurns: 3,
  });
}

/** evt-10: the player's answer to the failed-ambition event (from the event hook) */
export function answerFailedAmbition(ctx: Ctx, ambitionId: string, choice: string): void {
  const me = ctx.player;
  const a = ctx.s.ambitions.player.find((x) => x.id === ambitionId && x.status === 'failed');
  if (!a || ctx.s.meta.observer) return;
  const b = ctx.bal.ambitionFlow;
  if (choice === 'extend') {
    // only one ambition is active (ui-1): insisting sets aside whatever was declared meanwhile
    abandonActive(ctx, me);
    a.status = 'active';
    delete a.endedOn;
    a.deadline = addMonths(ctx.date, b.extendYears * 12);
    ctx.chronicle('milestone', [me], `${ctx.stateName(me)} insiste em “${a.title}”: mais ${b.extendYears} anos.`, { ambition: a.id, extended: true }, 2);
    ctx.s.director.pendingTriggers.push({ kind: 'ambition_set', turn: ctx.turn, detail: a.id });
  } else if (choice === 'revenge') {
    abandonActive(ctx, me);
    const open = a.milestones.filter((m) => !m.achievedOn);
    const keep = new Set(open.map((m) => m.id));
    const r: Ambition = {
      ...structuredClone(a),
      id: `${a.id}.revanche${ctx.turn}`,
      title: `Revanche: ${a.title}`.slice(0, 80),
      text: `Depois do fracasso de “${a.title}”, ${ctx.stateName(me)} volta ao que ficou por fazer.`,
      milestones: open.map((m) => {
        const x = { ...structuredClone(m), requires: m.requires.filter((q) => keep.has(q)) };
        delete x.impossible;
        return x;
      }),
      status: 'active',
      progress: 0,
      createdOn: { ...ctx.date },
      deadline: addMonths(ctx.date, b.revengeYears * 12),
      plausibility: Math.max(10, a.plausibility - 10),
    };
    delete r.endedOn;
    ctx.s.ambitions.player.push(r);
    ctx.chronicle('milestone', [me], `${ctx.stateName(me)} declara uma ambição de revanche: ${r.title}.`, { ambition: r.id, revenge: a.id }, 3);
    ctx.s.director.pendingTriggers.push({ kind: 'ambition_set', turn: ctx.turn, detail: r.id });
  }
}

/** ui-1: one ambition at a time — declaring (or reviving) one abandons the active ones, with a chronicle note */
export function abandonActive(ctx: Ctx, me: StateId, only?: string): number {
  let n = 0;
  for (const x of ctx.s.ambitions.player) {
    if (x.status !== 'active' || (only && x.id !== only)) continue;
    x.status = 'abandoned';
    x.endedOn = { ...ctx.date };
    ctx.chronicle('milestone', [me], `${ctx.stateName(me)} abandona a ambição “${x.title}”.`, { ambition: x.id, abandoned: true }, 2);
    n++;
  }
  return n;
}

/** the player's ambition the screen and the Director follow: the most recent active one */
export function activeAmbition(ctx: Ctx): Ambition | undefined {
  const act = ctx.s.ambitions.player.filter((a) => a.status === 'active');
  return act[act.length - 1];
}

// ------------------------------------------------------------------ evt-11: impossible milestones
interface Dead {
  id: StateId;
  reason: string;
  /** the state it became (nation formation renames it) */
  alias?: StateId;
}

/** a state a condition names that the map has done away with (annexed, or renamed into a nation) */
function deadState(ctx: Ctx, id: string): Dead | null {
  const st = ctx.s.states[id];
  if (!st || ctx.exists(id)) return null;
  let to = st.flags.renamed_to as string | undefined;
  for (let i = 0; to && i < 5 && !ctx.exists(to); i++) to = ctx.s.states[to]?.flags.renamed_to as string | undefined;
  if (to && ctx.exists(to)) return { id, reason: `${st.name} agora é ${ctx.stateName(to)}`, alias: to };
  // only a state that held land and lost it (a releasable nation that never existed may still appear)
  if (!st.dead || !ctx.provinceIds().some((p) => ctx.s.provinces[p].cores.includes(id))) return null;
  const holder = ctx.s.provinces[st.capital]?.owner;
  return { id, reason: `${st.name} deixou de existir${holder && ctx.exists(holder) && holder !== id ? ` (anexado por ${ctx.stateName(holder)})` : ''}` };
}

/** who formed a nation, when it was not the state the condition names */
function formedByOther(ctx: Ctx, nation: string, by: string): StateId | null {
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.formedNation !== nation) continue;
    if (id === by || st.flags[`former_${by}`] !== undefined) return null;
    return id;
  }
  return null;
}

const NO_STATE_ARGS = new Set(['and', 'or', 'not', 'dateAfter', 'dateBefore', 'random', 'flag', 'worldFlag']);
const ownerOf = (v: unknown, owner: StateId) => (v === '$THIS' || v === '$PLAYER' || v === undefined ? owner : String(v));

/** Why a condition can no longer hold as written (positive parts only: "not X" of a dead state is satisfied). */
export function impossibility(ctx: Ctx, c: unknown, owner: StateId): string | null {
  if (!Array.isArray(c) || typeof c[0] !== 'string') return null;
  const [op, ...a] = c as [string, ...unknown[]];
  if (op === 'and') {
    for (const x of a) {
      const r = impossibility(ctx, x, owner);
      if (r) return r;
    }
    return null;
  }
  if (op === 'or') {
    const rs = a.map((x) => impossibility(ctx, x, owner));
    return rs.length && rs.every(Boolean) ? (rs[0] as string) : null;
  }
  if (NO_STATE_ARGS.has(op)) return null;
  if (op === 'formed' && typeof a[0] === 'string') {
    const other = formedByOther(ctx, a[0], ownerOf(a[1], owner));
    if (other) return `${nationDef(ctx, a[0])?.name ?? a[0]} já foi formada por ${ctx.stateName(other)}`;
  }
  for (const x of a) {
    if (typeof x !== 'string' || x.startsWith('$') || x.startsWith('PROV_')) continue;
    const d = deadState(ctx, x);
    if (d) return d.reason;
  }
  return null;
}

/** The engine's template rewrite of an impossible condition (evt-11, "pedir ao Diretor que reescreva"): a renamed
 * state is followed into its new name; a state that died gives way to its former capital (take what is left of it);
 * a nation formed by another counts as formed by it. Parts still possible stay as they were. */
export function rewriteCondition(ctx: Ctx, c: unknown, owner: StateId, notes: string[]): unknown {
  if (!Array.isArray(c) || typeof c[0] !== 'string' || !impossibility(ctx, c, owner)) return c;
  const [op, ...a] = c as [string, ...unknown[]];
  if (op === 'and' || op === 'or') return [op, ...a.map((x) => rewriteCondition(ctx, x, owner, notes))];
  if (op === 'formed' && typeof a[0] === 'string') {
    const other = formedByOther(ctx, a[0], ownerOf(a[1], owner));
    if (other) {
      notes.push(`${nationDef(ctx, a[0])?.name ?? a[0]} formada por ${ctx.stateName(other)}`);
      return ['formed', a[0], other];
    }
  }
  let out: unknown = c;
  for (const x of a) {
    if (typeof x !== 'string' || x.startsWith('$') || x.startsWith('PROV_')) continue;
    const d = deadState(ctx, x);
    if (!d) continue;
    if (d.alias) {
      notes.push(d.reason);
      out = JSON.parse(JSON.stringify(out).split(`"${x}"`).join(`"${d.alias}"`));
    } else {
      const cap = ctx.s.states[x]?.capital;
      notes.push(cap ? `tomar ${ctx.provinceName(cap)}, a antiga capital de ${ctx.stateName(x)}` : `${ctx.stateName(x)} sai do marco`);
      return cap ? ['owns', '$THIS', cap] : ['dateAfter', '1840-01'];
    }
  }
  return out;
}

/** evt-11: monthly check of the player's open milestones; a new impossibility is told once (ticker + Director) */
function checkImpossible(ctx: Ctx, a: Ambition, owner: StateId): void {
  if (a.status !== 'active') return;
  for (const m of a.milestones) {
    if (m.achievedOn) {
      delete m.impossible;
      continue;
    }
    const why = impossibility(ctx, m.condition, owner);
    if (why && !m.impossible) {
      ctx.ticker(`Marco impossível como está: “${m.title}” — ${why}. Pule-o ou peça a reescrita na Ambição.`, undefined, 2, false);
      ctx.s.director.pendingTriggers.push({ kind: 'milestone_impossible', turn: ctx.turn, detail: m.id });
    }
    if (why) m.impossible = why;
    else delete m.impossible;
  }
}

/** evt-11: the player skips an impossible milestone (prestige cost) or has it rewritten by the template */
export function resolveImpossible(ctx: Ctx, ambitionId: string, milestoneId: string, op: 'skip' | 'rewrite'): { ok: boolean; text: string } {
  const me = ctx.player;
  const a = ctx.s.ambitions.player.find((x) => x.id === ambitionId && x.status === 'active');
  const m: Milestone | undefined = a?.milestones.find((x) => x.id === milestoneId);
  if (!a || !m) return { ok: false, text: 'Marco não encontrado.' };
  if (m.achievedOn) return { ok: false, text: 'Este marco já foi alcançado.' };
  const why = impossibility(ctx, m.condition, me);
  if (!why) return { ok: false, text: 'Este marco ainda é possível como está.' };
  if (op === 'skip') {
    if (a.milestones[a.milestones.length - 1] === m) return { ok: false, text: 'O marco final não se pula: peça a reescrita ou abandone a ambição.' };
    const st = ctx.s.states[me];
    const cost = ctx.bal.ambitionFlow.skipPrestige;
    st.prestige = Math.max(0, st.prestige - cost);
    m.achievedOn = { ...ctx.date };
    m.skipped = true;
    delete m.impossible;
    const done = a.milestones.filter((x) => x.achievedOn).length;
    a.progress = Math.round((done / Math.max(1, a.milestones.length)) * 100) / 100;
    ctx.chronicle('milestone', [me], `${ctx.stateName(me)} deixa para trás o marco “${m.title}” (${why}).`, { ambition: a.id, milestone: m.id, skipped: true }, 2);
    return { ok: true, text: `Marco pulado (prestígio −${cost}). A ambição segue.` };
  }
  const notes: string[] = [];
  m.condition = rewriteCondition(ctx, m.condition, me, notes) as ConditionExpr;
  m.rewritten = notes.join('; ');
  if (!m.title.endsWith('(reescrito)')) m.title = `${m.title} (reescrito)`;
  m.description = `${m.description ? `${m.description} ` : ''}Reescrito: ${m.rewritten}.`;
  delete m.impossible;
  ctx.chronicle('milestone', [me], `O Diretor reescreve o marco “${m.title}”: ${m.rewritten}.`, { ambition: a.id, milestone: m.id, rewritten: true }, 2);
  ctx.s.director.pendingTriggers.push({ kind: 'milestone_rewritten', turn: ctx.turn, detail: m.id });
  return { ok: true, text: `Marco reescrito: ${m.rewritten}.` };
}

function chooseNextAiAmbition(ctx: Ctx, owner: StateId, prev: Ambition): void {
  const defs = ctx.content.ambitions.filter((d) => d.state === owner && d.id !== prev.id);
  if (!defs.length) return;
  const rng = ctx.rng(`nextamb/${owner}`);
  const def = rng.weighted(defs, (d) => d.weight) ?? defs[0];
  const amb = ambitionFromDef(def, owner);
  amb.createdOn = { ...ctx.date };
  ctx.s.ambitions.ai[owner] = amb;
  const st = ctx.s.states[owner];
  st.aiAmbition = amb.id;
  st.strategy = { ...def.strategy, align: [...def.strategy.align], contain: [...def.strategy.contain] };
}

export function ambitionsMonthly(ctx: Ctx): void {
  if (!ctx.s.meta.observer)
    for (const a of ctx.s.ambitions.player) {
      evaluateAmbition(ctx, a, a.owner, true);
      checkImpossible(ctx, a, a.owner);
    }
  if (ctx.date.month % 3 === 0) for (const id of sortedIds(ctx.s.ambitions.ai)) if (ctx.exists(id) && !ctx.isPlayer(id)) evaluateAmbition(ctx, ctx.s.ambitions.ai[id], id, false);
}
