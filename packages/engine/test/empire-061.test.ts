// spec 0.6.1: the subjects of a subject belong to the top empire (imp-1), a sovereign may be asked to enter the empire
// (imp-2), and the empire page lists the ways in (imp-3).
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, addTreaty, blocList, blocsOf, nameSuggestions, powerScore, stepInPlace, syncBlocs } from '../src/index';
import { agendaMenu, agendaPreview } from '../src/systems/agenda';
import { acceptance } from '../src/systems/diplomacy';
import { concessionsValue } from '../src/systems/audience';
import { fresh } from './helpers';

function host(player: string, seed = 'imp'): GameHost {
  const h = new GameHost();
  h.newGame({ seed: `${seed}-${player}`, playerState: player });
  return h;
}
/** the Company takes a vassal of its own */
function companyVassal(h: GameHost): string {
  const ctx = new Ctx(h.state);
  const v = ['NEP', 'BHU', 'SIK', 'AFG'].find((x) => ctx.exists(x) && !h.state.states[x].overlord)!;
  addTreaty(ctx, 'vassalage', ['EIC', v]);
  syncBlocs(ctx);
  return v;
}

describe('imp-1 a subject of a subject', () => {
  it('belongs to the British Empire, "via" the Company; no empire of the Company; power unchanged', () => {
    const h = host('GBR');
    const v = companyVassal(h);
    const c = new Ctx(h.state);
    expect(blocList(c).some((b) => b.kind === 'empire' && b.leader === 'EIC')).toBe(false);
    expect(blocsOf(c, v).empire?.leader).toBe('GBR');
    const rung = h.blocScreen()!.empire!.ladder.flatMap((r) => r.subjects).find((x) => x.id === v)!;
    expect(rung.via).toBe(c.stateName('EIC'));
    // the folding only changes how blocs are listed: the power of each country is the same before and after it
    const power = () => ['GBR', 'EIC', 'CHN', 'RUS'].map((x) => Math.round(powerScore(c, x)));
    const p1 = power();
    h.state.diplomacy.blocs!.push({ id: 'emp:EIC', kind: 'empire', leader: 'EIC', founded: { ...h.state.meta.date } });
    syncBlocs(c);
    expect(power()).toEqual(p1);
  });

  it('the Intervention frees it from the British Empire; an old save loses the Company empire next month', () => {
    const h = host('GBR', 'imp-free');
    const v = companyVassal(h);
    expect(h.editor({ op: 'bloc_leave', bloc: 'emp:GBR', state: v })).toBeNull();
    expect(h.state.states[v].overlord).toBeUndefined();
    const s = fresh('imp-old', 'GBR');
    const ctx = new Ctx(s);
    const w = ['NEP', 'BHU', 'SIK', 'AFG'].find((x) => ctx.exists(x) && !s.states[x].overlord)!;
    addTreaty(ctx, 'vassalage', ['EIC', w]);
    s.diplomacy.blocs!.push({ id: 'emp:EIC', kind: 'empire', leader: 'EIC', founded: { ...s.meta.date } });
    stepInPlace(s);
    expect(s.diplomacy.blocs!.some((b) => b.id === 'emp:EIC')).toBe(false);
  });

  it('"da Companhia" keeps its lower case in names', () => {
    const ctx = new Ctx(fresh('imp-name', 'GBR'));
    expect(nameSuggestions(ctx, 'EIC', 'pact', 'military').join(' ')).not.toMatch(/ Da /);
  });
});

describe('imp-2 enter the empire', () => {
  it('Spain to New Granada: the answer with its reasons, the independence among them, not blocked', () => {
    const h = host('ESP');
    const o = h.subjectionOffer('NGR', 'dominion', NaN)!;
    expect(o.blocked).toBeNull();
    expect(o.reasons.map((r) => r.text).join(' | ')).toMatch(/independência de vocês há \d+ anos/);
    expect(o.reasons.find((r) => /independência/.test(r.text))!.good).toBe(false);
  });

  it('only in an audience, and only with concessions: the menu refuses; the table, with a subsidy and an alliance, closes it', () => {
    const h = host('FRA');
    const s = h.state;
    const ctx = new Ctx(s);
    ctx.setRelation('FRA', 'BAD', 100);
    s.states.BAD.treasury = -20;
    const direct = h.act({ type: 'diplo', action: 'offer_subjection', target: 'BAD', params: { rung: 'protectorate' } });
    expect(direct.ok).toBe(false);
    expect(direct.text).toMatch(/só se negocia em audiência/);
    const params = { rung: 'protectorate' };
    const acc = acceptance(ctx, 'FRA', 'BAD', 'offer_subjection', params);
    expect(acc.parts.soberania).toBe(-ctx.bal.subjection.sovereignty);
    expect(acc.T).toBe(ctx.bal.subjection.threshold.protectorate);
    expect(acc.S).toBeLessThan(acc.T);
    const concessions = [
      { kind: 'subsidy', amount: 200, months: 1 },
      { kind: 'treaty', type: 'alliance', months: 0 },
    ] as never[];
    const offer = concessionsValue(ctx, 'BAD', concessions).value;
    expect(offer).toBeGreaterThan(0);
    // what the conversation won (the session offset), the rest from the concessions
    s.audiences.sOffsets['FRA:BAD:offer_subjection'] = Math.max(0, acc.T - acc.S - offer);
    const r = h.act({ type: 'audience.apply', target: 'BAD', topic: 'offer_subjection', delta: 0, argumentTags: [], params, conclude: true, concessions });
    expect(r.ok).toBe(true);
    expect(s.states.BAD.overlord).toBe('FRA');
    expect(s.states.BAD.autonomy).toBe('protectorate');
    const lad = h.blocScreen()!.empire!.ladder;
    expect(lad.find((x) => x.rung === 'protectorate')!.subjects.map((x) => x.id)).toContain('BAD');
  });

  it('a heavier rung asks more; refused at the table, a new offer waits a year; a great power cannot be asked', () => {
    const h = host('ESP', 'imp-refuse');
    const ctx = new Ctx(h.state);
    const t = (rung: string) => acceptance(ctx, 'ESP', 'NGR', 'offer_subjection', { rung }).T;
    expect(t('vassal')).toBeGreaterThan(t('protectorate'));
    expect(t('protectorate')).toBeGreaterThan(t('dominion'));
    expect(h.act({ type: 'audience.apply', target: 'NGR', topic: 'offer_subjection', delta: 0, argumentTags: [], params: { rung: 'vassal' }, conclude: true }).ok).toBe(false);
    expect(h.subjectionOffer('NGR', 'dominion', NaN)!.blocked).toMatch(/recusou há pouco; nova proposta em 12 mês/);
    expect(h.subjectionOffer('AUS', 'dominion', NaN)!.blocked).toMatch(/grande potência/);
  });

  it('the open agenda frames "be part of my empire" as this ask, not annexation', () => {
    const h = host('ESP', 'imp-agenda');
    const ctx = new Ctx(h.state);
    expect(agendaMenu(ctx, 'ESP', 'NGR')).toMatch(/offer_subjection rung=dominion \(entrada no seu império como domínio\): possível/);
    const p = agendaPreview(ctx, 'ESP', 'NGR', [{ action: 'offer_subjection', rung: 'dominion' }]);
    expect(p.items[0]).toMatchObject({ label: 'entrada no seu império como domínio', ok: true });
  });
});

describe('imp-3 the ways in', () => {
  it('Spain sees the sphere struck out ("só grande potência"); the United Kingdom sees every way open', () => {
    const esp = host('ESP', 'imp-ways').empireWays();
    expect(esp.find((w) => w.id === 'sphere')!.blocked).toMatch(/só grande potência/);
    expect(esp.filter((w) => w.id !== 'sphere').every((w) => !w.blocked)).toBe(true);
    expect(host('GBR', 'imp-ways').empireWays().every((w) => !w.blocked)).toBe(true);
  });
});
