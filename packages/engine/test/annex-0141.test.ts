// Spec 0.14.1 anx-1: a state gives itself up whole in a crisis only to a power of a close culture, and only under a
// threat from someone else; the demander's own strength is never enough.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost } from '../src/index';
import { annexConsent, oddsOf, raiseStep, targetMove } from '../src/systems/crises';
import { startPlay } from '../src/systems/plays';

function game() {
  const h = new GameHost();
  h.newGame({ seed: 'anx0141-SAR', playerState: 'SAR' });
  const ctx = new Ctx(h.state);
  ctx.s.settings.totalAnnexation = true;
  return ctx;
}
/** nobody but `except` is hostile to `target` */
function calm(ctx: Ctx, target: string, except: string[] = []) {
  for (const x of ctx.liveStates()) if (x !== target && !except.includes(x) && ctx.relation(x, target) < 0) ctx.addRelation(x, target, -ctx.relation(x, target));
}
function crisisMove(ctx: Ctx, by: string, target: string) {
  const play = startPlay(ctx, by, target, { kind: 'conquer', by, target, annex: true })!;
  expect(play).toBeTruthy();
  raiseStep(ctx, play);
  return { play, move: targetMove(ctx, play) };
}

describe('anx-1 — annexation in a crisis', () => {
  it('a minor faced with a far stronger power of another culture never yields, threatened or not', () => {
    const ctx = game();
    calm(ctx, 'BAD', ['BAV']);
    ctx.addRelation('BAV', 'BAD', -60 - ctx.relation('BAV', 'BAD'));
    ctx.s.states.BAD.army.size = 1;
    const c = annexConsent(ctx, 'FRA', 'BAD');
    expect(c.kin).toBe(false);
    expect(c.threat).toBe('BAV');
    expect(c.ok).toBe(false);
    expect(crisisMove(ctx, 'FRA', 'BAD').move).toBe('hold');
  });

  it('with a close culture but no threat from a third party, it does not yield: the demander is not the threat', () => {
    const ctx = game();
    calm(ctx, 'BAD');
    ctx.s.states.BAD.army.size = 1;
    ctx.addRelation('PRU', 'BAD', -80 - ctx.relation('PRU', 'BAD'));
    const c = annexConsent(ctx, 'PRU', 'BAD');
    expect(c.kin).toBe(true);
    expect(c.threat).toBeNull();
    expect(crisisMove(ctx, 'PRU', 'BAD').move).toBe('hold');
  });

  it('with a close culture and a hostile, stronger neighbour, it yields once the odds pass annexYield', () => {
    const ctx = game();
    calm(ctx, 'BAD', ['FRA']);
    ctx.addRelation('FRA', 'BAD', -60 - ctx.relation('FRA', 'BAD'));
    const c = annexConsent(ctx, 'PRU', 'BAD');
    expect(c).toEqual({ kin: true, threat: 'FRA', ok: true });
    // a tiny army: the odds pass annexYield (before 0.14.1 that alone made it yield)
    ctx.s.states.BAD.army.size = 1;
    const { play } = crisisMove(ctx, 'PRU', 'BAD');
    play.def = ['BAD']; // alone: nobody stands by it
    play.protector = undefined;
    ctx.s.states.PRU.army.size *= 20; // overwhelming
    expect(oddsOf(ctx, play)).toBeGreaterThan(ctx.bal.crises.annexYield);
    expect(targetMove(ctx, play)).toBe('concede');
    // the same play with the threat gone: it holds
    calm(ctx, 'BAD');
    expect(targetMove(ctx, play)).toBe('hold');
  });

  it('a war with someone else counts as a threat', () => {
    const ctx = game();
    calm(ctx, 'SAX');
    expect(annexConsent(ctx, 'PRU', 'SAX').threat).toBeNull();
    ctx.s.wars.wx = { id: 'wx', attackers: ['BAV'], defenders: ['SAX'], leaders: ['BAV', 'SAX'] } as never;
    ctx.warsChanged();
    expect(annexConsent(ctx, 'PRU', 'SAX')).toMatchObject({ kin: true, threat: 'BAV', ok: true });
  });
});
