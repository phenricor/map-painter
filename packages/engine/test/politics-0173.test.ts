// 0.17.3 review: rules that were stated but not enforced, and money that turned into debt unnoticed
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost } from '../src/index';
import { lawDetail } from '../src/systems/laws';
import { declareWar, joinWarCheck } from '../src/systems/war';
import { factionsYearly } from '../src/systems/subgroups';
import { typeIdeal } from '../src/systems/lawbook';

function game(seed: string, player = 'GBR'): GameHost {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
}

describe('rev-10 — neutrality locks joining a war, except to defend who guarantees us', () => {
  it('a neutral ally cannot join; the same ally under an open foreign policy can', () => {
    const h = game('rev10');
    const s = h.state;
    const ctx = new Ctx(s);
    s.diplomacy.treaties.push({ type: 'alliance', members: ['GBR', 'POR'], since: ctx.turn } as never);
    declareWar(ctx as never, 'ESP', 'POR', 'conquest' as never);
    const war = Object.values(s.wars).find((x) => x.defenders.includes('POR'))!;
    expect(war).toBeTruthy();
    s.states.GBR.reforms.foreign_policy = 0;
    expect(joinWarCheck(ctx, 'GBR', war, 'def').blocked).toBeTruthy();
    s.states.GBR.reforms.foreign_policy = 2;
    expect(joinWarCheck(ctx, 'GBR', war, 'def').blocked).toBeNull();
  });
});

describe('rev-11 — every tariff option has a rate', () => {
  it('no NaN in the tariff detail', () => {
    const h = game('rev11');
    const text = lawDetail(new Ctx(h.state), 'GBR', 'tariff').map((d) => d.lines.map((l) => l.text).join(' ')).join(' ');
    expect(text).not.toContain('NaN');
  });
});

describe('rev-12 — a favour the treasury cannot pay lapses; it never becomes debt', () => {
  it('with an empty treasury, the favoured subgroup gets nothing and the treasury is untouched', () => {
    const h = game('rev12', 'FRA');
    const ctx = new Ctx(h.state);
    const st = h.state.states.FRA;
    const P = st.politics!;
    const g = P.groups.find((x) => (x.factions?.length ?? 0) > 1)!;
    const f = g.factions![g.factions!.length - 1];
    st.cabinet!.portfolios['interior.groups'] = 'manual' as never;
    P.favor = { [g.id]: f.id };
    st.treasury = 0;
    const approval = f.approval;
    factionsYearly(ctx, (ty, law) => typeIdeal(ty, law)[0], () => undefined);
    expect(st.treasury).toBe(0);
    expect(f.approval).toBe(approval);
  });
});
