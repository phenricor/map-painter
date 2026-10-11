// Spec 0.11.0 pau-4/pau-9, mov-1: previews for the bills — each runs the move on a shadow of the game (the Desk) and
// says what it does to the count and to the country. The game itself is never touched.
import type { BillDraft, GameState, PlayerAction, StateId } from '@mp/shared';
import { Ctx } from './ctx';
import { Desk } from './systems/desk';
import { billById, checkDraft, countBill, openBills, projectBill, supportPreview } from './systems/bills';

/** a campaign's effect: the count where it tends to settle, before and after, and the cost */
export function campaignPreview(s: GameState, bid: string, kind: 'speeches' | 'patronage' | 'crown', target?: string) {
  const id = s.meta.playerState;
  const ctx = new Ctx(s);
  const b = billById(ctx, id, bid);
  if (!b || !s.states[id]?.politics) return undefined;
  const desk = new Desk(s, id);
  const before = projectBill(ctx, id, b);
  const action: PlayerAction = { type: 'bill.campaign', bill: bid, kind, target };
  const r = desk.run(action);
  const c1 = new Ctx(r.after);
  const b1 = billById(c1, id, bid);
  const after = b1 ? projectBill(c1, id, b1) : before;
  const o = desk.diff(r.after);
  return { ok: r.ok, text: r.text, before: before.yesFinal, after: after.yesFinal, passesBefore: before.passes, passesAfter: after.passes, gains: o.gains, losses: o.losses };
}

/** a free bill the AI drafted, before it opens: why not, or its count at the start and where it would settle */
export function draftPreview(s: GameState, draft: BillDraft) {
  const id = s.meta.playerState;
  if (!s.states[id]?.politics) return { why: 'Este Estado não tem vida política organizada.' };
  const d = structuredClone(draft);
  const why = checkDraft(new Ctx(s), id, d);
  if (why) return { why };
  const desk = new Desk(s, id);
  const r = desk.run({ type: 'bill.open', draft: d, origin: 'intervention' });
  if (!r.ok) return { why: r.text };
  const c1 = new Ctx(r.after);
  const b = openBills(c1, id).at(-1)!;
  return { draft: d, start: countBill(c1, id, b).yesFinal, settle: projectBill(c1, id, b).yesFinal, passes: projectBill(c1, id, b).passes, months: b.ends - c1.turn, venue: s.states[id].parliament ? 'chamber' : 'court' };
}

/** mov-1: supporting one of the player's movements */
export function movementSupportPreview(s: GameState, mid: string) {
  const id: StateId = s.meta.playerState;
  return supportPreview(new Ctx(s), id, mid);
}
