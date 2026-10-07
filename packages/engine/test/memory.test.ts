// Campaign memory: the only state the LLM carries between stateless calls (docs/DECISIONS.md).
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, addMemoryNotes, buildBriefing, hashState, intakeProposal, memoryBlock, replay, MEMORY_LIMITS } from '../src/index';
import { fresh } from './helpers';

describe('campaign memory', () => {
  it('stores valid notes and rejects bad scopes, unknown ids, empty and repeated text', () => {
    const s = fresh('mem-basic', 'SAR');
    const ctx = new Ctx(s);
    const r = addMemoryNotes(
      ctx,
      [
        { scope: 'state:AUS', text: 'Viena desconfia de qualquer aliança franco-piemontesa.' },
        { scope: 'state:XXX', text: 'estado inexistente' },
        { scope: 'galaxy', text: 'escopo inventado' },
        { scope: 'thread', text: '   ' },
      ],
      'director',
    );
    expect(r.added.map((n) => n.scope)).toEqual(['state:AUS']);
    expect(r.rejected).toHaveLength(3);
    const again = addMemoryNotes(ctx, [{ scope: 'state:AUS', text: 'VIENA desconfia de qualquer aliança franco-piemontesa.' }], 'director');
    expect(again.added).toHaveLength(0);
    expect(again.rejected).toEqual(['nota repetida']);
  });

  it('caps notes per call and per scope, evicting the oldest unpinned note first', () => {
    const s = fresh('mem-cap', 'SAR');
    const ctx = new Ctx(s);
    addMemoryNotes(ctx, [{ scope: 'state:FRA', text: 'nota fixada pelo jogador' }], 'player', { pinned: true });
    const five = addMemoryNotes(ctx, Array.from({ length: 5 }, (_, i) => ({ scope: 'state:FRA', text: `nota ${i}` })), 'director');
    expect(five.added).toHaveLength(MEMORY_LIMITS.perCall);
    for (let i = 0; i < 20; i++) addMemoryNotes(ctx, [{ scope: 'state:FRA', text: `nota extra ${i}` }], 'director');
    const fra = s.memory.notes.filter((n) => n.scope === 'state:FRA');
    expect(fra.filter((n) => !n.pinned)).toHaveLength(MEMORY_LIMITS.perScope);
    expect(fra.some((n) => n.pinned)).toBe(true);
    expect(fra.some((n) => n.text === 'nota 0')).toBe(false);
    expect(fra[fra.length - 1].text).toBe('nota extra 19');
  });

  it('the Director proposal can carry memory, and the next briefing shows it', () => {
    const s = fresh('mem-dir', 'SAR');
    const ctx = new Ctx(s);
    intakeProposal(ctx, 'req-mem', { opportunities: [], complications: [], memory: [{ scope: 'thread', text: 'Um emissário de Napoleão III sondou Cavour em segredo.' }] });
    expect(s.memory.notes.map((n) => n.source)).toEqual(['director']);
    const b = buildBriefing(new Ctx(s), 0);
    expect(b.dynamic).toContain('Memória da campanha');
    expect(b.dynamic).toContain('emissário de Napoleão III');
  });

  it('audience notes are limited to the interlocutor, the two states and open threads', () => {
    const host = new GameHost();
    host.newGame({ seed: 'mem-aud', playerState: 'SAR' });
    const ch = Object.values(host.state.characters).find((c) => c.state === 'FRA' && !c.died);
    host.act({
      type: 'audience.apply',
      target: 'FRA',
      topic: 'improve_relations',
      delta: 2,
      argumentTags: ['tag'],
      characterId: ch?.id,
      memory: [
        { scope: 'state:FRA', text: 'Paris espera apoio piemontês na Crimeia.' },
        { scope: 'state:RUS', text: 'fora do escopo desta audiência' },
        ...(ch ? [{ scope: `character:${ch.id}`, text: 'Achou o enviado piemontês charmoso, mas evasivo.' }] : []),
      ],
    });
    const scopes = host.state.memory.notes.map((n) => n.scope);
    expect(scopes).toContain('state:FRA');
    expect(scopes).not.toContain('state:RUS');
    const aud = host.audienceContext('FRA', 'improve_relations', ch?.id ?? '');
    expect(aud.campaignMemory).toContain('Paris espera apoio');
  });

  it('player notes and forgets are logged actions: replay reproduces the memory', () => {
    const host = new GameHost();
    host.newGame({ seed: 'mem-replay', playerState: 'SAR' });
    host.advance(3);
    const r = host.act({ type: 'memory.note', notes: [{ scope: 'world', text: 'Lembrar: o Papa só cede Roma à força.' }], pinned: true });
    expect(r.ok).toBe(true);
    host.act({ type: 'memory.note', notes: [{ scope: 'thread', text: 'nota que será esquecida' }] });
    const forget = host.state.memory.notes.find((n) => n.text === 'nota que será esquecida')!;
    expect(host.act({ type: 'memory.forget', id: forget.id }).ok).toBe(true);
    host.advance(4);
    expect(host.state.memory.notes.map((n) => n.text)).toEqual(['Lembrar: o Papa só cede Roma à força.']);
    expect(host.state.memory.notes[0].pinned).toBe(true);
    expect(hashState(replay(host.state))).toBe(hashState(host.state));
    expect(memoryBlock(new Ctx(host.state), ['world'])).toContain('fixada');
  });
});
