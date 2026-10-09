// spec 0.6.0 blk-12: the yearly agenda of every AI bloc — asked of the Director in January, the engine's own offline or
// without an answer, validated and applied as modifiers.
import { describe, expect, it } from 'vitest';
import type { GameState } from '@mp/shared';
import { Ctx, GameHost, agendaRivals, agendaWarBonus, blocList, findBloc, foundPact, intakeBlocAgendas, pactOf, stepInPlace } from '../src/index';
import { fresh } from './helpers';

/** the January step (the systems run on the month before the date moves) */
function toJanuary(s: GameState): void {
  s.meta.date = { ...s.meta.date, month: 1 };
  stepInPlace(s);
}
const agendas = (s: GameState) => (s.diplomacy.blocs ?? []).map((b) => [b.id, b.agenda?.stance, b.agenda?.source, b.agenda?.targets, b.agenda?.rivals]);

describe('blk-12 offline: the engine sets the agendas', () => {
  it('in January every AI bloc has an agenda "gerado sem IA", the same on two runs; the player bloc none', () => {
    const run = () => {
      const s = fresh('agenda-off', 'GBR');
      toJanuary(s);
      return s;
    };
    const a = run();
    const b = run();
    expect(agendas(a)).toEqual(agendas(b));
    const ctx = new Ctx(a);
    for (const bl of blocList(ctx)) {
      if (bl.leader === 'GBR') expect(bl.agenda).toBeUndefined();
      else {
        expect(bl.agenda?.source).toBe('engine');
        expect(bl.agenda!.until).toBeGreaterThan(ctx.turn);
      }
    }
  });
});

describe('blk-12 the Director answer', () => {
  it('online: January asks once; a valid agenda applies, an invalid one is refused with the reason', () => {
    const s = fresh('agenda-llm', 'GBR');
    s.worldFlags.llm_available = true;
    s.meta.date = { ...s.meta.date, month: 1 };
    const { out } = stepInPlace(s);
    const req = out.llmRequests.find((r) => r.fn === 'director.blocs');
    expect(req).toBeDefined();
    expect(String((req!.payload as { briefing: string }).briefing)).toMatch(/DO JOGADOR/);
    const ctx = new Ctx(s);
    const ai = blocList(ctx).find((b) => b.leader === 'AUS')!;
    const mine = blocList(ctx).find((b) => b.leader === 'GBR')!;
    const r = intakeBlocAgendas(ctx, req!.id, {
      agendas: [
        { bloc: ai.id, stance: 'contain', rivals: ['FRA'], why: 'Viena teme Paris.' },
        { bloc: mine.id, stance: 'expand', why: 'x' },
        { bloc: 'nope', stance: 'expand', why: 'x' },
        { bloc: ai.id, stance: 'conquer', why: 'x' },
      ],
    });
    expect(r.applied).toBe(1);
    expect(r.rejected.join(' | ')).toMatch(/o jogador decide/);
    expect(r.rejected.join(' | ')).toMatch(/bloco inexistente \(nope\)/);
    expect(r.rejected.join(' | ')).toMatch(/postura inválida/);
    expect(s.worldFlags.blocs_pending).toBeUndefined();
    expect(findBloc(ctx, ai.id)!.agenda).toMatchObject({ stance: 'contain', rivals: ['FRA'], source: 'llm' });
    // the rest is filled by the engine; the player bloc stays without one
    expect(blocList(ctx).filter((b) => b.leader !== 'GBR').every((b) => b.agenda)).toBe(true);
    expect(mine.agenda).toBeUndefined();
  });

  it('without an answer in two months the engine fills the agendas', () => {
    const s = fresh('agenda-wait', 'GBR');
    s.worldFlags.llm_available = true;
    toJanuary(s);
    expect(s.worldFlags.blocs_pending).toBeDefined();
    expect(blocList(new Ctx(s)).some((b) => b.agenda)).toBe(false);
    stepInPlace(s);
    stepInPlace(s);
    expect(s.worldFlags.blocs_pending).toBeUndefined();
    expect(blocList(new Ctx(s)).filter((b) => b.leader !== 'GBR').every((b) => b.agenda?.source === 'engine')).toBe(true);
  });

  it('"conter a França" gives the members +10 war will against France, and only France', () => {
    const s = fresh('agenda-contain', 'GBR');
    const ctx = new Ctx(s);
    const b = blocList(ctx).find((x) => x.leader === 'AUS')!;
    intakeBlocAgendas(ctx, 'blocs_x', { agendas: [{ bloc: b.id, stance: 'contain', rivals: ['FRA'], why: 'Conter a França.' }] });
    expect(agendaWarBonus(ctx, 'AUS', 'FRA')).toBe(10);
    expect(agendaWarBonus(ctx, 'AUS', 'RUS')).toBe(0);
    expect(agendaRivals(ctx, 'AUS').has('FRA')).toBe(true);
    expect(agendaRivals(ctx, 'AUS').has('RUS')).toBe(false);
  });

  it('found and dissolve: applied for the AI, refused for the player', () => {
    const s = fresh('agenda-found', 'GBR');
    const ctx = new Ctx(s);
    const mine = foundPact(ctx, 'GBR', 'military', 'Entente', []).bloc!;
    const r = intakeBlocAgendas(ctx, 'blocs_x', {
      found: [{ leader: 'RUS', identity: 'ideological', name: 'Santa Aliança', invites: [] }, { leader: 'GBR', identity: 'military', name: 'x' }],
      dissolve: [{ bloc: mine.id, why: 'x' }],
    });
    expect(pactOf(ctx, 'RUS')?.name).toBe('Santa Aliança');
    expect(r.rejected.join(' | ')).toMatch(/líder inválido \(GBR\)/);
    expect(r.rejected.join(' | ')).toMatch(/não é um bloco que a IA possa desfazer/);
    expect(pactOf(ctx, 'GBR')?.id).toBe(mine.id);
    const holy = pactOf(ctx, 'RUS')!;
    const r2 = intakeBlocAgendas(ctx, 'blocs_y', { dissolve: [{ bloc: holy.id, why: 'O czar perdeu o interesse.' }] });
    expect(r2.applied).toBe(1);
    expect(pactOf(ctx, 'RUS')).toBeUndefined();
  });

  it('the answer is a logged action: it replays', () => {
    const h = new GameHost();
    h.newGame({ seed: 'agenda-act', playerState: 'GBR' });
    const b = blocList(new Ctx(h.state)).find((x) => x.leader === 'AUS')!;
    const r = h.act({ type: 'director.blocs', requestId: 'blocs_0', response: { agendas: [{ bloc: b.id, stance: 'defend', why: 'Viena se fecha.' }] } });
    expect(r.ok).toBe(true);
    expect(findBloc(new Ctx(h.state), b.id)!.agenda?.stance).toBe('defend');
  });
});
