// spec 0.6.2: the confederation is the country's pact (conf), and a congress ruling waits for its obliged party, who
// may refuse it: sanctions, a casus belli to enforce it, a coalition only if the powers decide it (cgr).
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, allBlocs, blocList, blocsOf, concludePeace, congressMonthly, requestCongress, startWar } from '../src/index';
import { assessIntegration } from '../src/systems/integration';
import { acceptRuling, defyRuling, rulingOutlook, rulingsMonthly } from '../src/systems/rulings';

/** Russia took an Ottoman province; a revision congress votes it back (every vote fixed by the test) */
function revision(seed: string, player = 'GBR') {
  const host = new GameHost();
  host.newGame({ seed, playerState: player });
  const s = host.state;
  const ctx = new Ctx(s);
  const pid = Object.keys(s.provinces).sort().find((k) => s.provinces[k].owner === 'OTT' && s.provinces[k].cores.includes('OTT'))!;
  s.provinces[pid].owner = 'RUS';
  s.provinces[pid].controller = 'RUS';
  s.worldFlags[`acq:${pid}`] = `${s.meta.turn}:OTT:RUS`;
  // since spec 0.10.0 con-3 a power at war stays home: a quiet world, so every power with a stake goes
  s.wars = {};
  ctx.warsChanged();
  ctx.invalidate();
  expect(requestCongress(ctx, player === 'RUS' ? 'GBR' : player, { subject: 'RUS' }).ok || requestCongress(ctx, 'FRA', { subject: 'RUS' }).ok).toBe(true);
  const c = s.diplomacy.congresses.find((x) => x.status === 'open' && x.subject === 'RUS')!;
  const motion = c.proposals[0];
  for (const m of c.members) if (m !== 'RUS' && s.states[m].tier === 'great_power') ctx.setRelation(m, 'RUS', 0);
  for (const m of c.members) {
    const v = m === 'RUS' ? 'no' : 'yes';
    motion.votes[m] = v;
    (c.pledged ??= {})[`${m}/${motion.id}`] = v === 'yes' ? 'GBR' : 'RUS';
  }
  s.meta.turn = Math.max(1, s.meta.turn);
  for (let i = 0; i < 6 && c.status === 'open'; i++) congressMonthly(ctx);
  return { host, s, ctx, c, pid };
}

describe('cgr-1 the obliged party answers', () => {
  it('a revision adopted against Russia waits: the province stays until it answers; accepting gives it back', () => {
    const { s, ctx, c, pid } = revision('cgr1-accept');
    expect(c.status).toBe('awaiting');
    expect(c.ruling).toMatchObject({ obligated: 'RUS' });
    expect(c.ruling!.deadline - s.meta.turn).toBe(ctx.bal.rulings.answerMonths);
    expect(s.provinces[pid].owner).toBe('RUS');
    acceptRuling(ctx, c);
    expect(c.status).toBe('succeeded');
    expect(s.provinces[pid].owner).toBe('OTT');
  });

  it('the player obliged gets the choice with what a refusal brings; silence counts as acceptance', () => {
    const { s, ctx, c, pid } = revision('cgr1-player', 'RUS');
    const ev = s.pendingEvents.find((p) => p.event.id === 'system.congress_ruling');
    expect(ev).toBeDefined();
    expect(ev!.event.text).toMatch(/infâmia \+10/);
    expect(ev!.event.text).toMatch(/embargo de 24 meses/);
    expect(ev!.event.choices.find((x) => x.id === 'accept')!.default).toBe(true);
    s.pendingEvents = [];
    s.meta.turn = c.ruling!.deadline;
    rulingsMonthly(ctx);
    expect(c.status).toBe('succeeded');
    expect(s.provinces[pid].owner).toBe('OTT');
  });

  it('the AI weighs it: a small state before united great powers accepts more readily than a strong one with friends', () => {
    const { ctx, c } = revision('cgr1-ai');
    const strong = rulingOutlook(ctx, c, c.ruling!).acceptChance;
    const weak = rulingOutlook(ctx, c, { ...c.ruling!, obligated: 'SAX' }).acceptChance;
    expect(weak).toBeGreaterThan(strong);
  });
});

describe('cgr-2/3 a refusal', () => {
  it('sanctions by the relation before, infamy, the embargo, a casus belli for every power that voted it', () => {
    const { s, ctx, c, pid } = revision('cgr2-defy');
    const yes = c.ruling!.yes;
    const [friend, hostile] = yes.filter((m) => m !== 'GBR');
    ctx.setRelation(friend, 'RUS', 50);
    ctx.setRelation(hostile, 'RUS', -50);
    ctx.setRelation('GBR', 'RUS', 0);
    const infamy = s.states.RUS.infamy;
    defyRuling(ctx, c);
    expect(c.status).toBe('defied');
    expect(s.provinces[pid].owner).toBe('RUS');
    expect(Math.round(ctx.relation(friend, 'RUS'))).toBe(50 - ctx.bal.rulings.relFriend);
    expect(Math.round(ctx.relation(hostile, 'RUS'))).toBe(-50 - ctx.bal.rulings.relHostile);
    expect(Math.round(ctx.relation('GBR', 'RUS'))).toBe(-ctx.bal.rulings.relNeutral);
    expect(s.states.RUS.infamy).toBeCloseTo(Math.min(100, infamy + ctx.bal.rulings.infamy));
    expect(Number(s.states.RUS.flags.embargo_until)).toBe(s.meta.turn + 24);
    for (const m of yes) expect(s.diplomacy.casusBelli.some((x) => x.from === m && x.to === 'RUS' && x.type === 'congress' && x.congress === c.id)).toBe(true);
  });

  it('no war in the month of the refusal; a coalition only when its strength passes the refuser', () => {
    const { s, ctx, c } = revision('cgr3-coalition');
    defyRuling(ctx, c);
    rulingsMonthly(ctx);
    expect(c.ruling!.war).toBeUndefined();
    // too weak: never, however long
    const o = rulingOutlook(ctx, c, c.ruling!);
    if (!o.coalition.enough) {
      for (let i = 0; i < 12; i++) {
        s.meta.turn++;
        rulingsMonthly(ctx);
      }
      expect(c.ruling!.war).toBeUndefined();
    }
    // strong enough: the powers may decide it, and the war enforces the ruling
    for (const m of c.ruling!.yes) s.states[m].army.size *= 6;
    ctx.invalidate();
    expect(rulingOutlook(ctx, c, c.ruling!).coalition.enough).toBe(true);
    for (let i = 0; i < 24 && !c.ruling!.war; i++) {
      s.meta.turn++;
      rulingsMonthly(ctx);
    }
    const w = s.wars[c.ruling!.war!];
    expect(w).toBeDefined();
    expect(w.goals[0]).toMatchObject({ kind: 'enforce', congress: c.id });
    expect(w.defenders[0]).toBe('RUS');
  });

  it('the enforcement war: won, the ruling is imposed; lost, Russia keeps what it had', () => {
    const won = revision('cgr3-won');
    defyRuling(won.ctx, won.c);
    const w = startWar(won.ctx, 'GBR', 'RUS', { kind: 'enforce', by: 'GBR', target: 'RUS', congress: won.c.id }, 'congress', true);
    concludePeace(won.ctx, w, [{ kind: 'enforce', congress: won.c.id }], 'att');
    expect(won.s.provinces[won.pid].owner).toBe('OTT');
    const lost = revision('cgr3-lost');
    defyRuling(lost.ctx, lost.c);
    const w2 = startWar(lost.ctx, 'GBR', 'RUS', { kind: 'enforce', by: 'GBR', target: 'RUS', congress: lost.c.id }, 'congress', true);
    concludePeace(lost.ctx, w2, [{ kind: 'white_peace' }], 'none');
    expect(lost.s.provinces[lost.pid].owner).toBe('RUS');
    expect(lost.s.worldFlags[`acq:${lost.pid}`]).toBeUndefined();
  });

  it('the player who voted it may enforce it: the goal is offered and the declaration carries no surprise infamy', () => {
    const { host, ctx, c } = revision('cgr3-player');
    defyRuling(ctx, c);
    const opt = host.enforceOption('RUS');
    expect(opt).toMatchObject({ congress: c.id });
    const before = host.state.states.GBR.infamy;
    const dr = host.act({ type: 'war.declare', target: 'RUS', goal: { kind: 'enforce', by: 'GBR', target: 'RUS', congress: c.id } });
    expect(dr.ok).toBe(true);
    expect(host.state.states.GBR.infamy).toBe(before);
    expect(c.ruling!.war).toBeDefined();
  });
});

describe('cgr: an imposed peace is contestable too', () => {
  it('the beaten leader answers; until then the war goes on', () => {
    const host = new GameHost();
    host.newGame({ seed: 'cgr-war', playerState: 'GBR' });
    const s = host.state;
    const ctx = new Ctx(s);
    const w = startWar(ctx, 'AUS', 'SAR', { kind: 'conquer', by: 'AUS', target: 'SAR' }, 'none', true);
    w.warScore = 60;
    // spec 0.18.0 paz-12: the congress grants what the score against the enemy allows — Austria holds Sardinia's land
    for (const pid of ctx.provincesOf('SAR')) if (pid !== s.states.SAR.capital) s.provinces[pid].controller = 'AUS';
    expect(requestCongress(ctx, 'GBR', { warId: w.id }).ok).toBe(true);
    const c = s.diplomacy.congresses.find((x) => x.status === 'open' && x.warId === w.id)!;
    const terms = c.proposals[1];
    for (const m of c.members) {
      const v = m === 'SAR' ? 'no' : 'yes';
      terms.votes[m] = v;
      (c.pledged ??= {})[`${m}/${terms.id}`] = 'GBR';
      if (c.proposals[0]) c.proposals[0].votes[m] = 'no';
    }
    s.meta.turn = Math.max(1, s.meta.turn);
    for (let i = 0; i < 6 && c.status === 'open'; i++) congressMonthly(ctx);
    if (c.status === 'awaiting') {
      expect(c.ruling!.obligated).toBe('SAR');
      expect(s.wars[w.id]).toBeDefined();
      acceptRuling(ctx, c);
      expect(s.wars[w.id]).toBeUndefined();
    } else expect(['succeeded', 'failed']).toContain(c.status);
  });
});

describe('conf the confederation is the pact', () => {
  it('in another pact, a confederation is refused with the reason', () => {
    const h = new GameHost();
    h.newGame({ seed: 'conf1', playerState: 'ESP' });
    h.editor({ op: 'bloc_create', kind: 'pact', identity: 'military', leader: 'ESP', members: ['SAR'], name: 'Liga Latina' });
    const ctx = new Ctx(h.state);
    expect(assessIntegration(ctx, 'ESP', 'POR', { level: 'confederation' }).blockers.join(' ')).toMatch(/já está em Liga Latina; saia antes/);
  });

  it('shown as "confederação · só defesa"; two pacts become one the next month', () => {
    const h = new GameHost();
    h.newGame({ seed: 'conf2', playerState: 'ESP' });
    expect(allBlocs(new Ctx(h.state)).find((b) => b.name === 'Confederação Germânica')!.kindLabel).toBe('confederação · só defesa');
    h.editor({ op: 'bloc_create', kind: 'pact', identity: 'military', leader: 'ESP', members: ['SAR'], name: 'Liga Latina' });
    h.editor({ op: 'treaty_add', type: 'confederation', members: ['ESP', 'POR'], name: 'Confederação Ibérica' });
    h.advance(1);
    const ctx = new Ctx(h.state);
    const pacts = blocList(ctx).filter((b) => b.kind === 'pact' && (b.leader === 'ESP' || (b.members ?? []).includes('ESP') || b.treatyId && h.state.diplomacy.treaties.find((t) => t.id === b.treatyId)?.members.includes('ESP')));
    expect(pacts.map((b) => b.name)).toEqual(['Confederação Ibérica']);
    expect(blocsOf(ctx, 'ESP').pact?.identity).toBe('confederation');
  });
});
