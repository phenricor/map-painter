// Spec 0.10.0 opi-4, riv-6 and the new content: the press pushes opinion and may open a crisis with the declared
// rival; the American Civil War, the cotton famine, Suez, 1857 and the colonial scandal are scripted.
import { describe, expect, it } from 'vitest';
import { Ctx } from '../src/index';
import { applyEffects } from '../src/rules/effects';
import { bindingsFor } from '../src/systems/events';
import { opinionOf } from '../src/systems/opinion';
import { loadContent } from '@mp/content';
import { fresh } from './helpers';

describe('opi-4 — the press', () => {
  it('state.opinion moves the public opinion; the press events name the declared rival', () => {
    const s = fresh('opi-4', 'FRA');
    const ctx = new Ctx(s);
    const before = opinionOf(ctx, 'FRA');
    applyEffects([['state.opinion', 10]], ctx, 'FRA', bindingsFor(ctx, 'FRA'), { source: 'scripted' } as never);
    expect(opinionOf(new Ctx(s), 'FRA')).toBeGreaterThan(before);
    const ev = loadContent().events.find((e) => e.id === 'scripted.press_consul')!;
    expect(JSON.stringify(ev.trigger)).toContain('$RIVAL');
  });
});

describe('the new content of 0.10.0', () => {
  it('the events load: the American Civil War, the cotton famine, Suez, 1857, the colonial report', () => {
    const ids = new Set(loadContent().events.map((e) => e.id));
    for (const id of ['scripted.us_secession', 'scripted.cotton_famine', 'scripted.suez_concession', 'scripted.suez_opening', 'scripted.suez_shares', 'scripted.indian_rebellion_1857', 'scripted.government_of_india', 'scripted.congo_report', 'scripted.press_consul', 'scripted.press_telegram']) expect(ids.has(id), id).toBe(true);
  });

  it('choosing the Union raises the Confederacy in arms', () => {
    const s = fresh('acw', 'SAR');
    const ctx = new Ctx(s);
    const ev = loadContent().events.find((e) => e.id === 'scripted.us_secession')!;
    const union = ev.choices.find((c) => c.id === 'union')!;
    applyEffects(union.effects as unknown[], ctx, 'USA', bindingsFor(ctx, 'USA'), { source: 'scripted' } as never);
    expect(s.states.USA.flags.union_crisis).toBeDefined();
    expect(Object.values(s.wars).some((w) => w.civil && (w.attackers.includes('USA') || w.defenders.includes('USA')))).toBe(true);
  });
});
