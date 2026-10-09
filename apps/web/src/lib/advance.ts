// Where a long advance stops (spec 0.5.0 ui-4, ui-5, ui-7, ui-8). Pure: the advance loop in GameContext feeds it
// what it saw when the advance started and what the month just played brought.
import { END_DATE } from '@mp/shared';

export type AdvanceMode = 'turn' | 'until' | 'year';

export interface AdvanceStart {
  /** pending events when the advance started, uid → months left */
  events: Map<string, number>;
  /** incoming proposals when the advance started */
  incoming: Set<string>;
  /** the player's wars when the advance started */
  wars: Set<string>;
}

export interface MonthSeen {
  interrupts: string[];
  events: { uid: string; expiresIn: number; choices: number }[];
  incoming: string[];
  wars: string[];
  date: { year: number; month: number };
  gameOver: boolean;
  observer: boolean;
}

export type StopReason = 'end' | 'gameover' | 'event' | 'due' | 'war' | 'death' | 'proposal' | 'interrupt' | 'january';

export function reachedEnd(d: { year: number; month: number }): boolean {
  return d.year > END_DATE.year || (d.year === END_DATE.year && d.month >= END_DATE.month);
}

export function startOf(events: { uid: string; expiresIn: number }[], incoming: { id: string }[], wars: string[]): AdvanceStart {
  return { events: new Map(events.map((e) => [e.uid, e.expiresIn])), incoming: new Set(incoming.map((m) => m.id)), wars: new Set(wars) };
}

/**
 * Why the advance stops after this month (null: it goes on).
 * - Events already pending when the advance started (the ones the player put off) do not stop it, until one comes
 *   within a month of its deadline (ui-4).
 * - "12 meses" also stops at a war against the player, the ruler's death and a new proposal (ui-5).
 * - December 1914 stops every mode once (ui-7). In exile nothing but January stops "até algo acontecer" (ui-8).
 */
export function stopReason(mode: AdvanceMode, start: AdvanceStart, m: MonthSeen, endSeen: boolean): StopReason | null {
  if (!endSeen && reachedEnd(m.date)) return 'end';
  if (m.gameOver && !m.observer) return 'gameover';
  if (m.observer) return mode === 'until' && m.date.month === 1 ? 'january' : null;
  const fresh = m.events.filter((e) => !start.events.has(e.uid));
  const due = m.events.filter((e) => start.events.has(e.uid) && (start.events.get(e.uid) ?? 0) > 1 && e.expiresIn <= 1);
  const newWar = m.wars.some((w) => !start.wars.has(w));
  const newProposal = m.incoming.some((id) => !start.incoming.has(id));
  const death = m.interrupts.some((t) => t.startsWith('Morte de '));
  if (mode === 'until') {
    if (fresh.length) return 'event';
    if (due.length) return 'due';
    if (newWar) return 'war';
    if (newProposal) return 'proposal';
    if (m.interrupts.length) return 'interrupt';
    return m.date.month === 1 ? 'january' : null;
  }
  if (mode === 'year') {
    if (fresh.some((e) => e.choices > 1)) return 'event';
    if (due.some((e) => e.choices > 1)) return 'due';
    if (newWar) return 'war';
    if (death) return 'death';
    if (newProposal) return 'proposal';
  }
  return null;
}

/** what each advance says it stops at (the menus, ui-5) */
export const ADVANCE_NOTES: Record<AdvanceMode, string> = {
  turn: 'Avança um mês.',
  until: 'Para em evento novo, guerra, proposta ou morte. Eventos que você adiou não contam.',
  year: 'Para em evento com escolha, guerra contra você, morte do governante e proposta nova.',
};
