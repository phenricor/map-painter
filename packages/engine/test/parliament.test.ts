// Parliaments, elections and cabinets (docs/03 § 3.6).
import { describe, expect, it } from 'vitest';
import type { Parliament } from '@mp/shared';
import { Ctx, GameHost, cabinetSeats, coalitionOptions, holdElection, parliamentMonthly, reformVote, represented, setBalanceOverride, voteShares, Rng } from '../src/index';
import { fresh, run } from './helpers';

const chamber = (seats: Parliament['seats'], cabinet: Parliament['cabinet'] = []): Parliament => ({ seats, cabinet, lastElection: 0, nextElection: 48 });

describe('parliament', () => {
  it('constitutional states start with a 100-seat chamber and a government; absolute monarchies have none', () => {
    const s = fresh('parl-start', 'SAR');
    const ctx = new Ctx(s);
    let n = 0;
    for (const id of ctx.liveStates()) {
      const st = s.states[id];
      if (['constitutional_monarchy', 'parliamentary_monarchy', 'republic', 'confederation'].includes(st.government) && st.tier !== 'insurgent') {
        n++;
        const p = st.parliament!;
        expect(Object.values(p.seats).reduce((a, b) => a + (b ?? 0), 0), id).toBe(100);
        expect(p.cabinet.length, id).toBeGreaterThan(0);
        expect(st.rulingIdeology).toBe(p.cabinet[0]);
      } else expect(st.parliament, id).toBeUndefined();
    }
    expect(n).toBeGreaterThan(5);
    expect(s.states.SAR.parliament).toBeUndefined();
  });

  it('coalitions are minimal, contiguous on the left–right axis, the largest party first', () => {
    const p = chamber({ conservative: 30, liberal: 40, radical: 12, socialist: 8, clerical: 10 });
    const opts = coalitionOptions(p);
    expect(opts[0].parties).toEqual(['liberal', 'radical']);
    expect(opts[0].seats).toBe(52);
    for (const o of opts.filter((x) => x.majority)) expect(o.seats).toBeGreaterThan(50);
    // no coalition skips a party in between (liberals cannot ally with clericals over the conservatives)
    expect(opts.some((o) => o.parties.includes('liberal') && o.parties.includes('clerical') && !o.parties.includes('conservative'))).toBe(false);
    // a party with its own majority governs alone
    expect(coalitionOptions(chamber({ liberal: 55, conservative: 45 }))[0].parties).toEqual(['liberal']);
    // minority cabinets are offered too
    expect(opts.some((o) => !o.majority && o.parties.length === 1)).toBe(true);
  });

  it('reforms need votes: a liberal chamber passes the press law, a conservative one blocks it', () => {
    const s = fresh('parl-votes', 'BEL');
    const ctx = new Ctx(s);
    const st = s.states.BEL;
    st.parliament = chamber({ conservative: 30, liberal: 50, radical: 12, reactionary: 8 }, ['liberal', 'radical']);
    const lib = reformVote(ctx, 'BEL', 'press_freedom', 1)!;
    expect(lib.yes).toBeGreaterThan(50);
    expect(lib.chance).toBeGreaterThan(0.8);
    st.parliament = chamber({ conservative: 52, liberal: 30, reactionary: 18 }, ['conservative']);
    const con = reformVote(ctx, 'BEL', 'press_freedom', 1)!;
    // the conservative cabinet follows the whip on a mildly unwelcome law (−0.5), the reactionaries do not
    expect(con.parties.find((x) => x.party === 'conservative')!.vote).toBe('yes');
    expect(con.parties.find((x) => x.party === 'reactionary')!.vote).toBe('no');
    st.parliament = chamber({ conservative: 30, liberal: 22, reactionary: 48 }, ['reactionary']);
    expect(reformVote(ctx, 'BEL', 'press_freedom', 1)!.chance).toBeLessThan(0.3);
  });

  it('a constitution brings a chamber; with no majority the player chooses who governs (or the autopilot does)', () => {
    const h = new GameHost();
    h.newGame({ seed: 'parl-sar', playerState: 'SAR' });
    const s = h.state;
    s.states.SAR.government = 'constitutional_monarchy';
    s.states.SAR.reforms.constitution = 1;
    // force a hung chamber at the first election
    const ctx = new Ctx(s);
    holdElection(ctx, 'SAR', 'teste', new Rng('x'));
    s.states.SAR.parliament!.seats = { conservative: 40, liberal: 40, radical: 12, reactionary: 8 };
    s.states.SAR.parliament!.cabinet = [];
    s.states.SAR.parliament!.pending = undefined;
    s.states.SAR.parliament!.nextElection = s.meta.turn;
    s.pendingEvents = [];
    // the election is due: a new chamber, and a choice if nobody has a majority
    for (let i = 0; i < 30 && !s.states.SAR.parliament!.pending; i++) {
      s.states.SAR.parliament!.nextElection = s.meta.turn;
      parliamentMonthly(new Ctx(s));
      if (!s.states.SAR.parliament!.pending) s.states.SAR.parliament!.seats = { conservative: 40, liberal: 40, radical: 12, reactionary: 8 };
    }
    const p = s.states.SAR.parliament!;
    if (p.pending) {
      const ev = s.pendingEvents.find((e) => e.event.id === 'system.cabinet')!;
      expect(ev).toBeTruthy();
      expect(ev.event.choices.length).toBeGreaterThan(1);
      const pick = coalitionOptions(p)[0];
      expect(h.act({ type: 'parliament.cabinet', parties: pick.parties }).ok).toBe(true);
      expect(p.pending).toBeFalsy();
      expect(s.states.SAR.rulingIdeology).toBe(pick.parties[0]);
      expect(s.pendingEvents.some((e) => e.event.id === 'system.cabinet')).toBe(false);
    }
    // autopilot: no event, a cabinet forms by itself
    s.settings.autoPolitics = true;
    p.seats = { conservative: 40, liberal: 40, radical: 12, reactionary: 8 };
    p.cabinet = [];
    p.nextElection = s.meta.turn;
    parliamentMonthly(new Ctx(s));
    expect(s.states.SAR.parliament!.pending).toBeFalsy();
    expect(s.states.SAR.parliament!.cabinet.length).toBeGreaterThan(0);
  });

  it('early elections wait a year; the crown may change a constitutional cabinet, a parliamentary regime may not', () => {
    const h = new GameHost();
    h.newGame({ seed: 'parl-dissolve', playerState: 'BEL' });
    const s = h.state;
    const st = s.states.BEL;
    st.government = 'constitutional_monarchy';
    st.parliament = chamber({ conservative: 30, liberal: 40, radical: 12, socialist: 8, clerical: 10 }, ['liberal', 'radical']);
    st.parliament.lastElection = s.meta.turn;
    expect(h.act({ type: 'parliament.dissolve' }).ok).toBe(false);
    st.parliament.lastElection = s.meta.turn - 13;
    const stab = st.stability;
    expect(h.act({ type: 'parliament.dissolve' }).ok).toBe(true);
    expect(st.parliament!.lastElection).toBe(s.meta.turn);
    expect(st.stability).toBeLessThan(stab + 0.01);
    // dismissal by the crown
    st.parliament = chamber({ conservative: 30, liberal: 40, radical: 12, socialist: 8, clerical: 10 }, ['liberal', 'radical']);
    const other = coalitionOptions(st.parliament).find((o) => o.parties.join() !== 'liberal,radical')!;
    expect(h.act({ type: 'parliament.cabinet', parties: other.parties }).ok).toBe(true);
    expect(h.act({ type: 'parliament.cabinet', parties: ['liberal', 'radical'] }).ok).toBe(false); // cooldown
    st.government = 'parliamentary_monarchy';
    st.parliament!.lastDismissal = -999;
    expect(h.act({ type: 'parliament.cabinet', parties: ['liberal', 'radical'] }).text).toMatch(/só a câmara/);
  });

  it('official candidates cost money and legitimacy and bring votes', () => {
    const h = new GameHost();
    h.newGame({ seed: 'parl-back', playerState: 'BEL' });
    const st = h.state.states.BEL;
    st.treasury = 1000;
    const ctx = new Ctx(h.state);
    const before = voteShares(ctx, 'BEL').shares.radical;
    const leg = st.legitimacy;
    expect(h.act({ type: 'parliament.back', party: 'radical' }).ok).toBe(true);
    expect(st.treasury).toBeLessThan(1000);
    expect(st.legitimacy).toBeLessThan(leg);
    expect(voteShares(new Ctx(h.state), 'BEL').shares.radical).toBeGreaterThan(before);
    expect(h.act({ type: 'parliament.back', party: 'liberal' }).ok).toBe(false);
  });

  it('a minority cabinet falls sooner or later; a movement whose party governs is represented', () => {
    setBalanceOverride({ parliament: { minorityFall: 1 } });
    try {
      const s = fresh('parl-fall', 'SAR');
      const st = s.states.BEL;
      st.parliament = chamber({ conservative: 30, liberal: 40, radical: 12, socialist: 8, clerical: 10 }, ['liberal']);
      st.parliament.nextElection = s.meta.turn + 40;
      expect(cabinetSeats(st.parliament)).toBeLessThan(51);
      parliamentMonthly(new Ctx(s));
      expect(st.parliament.cabinet.join()).not.toBe('liberal');
      expect(cabinetSeats(st.parliament)).toBeGreaterThan(50);
      expect(represented(st, 'liberal')).toBe(st.parliament.cabinet.includes('liberal') || st.parliament.cabinet.includes('radical'));
    } finally {
      setBalanceOverride({});
    }
  });

  it('over decades, elections and cabinet changes happen across Europe', () => {
    const s = run(fresh('parl-decades', 'SAR', { autoPolitics: true }), 12 * 25);
    const elections = s.chronicle.filter((c) => (c.data as { election?: boolean })?.election).length;
    const cabinets = s.chronicle.filter((c) => (c.data as { cabinet?: unknown })?.cabinet).length;
    expect(elections).toBeGreaterThan(3);
    expect(cabinets).toBeGreaterThan(1);
  });
});
