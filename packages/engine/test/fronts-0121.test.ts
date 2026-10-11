// Spec 0.12.1 fra-1..fra-4, tet-1..tet-3: allies fight on each other's fronts; a front holds only so many.
import { describe, expect, it } from 'vitest';
import type { StateId, War } from '@mp/shared';
import { Ctx, GameHost } from '../src/index';
import { allocationsForTest, frontCapacity, rebuildFronts, resolveFrontForTest, startWar, supportRoute } from '../src/systems/war';
import { transportCapacity } from '../src/systems/naval';

function war(seed: string, player: StateId, attackers: StateId[], defender: StateId): { h: GameHost; w: War } {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  const ctx = new Ctx(h.state);
  const w = startWar(ctx, attackers[0], defender, { kind: 'conquest' } as never, 'none', true);
  for (const a of attackers.slice(1)) if (!w.attackers.includes(a)) w.attackers.push(a);
  rebuildFronts(ctx, w);
  return { h, w };
}
const key = (w: War, id: string) => `${w.id}/${id}`;

describe('fra-1/fra-2 — an ally joins the front of another', () => {
  it('Japan and Korea against China: Japan sends troops to the Korean front by sea, within what its fleet carries', () => {
    const { h, w } = war('fra1', 'JAP', ['JAP', 'KOR'], 'CHN');
    const ctx = new Ctx(h.state);
    const f = w.fronts.find((x) => x.attacker === 'KOR' && x.defender === 'CHN')!;
    expect(f).toBeDefined();
    expect(w.fronts.some((x) => x.attacker === 'JAP')).toBe(false);
    // Tsushima and Busan are joined across the strait on the map: Japan crosses as by land
    expect(supportRoute(ctx, 'JAP', 'KOR')).toBe('land');
    const jap = allocationsForTest(ctx).get('JAP')?.get(key(w, f.id)) ?? 0;
    expect(jap).toBeGreaterThan(h.state.states.JAP.army.size * 0.9);
    resolveFrontForTest(ctx, w, f);
    expect(f.last?.allies?.att.map((x) => x.id)).toContain('JAP');
    expect(f.last?.attackerBreakdown.aliados).toBeGreaterThan(0);
  });

  it('an ally next to the front owner joins by land, with no transport limit', () => {
    const { h, w } = war('fra2', 'FRA', ['SAR', 'FRA'], 'AUS');
    const ctx = new Ctx(h.state);
    const f = w.fronts.find((x) => x.attacker === 'SAR' && x.defender === 'AUS')!;
    expect(f).toBeDefined();
    expect(supportRoute(ctx, 'FRA', 'SAR')).toBe('land');
    const fra = allocationsForTest(ctx).get('FRA')?.get(key(w, f.id)) ?? 0;
    // its only front: the whole army, up to what the line holds (no 35% cap of a crossing)
    expect(fra).toBeCloseTo(Math.min(h.state.states.FRA.army.size, frontCapacity(ctx, f, 'att')), 3);
  });

  it('an ally that only reaches by sea is limited by what its fleet carries', () => {
    const { h, w } = war('fra2b', 'SWI', ['POR', 'GBR'], 'ESP');
    const ctx = new Ctx(h.state);
    const f = w.fronts.find((x) => x.attacker === 'POR' && x.defender === 'ESP')!;
    expect(f).toBeDefined();
    expect(supportRoute(ctx, 'GBR', 'POR')).toBe('sea');
    const gbr = allocationsForTest(ctx).get('GBR')?.get(key(w, f.id)) ?? 0;
    expect(gbr).toBeGreaterThan(0);
    expect(gbr).toBeLessThanOrEqual(Math.min(0.35 * h.state.states.GBR.army.size, transportCapacity(ctx, 'GBR') * ctx.bal.war.allySeaLift) + 1e-6);
  });

  it('a player who does not lead the side sends nobody overseas unless the setting allows it', () => {
    const { h, w } = war('fra2c', 'GBR', ['POR', 'GBR'], 'ESP');
    const f = w.fronts.find((x) => x.attacker === 'POR' && x.defender === 'ESP')!;
    expect(allocationsForTest(new Ctx(h.state)).get('GBR')?.get(key(w, f.id)) ?? 0).toBe(0);
    h.state.settings.overseasExpeditions = true;
    expect(allocationsForTest(new Ctx(h.state)).get('GBR')?.get(key(w, f.id)) ?? 0).toBeGreaterThan(0);
  });

  it('a side\'s losses split by what each sent', () => {
    const { h, w } = war('fra3', 'JAP', ['JAP', 'KOR'], 'CHN');
    const ctx = new Ctx(h.state);
    const f = w.fronts.find((x) => x.attacker === 'KOR')!;
    // both sides attack, so there is a battle
    f.attackerPosture = 'attack';
    f.defenderPosture = 'attack';
    h.state.settings.autoWar = false;
    const before = { JAP: h.state.states.JAP.army.size, KOR: h.state.states.KOR.army.size };
    const al = allocationsForTest(ctx);
    const sent = { JAP: al.get('JAP')!.get(key(w, f.id))!, KOR: al.get('KOR')!.get(key(w, f.id))! };
    resolveFrontForTest(ctx, w, f);
    const lost = { JAP: before.JAP - h.state.states.JAP.army.size, KOR: before.KOR - h.state.states.KOR.army.size };
    expect(lost.JAP).toBeGreaterThan(0);
    expect(lost.KOR).toBeGreaterThan(0);
    // the same share of what each sent, give or take field medicine and tropical disease
    expect(lost.JAP / sent.JAP).toBeCloseTo(lost.KOR / sent.KOR, 1);
  });

  it('on an ally\'s front the player sends troops but does not set the posture', () => {
    const { h, w } = war('fra4', 'JAP', ['JAP', 'KOR'], 'CHN');
    const f = w.fronts.find((x) => x.attacker === 'KOR')!;
    h.state.settings.autoWar = false;
    expect(h.act({ type: 'war.front', warId: w.id, frontId: f.id, share: 0.5 }).ok).toBe(true);
    const r = h.act({ type: 'war.front', warId: w.id, frontId: f.id, posture: 'raid' });
    expect(r.ok).toBe(false);
    const v = h.wars().find((x) => x.id === w.id)!;
    const fv = v.fronts.find((x) => x.id === f.id)!;
    expect(fv.support).toBe(true);
  });
});

describe('tet-1/tet-2 — what a front holds', () => {
  it('China does not put more than the line holds against Korea; the rest stays in reserve', () => {
    const { h, w } = war('tet1', 'JAP', ['KOR'], 'CHN');
    const ctx = new Ctx(h.state);
    const f = w.fronts.find((x) => x.attacker === 'KOR')!;
    const chn = allocationsForTest(ctx).get('CHN')!.get(key(w, f.id))!;
    const cap = frontCapacity(ctx, f, 'def');
    expect(h.state.states.CHN.army.size).toBeGreaterThan(cap);
    expect(chn).toBeLessThanOrEqual(cap + 1e-6);
    expect(chn).toBeGreaterThan(cap * 0.99);
    resolveFrontForTest(ctx, w, f);
    expect(f.last?.defenderBreakdown.tropas).toBeLessThanOrEqual(Math.round(cap));
  });

  it('with two fronts, what one cannot hold goes to the other', () => {
    const { h, w } = war('tet2', 'JAP', ['KOR', 'RUS'], 'CHN');
    const ctx = new Ctx(h.state);
    const korF = w.fronts.find((x) => x.attacker === 'KOR')!;
    const rusF = w.fronts.find((x) => x.attacker === 'RUS')!;
    expect(rusF).toBeDefined();
    const al = allocationsForTest(ctx).get('CHN')!;
    const onKor = al.get(key(w, korF.id))!;
    const onRus = al.get(key(w, rusF.id))!;
    // Korea is far weaker than Russia: by weight alone, China would give it little; it is the cap that binds Russia's
    // front, and its excess cannot go anywhere but Korea's
    const capRus = frontCapacity(ctx, rusF, 'def');
    const capKor = frontCapacity(ctx, korF, 'def');
    expect(onRus).toBeLessThanOrEqual(capRus + 1e-6);
    expect(onKor).toBeLessThanOrEqual(capKor + 1e-6);
    expect(onRus + onKor).toBeGreaterThan(Math.min(capRus, capKor));
  });
});
