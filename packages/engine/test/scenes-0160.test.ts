// Spec 0.16.0 cen-1, cen-2 and ia-1: the illustrated scenes, and the chronicler's text coming back as logged actions.
import { describe, expect, it } from 'vitest';
import type { PressText } from '@mp/shared';
import { Ctx, GameHost } from '../src/index';
import { pressMonthly } from '../src/systems/press';
import { scenesMonthly } from '../src/systems/scenes';
import { fresh, run } from './helpers';

describe('cen-1 — scenes', () => {
  it('a war of the player opens one scene; two great moments in one month give one, the greater', () => {
    const s = fresh('scenes-1', 'FRA');
    run(s, 2);
    const ctx = new Ctx(s);
    ctx.chronicle('court', ['FRA'], 'França: casa-se um príncipe.', { wedding: ['a', 'b'] }, 2);
    ctx.chronicle('war.declared', ['FRA', 'SAR'], 'França declara guerra a Sardenha-Piemonte.', { war: 'w' }, 3);
    const before = s.scenes?.length ?? 0;
    scenesMonthly(ctx);
    expect(s.scenes!.length).toBe(before + 1);
    const sc = s.scenes!.at(-1)!;
    expect(sc.kind).toBe('war');
    expect(sc.text).toBeTruthy();
    expect(sc.theme).toBe('embark');
  });

  it('a third party joining a war already under way is not a scene; joining the month the war begins, it is one of its facts', () => {
    const s = fresh('scenes-3', 'FRA');
    run(s, 2);
    const ctx = new Ctx(s);
    const before = s.scenes?.length ?? 0;
    ctx.chronicle('war.declared', ['AUS', 'FRA', 'SAR'], 'Império Austríaco entra na guerra.', { war: 'w' }, 2);
    scenesMonthly(ctx);
    expect(s.scenes?.length ?? 0).toBe(before);
    run(s, 1);
    const ctx2 = new Ctx(s);
    ctx2.chronicle('war.declared', ['FRA', 'SAR'], 'França declara guerra a Sardenha-Piemonte.', { war: 'w2' }, 3);
    ctx2.chronicle('war.declared', ['AUS', 'FRA', 'SAR'], 'Império Austríaco entra na guerra.', { war: 'w2' }, 2);
    scenesMonthly(ctx2);
    expect(s.scenes!.at(-1)!.facts).toEqual(['França declara guerra a Sardenha-Piemonte.', 'Império Austríaco entra na guerra.']);
  });

  it('no scene when the player turns them off', () => {
    const s = fresh('scenes-2', 'FRA');
    run(s, 2);
    s.settings.scenes = false;
    const before = s.scenes?.length ?? 0;
    const ctx = new Ctx(s);
    ctx.chronicle('war.declared', ['FRA', 'SAR'], 'França declara guerra.', {}, 3);
    scenesMonthly(ctx);
    expect(s.scenes?.length ?? 0).toBe(before);
  });
});

describe('ia-1 — the chronicler\'s text comes back as logged actions', () => {
  it('press.text replaces the fallback; a paper left out keeps the engine\'s words; scene.text rewrites a scene', () => {
    const h = new GameHost();
    h.newGame({ seed: 'scenes-ia', playerState: 'FRA' });
    h.state = run(fresh('scenes-ia', 'FRA'), 12);
    pressMonthly(new Ctx(h.state));
    const ed = h.state.states.FRA.press!.editions!.at(-1)!;
    const first = ed.papers[0].paper;
    const text: PressText = { papers: { [first]: { head: 'Manchete do cronista', deck: 'Linha fina.', sections: [], voices: [], ads: [] } } };
    const r = h.act({ type: 'press.text', year: ed.year, text });
    expect(r.ok, r.text).toBe(true);
    const now = h.state.states.FRA.press!.editions!.at(-1)!;
    expect(now.text!.papers[first].head).toBe('Manchete do cronista');
    for (const pe of now.papers) expect(now.text!.papers[pe.paper]).toBeDefined();
    const ctx = new Ctx(h.state);
    ctx.chronicle('war.declared', ['FRA', 'SAR'], 'França declara guerra.', {}, 3);
    scenesMonthly(ctx);
    const sc = h.state.scenes!.at(-1)!;
    expect(h.act({ type: 'scene.text', id: sc.id, title: 'A esquadra parte', text: 'Desde a madrugada o cais estava tomado.' }).ok).toBe(true);
    expect(h.state.scenes!.at(-1)!.fallback).toBe(false);
  });
});
