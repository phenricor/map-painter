// spec 0.6.0 blk-13: the Intervention has every move of the bloc system; each op checks its own result.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, blocMembers, blocsOf, hashState, humanizeIds, interventionMenu, pactOf, replay, rungOf } from '../src/index';

function host(player = 'GBR'): GameHost {
  const h = new GameHost();
  h.newGame({ seed: 'blk13', playerState: player });
  return h;
}

describe('blk-13 acceptance', () => {
  it('"a military pact called Liga Latina between Spain, Sardinia and Austria": the bloc with the three, this month', () => {
    const h = host();
    const turn = h.state.meta.turn;
    expect(h.editor({ op: 'bloc_create', kind: 'pact', identity: 'military', leader: 'ESP', members: ['SAR', 'AUS'], name: 'Liga Latina' })).toBeNull();
    const ctx = new Ctx(h.state);
    const b = pactOf(ctx, 'ESP')!;
    expect(b.name).toBe('Liga Latina');
    expect(blocMembers(ctx, b)).toEqual(['AUS', 'SAR']);
    expect(h.state.meta.turn).toBe(turn);
    // Austria led the German Confederation: it leaves, the Confederation goes on under its strongest member
    const conf = blocsOf(ctx, 'BAV').pact!;
    expect(conf.leader).not.toBe('AUS');
    expect(blocMembers(ctx, conf)).not.toContain('AUS');
    const line = h.state.chronicle.filter((e) => e.kind === 'editor.intervention').pop()!.text;
    expect(line).toMatch(/Liga Latina/);
    expect(line).toMatch(/Império Austríaco deixa Confederação Germânica/);
  });

  it('"give the Philippines a dominion": the state is born in the Spanish empire, on the dominion rung', () => {
    const h = host();
    expect(h.editor({ op: 'release_dominion', nation: 'philippines', from: 'ESP', rung: 'dominion' })).toBeNull();
    const ctx = new Ctx(h.state);
    const phi = Object.keys(h.state.states).find((x) => h.state.states[x].name === 'Filipinas' && ctx.exists(x))!;
    expect(rungOf(ctx, phi)).toBe('dominion');
    expect(blocsOf(ctx, phi).empire?.leader).toBe('ESP');
  });
});

describe('blk-13 the ops', () => {
  it('join, rung, leader, cohesion, agenda, leave and dissolve do what they say; refusals carry the reason', () => {
    const h = host();
    expect(h.editor({ op: 'bloc_create', kind: 'pact', identity: 'ideological', leader: 'RUS', members: ['AUS'], name: 'Santa Aliança' })).toBeNull();
    // the same regime is needed even by decree (the monthly rule would undo it)
    expect(h.editor({ op: 'bloc_join', bloc: 'Santa Aliança', state: 'GBR' })).toMatch(/mesmo regime/);
    expect(h.editor({ op: 'bloc_join', bloc: 'Santa Aliança', state: 'SIC' })).toBeNull();
    expect(h.editor({ op: 'bloc_leader', bloc: 'Santa Aliança', state: 'AUS' })).toBeNull();
    let ctx = new Ctx(h.state);
    const b = pactOf(ctx, 'RUS')!;
    expect(b.leader).toBe('AUS');
    expect(blocMembers(ctx, b)).toEqual(['RUS', 'SIC']);
    expect(h.editor({ op: 'bloc_cohesion', bloc: b.id, value: 33 })).toBeNull();
    expect(pactOf(new Ctx(h.state), 'RUS')!.cohesion).toBe(33);
    expect(h.editor({ op: 'bloc_agenda', bloc: b.id, stance: 'contain', rivals: ['FRA'], why: 'Conter a revolução.' })).toBeNull();
    expect(pactOf(new Ctx(h.state), 'RUS')!.agenda).toMatchObject({ stance: 'contain', rivals: ['FRA'], source: 'editor' });
    expect(h.editor({ op: 'bloc_leave', bloc: b.id, state: 'SIC' })).toBeNull();
    expect(pactOf(new Ctx(h.state), 'SIC')).toBeUndefined();
    expect(h.editor({ op: 'bloc_dissolve', bloc: b.id })).toBeNull();
    ctx = new Ctx(h.state);
    expect(pactOf(ctx, 'RUS')).toBeUndefined();
    expect(h.editor({ op: 'bloc_cohesion', bloc: 'emp:GBR', value: 50 })).toMatch(/satisfação/);
    expect(h.editor({ op: 'bloc_rename', bloc: 'nada', name: 'x' })).toBe('Bloco inexistente');
  });

  it('the empire: a subject moves up and down the ladder; the sphere is only for a great power', () => {
    const h = host();
    expect(h.editor({ op: 'bloc_join', bloc: 'emp:GBR', state: 'HAW' })).toBeNull();
    expect(rungOf(new Ctx(h.state), 'HAW')).toBe('sphere');
    expect(h.editor({ op: 'bloc_rung', bloc: 'emp:GBR', state: 'HAW', rung: 'protectorate' })).toBeNull();
    expect(rungOf(new Ctx(h.state), 'HAW')).toBe('protectorate');
    expect(h.state.states.HAW.overlord).toBe('GBR');
    expect(h.editor({ op: 'bloc_rung', bloc: 'emp:GBR', state: 'HAW', rung: 'sphere' })).toBeNull();
    expect(h.state.states.HAW.overlord).toBeUndefined();
    expect(h.editor({ op: 'bloc_leave', bloc: 'emp:GBR', state: 'HAW' })).toBeNull();
    expect(rungOf(new Ctx(h.state), 'HAW')).toBeUndefined();
    expect(h.editor({ op: 'release_dominion', nation: 'cuba', from: 'ESP', rung: 'sphere' })).toMatch(/grande potência/);
    // an empire is made by decree too: a leader and its subjects
    expect(h.editor({ op: 'bloc_create', kind: 'empire', leader: 'ESP', members: ['POR'], name: 'Império Ibérico' })).toBeNull();
    const ctx = new Ctx(h.state);
    expect(rungOf(ctx, 'POR')).toBe('protected');
    expect(blocsOf(ctx, 'POR').empire?.name).toBe('Império Ibérico');
    expect(h.editor({ op: 'bloc_dissolve', bloc: 'Império Ibérico' })).toBeNull();
    expect(rungOf(new Ctx(h.state), 'POR')).toBeUndefined();
  });

  it('a commercial league by decree; its members leave their old union', () => {
    const h = host();
    expect(h.editor({ op: 'bloc_create', kind: 'league', leader: 'BAV', members: ['WUR', 'BAD'], name: 'Liga do Sul' })).toBeNull();
    const ctx = new Ctx(h.state);
    expect(blocsOf(ctx, 'WUR').league?.leader).toBe('BAV');
    expect(blocMembers(ctx, blocsOf(ctx, 'PRU').league!)).not.toContain('WUR');
  });

  it('the ops are logged and replay to the same state', () => {
    const h = host();
    h.editor({ op: 'bloc_create', kind: 'pact', identity: 'military', leader: 'ESP', members: ['SAR', 'POR'], name: 'Liga Latina' });
    h.editor({ op: 'release_dominion', nation: 'philippines', from: 'ESP', rung: 'dominion' });
    h.advance(1);
    expect(hashState(replay(h.state))).toBe(hashState(h.state));
  });
});

describe('blk-13 what the Director reads and the player sees', () => {
  it('the menu lists the blocs by name with members and rungs, and the peoples with a possible state', () => {
    const h = host();
    const menu = interventionMenu(h.state, 'Dê domínio às Filipinas');
    expect(menu).toMatch(/emp:GBR = "Império Britânico" \(empire\), líder GBR, membros [^;]*EIC company/);
    expect(menu).toMatch(/philippines \(Filipinas\) em ESP, 19 províncias/);
  });
  it('a bloc id in the text becomes its name', () => {
    const h = host();
    expect(humanizeIds(h.state, 'Reforçar pc:TR_GERMAN_CONFEDERATION agora.')).toBe('Reforçar Confederação Germânica agora.');
  });
});
