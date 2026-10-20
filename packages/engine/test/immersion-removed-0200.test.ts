// 0.20.0: the newspapers, the common lives, the emigrants' letters and the yearly chapter of the Anais are gone. A save
// from before (with their state and the chapter's model choice) opens without them and plays on.
import { describe, expect, it } from 'vitest';
import { deserialize, serialize, stepInPlace } from '../src/index';
import { fresh, run } from './helpers';

describe('0.20.0 — a save with the yearly immersion opens without it', () => {
  it('drops the papers, the lives, the letters, the chain factors, the chapters and the chapter model', () => {
    const s = run(fresh('removed-0200', 'FRA'), 2);
    const old = JSON.parse(JSON.stringify(serialize(s))) as { state: Record<string, unknown> & { states: Record<string, Record<string, unknown>>; chronicle: Record<string, unknown>[]; settings: { models: Record<string, unknown> } } };
    const st = old.state;
    st.lives = [{ id: 'life_1', role: 'poor' }];
    st.letters = [{ id: 'let_1', year: 1840, kind: 'emigrant', from: 'x', to: 'y', tone: 1 }];
    st.chain = { 'USA|FRA': 1.04 };
    st.states.FRA.press = { papers: [{ id: 'FRA.paper.x' }], leanMods: [{ party: 'p', type: 'workers', value: 0.1, until: 99 }] };
    (st.states.FRA.court as { mods: unknown[] }).mods.push({ key: 'press:FRA.paper.x', text: 'Jornal', value: 3, turn: 1, until: 99 }, { key: 'war:won', text: 'Vitória', value: 2, turn: 1, until: 99 });
    st.chronicle.push({ date: { year: 1840, month: 12 }, turn: 1, kind: 'chapter', actors: [], summaryTemplate: 'chapter', data: {}, text: '1840', prose: 'Capítulo.', importance: 1 });
    st.settings.models.chronicle = 'claude-opus-5-5';
    const g = deserialize(old);
    const any = g as unknown as Record<string, unknown>;
    expect(any.lives).toBeUndefined();
    expect(any.letters).toBeUndefined();
    expect(any.chain).toBeUndefined();
    expect((g.states.FRA as unknown as Record<string, unknown>).press).toBeUndefined();
    expect(g.states.FRA.court!.mods.map((m) => m.key)).toContain('war:won');
    expect(g.states.FRA.court!.mods.some((m) => m.key.startsWith('press:'))).toBe(false);
    expect(g.chronicle.some((e) => (e.kind as string) === 'chapter')).toBe(false);
    expect(g.settings.models).not.toHaveProperty('chronicle');
    for (let i = 0; i < 12; i++) stepInPlace(g);
    expect(g.meta.turn).toBe(s.meta.turn + 12);
  });
});
