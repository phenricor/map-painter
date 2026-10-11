// Technology tree, naval reach and modernization (docs/11 §§ 6 and 8).
import { describe, expect, it } from 'vitest';
import {
  Ctx,
  GameHost,
  applyEffects,
  availableTechs,
  completeTech,
  decisionBlocked,
  hashState,
  landingPossible,
  navalReach,
  reachZones,
  replay,
  researchMonthly,
  stepInPlace,
  takeDecision,
  techCost,
  techIndex,
  transportCapacity,
} from '../src/index';
import { fresh } from './helpers';
const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));

describe('research', () => {
  it('the 1840 knowledge matches the content levels; the levels are derived from it', () => {
    const s = fresh('research-init');
    const ctx = new Ctx(s);
    expect(s.states.GBR.research!.known).toContain('ocean_sail');
    expect(s.states.GBR.research!.known).toContain('early_railways');
    expect(s.states.GBR.tech.industry).toBeGreaterThanOrEqual(1);
    expect(s.states.OTT.tech.industry).toBeLessThan(s.states.GBR.tech.industry);
    expect(ctx.content.techs.length).toBeGreaterThanOrEqual(75);
    // every prerequisite exists and every branch has something to research
    const ids = new Set(ctx.content.techs.map((t) => t.id));
    for (const t of ctx.content.techs) for (const r of t.requires) expect(ids.has(r)).toBe(true);
    for (const b of ['production', 'military', 'society'] as const) expect(availableTechs(ctx, 'GBR', b).length).toBeGreaterThan(0);
  });

  it('points become progress; a doctrine tech changes the army doctrine', () => {
    const s = fresh('research-run');
    const ctx = new Ctx(s);
    const before = s.states.FRA.research!.known.length;
    for (let i = 0; i < 36; i++) stepInPlace(s);
    expect(s.states.FRA.research!.known.length).toBeGreaterThan(before);
    const c2 = new Ctx(s);
    completeTech(c2, 'SAR', 'minie_rifle');
    expect(s.states.SAR.army.doctrine).toBe('rifled');
    completeTech(c2, 'SAR', 'breech_loader');
    expect(s.states.SAR.army.doctrine).toBe('breech');
    void ctx;
  });

  it('researching ahead of the base year costs more; knowing neighbours make it cheaper', () => {
    const s = fresh('research-cost');
    const ctx = new Ctx(s);
    const breech = techIndex(ctx).byId.get('breech_loader')!;
    const early = techCost(ctx, 'SAR', breech);
    s.meta.date = { year: 1866, month: 1 };
    const onTime = techCost(new Ctx(s), 'SAR', breech);
    expect(early).toBeGreaterThan(onTime * 3);
    for (const g of ['FRA', 'AUS', 'PRU', 'GBR', 'RUS']) s.states[g].research!.known.push('breech_loader');
    const diffused = techCost(new Ctx(s), 'SAR', breech);
    expect(diffused).toBeLessThan(onTime);
  });

  it('the player chooses the next tech of a branch; the choice is a logged action that replays', async () => {
    const host = new GameHost();
    host.newGame({ seed: 'research-choice', playerState: 'SAR' });
    const opt = availableTechs(new Ctx(host.state), 'SAR', 'society')[1] ?? availableTechs(new Ctx(host.state), 'SAR', 'society')[0];
    const r = host.act({ type: 'research.choose', branch: 'society', tech: opt.id });
    expect(r.ok).toBe(true);
    expect(host.act({ type: 'research.choose', branch: 'society', tech: 'dreadnought' }).ok).toBe(false);
    expect(host.state.states.SAR.research!.current.society?.id).toBe(opt.id);
    for (let i = 0; i < 120 && !host.state.states.SAR.research!.known.includes(opt.id); i++) {
      if (i % 12 === 0) await yieldToRunner();
      stepInPlace(host.state);
    }
    expect(host.state.states.SAR.research!.known).toContain(opt.id);
    expect(hashState(replay(host.state))).toBe(hashState(host.state));
  });

  it('the state.tech effect (events, Director) turns into research', () => {
    const s = fresh('research-effect');
    const ctx = new Ctx(s);
    const before = s.states.SAR.research!.known.length;
    applyEffects([['state.tech', 'industry', 0.5]], ctx, 'SAR', {}, { source: 'system' });
    expect(s.states.SAR.research!.known.length).toBeGreaterThan(before);
  });

  it('research is deterministic per seed', () => {
    const a = fresh('research-det');
    const b = fresh('research-det');
    for (let i = 0; i < 24; i++) {
      researchMonthly(new Ctx(a));
      researchMonthly(new Ctx(b));
      a.meta.turn++;
      b.meta.turn++;
    }
    expect(hashState(a)).toBe(hashState(b));
  });
});

describe('naval reach and landings', () => {
  it('a fleet reaches seas beyond its coast; a state without ships does not', () => {
    const s = fresh('reach');
    const ctx = new Ctx(s);
    expect(reachZones(ctx, 'GBR').size).toBeGreaterThan(ctx.seaZonesOf('GBR').size);
    expect(navalReach(ctx, 'GBR', 'GRE')).toBe(true);
    s.states.SAR.navy.ships = 0;
    const c2 = new Ctx(s);
    expect([...reachZones(c2, 'SAR').values()].every((d) => d === 0)).toBe(true);
  });

  it('[INVARIANTE] W-A3: no landing where the enemy fleet dominates the zone; transport limits the landing', () => {
    const s = fresh('landing');
    const ctx = new Ctx(s);
    const zone = [...ctx.seaZonesOf('GRE')][0];
    expect(landingPossible(ctx, ['GBR'], ['GRE'], zone)).toBe(true);
    s.states.GRE.navy.ships = 400;
    s.states.GRE.navy.quality = 90;
    expect(landingPossible(new Ctx(s), ['GBR'], ['GRE'], zone)).toBe(false);
    s.states.GBR.navy.ships = 10;
    expect(transportCapacity(new Ctx(s), 'GBR')).toBeLessThan(s.states.GBR.army.size * 0.35);
  });
});

describe('isolation and modernization', () => {
  it('modernizing without an external shock costs double (spec 0.5.0 con-8); opening ends isolation; both are logged', () => {
    const s = fresh('modernize');
    const ctx = new Ctx(s);
    s.states.OTT.treasury = 0;
    expect(decisionBlocked(ctx, 'OTT', 'modernize_missions')).toBe(`Exige ${Math.round(Math.max(1, s.states.OTT.income) * 6 * 2)} no tesouro.`);
    s.states.OTT.flags.modernization_pressure = 60;
    s.states.OTT.treasury = 10_000;
    expect(takeDecision(ctx, 'OTT', 'modernize_missions')).toBeNull();
    expect(decisionBlocked(ctx, 'OTT', 'modernize_missions')).toMatch(/Feito há pouco/);
    s.states.PER.flags.isolated = 0;
    expect(decisionBlocked(ctx, 'PER', 'modernize_arms')).toMatch(/abrir o país/);
    expect(takeDecision(ctx, 'PER', 'open_country')).toBeNull();
    expect(s.states.PER.flags.isolated).toBeUndefined();
  });
});
