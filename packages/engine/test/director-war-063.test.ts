// spec 0.6.3: the Director reads the casus belli and war goals, and an alias is normalized instead of refused; a
// counter-revolution restores the deposed regime; refusals read in Portuguese; a party may be founded without a base.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, applyEffects, concludePeace, startWar, worldIndex } from '../src/index';
import { compileEffects, dslErrorPt } from '../src/rules/compile';
import { deposedRegime, setGovernment } from '../src/systems/politics';
import { desiredTerms, peaceOptions } from '../src/systems/war';
import { previewIntervention } from '../src/systems/intervention';
import { normalizeCbType, normalizeWarGoal } from '@mp/shared';

function game(player = 'ESP') {
  const h = new GameHost();
  h.newGame({ seed: `w063-${player}`, playerState: player });
  return { h, s: h.state, ctx: new Ctx(h.state) };
}

describe('the Director names a casus belli or a war goal', () => {
  it('"regime" as a casus belli is the counter-revolution; "conquest" is the conquer goal; nonsense stays refused', () => {
    expect(normalizeCbType('regime')).toBe('counter_revolution');
    expect(normalizeCbType('restoration')).toBe('counter_revolution');
    expect(normalizeWarGoal('conquest')).toBe('conquer');
    expect(normalizeWarGoal('restoration')).toBe('regime');
    expect(normalizeCbType('banana')).toBeUndefined();
    const { s, ctx } = game();
    expect(() => compileEffects([['diplo.grantCb', 'ESP', 'NGR', 'regime', 24]], worldIndex(ctx), { director: true })).not.toThrow();
    applyEffects([['diplo.grantCb', 'ESP', 'NGR', 'regime', 24]], ctx, 'ESP', {}, { source: 'director' } as never);
    expect(s.diplomacy.casusBelli.some((c) => c.from === 'ESP' && c.to === 'NGR' && c.type === 'counter_revolution')).toBe(true);
  });

  it('the Intervention keeps the consequence; an unknown value is refused in Portuguese', () => {
    const { s } = game();
    const ok = previewIntervention(s, {
      mode: 'decree',
      request: 'guerra',
      narration: '',
      ops: [],
      effects: [],
      consequences: [
        {
          kind: 'opportunity',
          title: 'A expedição contra o regime de Palenque',
          text: 'Madri pode intervir em Bogotá.',
          anchors: ['NGR'],
          choices: [
            { id: 'go', label: 'Declarar guerra', effects: [['diplo.grantCb', 'ESP', 'NGR', 'regime', 24]] },
            { id: 'no', label: 'Não ir à guerra', effects: [] },
          ],
        },
      ],
    } as never);
    expect(ok.consequences[0].invalid).toBeUndefined();
    expect(dslErrorPt('Unknown CB type "banana"', 'bad_enum')).toBe('motivo de guerra que o jogo não conhece (banana)');
    expect(dslErrorPt('Province PROV_X not found', 'unknown_id')).toBe('província que não existe no mundo');
    expect(dslErrorPt('state.relations expects 2 arguments', 'bad_arity')).not.toMatch(/[a-z]+\.[a-z]+|expects/);
  });

  it('a party without a base takes its ideology’s usual base', () => {
    const { s, ctx } = game();
    const eff = [['party.found', 'MEX', { name: 'Partido Hispanista', ideology: 'conservative' }]];
    expect(() => compileEffects(eff, worldIndex(ctx), { director: true })).not.toThrow();
    applyEffects(eff, ctx, 'ESP', {}, { source: 'director' } as never);
    const p = s.states.MEX.politics!.parties.find((x) => x.name === 'Partido Hispanista')!;
    expect(p).toBeDefined();
    expect(Object.keys(p.base).length).toBeGreaterThan(0);
  });
});

describe('a counter-revolution restores the deposed regime', () => {
  it('the coup is remembered; the war for the regime offers and imposes its restoration', () => {
    const { s, ctx } = game();
    const before = s.states.NGR.government;
    setGovernment(ctx, 'NGR', 'dictatorship', 'golpe militar');
    expect(deposedRegime(ctx, 'NGR')).toMatchObject({ government: before });
    const w = startWar(ctx, 'ESP', 'NGR', { kind: 'regime', by: 'ESP', target: 'NGR' }, 'counter_revolution', true);
    w.warScore = 80;
    expect(peaceOptions(ctx, w, 'ESP')!.restore.map((r) => r.state)).toContain('NGR');
    expect(desiredTerms(ctx, w, 'att', 80)).toContainEqual({ kind: 'restore', state: 'NGR' });
    concludePeace(ctx, w, [{ kind: 'restore', state: 'NGR' }], 'att');
    expect(s.states.NGR.government).toBe(before);
    expect(deposedRegime(ctx, 'NGR')).toBeNull();
  });
});
