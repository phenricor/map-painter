// Spec 0.15.0 cro-2: the Crônica's sessions, kept in the campaign save next to the AI log (outside the engine state:
// no hash, no replay). A session holds the conversation, the proposals and what became of each, and the snapshot the
// "since the last conversation" recap compares with.
import type { EditorOp, MemoryNoteInput, OrderDraft } from '@mp/shared';

export type StoryKind = 'decree' | 'nudge' | 'order' | 'program';
export type StoryStatus = 'pending' | 'applied' | 'rejected';

export interface StoryProposal {
  id: string;
  title: string;
  kind: StoryKind;
  ops: EditorOp[];
  effects: unknown[];
  order?: OrderDraft;
  narration: string;
  consequences: unknown[];
  harsher: unknown[];
  memory?: MemoryNoteInput[];
  /** the turn it was made: a pending proposal expires when the month moves on */
  turn: number;
  status: StoryStatus;
  applied?: { turn: number; date: string; items: number; of: number };
  /** the program it became, if any */
  program?: string;
  /** items the engine refused (dropped from the card) */
  refused?: string[];
}

export interface StoryMessage {
  who: 'player' | 'chronicler' | 'note';
  text: string;
  turn: number;
  date: string;
  proposals?: string[];
  /** "Testado no motor": what was refused and redone */
  trace?: string;
  /** proposals the engine still refused after the retry: left out whole, never in part (a deal is all or nothing) */
  dropped?: string[];
  /** spec 0.19.0 ses-1: a reply still being written on the server ('pending'), or one that failed */
  status?: 'pending' | 'failed';
  /** the server job writing it */
  jobId?: string;
  /** when it was asked (epoch ms), for "há 40 s" */
  since?: number;
  /** what was asked, to ask again (a retry with the engine's refusals, another model, "Tentar de novo") */
  ask?: { q: string; model: string; recap: string; retried?: boolean };
  /** aud-1: the ids of the calls behind this reply (the magnifier) */
  audit?: string[];
  /** a note "Desde a última conversa": the engine's recap, taken when the player wrote again in a later month */
  recap?: unknown;
}

export interface StorySession {
  id: string;
  title: string;
  created: { turn: number; date: string };
  updated: { turn: number; date: string };
  states: string[];
  messages: StoryMessage[];
  proposals: StoryProposal[];
  /** the numbers of the session's states when last applied or left (cro-7) */
  snapshot?: unknown;
  /** the turn the player last opened it */
  seen: number;
  /** how many messages the player has seen; a chronicler's reply beyond it is news (absent in old saves: all seen) */
  read?: number;
  /** the old ones keep only a summary */
  archived?: boolean;
  summary?: string;
}

export const STORY_LIMITS = { live: 12, max: 40, messages: 120 };

/** a session is kept only once the player has written in it (the summarized old ones keep no messages) */
export const keepSession = (s: StorySession): boolean => s.messages.length > 0 || !!s.archived;

/** news: the chronicler said something the player has not seen (a reply that came after the player left) */
export function storyFresh(s: StorySession): boolean {
  if (s.archived || s.read === undefined || s.messages.length <= s.read) return false;
  return s.messages.slice(s.read).some((m) => m.who === 'chronicler');
}

/** keeps the store within its limits: the newest `live` keep their messages; the rest are summarized; at most `max` */
export function trimStory(all: StorySession[]): StorySession[] {
  const sorted = [...all].filter(keepSession).sort((a, b) => b.updated.turn - a.updated.turn || (a.id < b.id ? 1 : -1));
  return sorted.slice(0, STORY_LIMITS.max).map((s, i) => {
    const messages = s.messages.slice(-STORY_LIMITS.messages);
    if (i < STORY_LIMITS.live) return { ...s, messages };
    if (s.archived) return s;
    return { ...s, archived: true, messages: [], summary: summarize(s) };
  });
}

export function summarize(s: StorySession): string {
  const done = s.proposals.filter((p) => p.status === 'applied');
  return done.length ? `Aplicadas: ${done.map((p) => `${p.title} (${p.applied?.date ?? ''})`).join('; ')}.` : 'Nenhuma proposta aplicada.';
}

export const KIND_PT: Record<StoryKind, string> = { decree: 'Decreto', nudge: 'Empurrão', order: 'Ordem', program: 'Programa' };

/** what the model reads of the session: the proposals and what became of each (cro-7) */
export function sessionText(s: StorySession, recap?: string): string {
  const lines = s.proposals.map((p) => `- ${KIND_PT[p.kind]} "${p.title}": ${p.status === 'applied' ? `aplicada em ${p.applied?.date}${p.applied && p.applied.items < p.applied.of ? ` (${p.applied.items} de ${p.applied.of} itens)` : ''}` : p.status === 'rejected' ? 'recusada pelo jogador' : 'não aplicada'}`);
  return [s.summary ?? '', lines.length ? `Propostas desta sessão:\n${lines.join('\n')}` : 'Nenhuma proposta ainda.', recap ? `Desde a última conversa: ${recap}` : ''].filter(Boolean).join('\n');
}
