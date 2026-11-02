// Spec 0.5.0 § 2, diplomacy and vassals: breaking treaties, leaving spheres, the player's vassals, proposals with
// their effects, priced unilateral actions, military access that lets armies through, blocs, asking for protection,
// foreign agents, audiences with an enemy, and vassals whose foreign policy is their overlord's.
import { describe, expect, it } from 'vitest';
import type { DiploMessage, War } from '@mp/shared';
import {
  Ctx,
  GameHost,
  acceptance,
  allyCandidates,
  audienceTopics,
  blocsView,
  convokeCongress,
  declareWar,
  delegationWeight,
  leagueScore,
  diplomacyOptions,
  executeAction,
  incomingView,
  interestedPowers,
  powersView,
  prestigeRanking,
  rebuildFronts,
  startWar,
  treatiesWith,
  verifyReplay,
} from '../src/index';

function game(player: string, seed = 'diplo-050'): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
}
const ctxOf = (h: GameHost) => new Ctx(h.state);
function message(h: GameHost, m: Partial<DiploMessage> & Pick<DiploMessage, 'from' | 'action'>): DiploMessage {
  const msg: DiploMessage = { id: `msg_t${h.state.diplomacy.incoming.length}`, to: h.state.meta.playerState, turn: h.state.meta.turn, expiresTurn: h.state.meta.turn + 3, text: 'proposta', params: {}, ...m };
  h.state.diplomacy.incoming.push(msg);
  return msg;
}
const unionOfState = (h: GameHost, id: string) => h.state.diplomacy.treaties.filter((t) => t.type === 'customs_union' && t.members.includes(id));

describe('dip-1 — breaking treaties', () => {
  it('breaking an alliance removes it and applies the costs shown before the click', () => {
    const h = game('SAR');
    expect(h.editor({ op: 'treaty_add', type: 'alliance', members: ['SAR', 'POR'] })).toBeNull();
    const row = treatiesWith(h.state, 'POR').find((r) => r.type === 'alliance')!;
    expect(row.leave?.label).toBe('Romper');
    expect(row.leave?.cost).toEqual(['relações −15', 'prestígio −5']);
    const rel = ctxOf(h).relation('SAR', 'POR');
    const prestige = h.state.states.SAR.prestige;
    const r = h.act({ type: 'diplo', action: 'break_treaty', target: 'POR', params: { type: 'alliance' } });
    expect(r.ok, r.text).toBe(true);
    expect(ctxOf(h).hasTreaty('SAR', 'POR', 'alliance')).toBe(false);
    expect(ctxOf(h).relation('SAR', 'POR')).toBeCloseTo(rel - 15, 5);
    expect(h.state.states.SAR.prestige).toBeCloseTo(Math.max(0, prestige - 5), 5);
  });

  it('a non-aggression pact costs infamy +3 to break', () => {
    const h = game('SAR');
    h.editor({ op: 'treaty_add', type: 'non_aggression', members: ['SAR', 'POR'] });
    expect(treatiesWith(h.state, 'POR').find((r) => r.type === 'non_aggression')!.leave!.cost).toContain('infâmia +3');
    const inf = h.state.states.SAR.infamy;
    expect(h.act({ type: 'diplo', action: 'break_treaty', target: 'POR', params: { type: 'non_aggression' } }).ok).toBe(true);
    expect(h.state.states.SAR.infamy).toBeCloseTo(inf + 3, 5);
  });

  it('leaving a customs union takes the player out of it; the union goes on', () => {
    const h = game('BAV');
    const zv = unionOfState(h, 'BAV')[0];
    expect(zv?.leader).toBe('PRU');
    const row = treatiesWith(h.state, 'PRU').find((r) => r.type === 'customs_union')!;
    expect(row.leave?.label).toBe('Sair da união');
    const r = h.act({ type: 'diplo', action: 'break_treaty', target: 'PRU', params: { type: 'customs_union' } });
    expect(r.ok, r.text).toBe(true);
    expect(unionOfState(h, 'BAV')).toHaveLength(0);
    expect(unionOfState(h, 'PRU')).toHaveLength(1);
  });
});

describe('dip-2 — a sphere with a way out', () => {
  it('the protected state leaves (relations −20); the protector releases (credibility and prestige −5)', () => {
    const h = game('POR');
    expect(h.state.states.POR.sphereOf).toBe('GBR');
    const rel = ctxOf(h).relation('POR', 'GBR');
    const r = h.act({ type: 'diplo', action: 'leave_sphere', target: 'GBR' });
    expect(r.ok, r.text).toBe(true);
    expect(h.state.states.POR.sphereOf).toBeUndefined();
    expect(ctxOf(h).relation('POR', 'GBR')).toBeCloseTo(rel - 20, 5);

    const g = game('GBR');
    const cred = new Ctx(g.state).bal.spheres.credibilityBase;
    const credNow = g.state.states.GBR.credibility ?? cred;
    const prestige = g.state.states.GBR.prestige;
    const r2 = g.act({ type: 'diplo', action: 'release_sphere', target: 'POR' });
    expect(r2.ok, r2.text).toBe(true);
    expect(g.state.states.POR.sphereOf).toBeUndefined();
    expect(g.state.states.GBR.credibility).toBeCloseTo(credNow - 5, 5);
    expect(g.state.states.GBR.prestige).toBeCloseTo(prestige - 5, 5);
  });

  it('a sphere proposal says it restricts alliances, and asks for confirmation', () => {
    const h = game('SAR');
    message(h, { from: 'FRA', action: 'sphere' });
    const v = incomingView(h.state).at(-1)!;
    expect(v.losses.join(' ')).toMatch(/não pode se aliar a rivais da? França|não pode se aliar a rivais de França/);
    expect(v.confirm).toMatch(/esfera/);
  });
});

describe('dip-3 — the player as overlord', () => {
  it('a refused independence request below satisfaction 10 becomes a war of independence', () => {
    const h = game('GBR');
    h.state.states.HYD.satisfaction = 8;
    const m = message(h, { from: 'HYD', action: 'request_independence', text: 'pede a independência' });
    expect(incomingView(h.state).find((x) => x.id === m.id)!.refuseWarning).toMatch(/guerra de independência/);
    const r = h.act({ type: 'diplo.reply', messageId: m.id, accept: false });
    expect(r.ok).toBe(true);
    const w = Object.values(h.state.wars).find((x) => x.attackers.includes('HYD') && x.defenders.includes('GBR'));
    expect(w?.goals[0].kind).toBe('independence');
  });

  it('…and so does letting it expire', () => {
    const h = game('GBR');
    h.state.states.HYD.satisfaction = 8;
    message(h, { from: 'HYD', action: 'request_independence', expiresTurn: h.state.meta.turn + 1 });
    h.advance(1);
    h.state.states.HYD.satisfaction = Math.min(h.state.states.HYD.satisfaction ?? 8, 8);
    h.advance(1);
    expect(Object.values(h.state.wars).some((x) => x.attackers.includes('HYD') && x.defenders.includes('GBR'))).toBe(true);
  });

  it('granting independence ends the bond and applies its costs', () => {
    const h = game('GBR');
    const prestige = h.state.states.GBR.prestige;
    const rel = ctxOf(h).relation('GBR', 'HYD');
    const r = h.act({ type: 'diplo', action: 'grant_independence', target: 'HYD' });
    expect(r.ok, r.text).toBe(true);
    expect(h.state.states.HYD.overlord).toBeUndefined();
    expect(h.state.states.GBR.vassals).not.toContain('HYD');
    expect(ctxOf(h).hasTreaty('GBR', 'HYD', 'vassalage')).toBe(false);
    expect(h.state.states.GBR.prestige).toBeCloseTo(prestige - 10, 5);
    expect(ctxOf(h).relation('GBR', 'HYD')).toBeGreaterThan(rel);
  });

  it('a player vassal can ask for more autonomy, in the menu and in an audience', () => {
    const h = game('HYD');
    const ctx = ctxOf(h);
    expect(audienceTopics(ctx, 'GBR').some((t) => t.id === 'request_autonomy')).toBe(true);
    expect(audienceTopics(ctx, 'FRA').some((t) => t.id === 'request_autonomy')).toBe(false);
    expect(diplomacyOptions(h.state, 'GBR').some((o) => o.action === 'request_autonomy')).toBe(true);
    // an unhappy vassal is easier to appease
    const happy = acceptance(ctx, 'HYD', 'GBR', 'request_autonomy').S;
    h.state.states.HYD.satisfaction = 5;
    expect(acceptance(new Ctx(h.state), 'HYD', 'GBR', 'request_autonomy').S).toBeGreaterThan(happy);
    new Ctx(h.state).addRelation('HYD', 'GBR', 200);
    const before = h.state.states.HYD.autonomy;
    const r = h.act({ type: 'diplo', action: 'request_autonomy', target: 'GBR' });
    expect(r.ok, r.text).toBe(true);
    expect(h.state.states.HYD.autonomy).not.toBe(before);
  });
});

describe('dip-4 — proposals received', () => {
  it('a purchase proposal shows price, lost income and prestige, and asks for confirmation', () => {
    const h = game('SAR');
    const pid = new Ctx(h.state).provincesOf('SAR').find((p) => p !== h.state.states.SAR.capital)!;
    message(h, { from: 'FRA', action: 'buy_province', params: { province: pid, price: 96 } });
    const v = incomingView(h.state).at(-1)!;
    expect(v.gains).toContain('+96 no tesouro');
    expect(v.losses.join(' ')).toMatch(/renda [\d,]+\/mês/);
    expect(v.losses).toContain('prestígio −2');
    expect(v.refuse[0]).toMatch(/−8/);
    expect(v.ignore[0]).toMatch(/−5/);
    expect(v.confirm).toMatch(/Ceder/);
    expect(v.counter?.price).toBe(96);
  });

  it('accepting an impossible proposal returns the reason, not "done"', () => {
    const h = game('SAR');
    h.editor({ op: 'treaty_add', type: 'alliance', members: ['FRA', 'SAR'] });
    const m = message(h, { from: 'FRA', action: 'alliance' });
    const r = h.act({ type: 'diplo.reply', messageId: m.id, accept: true });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/Já existe/);
    // a buyer that no longer has the money
    const pid = new Ctx(h.state).provincesOf('SAR').find((p) => p !== h.state.states.SAR.capital)!;
    h.state.states.AUS.treasury = 1;
    const m2 = message(h, { from: 'AUS', action: 'buy_province', params: { province: pid, price: 500 } });
    const r2 = h.act({ type: 'diplo.reply', messageId: m2.id, accept: true });
    expect(r2.ok).toBe(false);
    expect(h.state.provinces[pid].owner).toBe('SAR');
  });

  it('asking for more: accepted up to the buyer ceiling, refused above it', () => {
    const h = game('SAR');
    const pid = new Ctx(h.state).provincesOf('SAR').find((p) => p !== h.state.states.SAR.capital && new Ctx(h.state).adjacency(p).some((n) => h.state.provinces[n]?.owner === 'FRA'))!;
    expect(pid).toBeTruthy();
    h.state.states.FRA.treasury = 10_000;
    const m = message(h, { from: 'FRA', action: 'buy_province', params: { province: pid, price: 10 } });
    const tooMuch = h.act({ type: 'diplo.reply', messageId: m.id, accept: true, price: 1_000_000 });
    expect(tooMuch.ok).toBe(false);
    expect(h.state.diplomacy.incoming.some((x) => x.id === m.id)).toBe(true);
    const t0 = h.state.states.SAR.treasury;
    const r = h.act({ type: 'diplo.reply', messageId: m.id, accept: true, price: 12 });
    expect(r.ok, r.text).toBe(true);
    expect(h.state.states.SAR.treasury).toBeCloseTo(t0 + 12, 5);
  });
});

describe('dip-5 — unilateral actions with a price', () => {
  it('each action shows its cost and effect instead of "ação unilateral"', () => {
    const h = game('SAR');
    const opts = diplomacyOptions(h.state, 'AUS');
    for (const a of ['improve_relations', 'insult', 'subsidy', 'fabricate_claim', 'support_movement']) {
      const o = opts.find((x) => x.action === a)!;
      expect(o.effect, a).toBeTruthy();
      expect(o.effect).not.toMatch(/ação unilateral/);
    }
    expect(opts.find((x) => x.action === 'insult')!.effect).toMatch(/casus belli contra você por 2 anos/);
  });

  it('a subsidy of 40 costs 40 and says so', () => {
    const h = game('SAR');
    h.state.states.SAR.treasury = 200;
    const t0 = h.state.states.SAR.treasury;
    const r = h.act({ type: 'diplo', action: 'subsidy', target: 'POR', params: { amount: 40 } });
    expect(r.ok, r.text).toBe(true);
    expect(h.state.states.SAR.treasury).toBeCloseTo(t0 - 40, 5);
    expect(r.text).toMatch(/40/);
    // and without the money, it fails with the reason
    h.state.states.SAR.treasury = 5;
    const r2 = h.act({ type: 'diplo', action: 'subsidy', target: 'BAV', params: { amount: 40 } });
    expect(r2.ok).toBe(false);
  });
});

describe('dip-7 — military access lets armies through', () => {
  function transitWar(withAccess: boolean): War {
    const h = game('SAR', 'diplo-050-transit');
    const ctx = ctxOf(h);
    expect(ctx.neighbors('ESP')).toContain('FRA');
    expect(ctx.neighbors('FRA')).toContain('SAR');
    expect(ctx.neighbors('ESP')).not.toContain('SAR');
    if (withAccess) h.editor({ op: 'treaty_add', type: 'military_access', members: ['ESP', 'FRA'] });
    const c2 = ctxOf(h);
    const w = startWar(c2, 'ESP', 'SAR', { kind: 'humiliate', by: 'ESP', target: 'SAR' }, 'none', true);
    w.attackers = ['ESP'];
    w.defenders = ['SAR'];
    rebuildFronts(c2, w);
    return w;
  }
  it('with access through a neighbour of the enemy, a land front opens; without it, none', () => {
    const on = transitWar(true);
    expect(on.theaters.some((t) => !t.landing)).toBe(true);
    const off = transitWar(false);
    expect(off.theaters.some((t) => !t.landing)).toBe(false);
  });
  it('the treaty text explains the effect', () => {
    const h = game('ESP');
    h.editor({ op: 'treaty_add', type: 'military_access', members: ['ESP', 'FRA'] });
    expect(treatiesWith(h.state, 'FRA').find((r) => r.type === 'military_access')!.explain).toMatch(/atravessar/);
    expect(diplomacyOptions(h.state, 'POR').find((o) => o.action === 'military_access')!.effect).toMatch(/atravessam/);
  });
});

describe('dip-8 — blocs', () => {
  it('lists every live bloc with its strength and members', () => {
    const h = game('SAR');
    const v = blocsView(h.state)!;
    const zv = v.all.find((b) => b.kind === 'league' && b.leader === 'PRU')!;
    expect(zv).toBeTruthy();
    expect(zv.members.length).toBeGreaterThan(2);
    expect(zv.strength).toBeGreaterThan(0);
    expect(v.all.some((b) => b.kind === 'empire' && b.leader === 'GBR' && b.members.includes('POR'))).toBe(true);
    expect(v.all.some((b) => b.kind === 'pact' && !!b.treatyId)).toBe(true);
    for (const b of v.all) expect(b.share).toBeLessThanOrEqual(1);
  });

  it('asking to join the Zollverein puts the player in it when Prussia accepts; Prussia stays in one union', () => {
    const h = game('HAN');
    expect(unionOfState(h, 'HAN')).toHaveLength(0);
    // inviting Prussia into a union of our own is closed: it already belongs to one
    expect(diplomacyOptions(h.state, 'PRU').find((o) => o.action === 'customs_union')?.reason).toMatch(/já é membro/);
    const join = diplomacyOptions(h.state, 'PRU').find((o) => o.action === 'join_union')!;
    expect(join.label).toMatch(/Pedir adesão/);
    new Ctx(h.state).addRelation('HAN', 'PRU', 200);
    h.state.audiences.sOffsets['HAN:PRU:join_union'] = 40;
    const r = h.act({ type: 'diplo', action: 'join_union', target: 'PRU' });
    expect(r.ok, r.text).toBe(true);
    expect(unionOfState(h, 'HAN')).toHaveLength(1);
    expect(unionOfState(h, 'HAN')[0].leader).toBe('PRU');
    expect(unionOfState(h, 'PRU')).toHaveLength(1);
  });
});

describe('dip-9 — asking for protection', () => {
  it('a smaller state can ask a great power for a guarantee and for its sphere', () => {
    const h = game('SAR');
    const opts = diplomacyOptions(h.state, 'FRA');
    expect(opts.some((o) => o.action === 'request_guarantee')).toBe(true);
    expect(opts.some((o) => o.action === 'request_sphere')).toBe(true);
    // a great power does not see them
    expect(diplomacyOptions(game('FRA').state, 'GBR').some((o) => o.action === 'request_guarantee')).toBe(false);
    new Ctx(h.state).addRelation('SAR', 'FRA', 200);
    h.state.audiences.sOffsets['SAR:FRA:request_guarantee'] = 40;
    const r = h.act({ type: 'diplo', action: 'request_guarantee', target: 'FRA' });
    expect(r.ok, r.text).toBe(true);
    expect(h.state.diplomacy.treaties.some((t) => t.type === 'guarantee' && t.members[0] === 'FRA' && t.members[1] === 'SAR')).toBe(true);
  });

  it('…and the sphere is created when accepted', () => {
    const h = game('SAR');
    const ctx = ctxOf(h);
    const gp = ['AUS', 'FRA', 'GBR'].find((g) => !acceptance(ctx, 'SAR', g, 'request_sphere').impossible);
    expect(gp, acceptance(ctx, 'SAR', 'FRA', 'request_sphere').reason).toBeTruthy();
    ctx.addRelation('SAR', gp!, 200);
    h.state.audiences.sOffsets[`SAR:${gp}:request_sphere`] = 40;
    const r = h.act({ type: 'diplo', action: 'request_sphere', target: gp! });
    expect(r.ok, r.text).toBe(true);
    expect(h.state.states.SAR.sphereOf).toBe(gp);
  });
});

describe('dip-12 — foreign agents', () => {
  it('funding a movement in the player state warns, writes the chronicle and grants a casus belli', () => {
    const h = game('SAR');
    const ctx = ctxOf(h);
    const mid = h.state.states.SAR.movements.find((m) => !h.state.movements[m].dead)!;
    expect(mid).toBeTruthy();
    h.state.states.AUS.treasury = 1000;
    const before = h.state.movements[mid].strength;
    executeAction(ctx, 'AUS', 'SAR', 'support_movement', { movement: mid });
    const rec = h.state.diplomacy.agents?.at(-1);
    expect(rec?.by).toBe('AUS');
    expect(rec?.to).toBe(Math.round(Math.min(100, before + 8)));
    expect(ctx.out.interrupts.some((x) => x.includes('Agentes'))).toBe(true);
    expect(h.state.chronicle.some((e) => e.text.includes('Agentes') && e.text.includes('→'))).toBe(true);
    expect(h.state.diplomacy.casusBelli.some((c) => c.from === 'SAR' && c.to === 'AUS' && c.type === 'subversion')).toBe(true);
    // the player can protest
    expect(diplomacyOptions(h.state, 'AUS').some((o) => o.action === 'protest')).toBe(true);
  });
});

describe('dip-13 — an audience with the enemy', () => {
  function atWar(): GameHost {
    const h = game('SAR');
    const r = h.act({ type: 'war.declare', target: 'POR', goal: { kind: 'humiliate', by: 'SAR', target: 'POR' } });
    expect(r.ok, r.text).toBe(true);
    return h;
  }
  it('at war, the only topic is peace', () => {
    const h = atWar();
    const topics = audienceTopics(ctxOf(h), 'POR');
    expect(topics.map((t) => t.id)).toEqual(['propose_peace']);
  });
  it('proposing an alliance to an enemy is refused with the reason', () => {
    const h = atWar();
    const r = h.act({ type: 'diplo', action: 'alliance', target: 'POR' });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/Em guerra/);
  });
});

describe('vas-1 — a vassal’s foreign policy is its overlord’s', () => {
  it('the Company does not enter a war the United Kingdom is not in', () => {
    const h = game('SAR');
    const ctx = ctxOf(h);
    // an old treaty of its own (saves before 0.5.0)
    h.state.diplomacy.treaties.push({ id: 'tr_old', type: 'alliance', members: ['EIC', 'POR'], started: { ...h.state.meta.date } });
    ctx.treatiesChanged();
    expect(allyCandidates(ctx, 'POR', 'ESP', 'def').some((c) => c.id === 'EIC')).toBe(false);
    const w = declareWar(ctx, 'ESP', 'POR', { kind: 'humiliate', by: 'ESP', target: 'POR' })!;
    expect(w.defenders).not.toContain('EIC');
    // the first monthly pass drops it
    h.advance(1);
    expect(h.state.diplomacy.treaties.some((t) => t.id === 'tr_old')).toBe(false);
  });

  it('interested powers are never vassals; a vassal is called by its overlord', () => {
    const h = game('SAR');
    const ctx = ctxOf(h);
    for (const [a, d] of [['RUS', 'OTT'], ['FRA', 'SAR'], ['AUS', 'SAR']]) for (const g of interestedPowers(ctx, a, d)) expect(h.state.states[g].overlord).toBeUndefined();
    expect(allyCandidates(ctx, 'GBR', 'FRA', 'def').some((c) => c.id === 'EIC' && c.why === 'vassalagem')).toBe(true);
  });

  it('the AI does not propose an alliance to a vassal, and the vassal does not accept', () => {
    const h = game('SAR');
    const ctx = ctxOf(h);
    const a = acceptance(ctx, 'FRA', 'EIC', 'alliance');
    expect(a.impossible).toBe(true);
    expect(a.reason).toMatch(/vassalo/);
    // nor the player, who sees the reason
    expect(diplomacyOptions(h.state, 'EIC').find((o) => o.action === 'alliance')!.reason).toMatch(/vassalo/);
  });

  it('becoming a vassal drops treaties with third parties', () => {
    const h = game('SAR');
    h.editor({ op: 'treaty_add', type: 'alliance', members: ['POR', 'ESP'] });
    h.editor({ op: 'treaty_add', type: 'vassalage', members: ['GBR', 'POR'] });
    expect(new Ctx(h.state).hasTreaty('POR', 'ESP', 'alliance')).toBe(false);
  });
});

describe('vas-2 — disloyalty at a huge price', () => {
  it('an AI vassal forced to declare war pays every cost, and the overlord gets a casus belli', () => {
    const h = game('SAR');
    const ctx = ctxOf(h);
    expect(h.state.states.NOR.overlord).toBe('SWE');
    const rel = ctx.relation('NOR', 'SWE');
    const prestige = h.state.states.NOR.prestige;
    const before = h.state.states.NOR.autonomy ?? 'dominion';
    const w = declareWar(ctx, 'NOR', 'DEN', { kind: 'humiliate', by: 'NOR', target: 'DEN' });
    expect(w).toBeTruthy();
    expect(ctx.relation('NOR', 'SWE')).toBeCloseTo(rel - 50, 5);
    expect(h.state.states.NOR.prestige).toBeCloseTo(Math.max(0, prestige - 20), 5);
    expect(h.state.states.NOR.autonomy).not.toBe(before);
    const cb = h.state.diplomacy.casusBelli.find((c) => c.from === 'SWE' && c.to === 'NOR' && c.type === 'rebellion');
    expect(cb).toBeTruthy();
    expect(cb!.expires.year * 12 + cb!.expires.month - (h.state.meta.date.year * 12 + h.state.meta.date.month)).toBe(24);
  });

  it('the player overlord receives the event with three choices', () => {
    const h = game('SWE');
    declareWar(ctxOf(h), 'NOR', 'DEN', { kind: 'humiliate', by: 'NOR', target: 'DEN' });
    const pe = h.state.pendingEvents.find((p) => p.event.id === 'system.vassal_disloyal')!;
    expect(pe).toBeTruthy();
    expect(pe.event.choices.map((c) => c.id)).toEqual(['demand', 'annex', 'tolerate']);
    expect(pe.event.choices.find((c) => c.default)?.id).toBe('demand');
    // demanding peace ends the vassal's war
    expect(h.act({ type: 'event.choose', uid: pe.uid, choiceId: 'demand' }).ok).toBe(true);
    expect(Object.values(h.state.wars).some((w) => w.attackers.includes('NOR') && w.defenders.includes('DEN'))).toBe(false);
  });

  it('a player vassal is blocked by the bond, and may act anyway at the price shown', () => {
    const h = game('NOR');
    // spec 0.17.0 gov-2: a pacifist leading party would veto the war; this test is about the bond
    for (const p of h.state.states.NOR.politics?.parties ?? []) if (p.platform) p.platform.war = 1;
    const r = h.act({ type: 'war.declare', target: 'DEN', goal: { kind: 'humiliate', by: 'NOR', target: 'DEN' } });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/vassalo/);
    expect(h.vassalBond('DEN')?.cost.join(' ')).toMatch(/prestígio −20/);
    const ok = h.act({ type: 'war.declare', target: 'DEN', goal: { kind: 'humiliate', by: 'NOR', target: 'DEN' }, defy: true });
    expect(ok.ok, ok.text).toBe(true);
    expect(h.state.diplomacy.casusBelli.some((c) => c.from === 'SWE' && c.to === 'NOR' && c.type === 'rebellion')).toBe(true);
    // a treaty of its own: the option says why, and offers to act anyway
    const opt = diplomacyOptions(h.state, 'POR').find((o) => o.action === 'non_aggression')!;
    expect(opt.reason).toMatch(/vassalo/);
    expect(opt.defy?.length).toBeGreaterThan(0);
  });
});

describe('vas-3 — power counts the vassals; vassals do not vote', () => {
  it('at the start of 1840 the United Kingdom is ahead of China, and the ranking shows own and vassals apart', () => {
    const h = game('SAR');
    const r = prestigeRanking(ctxOf(h));
    expect(r.indexOf('GBR')).toBeLessThan(r.indexOf('CHN'));
    const row = powersView(h.state).rows.find((x) => x.id === 'GBR')!;
    expect(row.fromVassals).toBeGreaterThan(0);
    expect(row.own + row.fromVassals).toBeGreaterThanOrEqual(row.power - 1);
    expect(row.vassals.some((v) => v.id === 'EIC')).toBe(true);
  });

  it('the Company has no delegation in congresses; the UK weight includes its share', () => {
    const h = game('SAR');
    const ctx = ctxOf(h);
    const c = convokeCongress(ctx, { topic: 'teste', members: ['FRA'], parties: ['EIC', 'CHN'], convokedBy: 'FRA', kind: 'generic', area: 'asia' })!;
    expect(c).toBeTruthy();
    expect(c.members).not.toContain('EIC');
    expect(c.members).toContain('GBR');
    expect(delegationWeight(ctx, 'GBR', c)).toBeGreaterThan(delegationWeight(ctx, 'GBR', { ...c, parties: [] }));
    // spec 0.30.0 CON-3: the weight is the league score, and the seated vassal's share is added to it
    const plain = delegationWeight(ctx, 'GBR', { ...c, parties: [] });
    expect(delegationWeight(ctx, 'GBR', c) - plain).toBeCloseTo(leagueScore(ctx, 'EIC').score * ctx.bal.bonds.vassalPowerShare, 5);
  });
});

describe('spec 0.5.0 § 2 — replay', () => {
  it('the new actions are logged and replay to the same state', { timeout: 60_000 }, () => {
    const h = game('GBR', 'diplo-050-replay');
    h.act({ type: 'diplo', action: 'release_sphere', target: 'POR' });
    h.act({ type: 'diplo', action: 'grant_independence', target: 'HYD' });
    h.act({ type: 'diplo', action: 'subsidy', target: 'BAV', params: { amount: 20 } });
    h.advance(2);
    expect(verifyReplay(h.state).ok).toBe(true);
  });
});
