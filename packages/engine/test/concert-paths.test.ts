// Spec 0.5.0 § 6 — concert and peaceful paths: favours called in and pledged congress votes (con-4), guarantees broken
// by a demand (con-5), the congress on a consented annexation (con-6), union by plebiscite (con-7), modernization
// without a foreign shock (con-8/9), and the Colonies tab (con-10/11).
import { describe, expect, it } from 'vitest';
import type { GameState, StateId } from '@mp/shared';
import {
  Ctx,
  addCongressPledge,
  applyAction,
  chooseEvent,
  claimBlocked,
  claimReqs,
  coloniesView,
  colonyBuyers,
  congressMonthly,
  congressesView,
  convokeCongress,
  decisionBlocked,
  decisionPreview,
  incomingView,
  lobbyVote,
  peacefulUnification,
  pledgesMonthly,
  progressionView,
  replyToMessage,
  researchView,
  startColony,
  startPlay,
  stepInPlace,
  takeDecision,
  unionConditions,
} from '../src/index';
import { executeIntegration } from '../src/systems/integration';
import { fresh } from './helpers';

function genericCongress(s: GameState, members: StateId[], by: StateId) {
  const ctx = new Ctx(s);
  const c = convokeCongress(ctx, { topic: 'A questão do Reno', members, convokedBy: by, kind: 'generic', area: 'europe' });
  expect(c).toBeDefined();
  return c!;
}

describe('con-4 favours called in; the promised congress vote binds', () => {
  it('a vote bought with a favour is called in within 24 months; refusing costs relations −15 and spends the favour', () => {
    const s = fresh('con4-favor', 'GBR');
    const ctx = new Ctx(s);
    const c = genericCongress(s, ['GBR', 'FRA', 'AUS', 'RUS', 'PRU'], 'FRA');
    ctx.setRelation('GBR', 'AUS', 60);
    const p = c.proposals[0];
    const r = lobbyVote(ctx, c.id, p.id, 'AUS', 'favor', 'yes');
    expect(r.ok).toBe(true);
    expect(s.diplomacy.favors['GBR>AUS']).toBe(1);
    expect(s.diplomacy.favorDebts).toHaveLength(1);
    const since = s.meta.turn;
    let msg;
    for (let i = 0; i < 24 && !msg; i++) {
      stepInPlace(s);
      msg = s.diplomacy.incoming.find((m) => m.action === 'call_favor' && m.from === 'AUS' && m.to === 'GBR');
    }
    expect(msg).toBeDefined();
    expect(s.meta.turn - since).toBeLessThanOrEqual(24);
    // the alert shows what paying and refusing cost before the click
    const v = incomingView(s).find((m) => m.id === msg!.id)!;
    expect(v.favor?.accept).toBeTruthy();
    expect(v.favor?.refuseLoss.join(' ')).toMatch(/−15/);
    const ctx2 = new Ctx(s);
    const before = ctx2.relation('AUS', 'GBR');
    const fav = s.diplomacy.favors['GBR>AUS'] ?? 0;
    const text = replyToMessage(ctx2, msg!.id, false).text;
    expect(text).toMatch(/recusado/);
    expect(ctx2.relation('AUS', 'GBR')).toBeCloseTo(Math.max(-100, before - 15), 5);
    expect(s.diplomacy.favors['GBR>AUS'] ?? 0).toBe(Math.max(0, fav - 1));
    expect(s.diplomacy.incoming.some((m) => m.id === msg!.id)).toBe(false);
  });

  it('the promise of support becomes a pledged vote in the next congress both attend; breaking it costs credibility', () => {
    const s = fresh('con4-pledge', 'GBR');
    const ctx = new Ctx(s);
    addCongressPledge(ctx, 'GBR', 'FRA');
    const c = genericCongress(s, ['GBR', 'FRA', 'AUS', 'RUS'], 'FRA');
    const p = c.proposals[0];
    pledgesMonthly(ctx);
    expect(p.votes.GBR).toBe('yes');
    expect(c.pledged?.['GBR/' + p.id]).toBe('FRA');
    expect(congressesView(s).find((x) => x.id === c.id)?.pledge?.to).toBe(s.states.FRA.name);
    // the player changes the vote, and the congress closes
    p.votes.GBR = 'no';
    c.status = 'failed';
    const cred = s.states.GBR.credibility ?? ctx.bal.spheres.credibilityBase;
    const rel = ctx.relation('FRA', 'GBR');
    pledgesMonthly(ctx);
    expect(s.states.GBR.credibility).toBe(cred - ctx.bal.concertPaths.pledgeCredibility);
    expect(ctx.relation('FRA', 'GBR')).toBeLessThan(rel);
    expect(s.diplomacy.congressPledges ?? []).toHaveLength(0);
  });

  it('a pledge kept costs nothing', () => {
    const s = fresh('con4-kept', 'GBR');
    const ctx = new Ctx(s);
    addCongressPledge(ctx, 'GBR', 'FRA');
    const c = genericCongress(s, ['GBR', 'FRA', 'AUS', 'RUS'], 'FRA');
    pledgesMonthly(ctx);
    c.status = 'succeeded';
    const cred = s.states.GBR.credibility;
    pledgesMonthly(ctx);
    expect(s.states.GBR.credibility).toBe(cred);
  });
});

describe('con-5 a guarantee broken by a demand calls the player', () => {
  it('a demand against a state the player guarantees raises the event; honouring puts the player on the target side', () => {
    const s = fresh('con5', 'GBR');
    const ctx = new Ctx(s);
    (s.diplomacy.guarantees ??= []).push({ id: 'gu_t', congress: 'cg_t', city: 'Londres', area: 'europe', parties: ['BEL'], bound: ['BEL', 'NLD'], guarantors: ['GBR', 'AUS'], until: s.meta.turn + 100 });
    const play = startPlay(ctx, 'NLD', 'BEL', { kind: 'humiliate', by: 'NLD', target: 'BEL' });
    expect(play).toBeTruthy();
    const pe = s.pendingEvents.find((x) => x.event.id === 'system.congress_guarantee');
    expect(pe).toBeDefined();
    expect(pe!.event.anchors[0]).toBe(play!.id);
    expect(play!.status).toBe('open');
    expect(chooseEvent(ctx, pe!.uid, 'honor')).toBeNull();
    expect(play!.def).toContain('GBR');
    expect(s.diplomacy.guarantees![0].broken?.honored).toContain('GBR');
  });

  it('washing one\'s hands costs prestige and cohesion', () => {
    const s = fresh('con5-decline', 'GBR');
    const ctx = new Ctx(s);
    (s.diplomacy.guarantees ??= []).push({ id: 'gu_t', congress: 'cg_t', city: 'Londres', area: 'europe', parties: ['BEL'], bound: ['BEL', 'NLD'], guarantors: ['GBR'], until: s.meta.turn + 100 });
    startPlay(ctx, 'NLD', 'BEL', { kind: 'humiliate', by: 'NLD', target: 'BEL' });
    const pe = s.pendingEvents.find((x) => x.event.id === 'system.congress_guarantee')!;
    const prestige = s.states.GBR.prestige;
    expect(chooseEvent(ctx, pe.uid, 'decline')).toBeNull();
    expect(s.states.GBR.prestige).toBeLessThan(prestige);
    expect(s.diplomacy.guarantees![0].broken?.refused).toContain('GBR');
  });
});

describe('con-6 the congress on a consented annexation', () => {
  function annexWithProtests(seed: string) {
    const s = fresh(seed, 'SAR');
    const ctx = new Ctx(s);
    // Austria guarantees Parma (a strong concern); France, a rival neighbour (a moderate one)
    s.diplomacy.treaties.push({ id: 'tr_g', type: 'guarantee', members: ['AUS', 'PAR'], start: { ...s.meta.date } } as never);
    ctx.setRelation('AUS', 'SAR', -10);
    ctx.setRelation('FRA', 'SAR', -10);
    s.states.SAR.treasury = 5000;
    s.states.SAR.infamy = 30;
    executeIntegration(ctx, 'SAR', 'PAR', { level: 'annex', terms: 'title' });
    const c = s.diplomacy.congresses.find((x) => x.kind === 'union' && x.status === 'open');
    return { s, ctx, c };
  }

  it('asks recognize or condemn, and never ends with less infamy than before the integration', () => {
    const { s, ctx, c } = annexWithProtests('con6-recognize');
    expect(c).toBeDefined();
    expect(c!.union?.infamyBefore).toBe(30);
    expect(c!.proposals).toHaveLength(1);
    expect(c!.proposals[0].description).toMatch(/Condenar/);
    expect(congressesView(s).find((x) => x.id === c!.id)?.proposals[0].noLabel).toBe('Reconhecer a união');
    // everyone votes against condemning: the union stands recognized
    const p = c!.proposals[0];
    for (const m of c!.members) {
      p.votes[m] = 'no';
      (c!.pledged ??= {})[`${m}/${p.id}`] = 'PAR';
    }
    c!.round = c!.rounds;
    s.meta.turn += 1; // the congress sat for a month
    congressMonthly(ctx);
    expect(c!.status).toBe('succeeded');
    expect(s.states.SAR.infamy).toBeGreaterThanOrEqual(30);
    expect(s.diplomacy.casusBelli.some((cb) => cb.to === 'SAR' && cb.type === 'treaty_violation' && cb.from === 'AUS')).toBe(false);
  });

  it('condemned: prestige falls and the protesting powers keep the right to act; infamy is not forgiven', () => {
    const { s, ctx, c } = annexWithProtests('con6-condemn');
    const p = c!.proposals[0];
    for (const m of c!.members) {
      p.votes[m] = m === 'SAR' ? 'no' : 'yes';
      (c!.pledged ??= {})[`${m}/${p.id}`] = 'AUS';
    }
    const prestige = s.states.SAR.prestige;
    const infamy = s.states.SAR.infamy;
    c!.round = c!.rounds;
    s.meta.turn += 1; // the congress sat for a month
    congressMonthly(ctx);
    expect(s.states.SAR.prestige).toBeLessThan(prestige);
    expect(s.states.SAR.infamy).toBeGreaterThanOrEqual(Math.min(infamy, 30));
    expect(s.diplomacy.casusBelli.some((cb) => cb.to === 'SAR' && cb.from === 'AUS')).toBe(true);
  });
});

describe('con-7 union by plebiscite: the conditions shown are the engine\'s', () => {
  function kinSetup(seed: string) {
    const s = fresh(seed, 'SAR');
    s.meta.date = { year: 1850, month: 2 };
    const ctx = new Ctx(s);
    const kin = (['PAR', 'MOD', 'LUC', 'TUS'] as StateId[]).find((m) => ctx.neighbors('SAR').includes(m))!;
    expect(kin).toBeDefined();
    const M = s.states[kin];
    const mid = `${kin}.test_national`;
    s.movements[mid] = { id: mid, state: kin, name: 'Nacionalistas', kind: 'nationalist', culture: M.primaryCulture, goal: 'unification', strength: 70, radicalism: 20, supportProvinces: [] };
    M.movements.push(mid);
    ctx.setRelation('SAR', kin, 60);
    s.diplomacy.treaties = s.diplomacy.treaties.filter((t) => !(t.type === 'guarantee' && t.members[1] === kin));
    return { s, ctx, kin };
  }

  it('the Rise tab lists the conditions of nations.ts and "pronto" matches the engine', () => {
    const { s, ctx, kin } = kinSetup('con7-ready');
    const u = unionConditions(ctx, 'SAR', kin);
    const view = progressionView(s)!;
    const k = view.kin.find((x) => x.id === kin)!;
    expect(k.conds).toEqual(u.conds.filter((c) => c.of === 'kin'));
    expect(view.kinMine).toEqual(u.conds.filter((c) => c.of === 'me'));
    expect(k.ready).toBe(u.ready);
    expect(u.ready).toBe(true);
    expect(view.paths.find((p) => p.key === 'kin')?.ready).toBe(true);
    // ready: the engine's yearly plebiscite happens (an event to the player)
    let asked = false;
    for (let i = 0; i < 400 && !asked; i++) {
      s.meta.turn += 1;
      peacefulUnification(new Ctx(s));
      asked = s.pendingEvents.some((e) => e.event.id === `system.union_request.${kin}`);
    }
    expect(asked).toBe(true);
  });

  it('one condition missing: not ready in the view, and the engine never holds the plebiscite', () => {
    const { s, ctx, kin } = kinSetup('con7-not');
    ctx.setRelation('SAR', kin, 30);
    const view = progressionView(s)!;
    const k = view.kin.find((x) => x.id === kin)!;
    expect(k.ready).toBe(false);
    expect(k.conds.find((c) => c.key === 'relation')).toMatchObject({ ok: false, have: '30', need: '40' });
    expect(view.paths.find((p) => p.key === 'kin')?.ready).toBeFalsy();
    for (let i = 0; i < 300; i++) {
      s.meta.turn += 1;
      peacefulUnification(new Ctx(s));
    }
    expect(s.pendingEvents.some((e) => e.event.id === `system.union_request.${kin}`)).toBe(false);
  });
});

describe('con-8/9 modernizing without a foreign shock', () => {
  it('with pressure 12, "Comprar navios e fuzis" works and charges double', () => {
    const s = fresh('con8', 'OTT');
    const st = s.states.OTT;
    st.flags.modernization_pressure = 12;
    delete st.flags.isolated;
    const ctx = new Ctx(s);
    expect(decisionBlocked(ctx, 'OTT', 'modernize_arms')).toBeNull();
    const single = Math.round(Math.max(1, st.income) * 12);
    const prev = decisionPreview(ctx, 'OTT', 'modernize_arms');
    expect(prev.doubled).toBe(true);
    expect(prev.cost).toBe(Math.round(Math.max(1, st.income) * 12 * 2));
    expect(prev.losses.join(' ')).toMatch(/dívida/);
    const debt = st.debt;
    const legit = st.legitimacy;
    expect(takeDecision(ctx, 'OTT', 'modernize_arms')).toBeNull();
    expect(st.debt - debt).toBe(prev.cost);
    expect(prev.cost).toBeGreaterThanOrEqual(single * 2 - 1);
    expect(legit - st.legitimacy).toBe(Math.min(legit, 6));
    // the clergy rises: a clerical movement exists and is pushed up for years
    const cler = st.movements.map((m) => s.movements[m]).find((m) => m && !m.dead && m.kind === 'clerical');
    expect(cler).toBeDefined();
    expect((cler!.mods ?? []).some((x) => x.until > s.meta.turn)).toBe(true);
    // the research tab shows the threshold and each decision's cost, gain and loss
    const r = researchView(s)!;
    expect(r.pressureFloor).toBe(30);
    const iso = r.decisions.find((d) => d.id === 'isolate')!;
    expect(iso.gains.join(' ')).toMatch(/estabilidade \+10/);
    expect(iso.losses.join(' ')).toMatch(/pesquisa/);
  });

  it('above the floor the old price holds', () => {
    const s = fresh('con8-above', 'OTT');
    const st = s.states.OTT;
    st.flags.modernization_pressure = 45;
    delete st.flags.isolated;
    const ctx = new Ctx(s);
    const prev = decisionPreview(ctx, 'OTT', 'modernize_arms');
    expect(prev.doubled).toBe(false);
    expect(prev.cost).toBe(Math.round(Math.max(1, st.income) * 12));
  });
});

describe('con-10/11 the Colonies tab', () => {
  it('lists the colonies in progress (ring, risk) and the targets with the reason they are blocked', () => {
    const s = fresh('con10', 'GBR');
    const ctx = new Ctx(s);
    expect(startColony(ctx, 'GBR', 'PROV_AUCKLAND')).toBeNull();
    const v = coloniesView(s);
    const c = v.colonizing.find((x) => x.province === 'PROV_AUCKLAND')!;
    expect(c.total).toBeGreaterThan(0);
    expect(c.risk).toBeGreaterThanOrEqual(1);
    expect(c.risk).toBeLessThanOrEqual(4);
    expect(c.abandonLoss).toMatch(/prestígio −2/);
    expect(v.targets.length).toBeGreaterThan(0);
    for (const t of v.targets) if (t.blocked) expect(t.short).toBeTruthy();
    expect(v.bases.length).toBeGreaterThan(0);
  });

  it('claiming without the requirements is refused with the Req lines; with them it costs the claim', () => {
    const s = fresh('con11-claim', 'GBR');
    s.exterior.scramble = true;
    s.exterior.colonies.COL_FP = { id: 'COL_FP', name: 'Fernando Pó', owner: null, region: 'africa' as never, value: 5, unrest: 10 };
    const st = s.states.GBR;
    st.navy.ships = 5;
    const ctx = new Ctx(s);
    expect(claimBlocked(ctx, 'GBR', 'COL_FP')).toMatch(/navios/);
    const v = coloniesView(s);
    expect(v.claimOk).toBe(false);
    expect(v.claimReqs.find((r) => r.key === 'ships')).toMatchObject({ ok: false, have: '5', need: '15' });
    expect(applyAction(ctx, { type: 'colony.claim', colony: 'COL_FP' }).ok).toBe(false);
    // the AI is held to the same bar
    expect(claimReqs(ctx, 'FRA').map((r) => r.key)).toEqual(['ships', 'prestige', 'peace', 'tier', 'treasury']);
    st.navy.ships = 20;
    st.prestige = 40;
    st.treasury = 100;
    for (const w of Object.values(s.wars)) if (w.attackers.includes('GBR') || w.defenders.includes('GBR')) delete s.wars[w.id];
    const r = applyAction(new Ctx(s), { type: 'colony.claim', colony: 'COL_FP' });
    expect(r.ok).toBe(true);
    expect(st.treasury).toBe(60);
    expect(s.exterior.colonies.COL_FP.owner).toBe('GBR');
  });

  it('a garrison lowers unrest every month at a monthly cost; a colony can be sold to an interested power', () => {
    const s = fresh('con11-garrison', 'GBR');
    stepInPlace(s); // out of January (the yearly drift)
    s.exterior.colonies.COL_FP = { id: 'COL_FP', name: 'Fernando Pó', owner: 'GBR', region: 'africa' as never, value: 6, unrest: 50 };
    s.states.GBR.colonies.push('COL_FP');
    s.states.GBR.treasury = 500;
    const r = applyAction(new Ctx(s), { type: 'colony.garrison', colony: 'COL_FP', on: true });
    expect(r.ok).toBe(true);
    stepInPlace(s);
    expect(s.exterior.colonies.COL_FP.unrest).toBe(46);
    stepInPlace(s);
    expect(s.exterior.colonies.COL_FP.unrest).toBe(42);
    const view = coloniesView(s).mine.find((c) => c.id === 'COL_FP')!;
    expect(view.garrison).toBe(true);
    expect(view.garrisonCost).toBeGreaterThan(0);
    // a buyer: a great power on good terms with the money
    const ctx = new Ctx(s);
    ctx.setRelation('GBR', 'FRA', 50);
    s.states.FRA.treasury = 5000;
    const buyers = colonyBuyers(ctx, 'GBR', 'COL_FP');
    expect(buyers.some((b) => b.id === 'FRA')).toBe(true);
    const price = buyers.find((b) => b.id === 'FRA')!.price;
    const t = s.states.GBR.treasury;
    expect(applyAction(ctx, { type: 'colony.sell', colony: 'COL_FP', to: 'FRA' }).ok).toBe(true);
    expect(s.exterior.colonies.COL_FP.owner).toBe('FRA');
    expect(s.states.GBR.treasury).toBe(t + price);
    expect(s.states.GBR.colonies).not.toContain('COL_FP');
  });
});
