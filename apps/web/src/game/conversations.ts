import type { StorySession } from './story';
// Month-long conversations (spec 0.5.0 ui-audiencias): diplomatic audiences, internal audiences and the Advisor stay
// open until the end of the month. They live in the save beside the AI log, outside the deterministic engine state:
// the engine only sees what a conversation ends in (audience.apply, politics.deal), as before.

export type ConvKind = 'diplomatic' | 'internal' | 'advisor';

export interface Conversation {
  /** unique: `${base}@${turn}#${n}` */
  id: string;
  /** one open conversation per base: 'dip:FRA', 'int:party:liberal', 'advisor' */
  base: string;
  kind: ConvKind;
  /** diplomatic: the state received */
  target?: string;
  /** internal: the party or group */
  with?: { party?: string; group?: string };
  /** who speaks ("Lord Palmerston", "Espartero", "Conselheiro") and for whom ("Reino Unido", "progressistas") */
  who: string;
  where: string;
  turn: number;
  /** the month, pt-BR ("agosto de 1855") */
  date: string;
  status: 'open' | 'closed' | 'ended';
  /** how it ended ("aliança fechada", "terminou sem acordo") */
  outcome?: string;
  /** an answer is on its way */
  awaiting?: boolean;
  /** an answer arrived while the conversation was closed */
  unread?: boolean;
  /** the component's own state (history, topic, offers…), restored when the player comes back */
  data: Record<string, unknown>;
  at: number;
}

/** what the save carries beside the engine state and the AI log */
export interface UiFile {
  version: 1;
  conversations: Conversation[];
  /** the 1914 screen was seen ("Continuar jogando") */
  endSeen?: boolean;
  /** spec 0.15.0 cro-2: the Crônica's sessions */
  story?: StorySession[];
  /** spec 0.19.0 ses-1: AI jobs still awaited (resumed after a reload) */
  jobs?: JobRef[];
}

export interface JobRef {
  id: string;
  kind: string;
  ref: string;
  label: string;
  logId?: string;
  at: number;
}

export const CONV_KEEP = 120;

export function readUi(file: unknown): UiFile | undefined {
  const u = (file as { ui?: UiFile } | null)?.ui;
  if (!u || u.version !== 1 || !Array.isArray(u.conversations)) return undefined;
  // a request in flight when the game was saved never comes back
  return { ...u, conversations: u.conversations.map((c) => ({ ...c, awaiting: false, data: { ...c.data, sending: false, framing: false, busy: false } })) };
}

export interface ConvLine {
  who: 'me' | 'them';
  text: string;
}

/** the transcript of any kind of conversation */
export function linesOf(c: Conversation): ConvLine[] {
  const h = (c.data.history ?? c.data.chat ?? []) as { who: string; text: string }[];
  return Array.isArray(h) ? h.map((m) => ({ who: m.who === 'me' ? 'me' : 'them', text: String(m.text ?? '') })) : [];
}

export function started(c: Conversation): boolean {
  return linesOf(c).length > 0;
}

/** open conversations of this month that have something said */
export function openConversations(all: Conversation[]): Conversation[] {
  return all.filter((c) => c.status === 'open' && started(c)).sort((a, b) => b.at - a.at);
}

/**
 * The month turned: what was still open ends (read-only, in the Diary); conversations that never started are
 * dropped. Returns the list and the ones that just ended.
 */
export function rollMonth(all: Conversation[], turn: number): { list: Conversation[]; ended: Conversation[] } {
  const ended: Conversation[] = [];
  const list: Conversation[] = [];
  for (const c of all) {
    if (c.status === 'open' && c.turn < turn) {
      if (!started(c)) continue;
      const e = { ...c, status: 'ended' as const, awaiting: false, outcome: c.outcome ?? (c.kind === 'advisor' ? 'conversa guardada' : 'terminou sem acordo') };
      ended.push(e);
      list.push(e);
    } else list.push(c);
  }
  // the Diary keeps the latest conversations
  const done = list.filter((c) => c.status !== 'open');
  const drop = new Set(done.slice(0, Math.max(0, done.length - CONV_KEEP)).map((c) => c.id));
  return { list: list.filter((c) => !drop.has(c.id)), ended };
}

/** the line in the period's voice for a conversation still open */
export function convHeadline(c: Conversation): { title: string; sub: string; reply: boolean } {
  const lines = linesOf(c);
  const last = lines[lines.length - 1];
  if (c.kind === 'advisor') {
    const said = [...lines].reverse().find((l) => l.who === 'them');
    return { title: 'Conselheiro', sub: `${said ? `“${said.text.slice(0, 60)}${said.text.length > 60 ? '…' : ''}” · ` : ''}${lines.length} ${lines.length === 1 ? 'fala' : 'falas'}`, reply: false };
  }
  if (c.awaiting) return { title: c.kind === 'internal' ? `${c.who} pondera sua oferta` : `${c.who} considera sua proposta`, sub: `${c.where} · a resposta está a caminho`, reply: false };
  if (c.kind === 'internal') return { title: `${c.who} espera sua oferta`, sub: `Audiência interna · ${c.where}`, reply: !!c.unread };
  const reply = !!c.unread || last?.who === 'them';
  return { title: reply ? `${c.who} aguarda sua réplica` : `${c.who} aguarda`, sub: `${c.where}${c.unread ? ' · respondeu há pouco' : ''}`, reply };
}
