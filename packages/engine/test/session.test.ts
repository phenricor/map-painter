// Spec 0.5.0 § 7 (session and interface): what the engine owes the screens — the exile that keeps the chronicle
// going and lets the player take another throne (ui-8), the "Mobilizar" hint of the bottom bar (ui-barra) and the
// chronicle line of every audience (ui-audiencias).
import { describe, expect, it } from 'vitest';
import { GameHost, verifyReplay, topBar } from '../src/index';

function lose(seed: string): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: 'SAR' });
  expect(h.editor({ op: 'dissolve_state', state: 'SAR', to: 'AUS' })).toBeNull();
  return h;
}

describe('ui-8: losing the state', () => {
  it('the continuity event comes first; "exile" turns on the observer, which the top bar shows', () => {
    const h = lose('session-exile');
    if (!h.state.pendingEvents.some((p) => p.event.id === 'system.continuity')) h.advance(1);
    const ev = h.state.pendingEvents.find((p) => p.event.id === 'system.continuity');
    expect(ev).toBeTruthy();
    expect(topBar(h.state).gameOver).toBe(true);
    expect(topBar(h.state).observer).toBe(false);
    expect(h.act({ type: 'event.choose', uid: ev!.uid, choiceId: 'exile' }).ok).toBe(true);
    expect(topBar(h.state).observer).toBe(true);
  });

  it('in exile the yearly chapter still asks the AI for its prose', () => {
    const h = lose('session-chapter');
    if (!h.state.pendingEvents.some((p) => p.event.id === 'system.continuity')) h.advance(1);
    const ev = h.state.pendingEvents.find((p) => p.event.id === 'system.continuity')!;
    h.act({ type: 'event.choose', uid: ev.uid, choiceId: 'exile' });
    h.act({ type: 'llm.available', on: true });
    let asked = false;
    for (let m = 0; m < 13 && !asked; m++) asked = h.advance(1).llmRequests.some((r) => r.fn === 'chronicle.chapter');
    expect(asked).toBe(true);
  });

  it('"Assumir outro Estado" is a logged action: refused while the state lives, then switches and replays', () => {
    const live = new GameHost();
    live.newGame({ seed: 'session-switch-live', playerState: 'SAR' });
    const no = live.act({ type: 'player.switch', state: 'FRA' });
    expect(no.ok).toBe(false);
    expect(live.state.meta.playerState).toBe('SAR');

    const h = lose('session-switch');
    if (!h.state.pendingEvents.some((p) => p.event.id === 'system.continuity')) h.advance(1);
    const ev = h.state.pendingEvents.find((p) => p.event.id === 'system.continuity')!;
    h.act({ type: 'event.choose', uid: ev.uid, choiceId: 'exile' });
    h.advance(1);
    expect(h.act({ type: 'player.switch', state: 'SAR' }).ok).toBe(false); // gone
    const r = h.act({ type: 'player.switch', state: 'POR' });
    expect(r.ok).toBe(true);
    expect(r.text).toMatch(/Portugal/);
    expect(h.state.meta.playerState).toBe('POR');
    expect(h.state.meta.observer).toBe(false);
    expect(topBar(h.state).gameOver).toBe(false);
    expect(h.state.chronicle.some((c) => c.kind === 'regime.change' && c.actors.includes('POR'))).toBe(true);
    h.advance(2);
    expect(verifyReplay(h.state).ok).toBe(true);
  });
});

describe('ui-barra: Mobilizar', () => {
  it('the top bar says when an enemy is mobilized and the player is not', () => {
    const h = new GameHost();
    h.newGame({ seed: 'session-mob', playerState: 'SAR' });
    const s = h.state;
    expect(topBar(s).enemyMobilized).toBe(false);
    const model = Object.values(s.wars)[0];
    expect(model).toBeTruthy(); // 1840 starts with wars running
    s.wars.wtest = { ...structuredClone(model), id: 'wtest', attackers: ['AUS'], defenders: ['SAR'], theaters: [], seas: [] };
    s.states.AUS.army.mobilized = true;
    s.states.SAR.army.mobilized = false;
    expect(topBar(s).enemyMobilized).toBe(true);
    s.states.SAR.army.mobilized = true;
    expect(topBar(s).enemyMobilized).toBe(false);
  });
});

describe('ui-audiencias: the chronicle keeps the outcome', () => {
  it('an audience ended without a deal writes one chronicle line', () => {
    const h = new GameHost();
    h.newGame({ seed: 'session-aud', playerState: 'SAR' });
    const before = h.state.chronicle.length;
    const r = h.act({ type: 'audience.apply', target: 'FRA', topic: 'alliance', delta: 0, argumentTags: [], mood: 'neutral', params: {} });
    expect(r.ok).toBe(true);
    const line = h.state.chronicle.slice(before).find((c) => c.kind === 'news' && c.actors.includes('FRA'));
    expect(line?.text).toMatch(/Audiência com França \(propor aliança\): terminou sem acordo/);
    expect(line?.importance).toBe(2);
  });
});
