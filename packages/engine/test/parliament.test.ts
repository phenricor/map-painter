// Parliaments, elections and cabinets (docs/03 § 3.6), with parties as entities (docs/03 § 3.7.3).
import { describe, expect, it } from 'vitest';
import type { GameState, Ideology, Parliament } from '@mp/shared';
import { Ctx, GameHost, cabinetSeats, coalitionOptions, holdElection, newParty, parliamentMonthly, partyFamily, reformVote, represented, setBalanceOverride, voteShares, Rng } from '../src/index';
import { fresh, run } from './helpers';

/** long synchronous loops starve the vitest worker RPC; yield now and then */
const yieldToRunner = () => new Promise<void>((r) => setImmediate(r));

/** parties `${id}.${family}` for the families given (created if missing) */
function withParties(s: GameState, id: string, fams: Ideology[]): void {
  const ctx = new Ctx(s);
  const P = s.states[id].politics!;
  for (const f of fams) if (!P.parties.some((p) => p.id === `${id}.${f}`)) newParty(ctx, id, { slug: f, ideology: f });
}
const chamber = (id: string, seats: Record<string, number>, cabinet: string[] = []): Parliament => ({
  seats: Object.fromEntries(Object.entries(seats).map(([k, v]) => [`${id}.${k}`, v])),
  cabinet: cabinet.map((k) => `${id}.${k}`),
  lastElection: 0,
  nextElection: 48,
});

describe('parliament', () => {
  it('constitutional states start with a 100-seat chamber of named parties and a government; absolute monarchies have none', () => {
    const s = fresh('parl-start', 'SAR');
    const ctx = new Ctx(s);
    let n = 0;
    for (const id of ctx.liveStates()) {
      const st = s.states[id];
      if (['constitutional_monarchy', 'parliamentary_monarchy', 'republic', 'confederation'].includes(st.government) && st.tier !== 'insurgent' && st.flags.native === undefined) {
        n++;
        const p = st.parliament!;
        expect(Object.values(p.seats).reduce<number>((a, b) => a + (b ?? 0), 0), id).toBe(100);
        expect(p.cabinet.length, id).toBeGreaterThan(0);
        expect(st.rulingIdeology).toBe(partyFamily(ctx, p.cabinet[0]));
        for (const pid of Object.keys(p.seats)) expect(st.politics!.parties.some((x) => x.id === pid), pid).toBe(true);
      } else expect(st.parliament, id).toBeUndefined();
    }
    expect(n).toBeGreaterThan(5);
    expect(s.states.SAR.parliament).toBeUndefined();
    // historical parties from the content
    expect(s.states.BRA.politics!.parties.map((p) => p.short).sort()).toEqual(['Luzias', 'Saquaremas']);
  });

  it('coalitions are minimal, contiguous on the left–right axis, the largest party first', () => {
    const s = fresh('parl-coal', 'SAR');
    withParties(s, 'BEL', ['conservative', 'liberal', 'radical', 'socialist', 'clerical']);
    const ctx = new Ctx(s);
    s.states.BEL.parliament = chamber('BEL', { conservative: 30, liberal: 40, radical: 12, socialist: 8, clerical: 10 });
    const opts = coalitionOptions(ctx, 'BEL');
    expect(opts[0].parties).toEqual(['BEL.liberal', 'BEL.radical']);
    expect(opts[0].seats).toBe(52);
    for (const o of opts.filter((x) => x.majority)) expect(o.seats).toBeGreaterThan(50);
    // no coalition skips a party in between (liberals cannot ally with clericals over the conservatives)
    expect(opts.some((o) => o.parties.includes('BEL.liberal') && o.parties.includes('BEL.clerical') && !o.parties.includes('BEL.conservative'))).toBe(false);
    s.states.BEL.parliament = chamber('BEL', { liberal: 55, conservative: 45 });
    expect(coalitionOptions(ctx, 'BEL')[0].parties).toEqual(['BEL.liberal']);
    expect(opts.some((o) => !o.majority && o.parties.length === 1)).toBe(true);
  });

  it('votes on laws: the cabinet votes with the government, the others by what their base gains', () => {
    const s = fresh('parl-votes', 'SAR');
    withParties(s, 'BEL', ['conservative', 'liberal', 'radical', 'reactionary']);
    const ctx = new Ctx(s);
    const st = s.states.BEL;
    st.parliament = chamber('BEL', { conservative: 30, liberal: 50, radical: 12, reactionary: 8 }, ['liberal', 'radical']);
    const lib = reformVote(ctx, 'BEL', 'press_freedom', 1)!;
    expect(lib.yes).toBeGreaterThan(50);
    expect(lib.chance).toBeGreaterThan(0.8);
    st.parliament = chamber('BEL', { conservative: 52, liberal: 30, reactionary: 18 }, ['conservative']);
    const con = reformVote(ctx, 'BEL', 'press_freedom', 1)!;
    expect(con.parties.find((x) => x.party === 'BEL.conservative')!.vote).toBe('yes');
    expect(con.parties.find((x) => x.party === 'BEL.reactionary')!.vote).toBe('no');
  });

  it('a constitution brings a chamber; with no majority the player chooses who governs (or the autopilot does)', () => {
    const h = new GameHost();
    h.newGame({ seed: 'parl-sar', playerState: 'SAR' });
    const s = h.state;
    s.states.SAR.government = 'constitutional_monarchy';
    s.states.SAR.reforms.constitution = 1;
    const ctx = new Ctx(s);
    holdElection(ctx, 'SAR', 'teste', new Rng('x'));
    withParties(s, 'SAR', ['conservative', 'liberal', 'radical', 'reactionary']);
    const hung = () => chamber('SAR', { conservative: 40, liberal: 40, radical: 12, reactionary: 8 }).seats;
    s.states.SAR.parliament!.seats = hung();
    s.states.SAR.parliament!.cabinet = [];
    s.states.SAR.parliament!.pending = undefined;
    s.pendingEvents = [];
    for (let i = 0; i < 30 && !s.states.SAR.parliament!.pending; i++) {
      s.states.SAR.parliament!.nextElection = s.meta.turn;
      parliamentMonthly(new Ctx(s));
      if (!s.states.SAR.parliament!.pending) s.states.SAR.parliament!.seats = hung();
    }
    const p = s.states.SAR.parliament!;
    if (p.pending) {
      const ev = s.pendingEvents.find((e) => e.event.id === 'system.cabinet')!;
      expect(ev).toBeTruthy();
      expect(ev.event.choices.length).toBeGreaterThan(1);
      const pick = coalitionOptions(new Ctx(s), 'SAR')[0];
      const leg = s.states.SAR.legitimacy;
      expect(h.act({ type: 'parliament.cabinet', parties: pick.parties }).ok).toBe(true);
      // answering the chamber's call costs nothing
      expect(s.states.SAR.legitimacy).toBe(leg);
      expect(p.pending).toBeFalsy();
      expect(s.states.SAR.rulingIdeology).toBe(partyFamily(new Ctx(s), pick.parties[0]));
      expect(s.pendingEvents.some((e) => e.event.id === 'system.cabinet')).toBe(false);
    }
    s.settings.autoPolitics = true;
    p.seats = hung();
    p.cabinet = [];
    p.nextElection = s.meta.turn;
    parliamentMonthly(new Ctx(s));
    expect(s.states.SAR.parliament!.pending).toBeFalsy();
    expect(s.states.SAR.parliament!.cabinet.length).toBeGreaterThan(0);
  });

  it('early elections wait a year; the crown may change a constitutional cabinet (legitimacy), a parliamentary regime may not', () => {
    const h = new GameHost();
    h.newGame({ seed: 'parl-dissolve', playerState: 'BEL' });
    const s = h.state;
    const st = s.states.BEL;
    withParties(s, 'BEL', ['conservative', 'liberal', 'radical', 'socialist', 'clerical']);
    st.government = 'constitutional_monarchy';
    st.legitimacy = 80;
    st.parliament = chamber('BEL', { conservative: 30, liberal: 40, radical: 12, socialist: 8, clerical: 10 }, ['liberal', 'radical']);
    st.parliament.lastElection = s.meta.turn;
    expect(h.act({ type: 'parliament.dissolve' }).ok).toBe(false);
    st.parliament.lastElection = s.meta.turn - 13;
    const stab = st.stability;
    expect(h.act({ type: 'parliament.dissolve' }).ok).toBe(true);
    expect(st.parliament!.lastElection).toBe(s.meta.turn);
    expect(st.stability).toBeLessThan(stab + 0.01);
    expect(st.legitimacy).toBeLessThan(80);
    st.parliament = chamber('BEL', { conservative: 30, liberal: 40, radical: 12, socialist: 8, clerical: 10 }, ['liberal', 'radical']);
    const other = coalitionOptions(new Ctx(s), 'BEL').find((o) => o.parties.join() !== 'BEL.liberal,BEL.radical')!;
    expect(h.act({ type: 'parliament.cabinet', parties: other.parties }).ok).toBe(true);
    expect(h.act({ type: 'parliament.cabinet', parties: ['BEL.liberal', 'BEL.radical'] }).ok).toBe(false); // cooldown
    st.government = 'parliamentary_monarchy';
    st.parliament!.lastDismissal = -999;
    expect(h.act({ type: 'parliament.cabinet', parties: ['BEL.liberal', 'BEL.radical'] }).text).toMatch(/só a câmara/);
  });

  it('official candidates cost money and legitimacy and bring votes', () => {
    const h = new GameHost();
    h.newGame({ seed: 'parl-back', playerState: 'BEL' });
    withParties(h.state, 'BEL', ['radical']);
    const st = h.state.states.BEL;
    st.treasury = 1000;
    const before = voteShares(new Ctx(h.state), 'BEL').shares['BEL.radical'];
    const leg = st.legitimacy;
    expect(h.act({ type: 'parliament.back', party: 'BEL.radical' }).ok).toBe(true);
    expect(st.treasury).toBeLessThan(1000);
    expect(st.legitimacy).toBeLessThan(leg);
    expect(voteShares(new Ctx(h.state), 'BEL').shares['BEL.radical']).toBeGreaterThan(before);
    expect(h.act({ type: 'parliament.back', party: 'BEL.liberal' }).ok).toBe(false);
  });

  it('a minority cabinet falls sooner or later; a movement whose party governs is represented', () => {
    setBalanceOverride({ parliament: { minorityFall: 1 } });
    try {
      const s = fresh('parl-fall', 'SAR');
      withParties(s, 'BEL', ['conservative', 'liberal', 'radical', 'socialist', 'clerical']);
      const st = s.states.BEL;
      st.parliament = chamber('BEL', { conservative: 30, liberal: 40, radical: 12, socialist: 8, clerical: 10 }, ['liberal']);
      st.parliament.nextElection = s.meta.turn + 40;
      expect(cabinetSeats(st.parliament)).toBeLessThan(51);
      parliamentMonthly(new Ctx(s));
      expect(st.parliament.cabinet.join()).not.toBe('BEL.liberal');
      expect(cabinetSeats(st.parliament)).toBeGreaterThan(50);
      expect(represented(st, 'liberal')).toBe(st.parliament.cabinet.includes('BEL.liberal') || st.parliament.cabinet.includes('BEL.radical'));
    } finally {
      setBalanceOverride({});
    }
  });

  it('over decades, elections and cabinet changes happen across Europe', async () => {
    const s = fresh('parl-decades', 'SAR', { autoPolitics: true });
    // a long synchronous test starves the runner's RPC on CI ("Timeout calling onTaskUpdate")
    for (let y = 0; y < 25; y++) {
      run(s, 12);
      await yieldToRunner();
    }
    const elections = s.chronicle.filter((c) => (c.data as { election?: boolean })?.election).length;
    const cabinets = s.chronicle.filter((c) => (c.data as { cabinet?: unknown })?.cabinet).length;
    expect(elections).toBeGreaterThan(3);
    expect(cabinets).toBeGreaterThan(1);
  });
});
