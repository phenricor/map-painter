// spec 0.8.0 amb-1..amb-3: the road to an ambition — one test per kind of step, the content roads, the derived road,
// the LLM road validated with invalid steps dropped, and the road never touching the milestones' progress.
import { describe, expect, it } from 'vitest';
import type { Ambition, PathStep } from '@mp/shared';
import { Ctx, GameHost } from '../src/index';
import { derivePath, evaluatePath, pathOf, validatePath } from '../src/systems/road';
import { lawLevel } from '../src/systems/factions';
import { knownTechs } from '../src/systems/research';
import { playerAmbition } from './helpers';

function game(player = 'GBR') {
  const h = new GameHost();
  h.newGame({ seed: `road080-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}
const one = (ctx: Ctx, id: string, step: PathStep) => evaluatePath(ctx, id, [step])[0];

describe('amb-1 every kind of step', () => {
  it('law: at or above the level, or at most with atMost; the opponents are named', () => {
    const { ctx } = game();
    const cur = lawLevel(ctx, 'GBR', 'suffrage');
    expect(one(ctx, 'GBR', { kind: 'law', law: 'suffrage', level: cur }).done).toBe(true);
    const up = one(ctx, 'GBR', { kind: 'law', law: 'suffrage', level: Math.min(3, cur + 1) });
    if (cur < 3) {
      expect(up.done).toBe(false);
      expect(up.screen).toBe('laws');
    }
    expect(one(ctx, 'GBR', { kind: 'law', law: 'suffrage', level: cur, atMost: true }).done).toBe(true);
  });

  it('group: by the clout of the strongest group of that type', () => {
    const { ctx, s } = game();
    const g = s.states.GBR.politics!.groups.find((x) => x.type === 'industry')!;
    expect(one(ctx, 'GBR', { kind: 'group', group: 'industry', clout: Math.max(1, Math.floor(g.clout)) }).done).toBe(true);
    expect(one(ctx, 'GBR', { kind: 'group', group: 'industry', clout: 100 }).done).toBe(false);
  });

  it('tech: known or not', () => {
    const { ctx } = game();
    const known = [...knownTechs(ctx, 'GBR')][0];
    const unknown = ctx.content.techs.find((t) => !knownTechs(ctx, 'GBR').has(t.id))!;
    expect(one(ctx, 'GBR', { kind: 'tech', tech: known }).done).toBe(true);
    expect(one(ctx, 'GBR', { kind: 'tech', tech: unknown.id }).done).toBe(false);
  });

  it('tie: an alliance with any of the states', () => {
    const { ctx, s } = game();
    const other = ctx.liveStates().find((x) => x !== 'GBR' && !ctx.hasTreaty('GBR', x, 'alliance'))!;
    const step: PathStep = { kind: 'tie', anyOf: [other], tie: 'alliance' };
    expect(one(ctx, 'GBR', step).done).toBe(false);
    s.diplomacy.treaties.push({ id: 'T_TEST', type: 'alliance', members: ['GBR', other], started: { ...s.meta.date } });
    expect(one(new Ctx(s), 'GBR', step).done).toBe(true);
  });

  it('build: counts the works standing', () => {
    const { ctx, s } = game();
    const step: PathStep = { kind: 'build', investment: 'barracks', count: 1 };
    expect(one(ctx, 'GBR', step).now).toBe('0/1');
    const p = ctx.provincesOf('GBR')[0];
    s.provinces[p].barracks = 1;
    expect(one(new Ctx(s), 'GBR', step).done).toBe(true);
  });
});

describe('amb-2 who writes the road', () => {
  it('the eight great powers of 1840 have a hand-written road in the content', () => {
    const { ctx } = game();
    for (const id of ['GBR', 'FRA', 'RUS', 'PRU', 'AUS', 'ESP', 'OTT', 'SAR']) {
      const def = ctx.content.ambitions.filter((a) => a.state === id);
      expect(def.some((a) => (a.path?.length ?? 0) > 0), id).toBe(true);
    }
  });

  it('a road is derived from the themes when none is given; deterministic', () => {
    const { ctx } = game('FRA');
    const amb = { owner: 'FRA', themes: ['reform', 'industrialization', 'naval'] } as Pick<Ambition, 'owner' | 'themes'>;
    const a = derivePath(ctx, amb);
    expect(a.length).toBeGreaterThan(0);
    expect(derivePath(ctx, amb)).toEqual(a);
    expect(a.some((x) => x.kind === 'build' && x.investment === 'railway')).toBe(true);
  });

  it('an LLM road with an invalid step comes in without it, the drop recorded', () => {
    const { h, s, ctx } = game();
    const v = validatePath(ctx, [
      { kind: 'law', law: 'suffrage', level: 2 },
      { kind: 'tech', tech: 'NOT_A_TECH' },
      { kind: 'build', investment: 'naval_base', count: 2 },
    ]);
    expect(v.path).toHaveLength(2);
    expect(v.dropped).toHaveLength(1);
    const amb = { ...playerAmbition(s, 'GBR'), path: [{ kind: 'law', law: 'suffrage', level: 2 }, { kind: 'tie', anyOf: ['NOWHERE'], tie: 'alliance' }] as PathStep[] };
    expect(h.act({ type: 'ambition.set', ambition: amb }).ok).toBe(true);
    const active = h.state.ambitions.player.filter((a) => a.status === 'active').at(-1)!;
    expect(active.path).toEqual([{ kind: 'law', law: 'suffrage', level: 2 }]);
    expect(pathOf(new Ctx(h.state), active)).toHaveLength(1);
  });

  it('the road never changes the milestones or the progress', () => {
    const { h, s } = game();
    const base = playerAmbition(s, 'GBR');
    const a = new GameHost();
    a.newGame({ seed: 'road080-GBR', playerState: 'GBR' });
    expect(h.act({ type: 'ambition.set', ambition: { ...base, path: [{ kind: 'law', law: 'suffrage', level: 3 }] } }).ok).toBe(true);
    expect(a.act({ type: 'ambition.set', ambition: base }).ok).toBe(true);
    const p1 = h.state.ambitions.player.at(-1)!;
    const p2 = a.state.ambitions.player.at(-1)!;
    expect(p1.milestones).toEqual(p2.milestones);
    expect(p1.progress).toBe(p2.progress);
  });
});
