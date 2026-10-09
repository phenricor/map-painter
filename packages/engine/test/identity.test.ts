// State identity (docs/03 § 3.8): short and official names that follow the regime, real flags with variants, and
// composed flags for special cases.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, applyEditorOp, composedFlag, deserialize, flagOf, flagSpecString, parseFlagSpec, serialize, setGovernment } from '../src/index';

describe('state identity', () => {
  it('short names for the map, official names that follow the regime', () => {
    const h = new GameHost();
    h.newGame({ seed: 'id-names', playerState: 'BRA' });
    const ctx = new Ctx(h.state);
    expect(h.state.states.BRA.shortName).toBe('Brasil');
    expect(h.state.states.HAM.shortName).toBe('Hamburgo');
    expect(h.state.states.BRA.name).toBe('Império do Brasil');
    setGovernment(ctx, 'BRA', 'republic', 'teste');
    expect(h.state.states.BRA.name).toBe('Estados Unidos do Brasil');
    setGovernment(ctx, 'BRA', 'constitutional_monarchy', 'teste');
    expect(h.state.states.BRA.name).toBe('Império do Brasil');
    // without a table entry: a republic of the short name
    setGovernment(ctx, 'BAD', 'republic', 'teste');
    expect(h.state.states.BAD.name).toBe('República de Baden');
  });

  it('flags: the real one, its variant by regime, and a composed one when there is none', () => {
    const h = new GameHost();
    h.newGame({ seed: 'id-flags', playerState: 'BRA' });
    const ctx = new Ctx(h.state);
    const keys = ctx.content.flags.keys;
    if (keys.includes('BRA')) expect(flagOf(ctx, 'BRA')).toEqual({ key: 'BRA' });
    setGovernment(ctx, 'BRA', 'republic', 'teste');
    if (keys.includes('BRA@republic')) expect(flagOf(ctx, 'BRA')).toEqual({ key: 'BRA@republic' });
    // a state with no real flag flies a composed one, the same every time
    const comanche = flagOf(ctx, 'COM');
    expect('spec' in comanche).toBe(true);
    expect(flagOf(ctx, 'COM')).toEqual(comanche);
    expect(parseFlagSpec((comanche as { spec: string }).spec)).not.toBeNull();
    expect(parseFlagSpec(flagSpecString(composedFlag('XYZ', '#336699')))).not.toBeNull();
    expect(parseFlagSpec('tri_v:#ff0000,#zzzzzz')).toBeNull();
  });

  it('the Intervention renames and re-flags; a hand-picked name survives regime changes', () => {
    const h = new GameHost();
    h.newGame({ seed: 'id-edit', playerState: 'BRA' });
    const s = h.state;
    expect(applyEditorOp(new Ctx(s), { op: 'state_identity', state: 'BRA', name: 'República Rio-Grandense', shortName: 'Rio Grande', flag: 'tri_h:#00843d,#ffcc00,#cc0000:star' })).toBeNull();
    expect(s.states.BRA.shortName).toBe('Rio Grande');
    expect(flagOf(new Ctx(s), 'BRA')).toEqual({ spec: 'tri_h:#00843d,#ffcc00,#cc0000:star' });
    setGovernment(new Ctx(s), 'BRA', 'republic', 'teste');
    expect(s.states.BRA.name).toBe('República Rio-Grandense');
    expect(applyEditorOp(new Ctx(s), { op: 'state_identity', state: 'BRA', flag: 'not a flag' })).toMatch(/inválida/);
  });

  it('a save from before short names (v5) gets them', () => {
    const h = new GameHost();
    h.newGame({ seed: 'id-save', playerState: 'BRA' });
    const old = JSON.parse(JSON.stringify(h.state));
    for (const id of Object.keys(old.states)) delete old.states[id].shortName;
    old.meta.version = 5;
    const back = deserialize({ format: 'map-painter-save', version: 5, state: old });
    expect(back.meta.version).toBe(6);
    expect(back.states.BRA.shortName).toBe('Brasil');
    expect(serialize(back).version).toBe(6);
  });
});
