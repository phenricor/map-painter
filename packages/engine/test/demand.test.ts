// "Exigir o quê?" (docs/specs/0.4.2): before a demand is made the player sees what it asks and what each answer
// brings, may pick up to three provinces it can hold, and the text the target reads is the one previewed.
import { describe, expect, it } from 'vitest';
import { setBalanceOverride } from '../src/balance';
import { Ctx, GameHost, canHold, playPreview } from '../src/index';
import { playerAmbition } from './helpers';

describe('demand preview', () => {
  it('the previewed demand is the one the target and the powers read', () => {
    const h = new GameHost();
    h.newGame({ seed: 'dem-same', playerState: 'ESP' });
    const goal = { kind: 'conquer' as const, by: 'ESP', target: 'POR' };
    const p = playPreview(new Ctx(h.state), 'ESP', 'POR', goal);
    expect(h.act({ type: 'play.start', target: 'POR', goal }).ok).toBe(true);
    const play = h.state.diplomacy.plays!.find((x) => x.by === 'ESP' && x.target === 'POR')!;
    expect(play.demand).toBe(p.demand);
    expect(h.state.chronicle.at(-1)!.text + JSON.stringify(h.state.chronicle.slice(-4))).toContain(p.demand);
  });

  // spec 0.10.0 cri-1b: with crises the selection has no cap (its weight prices it); without them, at most three
  it('chosen provinces are respected: only the target’s, only what can be held, at most three (crises off)', () => {
    setBalanceOverride({ features: { crises: false } });
    const h = new GameHost();
    h.newGame({ seed: 'dem-pick', playerState: 'ESP' });
    const ctx = new Ctx(h.state);
    const holdable = ctx.provincesOf('POR').filter((p) => canHold(ctx, p, 'ESP'));
    expect(holdable.length).toBeGreaterThanOrEqual(2);
    const far = ctx.provincesOf('POR').find((p) => !canHold(ctx, p, 'ESP'));
    const picks = [...holdable.slice(0, 4), ...(far ? [far] : []), 'PROV_MADRID'];
    const p = playPreview(ctx, 'ESP', 'POR', { kind: 'conquer', by: 'ESP', target: 'POR', provinces: picks });
    const sel = p.candidates.filter((c) => c.selected).map((c) => c.id);
    expect(sel.length).toBeLessThanOrEqual(3);
    expect(sel.every((id) => holdable.includes(id))).toBe(true);
    expect(p.demand).toContain(ctx.provinceName(holdable[0]));
    expect(h.act({ type: 'play.start', target: 'POR', goal: { kind: 'conquer', by: 'ESP', target: 'POR', provinces: [holdable[1]] } }).ok).toBe(true);
    expect(h.state.diplomacy.plays!.at(-1)!.demand).toBe(`a cessão de ${ctx.provinceName(holdable[1])}`);
    setBalanceOverride({});
  });

  it('when nothing can be held, it says so and names the indemnity instead of switching silently', () => {
    const h = new GameHost();
    h.newGame({ seed: 'dem-none', playerState: 'ESP' });
    const ctx = new Ctx(h.state);
    const p = playPreview(ctx, 'ESP', 'POR', { kind: 'conquer', by: 'ESP', target: 'POR', provinces: [] });
    // no pick and no cores/ambition targets: falls back to money, with the amount and the reason
    if (!p.candidates.some((c) => c.selected)) {
      expect(p.demand).toMatch(/uma indenização de \d+/);
      expect(p.note).toBeTruthy();
    }
    // a target with nothing in reach
    const farTarget = ctx.liveStates().find((x) => x !== 'ESP' && !h.state.states[x].flags.native && ctx.provincesOf(x).length > 0 && ctx.provincesOf(x).every((pid) => !canHold(ctx, pid, 'ESP')))!;
    const q = playPreview(ctx, 'ESP', farTarget, { kind: 'conquer', by: 'ESP', target: farTarget });
    expect(q.candidates).toHaveLength(0);
    expect(q.note).toMatch(/não consegue segurar nenhuma província/);
    expect(q.demand).toMatch(/uma indenização de \d+/);
  });

  it('the player’s ambition targets count (pre-picked), as they do for the AI', () => {
    const h = new GameHost();
    h.newGame({ seed: 'dem-amb', playerState: 'SAR' });
    expect(h.act({ type: 'ambition.set', ambition: playerAmbition(h.state, 'SAR') }).ok).toBe(true);
    const ctx = new Ctx(h.state);
    const amb = ctx.content.ambitions.find((a) => a.id === h.state.ambitions.player.find((x) => x.status === 'active')!.id)!;
    const targets = (amb.targets ?? []).map((p) => ctx.resolveProvince(p));
    const owner = targets.map((p) => h.state.provinces[p]?.owner).find((o) => o && o !== 'SAR' && targets.some((t) => h.state.provinces[t]?.owner === o && canHold(ctx, t, 'SAR')));
    expect(owner).toBeTruthy();
    const p = playPreview(ctx, 'SAR', owner!, { kind: 'conquer', by: 'SAR', target: owner! });
    expect(p.candidates.some((c) => c.wanted && c.selected)).toBe(true);
  });

  it('what yielding brings is spelled out for each goal', () => {
    const h = new GameHost();
    h.newGame({ seed: 'dem-yield', playerState: 'ESP' });
    const ctx = new Ctx(h.state);
    expect(playPreview(ctx, 'ESP', 'POR', { kind: 'humiliate', by: 'ESP', target: 'POR' }).yields.join(' ')).toMatch(/indenização de \d+.*desculpas/);
    expect(playPreview(ctx, 'ESP', 'POR', { kind: 'vassalize', by: 'ESP', target: 'POR' }).yields[0]).toMatch(/protetorado/);
    expect(playPreview(ctx, 'ESP', 'POR', { kind: 'conquer', by: 'ESP', target: 'POR' }).yields.join(' ')).toMatch(/trégua de 5 anos/);
  });
});
