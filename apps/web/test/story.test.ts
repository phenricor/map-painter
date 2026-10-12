// Spec 0.15.0 cro-2/cro-10 (corrected in 0.16.0): a Crônica session is kept only once the player wrote in it, and it is
// news only when the chronicler said something the player has not read.
import { describe, expect, it } from 'vitest';
import { keepSession, storyFresh, trimStory, type StorySession } from '../src/game/story';
import { storyNews } from '../src/components/StoryPanel';

const sess = (o: Partial<StorySession> = {}): StorySession => ({
  id: o.id ?? 's1',
  title: 'x',
  created: { turn: 1, date: 'jan 1840' },
  updated: { turn: 1, date: 'jan 1840' },
  states: ['FRA'],
  messages: [],
  proposals: [],
  seen: 1,
  ...o,
});
const msg = (who: 'player' | 'chronicler' | 'note', turn = 1) => ({ who, text: who, turn, date: 'jan 1840' });

describe('Crônica sessions', () => {
  it('an empty session is not kept; one with a message, or a summarized old one, is', () => {
    expect(keepSession(sess())).toBe(false);
    expect(keepSession(sess({ messages: [msg('player')] }))).toBe(true);
    expect(keepSession(sess({ archived: true, summary: 'Nenhuma proposta aplicada.' }))).toBe(true);
    expect(trimStory([sess({ id: 'a' }), sess({ id: 'b', messages: [msg('player')] })]).map((x) => x.id)).toEqual(['b']);
  });

  it('a later month with an applied proposal is not news; an unread reply of the chronicler is', () => {
    const applied = sess({
      messages: [msg('player'), msg('chronicler'), msg('note')],
      read: 3,
      seen: 1,
      proposals: [{ id: 'p', title: 't', kind: 'decree', ops: [], effects: [], narration: '', consequences: [], harsher: [], turn: 1, status: 'applied' }],
    });
    expect(storyFresh(applied)).toBe(false);
    expect(storyNews([applied])).toBe(0);
    // the reply came after the player left
    const unread = sess({ messages: [msg('player'), msg('chronicler')], read: 1 });
    expect(storyFresh(unread)).toBe(true);
    expect(storyNews([unread, applied])).toBe(1);
    // a note alone (the player's own apply) is not news; old saves without `read` count as read
    expect(storyFresh(sess({ messages: [msg('player'), msg('note')], read: 1 }))).toBe(false);
    expect(storyFresh(sess({ messages: [msg('player'), msg('chronicler')] }))).toBe(false);
  });
});
