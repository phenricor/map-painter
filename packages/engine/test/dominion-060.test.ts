// spec 0.6.0 blk-9/10: the formable spirit and the negotiated dominion.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, blocsOf, grantDominion, peoplesIn, releaseOutlook, rungOf, syncBlocs, tributeShare } from '../src/index';

describe('blk-9 peoples with a possible state', () => {
  it('Spain holds the Filipinos, the Catalans and the Cubans; Catalonia is part of the realm\'s home', () => {
    const h = new GameHost();
    h.newGame({ seed: 'dom-peoples', playerState: 'ESP' });
    const ps = peoplesIn(new Ctx(h.state), 'ESP');
    const by = Object.fromEntries(ps.map((p) => [p.nation, p]));
    expect(by.philippines?.provinces.length).toBe(19);
    expect(by.philippines?.heartland).toBe(false);
    expect(by.catalonia?.heartland).toBe(true);
    expect(by.cuba?.provinces.length).toBe(3);
  });
});

describe('blk-10 the negotiated dominion', () => {
  it('Spain grants the Philippines a dominion: a state with the 19 provinces, in the Spanish empire, paying tribute', () => {
    const h = new GameHost();
    h.newGame({ seed: 'dom-grant', playerState: 'ESP' });
    const ctx = new Ctx(h.state);
    const r = grantDominion(ctx, 'ESP', 'philippines', 'dominion', 0.05);
    expect(r.ok).toBe(true);
    const PHI = h.state.states[r.state!];
    expect(ctx.provincesOf(r.state!).length).toBe(19);
    expect(PHI.overlord).toBe('ESP');
    expect(rungOf(ctx, r.state!)).toBe('dominion');
    expect(tributeShare(ctx, r.state!)).toBe(0.05);
    ctx.invalidate();
    syncBlocs(ctx);
    expect(blocsOf(ctx, r.state!).empire?.leader).toBe('ESP');
  });

  it('a worse offer (a tighter rung, a tribute above their limit) has a lower chance; a refused offer waits', () => {
    const h = new GameHost();
    h.newGame({ seed: 'dom-offer', playerState: 'ESP' });
    const ctx = new Ctx(h.state);
    const fair = releaseOutlook(ctx, 'ESP', 'philippines', 'dominion', 0.02);
    const tight = releaseOutlook(ctx, 'ESP', 'philippines', 'vassal', 0.3);
    expect(fair.blocked).toBeNull();
    expect(tight.chance).toBeLessThan(fair.chance);
    expect(tight.reasons.some((x) => /tributo acima/.test(x.text))).toBe(true);
    // a refusal is remembered for 12 months
    h.state.worldFlags['release_refused:philippines:ESP'] = h.state.meta.turn;
    expect(releaseOutlook(ctx, 'ESP', 'philippines', 'dominion', 0.02).blocked).toMatch(/nova oferta em 12/);
  });

  it('the offer is a logged action: refused or granted, it replays', () => {
    const h = new GameHost();
    h.newGame({ seed: 'dom-act', playerState: 'ESP' });
    const r = h.act({ type: 'empire.release', nation: 'philippines', rung: 'dominion', tribute: 0.02 });
    expect(typeof r.ok).toBe('boolean');
    expect(r.ok ? !!h.state.states.PHI : h.state.worldFlags['release_refused:philippines:ESP'] !== undefined).toBe(true);
  });
});
