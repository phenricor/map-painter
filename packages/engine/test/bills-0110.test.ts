// Spec 0.11.0 pau-1..pau-9, mov-1, cap-1: bills debated month by month, and no political capital.
import { describe, expect, it } from 'vitest';
import type { BillDraft, GameState, StateId } from '@mp/shared';
import { Ctx, GameHost, worldIndex } from '../src/index';
import { compileEffects } from '../src/rules/compile';
import { applyEffect } from '../src/rules/effects';
import { billVoters, campaignBill, checkDraft, countBill, decideBill, openBill, openBills, projectBill, startLean, supportMovement } from '../src/systems/bills';
import { lawLevel } from '../src/systems/factions';
import { deserialize, serialize } from '../src/state/save';
// long synchronous loops yield, so the vitest worker answers its runner (RPC timeout on CI)
const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));

function game(seed: string, player: StateId): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
}
/** a law step any chamber will debate (not vetoed in the parliamentary regimes) */
function freeStep(h: GameHost, id: StateId): { law: 'press_freedom' | 'public_education' | 'association' | 'immigration'; dir: 1 | -1 } {
  const ctx = new Ctx(h.state);
  for (const law of ['public_education', 'press_freedom', 'association', 'immigration'] as const)
    for (const dir of [1, -1] as const) {
      const to = lawLevel(ctx, id, law) + dir;
      if (to < 0 || to > 3) continue;
      if (openBill(new Ctx(structuredClone(h.state)), id, { law, dir, origin: 'player' }).ok) return { law, dir };
    }
  throw new Error('no law step opens');
}
function advance(h: GameHost, months: number): void {
  for (let i = 0; i < months; i++) h.advance(1);
}

describe('pau-1/pau-2 — a bill takes its time', () => {
  it('at most 2 bills at once', () => {
    const h = game('pau1', 'GBR');
    const ctx = new Ctx(h.state);
    const opened = (['public_education', 'press_freedom', 'association', 'immigration', 'emigration', 'labor_laws'] as const).flatMap((law) => [1, -1].map((dir) => openBill(ctx, 'GBR', { law, dir: dir as 1 | -1, origin: 'player' }))).filter((r) => r.ok);
    expect(opened.length).toBe(2);
    const third = openBill(ctx, 'GBR', { law: 'religious_tolerance', dir: 1, origin: 'player' });
    expect(third.ok).toBe(false);
    expect(third.text).toMatch(/2 pautas/);
  });

  it('a law bill does not move the law before the vote, and moves it after the sanction', () => {
    const h = game('pau2', 'FRA');
    const step = freeStep(h, 'FRA');
    const before = lawLevel(new Ctx(h.state), 'FRA', step.law);
    const r = h.act({ type: 'reform.propose', reform: step.law, direction: step.dir });
    expect(r.ok).toBe(true);
    const b = openBills(new Ctx(h.state), 'FRA')[0];
    expect(b.ends - h.state.meta.turn).toBeGreaterThanOrEqual(3);
    advance(h, b.ends - h.state.meta.turn - 1);
    expect(lawLevel(new Ctx(h.state), 'FRA', step.law)).toBe(before);
    advance(h, 1);
    const voted = openBills(new Ctx(h.state), 'FRA').find((x) => x.id === b.id)!;
    expect(voted.result).toBeDefined();
    const choice = voted.result!.passed ? 'sanction' : 'impose';
    const d = h.act({ type: 'bill.decide', bill: b.id, choice });
    expect(d.ok).toBe(true);
    expect(lawLevel(new Ctx(h.state), 'FRA', step.law)).toBe(before + step.dir);
    expect(openBills(new Ctx(h.state), 'FRA').some((x) => x.id === b.id)).toBe(false);
  });

  it('extending once adds 3 months and costs legitimacy; twice is refused', () => {
    const h = game('pau2x', 'GBR');
    const step = freeStep(h, 'GBR');
    h.act({ type: 'reform.propose', reform: step.law, direction: step.dir });
    const b = openBills(new Ctx(h.state), 'GBR')[0];
    const ends = b.ends;
    const leg = h.state.states.GBR.legitimacy;
    expect(h.act({ type: 'bill.extend', bill: b.id }).ok).toBe(true);
    expect(openBills(new Ctx(h.state), 'GBR')[0].ends).toBe(ends + 3);
    expect(h.state.states.GBR.legitimacy).toBeLessThan(leg);
    expect(h.act({ type: 'bill.extend', bill: b.id }).ok).toBe(false);
  });
});

describe('pau-3/pau-4 — the votes move', () => {
  it('the count changes from month to month, and a campaign pushes it its way on average', () => {
    let moved = 0;
    let gain = 0;
    for (let i = 0; i < 20; i++) {
      const base = game(`pau3-${i}`, 'GBR');
      const step = freeStep(base, 'GBR');
      const a = structuredClone(base.state) as GameState;
      const b = structuredClone(base.state) as GameState;
      const run = (s: GameState, campaign: boolean) => {
        const h = new GameHost();
        h.state = s;
        h.act({ type: 'reform.propose', reform: step.law, direction: step.dir });
        const bill = openBills(new Ctx(h.state), 'GBR')[0];
        if (campaign) h.act({ type: 'bill.campaign', bill: bill.id, kind: 'speeches' });
        advance(h, 2);
        return openBills(new Ctx(h.state), 'GBR')[0];
      };
      const plain = run(a, false);
      const pushed = run(b, true);
      if (new Set(plain.tally.map((t) => `${t.yes}/${t.no}/${t.undecided}`)).size > 1 || Object.values(plain.leans).some((l, k) => l !== Object.values(pushed.leans)[k])) moved++;
      const sum = (x: typeof plain) => Object.values(x.leans).reduce((t, v) => t + v, 0);
      gain += sum(pushed) - sum(plain);
    }
    expect(moved).toBeGreaterThan(10);
    expect(gain).toBeGreaterThan(0);
  });

  it('a campaign preview leaves the game untouched', () => {
    const h = game('pau4', 'GBR');
    const step = freeStep(h, 'GBR');
    h.act({ type: 'reform.propose', reform: step.law, direction: step.dir });
    const b = openBills(new Ctx(h.state), 'GBR')[0];
    const hash = h.hash();
    const p = h.campaignPreview(b.id, 'speeches')!;
    expect(p.ok).toBe(true);
    expect(p.after).toBeGreaterThanOrEqual(p.before);
    expect(h.hash()).toBe(hash);
  });

  it('patronage needs a target and charges the treasury', () => {
    const h = game('pau4b', 'GBR');
    const step = freeStep(h, 'GBR');
    h.act({ type: 'reform.propose', reform: step.law, direction: step.dir });
    const ctx = new Ctx(h.state);
    const b = openBills(ctx, 'GBR')[0];
    expect(campaignBill(ctx, 'GBR', b.id, 'patronage').ok).toBe(false);
    const v = billVoters(ctx, 'GBR')[0];
    const t0 = h.state.states.GBR.treasury;
    expect(campaignBill(ctx, 'GBR', b.id, 'patronage', v.id).ok).toBe(true);
    expect(h.state.states.GBR.treasury).toBeLessThan(t0);
    expect(campaignBill(ctx, 'GBR', b.id, 'patronage', v.id).ok).toBe(false);
  });
});

describe('pau-5 — the end', () => {
  it('in a parliamentary regime the chamber overrides a veto with 60% or more, and the state cannot impose', () => {
    const h = game('pau5', 'GBR');
    const ctx = new Ctx(h.state);
    const step = freeStep(h, 'GBR');
    const r = openBill(ctx, 'GBR', { law: step.law, dir: step.dir, origin: 'player' });
    const b = r.bill!;
    for (const k of Object.keys(b.leans)) b.leans[k] = 80;
    b.result = { yes: 100, no: 0, passed: true, turn: ctx.turn };
    const before = lawLevel(ctx, 'GBR', step.law);
    const leg = h.state.states.GBR.legitimacy;
    expect(decideBill(ctx, 'GBR', b.id, 'veto').text).toMatch(/derruba o veto/);
    expect(lawLevel(ctx, 'GBR', step.law)).toBe(before + step.dir);
    // veto −4 and override −4 (the law itself may give some back)
    expect(h.state.states.GBR.legitimacy).toBeLessThan(leg - 4);
    const r2 = openBill(ctx, 'GBR', { law: 'immigration', dir: lawLevel(ctx, 'GBR', 'immigration') > 0 ? -1 : 1, origin: 'player' });
    if (r2.ok) {
      r2.bill!.result = { yes: 30, no: 70, passed: false, turn: ctx.turn };
      expect(decideBill(ctx, 'GBR', r2.bill!.id, 'impose').ok).toBe(false);
    }
  });

  it('at court the ruler may impose a failed bill, at the price of legitimacy and the no-voters\' mood', () => {
    const h = game('pau5c', 'RUS');
    const ctx = new Ctx(h.state);
    const step = freeStep(h, 'RUS');
    const b = openBill(ctx, 'RUS', { law: step.law, dir: step.dir, origin: 'player' }).bill!;
    for (const k of Object.keys(b.leans)) b.leans[k] = -50;
    b.result = { yes: 0, no: 100, passed: false, turn: ctx.turn };
    const leg = h.state.states.RUS.legitimacy;
    const before = lawLevel(ctx, 'RUS', step.law);
    expect(decideBill(ctx, 'RUS', b.id, 'impose').ok).toBe(true);
    expect(lawLevel(ctx, 'RUS', step.law)).toBe(before + step.dir);
    expect(h.state.states.RUS.legitimacy).toBeLessThan(leg);
  });

  it('an undecided vote takes the default the month after', () => {
    const h = game('pau5d', 'GBR');
    const step = freeStep(h, 'GBR');
    h.act({ type: 'reform.propose', reform: step.law, direction: step.dir });
    const b = openBills(new Ctx(h.state), 'GBR')[0];
    advance(h, b.ends - h.state.meta.turn + 1);
    expect(openBills(new Ctx(h.state), 'GBR').some((x) => x.id === b.id)).toBe(false);
  });
});

describe('pau-6 — the AI passes laws by bills', () => {
  it('over a few years the AI states open bills and some become law', () => {
    const h = game('pau6', 'GBR');
    advance(h, 36);
    expect(h.state.stats.billsOpened ?? 0).toBeGreaterThan(5);
    expect(h.state.stats.billsPassed ?? 0).toBeGreaterThan(0);
  });
});

describe('pau-7..pau-9 — free bills', () => {
  const draft = (over: Partial<BillDraft> = {}): BillDraft => ({
    title: 'Abolição dos domínios feudais',
    summary: 'Os han viram províncias do governo central; os daimiôs recebem pensões.',
    size: 'large',
    effects: [['group.clout', 'JAP.landed', -8], ['state.setFlag', 'modernize_abolish_han', 1]],
    stances: [
      { group: 'landed', stance: 1, why: 'a LLM achou que sim' },
      { group: 'intelligentsia', stance: 2, why: 'um Estado moderno' },
      { group: 'military', stance: -1, why: 'os samurais perdem o lugar' },
    ],
    clauses: [{ id: 'bonds', label: 'Indenização em títulos da dívida', effects: [['state.treasury', -40]], stanceShift: [{ group: 'landed', delta: 1 }] }],
    ...over,
  });

  it('a forbidden effect is refused with the reason', () => {
    const h = game('pau7', 'JAP');
    const why = checkDraft(new Ctx(h.state), 'JAP', draft({ effects: [['diplo.declareWar', 'CHI', 'conquest']] }));
    expect(why).toMatch(/não pode ter este efeito/);
  });

  it('a group the bill weakens never starts in favour, and opens at court', () => {
    const h = game('pau8', 'JAP');
    const d = draft();
    expect(checkDraft(new Ctx(h.state), 'JAP', d)).toBeNull();
    expect(d.stances.find((x) => x.group === 'landed')!.stance).toBeLessThanOrEqual(-1);
    const r = h.act({ type: 'bill.open', draft: d, origin: 'intervention' });
    expect(r.ok).toBe(true);
    expect(r.text).toMatch(/na corte/);
  });

  it('turning an amendment on changes the count and the effects', () => {
    const h = game('pau9', 'JAP');
    h.act({ type: 'bill.open', draft: draft(), origin: 'intervention' });
    const ctx = new Ctx(h.state);
    const b = openBills(ctx, 'JAP')[0];
    const landed = billVoters(ctx, 'JAP').find((v) => v.id === 'JAP.landed')!;
    const off = startLean(ctx, 'JAP', b, landed).value;
    const settleOff = projectBill(ctx, 'JAP', b).yesFinal;
    expect(h.act({ type: 'bill.clause', bill: b.id, clause: 'bonds', on: true }).ok).toBe(true);
    const ctx2 = new Ctx(h.state);
    const b2 = openBills(ctx2, 'JAP')[0];
    expect(startLean(ctx2, 'JAP', b2, landed).value).toBeGreaterThan(off);
    expect(projectBill(ctx2, 'JAP', b2).yesFinal).toBeGreaterThanOrEqual(settleOff);
    expect(countBill(ctx2, 'JAP', b2).total).toBeGreaterThan(0);
  });

  it('a free bill made law applies its effects', () => {
    const h = game('pau9b', 'JAP');
    h.act({ type: 'bill.open', draft: draft(), origin: 'intervention' });
    const ctx = new Ctx(h.state);
    const b = openBills(ctx, 'JAP')[0];
    b.result = { yes: 70, no: 30, passed: true, turn: ctx.turn };
    const clout = h.state.states.JAP.politics!.groups.find((g) => g.id === 'JAP.landed')!.clout;
    expect(decideBill(ctx, 'JAP', b.id, 'sanction').ok).toBe(true);
    expect(h.state.states.JAP.flags.modernize_abolish_han).toBe(1);
    expect(h.state.states.JAP.politics!.groups.find((g) => g.id === 'JAP.landed')!.clout).toBeLessThan(clout);
  });
});

describe('pau-7 — the Director brings a bill', () => {
  it('bill.open compiles only with its own effects inside the caps, and opens an opposition bill', () => {
    const h = game('pau7d', 'JAP');
    const ctx = new Ctx(h.state);
    const idx = worldIndex(ctx);
    const ok = { title: 'Reforma agrária', size: 'medium', effects: [['group.clout', 'JAP.landed', -5]], stances: [{ group: 'peasantry', stance: 2, why: 'a terra' }] };
    expect(() => compileEffects([['bill.open', ok]], idx, { director: true, enforceCaps: true, allowPlaceholders: true })).not.toThrow();
    expect(() => compileEffects([['bill.open', { ...ok, effects: [['diplo.declareWar', 'CHI', 'conquest']] }]], idx, { director: true, enforceCaps: true, allowPlaceholders: true })).toThrow(/forbidden/);
    expect(() => compileEffects([['bill.open', { ...ok, size: 'small', effects: [['group.clout', 'JAP.landed', -8]] }]], idx, { director: true, enforceCaps: true, allowPlaceholders: true })).toThrow(/cap/);
    applyEffect(['bill.open', ok], ctx, 'JAP', { $THIS: 'JAP' }, { source: 'director', label: 'teste' });
    const b = openBills(ctx, 'JAP')[0];
    expect(b.title).toBe('Reforma agrária');
    expect(b.government).toBe(false);
    expect(b.stances?.find((x) => x.group === 'landed' || x.group === 'JAP.landed')?.stance).toBeLessThanOrEqual(-1);
  });
});

describe('mov-1 — supporting a movement', () => {
  it('raises the strength and the tendency, charges the treasury and waits', () => {
    const h = game('mov1', 'GBR');
    const ctx = new Ctx(h.state);
    const m = h.state.states.GBR.movements.map((x) => h.state.movements[x]).find((x) => x && !x.dead && x.kind !== 'separatist' && x.goal !== 'independence');
    if (!m) return;
    const s0 = m.strength;
    const t0 = h.state.states.GBR.treasury;
    expect(supportMovement(ctx, 'GBR', m.id).ok).toBe(true);
    expect(m.strength).toBeGreaterThan(s0);
    expect(m.mods?.some((x) => x.why === 'apoio do governo' && x.value > 0)).toBe(true);
    expect(h.state.states.GBR.treasury).toBeLessThan(t0);
    expect(supportMovement(ctx, 'GBR', m.id).ok).toBe(false);
  });

  it('a separatist movement cannot be supported', () => {
    const h = game('mov1b', 'GBR');
    const ctx = new Ctx(h.state);
    const sep = Object.values(h.state.movements).find((x) => !x.dead && (x.kind === 'separatist' || x.goal === 'independence'));
    if (!sep) return;
    expect(supportMovement(ctx, sep.state, sep.id).text).toMatch(/secessão|não é do seu país/);
  });
});

describe('cap-1 — no political capital', () => {
  it('an old save with capital and initiatives loads without them and plays a year', async () => {
    const h = game('cap1', 'GBR');
    const raw = serialize(h.state) as unknown as { state: GameState };
    (raw.state.states.GBR.politics as unknown as Record<string, unknown>).capital = 40;
    (raw.state.states.GBR.politics as unknown as Record<string, unknown>).initiatives = { year: 1840, used: 0 };
    const g = deserialize(JSON.parse(JSON.stringify(raw)));
    expect('capital' in (g.states.GBR.politics as object)).toBe(false);
    const h2 = new GameHost();
    h2.state = g;
    for (let i = 0; i < 12; i++) {
      await yieldToRunner();
      h2.advance(1);
    }
    expect(h2.state.meta.turn).toBe(h.state.meta.turn + 12);
  });
});
