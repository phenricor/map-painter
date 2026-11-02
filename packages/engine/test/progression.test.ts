// Rising without war (docs/DECISIONS.md "Ascensão sem guerra"): yearly prestige, negotiated cessions and
// independence, the customs-union road to unification, audiences that close deals, Advisor actions, and the
// player always told who joins a war against them.
import { describe, expect, it } from 'vitest';
import {
  Ctx,
  GameHost,
  acceptance,
  addTreaty,
  customsUnionNationalism,
  hashState,
  joinWar,
  peacefulUnification,
  powerScore,
  prestigeRanking,
  homeArea,
  prestigeSources,
  prestigeYearly,
  provincePrice,
  replay,
  canHold,
  gdpMoney,
} from '../src/index';

function host(player = 'SAR', seed = 'rise') {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
}

/** Piedmont's place in the prestige ranking of the European states */
function euRank(ctx: Ctx): number {
  return prestigeRanking(ctx).filter((x) => homeArea(ctx, x) === 'europe').indexOf('SAR') + 1;
}

/** long synchronous loops starve the vitest worker RPC; yield now and then */
const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));

describe('prestige without war', () => {
  it('industry, schools, railways and order give yearly prestige; high prestige erodes', () => {
    const h = host('BEL');
    const ctx = new Ctx(h.state);
    const bel = prestigeSources(ctx, 'BEL');
    expect(bel['indústria']).toBeGreaterThan(0);
    expect(bel['educação']).toBeGreaterThan(0);
    const gbr = prestigeSources(ctx, 'GBR');
    expect(gbr['erosão']).toBeLessThan(0);
    // the industrial leader earns more from industry than a small industrial state
    expect(gbr['indústria']).toBeGreaterThan(bel['indústria']);
    h.state.meta.date = { year: 1841, month: 1 };
    const before = h.state.states.BEL.prestige;
    prestigeYearly(new Ctx(h.state));
    const sum = Object.values(bel).reduce((a, v) => a + v, 0);
    expect(h.state.states.BEL.prestige).toBeCloseTo(before + sum, 0);
  });

  it('a pacifist Piedmont (reforms, customs union, courtship) never attacks and still gains prestige and rank', async () => {
    const h = host('SAR', 'pacifist-1');
    const start = { prestige: h.state.states.SAR.prestige, power: powerScore(new Ctx(h.state), 'SAR'), gdp: gdpMoney(new Ctx(h.state), 'SAR') };
    // a player who answers every event (spec 0.30.0: from the second year the council gives Piedmont an ambition, and
    // the Director brings it events): no war, the choice that costs the least prestige
    const prestigeOf = (c: { effects: unknown[] }) => c.effects.reduce<number>((t, e) => t + (Array.isArray(e) && e[0] === 'state.prestige' ? Number(e[1]) || 0 : 0), 0);
    const warlike = (c: { effects: unknown[] }) => JSON.stringify(c.effects).includes('"war.');
    const answerEvents = () => {
      for (const pe of [...h.state.pendingEvents]) {
        // a guarantee of the concert is honoured (defending is not attacking); calls to arms of allies are declined
        const fixed = pe.event.id === 'system.call_to_arms' ? 'decline' : pe.event.id === 'system.congress_guarantee' ? 'honor' : pe.event.id.startsWith('system.union_request') ? 'accept' : undefined;
        const options = pe.event.choices.filter((x) => !warlike(x));
        const best = [...(options.length ? options : pe.event.choices)].sort((a, b) => prestigeOf(b) - prestigeOf(a) || Number(!!b.default) - Number(!!a.default))[0];
        h.act({ type: 'event.choose', uid: pe.uid, choiceId: fixed ?? best.id });
      }
    };
    for (let y = 0; y < 25; y++) {
      for (const m of [...h.state.diplomacy.incoming]) h.act({ type: 'diplo.reply', messageId: m.id, accept: m.action !== 'buy_province' && m.action !== 'sphere' });
      const ctx = new Ctx(h.state);
      for (const t of ['PAR', 'MOD', 'TUS']) if (ctx.exists(t)) h.act({ type: 'diplo', action: ctx.relation('SAR', t) < 45 ? 'improve_relations' : 'customs_union', target: t });
      // spec 0.11.0: reforms go through bills (at most 2 at once); one the court rejects is imposed (an absolute monarchy can)
      for (const r of ['constitution', 'press_freedom', 'public_education'] as const) h.act({ type: 'reform.propose', reform: r, direction: 1 });
      for (let m = 0; m < 12; m++) {
        answerEvents();
        h.advance(1);
        for (const b of h.state.states.SAR.politics?.bills ?? []) if (b.result) h.act({ type: 'bill.decide', bill: b.id, choice: b.result.passed ? 'sanction' : 'impose' });
      }
      // a long synchronous test starves the runner's RPC on CI ("Timeout calling onTaskUpdate")
      await yieldToRunner();
    }
    const ctx = new Ctx(h.state);
    expect(Object.values(h.state.wars).some((w) => w.attackers[0] === 'SAR')).toBe(false);
    // +10 (was +15 before W5): schooling now grows with income per inhabitant, and Piedmont's is modest
    expect(h.state.states.SAR.prestige).toBeGreaterThan(start.prestige + 10);
    // rank is relative (everyone grows, and wars elsewhere reshuffle it). Since 0.10.0 Power is a grade against the
    // world (rnk-2), so it holds while the economy grows: the absolute measure is the GDP
    expect(gdpMoney(ctx, 'SAR')).toBeGreaterThan(start.gdp * 1.3);
    // 0.18.2 rev-1..rev-4: conquests that stand (no more revenge revisions) raise the world's maxima, so a Piedmont
    // that keeps its land grades lower against them; its place (below) is the measure that matters
    expect(powerScore(ctx, 'SAR')).toBeGreaterThan(start.power * 0.75);
    // the ranking covers the whole world since W5: the old bound (top 18) applies among the European states
    expect(euRank(ctx)).toBeLessThanOrEqual(18);
    expect(h.state.states.SAR.tier).not.toBe('minor');
    expect(hashState(replay(h.state))).toBe(hashState(h.state));
  }, 400000);
});

describe('negotiated territory', () => {
  it('a province can be bought: price paid, owner changed, logged and replayable; heartland and capital are harder or blocked', () => {
    const h = host('SAR');
    const s = h.state;
    const ctx = new Ctx(s);
    const pid = 'PROV_MILAN';
    expect(s.provinces[pid].owner).toBe('AUS');
    const price = provincePrice(ctx, pid);
    expect(price).toBeGreaterThan(0);
    // foreign-speaking province vs the seller's heartland (rivalry set aside so the interest is not clamped)
    s.power.ambitions = s.power.ambitions.filter((a) => a.owner !== 'AUS');
    const vienna = s.states.AUS.capital;
    // the heartland is far from Turin (no enclaves): compare with a neighbour that could hold it
    const heart = ctx.provincesOf('AUS').find((p) => s.provinces[p].culture === s.states.AUS.primaryCulture && p !== vienna && canHold(ctx, p, 'BAV'))!;
    const accMilan = acceptance(ctx, 'SAR', 'AUS', 'buy_province', { province: pid, price });
    const accHeart = acceptance(ctx, 'BAV', 'AUS', 'buy_province', { province: heart, price: provincePrice(ctx, heart) });
    expect(accMilan.parts.coracao ?? 0).toBeGreaterThan(accHeart.parts.coracao);
    // and a province the buyer could not reach is out of the question
    const isolated = ctx.provincesOf('AUS').find((p) => !canHold(ctx, p, 'SAR') && p !== vienna)!;
    expect(acceptance(ctx, 'SAR', 'AUS', 'buy_province', { province: isolated, price: 999 }).reason).toMatch(/isolada/);
    expect(accHeart.parts.coracao).toBeLessThan(0);
    expect(accMilan.parts.soberania).toBeLessThan(0); // selling land always costs sovereignty
    expect(acceptance(ctx, 'SAR', 'AUS', 'buy_province', { province: vienna, price: 999 }).impossible).toBe(true);
    const accForeign = acceptance(ctx, 'SAR', 'AUS', 'buy_province', { province: pid, price });
    // paying more convinces more
    expect(acceptance(ctx, 'SAR', 'AUS', 'buy_province', { province: pid, price: price * 2 }).S).toBeGreaterThan(accForeign.S);
    // friendship alone never pays for a province: Vienna sells only under real pressure (debt, war) and a good audience
    ctx.setRelation('SAR', 'AUS', 100);
    expect(acceptance(ctx, 'SAR', 'AUS', 'buy_province', { province: pid, price }).parts.relacoes).toBeLessThanOrEqual(ctx.bal.progression.cession.relationsCap);
    s.states.AUS.debt = s.states.AUS.income * 40;
    s.states.AUS.treasury = 0;
    expect(acceptance(ctx, 'SAR', 'AUS', 'buy_province', { province: pid, price }).parts.financas).toBeGreaterThan(0);
    s.audiences.sOffsets['SAR:AUS:buy_province'] = 60;
    s.states.SAR.treasury = price * 3;
    const r = h.act({ type: 'diplo', action: 'buy_province', target: 'AUS', params: { province: pid, price: price * 2 } });
    expect(r.ok).toBe(true);
    expect(s.provinces[pid].owner).toBe('SAR');
    expect(s.states.SAR.treasury).toBe(price);
    expect(s.chronicle.some((e) => e.text.includes('mediante pagamento'))).toBe(true);
  });

  it('a vassal can negotiate its independence (ransom, backers), without war', () => {
    const h = host('SAR');
    const ctx = new Ctx(h.state);
    addTreaty(ctx, 'vassalage', ['FRA', 'SAR']);
    expect(h.state.states.SAR.overlord).toBe('FRA');
    ctx.setRelation('SAR', 'FRA', 80);
    const fair = Math.round(h.state.states.FRA.income * 12);
    h.state.states.SAR.treasury = fair * 2;
    const acc = acceptance(ctx, 'SAR', 'FRA', 'request_independence', { price: fair });
    expect(acc.parts.preco).toBeGreaterThan(0);
    h.state.audiences.sOffsets['SAR:FRA:request_independence'] = Math.max(0, acc.T - acc.S + 1);
    const r = h.act({ type: 'diplo', action: 'request_independence', target: 'FRA', params: { price: fair } });
    expect(r.ok).toBe(true);
    expect(h.state.states.SAR.overlord).toBeUndefined();
    expect(h.state.states.FRA.vassals).not.toContain('SAR');
  });

  it('the AI also tries to buy the provinces its ambition names (sales are rare: sellers need a real reason)', () => {
    const h = host('SWI', 'b2');
    h.state.meta.observer = true;
    let offers = 0;
    for (let i = 0; i < 20 && !offers; i++) {
      // a rich treasury, so the (now dearer) price is not what stops it
      for (const id of Object.keys(h.state.states)) if (!h.state.states[id].dead) h.state.states[id].treasury = Math.max(h.state.states[id].treasury, h.state.states[id].income * 200);
      h.advance(12);
      offers = Object.keys(h.state.worldFlags).filter((k) => k.startsWith('buyoffer:')).length;
    }
    expect(offers).toBeGreaterThan(0);
  }, 120000);
});

describe('the customs-union road to unification', () => {
  it('a kin customs union feeds national feeling in its members', () => {
    const h = host('SAR');
    const ctx = new Ctx(h.state);
    addTreaty(ctx, 'customs_union', ['SAR', 'TUS'], undefined, 'Lega doganale', 'SAR');
    const mv = h.state.states.TUS.movements.map((id) => h.state.movements[id]).find((m) => m && !m.dead && m.kind === 'nationalist');
    const before = mv?.strength ?? 0;
    customsUnionNationalism(ctx);
    if (mv) expect(mv.strength).toBeGreaterThan(before);
  });

  it('a union member with national feeling ≥ 35 may vote to join the leader (the player gets the plebiscite event)', () => {
    const h = host('SAR');
    const s = h.state;
    const ctx0 = new Ctx(s);
    addTreaty(ctx0, 'customs_union', ['SAR', 'TUS'], undefined, 'Lega doganale', 'SAR');
    s.meta.date = { year: 1850, month: 1 };
    let fired = false;
    for (let i = 0; i < 120 && !fired; i++) {
      s.meta.turn++;
      const ctx = new Ctx(s);
      ctx.setRelation('SAR', 'TUS', 80);
      s.power.ambitions = s.power.ambitions.filter((a) => a.owner !== 'TUS');
      for (const id of s.states.TUS.movements) {
        const m = s.movements[id];
        if (m && !m.dead && m.kind === 'nationalist') m.strength = 40;
      }
      peacefulUnification(ctx);
      fired = s.pendingEvents.some((p) => p.event.id === 'system.union_request.TUS');
    }
    expect(fired).toBe(true);
  });
});

describe('conversation becomes action', () => {
  it('an audience can close the deal: the treaty is signed when S ≥ T', () => {
    const h = host('SAR');
    const ctx = new Ctx(h.state);
    const acc = acceptance(ctx, 'SAR', 'FRA', 'non_aggression');
    h.state.audiences.sOffsets['SAR:FRA:non_aggression'] = Math.max(0, acc.T - acc.S);
    const r = h.act({ type: 'audience.apply', target: 'FRA', topic: 'non_aggression', delta: 0, argumentTags: [], conclude: true });
    expect(r.ok).toBe(true);
    expect(new Ctx(h.state).hasTreaty('SAR', 'FRA', 'non_aggression')).toBe(true);
  });

  it('concessions (the asks) tip the balance and are paid only when the deal closes', () => {
    const h = host('SAR');
    const ctx = new Ctx(h.state);
    const acc = acceptance(ctx, 'SAR', 'FRA', 'alliance');
    // 10 points short; a subsidy worth ≥ 10 closes it
    h.state.audiences.sOffsets['SAR:FRA:alliance'] = (h.state.audiences.sOffsets['SAR:FRA:alliance'] ?? 0) + (acc.T - acc.S - 10);
    const amount = Math.ceil(h.state.states.FRA.income * 4);
    h.state.states.SAR.treasury = amount * 2;
    expect(h.concessionsValue('FRA', [{ kind: 'subsidy', amount }]).value).toBeGreaterThanOrEqual(10);
    // without the concession: refused, nothing paid
    const no = h.act({ type: 'audience.apply', target: 'FRA', topic: 'alliance', delta: 0, argumentTags: [], conclude: true });
    expect(no.ok).toBe(false);
    expect(h.state.states.SAR.treasury).toBe(amount * 2);
    h.advance(1);
    const acc2 = acceptance(new Ctx(h.state), 'SAR', 'FRA', 'alliance');
    h.state.audiences.sOffsets['SAR:FRA:alliance'] = (h.state.audiences.sOffsets['SAR:FRA:alliance'] ?? 0) + (acc2.T - acc2.S - 10);
    const yes = h.act({ type: 'audience.apply', target: 'FRA', topic: 'alliance', delta: 0, argumentTags: [], conclude: true, concessions: [{ kind: 'subsidy', amount }] });
    expect(yes.ok).toBe(true);
    expect(new Ctx(h.state).hasTreaty('SAR', 'FRA', 'alliance')).toBe(true);
    expect(Math.round(h.state.states.SAR.treasury)).toBeLessThanOrEqual(Math.round(amount * 2 - amount + h.state.states.SAR.income * 2));
  });

  it('Advisor suggestions become validated one-click actions; reading them changes nothing', () => {
    const h = host('SAR');
    const before = hashState(h.state);
    const out = h.advisorActions([
      { kind: 'reform', reform: 'constitution', direction: 1, why: 'liberais' },
      { kind: 'invest', invest: 'railway', province: 'PROV_VIENNA', why: 'província alheia' },
      { kind: 'diplo', action: 'declare_war', target: 'AUS', why: 'nunca por botão' },
    ]);
    expect(h.advisorMenu()).toContain('Leis (id nível');
    expect(hashState(h.state)).toBe(before);
    expect(out[0].action?.type).toBe('reform.propose');
    expect(out[1].invalid).toBeTruthy();
    expect(out[2].invalid).toBeTruthy();
    expect(h.act(out[0].action!).action).toBe('reform.propose');
  });
});

describe('war joins are announced', () => {
  it('when a power joins the enemy side the player gets an event, not only a Chronicle line', () => {
    const h = host('SAR');
    const r = h.act({ type: 'war.declare', target: 'MOD', goal: { kind: 'conquer' } as never });
    expect(r.ok).toBe(true);
    const w = Object.values(h.state.wars).find((x) => x.attackers[0] === 'SAR')!;
    if (!w.defenders.includes('AUS')) joinWar(new Ctx(h.state), w.id, 'AUS', 'def', 'intervenção');
    const ev = h.state.pendingEvents.find((p) => p.event.id.startsWith('system.war_joined'));
    expect(ev?.event.title).toContain(h.state.states.AUS.name);
    expect(ev?.event.text).toContain('Ao lado do inimigo');
  });
});
