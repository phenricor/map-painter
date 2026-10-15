// Spec 0.19.0 ses-1/ses-2: the Crônica's replies as server jobs. Asking puts a pending message in the session and
// starts a job on the server, which runs the whole call (the engine tools included) whether or not the player stays
// on the screen or in the app. When the job is delivered — now, or when the page comes back — the reply is tested
// in the engine (one retry with the refusals), the message becomes the reply and a notice offers to reopen it.
import type { EditorOp, MemoryNoteInput, OrderDraft } from '@mp/shared';
import type { Engine } from '../engineClient';
import type { TopBarView } from './types';
import { sessionText, type StoryMessage, type StoryProposal, type StorySession } from './story';

export interface ReplyProposal {
  title: string;
  kind: 'decree' | 'nudge' | 'order' | 'program';
  ops?: EditorOp[];
  effects?: unknown[];
  order?: OrderDraft;
  narration: string;
  consequences?: unknown[];
  harsher?: unknown[];
}
export interface Reply {
  reply: string;
  question: boolean;
  proposals: ReplyProposal[];
  title?: string;
  memory?: MemoryNoteInput[];
}

export const STORY_TOOLS = ['estado', 'provincia', 'provincias', 'personagens', 'relacoes', 'guerras', 'regiao', 'regioes', 'rankings', 'potencias', 'economia', 'vocabulario', 'validar_condicao', 'validar_efeitos', 'testar_proposta', 'vontade_de_entrar'];
export const storyUid = () => `st${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const bundleOf = (p: StoryProposal, keep?: { ops: number[]; effects: number[]; cons: number[] }) => ({
  mode: (p.kind === 'decree' ? 'decree' : 'nudge') as 'decree' | 'nudge',
  request: p.title,
  narration: p.narration,
  ops: keep ? p.ops.filter((_, i) => keep.ops.includes(i)) : p.ops,
  effects: [...(keep ? p.effects.filter((_, i) => keep.effects.includes(i)) : p.effects), ...p.harsher],
  consequences: keep ? p.consequences.filter((_, i) => keep.cons.includes(i)) : p.consequences,
});

export type AiJobFn = (o: { fn: string; url: string; body: Record<string, unknown>; tools?: string[]; kind: string; ref: string; label: string; prompt?: string; topic?: string }) => Promise<{ jobId: string; logId: string }>;

export interface StoryDeps {
  engine: Engine;
  get: (id: string) => StorySession | undefined;
  put: (s: StorySession) => void;
  top: () => TopBarView;
  llmMode: () => string;
  aiJob: AiJobFn;
  patchAi: (id: string, extra: Record<string, unknown>) => void;
}

/** the chronicler's request: the session so far, the context the engine builds and (subscription mode) the map */
async function requestBody(d: StoryDeps, s: StorySession, q: string, model: string, recap: string, refusals: string[]) {
  const history = s.messages
    .filter((m) => m.who !== 'note' && m.status !== 'pending' && m.status !== 'failed')
    .slice(-8)
    .map((m) => ({ who: m.who === 'player' ? 'player' : 'director', text: m.text }));
  const world = d.llmMode() === 'claude-cli' ? await d.engine.worldFacts() : undefined;
  const ctx = await d.engine.interventionContext([...s.messages.filter((m) => m.who === 'player').map((m) => m.text), q].join(' '));
  const request = refusals.length ? `${q}\n\n[O MOTOR RECUSOU] ${refusals.join('; ')}. Refaça só com o que o motor aceita.` : q;
  return { briefing: ctx.briefing, menu: ctx.menu, request, history, session: sessionText(s, recap), model, ...(world ? { world } : {}) };
}

/** asks the chronicler: a pending message now, the reply when the job is delivered (deliverStory) */
export async function askStory(d: StoryDeps, sessionId: string, q: string, model: string, recap: string, retry?: { refusals: string[]; trace: string; audit: string[] }): Promise<void> {
  const s = d.get(sessionId);
  if (!s) return;
  const body = await requestBody(d, s, q, model, recap, retry?.refusals ?? []);
  const { jobId } = await d.aiJob({ fn: 'director.intervene', url: '/api/llm/director/intervene', body, tools: STORY_TOOLS, kind: 'story', ref: sessionId, label: s.title, prompt: q, topic: 'crônica' });
  const cur = d.get(sessionId) ?? s;
  const t = d.top();
  const pending: StoryMessage = { who: 'chronicler', text: '', turn: t.turn, date: t.date, status: 'pending', jobId, since: Date.now(), ask: { q, model, recap, retried: !!retry }, ...(retry ? { trace: retry.trace, audit: retry.audit } : {}) };
  // a retry replaces the pending message it continues; a new question adds one
  const at = cur.messages.findIndex((m) => m.status === 'pending' && m.ask?.q === q);
  const messages = at >= 0 && retry ? cur.messages.map((m, i) => (i === at ? pending : m)) : [...cur.messages, pending];
  d.put({ ...cur, messages, updated: { turn: t.turn, date: t.date } });
}

/** the engine's refusals of a reply, proposal by proposal */
async function refusedOf(d: StoryDeps, rep: Reply): Promise<string[]> {
  const out: string[] = [];
  for (const p of rep.proposals) {
    if (p.kind === 'decree' || p.kind === 'nudge') {
      const tt = await d.engine.testProposal({ mode: p.kind, request: p.title, narration: p.narration, ops: p.ops ?? [], effects: [...(p.effects ?? []), ...(p.harsher ?? [])], consequences: p.consequences ?? [] } as never);
      for (const x of tt.items) if (x.invalid) out.push(`${p.title} › ${x.label}: ${x.invalid}`);
    } else if (p.order) {
      const chk = await d.engine.checkStoryOrder({ ...p.order, kind: p.kind === 'program' ? 'program' : 'action' } as never);
      if (!chk.ok) out.push(`${p.title}: ${chk.text}`);
    }
  }
  return out;
}

/** a job came back: the pending message becomes the reply (or asks again once with the refusals, or fails) */
export async function deliverStory(d: StoryDeps, job: { id: string; ref: string; logId?: string }, data: unknown, error?: string): Promise<{ title: string; session: string } | null> {
  const s = d.get(job.ref);
  if (!s) return null;
  const idx = s.messages.findIndex((m) => m.jobId === job.id);
  if (idx < 0) return null;
  const m = s.messages[idx];
  const t = d.top();
  const set = (msg: StoryMessage, extra: Partial<StorySession> = {}) => {
    const cur = d.get(job.ref) ?? s;
    d.put({ ...cur, ...extra, messages: cur.messages.map((x) => (x.jobId === job.id ? msg : x)), updated: { turn: t.turn, date: t.date } });
  };
  const audit = [...(m.audit ?? []), job.id];
  if (error || !data || typeof data !== 'object') {
    set({ ...m, status: 'failed', text: `O cronista não respondeu: ${error ?? 'resposta vazia'}.`, audit });
    return { title: s.title, session: s.id };
  }
  const rep = data as Reply;
  const refusals = await refusedOf(d, rep);
  if (refusals.length && !m.ask?.retried && m.ask) {
    await askStory(d, job.ref, m.ask.q, m.ask.model, m.ask.recap, { refusals, trace: `Na primeira tentativa o motor recusou: ${refusals.join('; ')}. O cronista refez.`, audit });
    return null;
  }
  if (job.logId) d.patchAi(job.logId, { reply: rep.reply, result: `${rep.proposals.length} proposta(s)${rep.question ? '; pergunta de volta' : ''}` });
  const reply = await d.engine.humanizeIds(rep.reply);
  const props: StoryProposal[] = [];
  // a proposal is a deal: what the engine still refuses after the retry takes the whole proposal out, and says so
  const dropped: string[] = [];
  for (const p of rep.proposals) {
    const prop: StoryProposal = { id: storyUid(), title: p.title, kind: p.kind, ops: p.ops ?? [], effects: p.effects ?? [], order: p.order, narration: await d.engine.humanizeIds(p.narration), consequences: p.consequences ?? [], harsher: p.harsher ?? [], memory: rep.memory, turn: t.turn, status: 'pending' };
    if (p.kind === 'decree' || p.kind === 'nudge') {
      const test = await d.engine.testProposal(bundleOf(prop) as never);
      const bad = test.items.filter((x) => x.invalid);
      if (bad.length) {
        dropped.push(`${p.title}: ${bad.map((x) => `${x.label} (${x.invalid})`).join('; ')}`);
        continue;
      }
      if (!prop.ops.length && !prop.effects.length) continue;
    } else if (p.order) {
      const chk = await d.engine.checkStoryOrder({ ...p.order, kind: p.kind === 'program' ? 'program' : 'action' } as never);
      if (!chk.ok) {
        dropped.push(`${p.title}: ${chk.text}`);
        continue;
      }
    } else continue;
    props.push(prop);
  }
  const states = new Set(s.states);
  for (const p of props) if (p.kind === 'decree' || p.kind === 'nudge') for (const x of (await d.engine.testProposal(bundleOf(p) as never)).diffs.slice(0, 3)) states.add(x.id);
  const msg: StoryMessage = { who: 'chronicler', text: reply, turn: t.turn, date: t.date, proposals: props.map((p) => p.id), audit, ...(m.trace ? { trace: m.trace } : {}), ...(dropped.length ? { dropped } : {}) };
  const cur = d.get(job.ref) ?? s;
  d.put({
    ...cur,
    title: cur.title === 'Nova sessão' && rep.title ? rep.title : cur.title,
    states: [...states].slice(0, 6),
    messages: cur.messages.map((x) => (x.jobId === job.id ? msg : x)),
    proposals: [...cur.proposals, ...props],
    updated: { turn: t.turn, date: t.date },
  });
  return { title: cur.title === 'Nova sessão' && rep.title ? rep.title : cur.title, session: cur.id };
}
