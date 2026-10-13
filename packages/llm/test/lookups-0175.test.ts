// 0.17.5: in the claude -p mode (no engine tools) the Director's Crônica and Sessão look the map up on the server,
// from the snapshot that came with the request, instead of carrying every id in the prompt.
import { describe, expect, it } from 'vitest';
import { directorAdvisor, directorIntervene, type CallSpec, type LlmBackend } from '../src';
import { runWorldTool } from '../src/world-tools';
import { newHost } from './helpers';

function capture(): { backend: LlmBackend; specs: CallSpec[] } {
  const specs: CallSpec[] = [];
  return {
    specs,
    backend: {
      kind: 'claude-cli',
      async call(spec) {
        specs.push(spec);
        const output = spec.fn === 'director.advisor' ? { text: 'ok' } : { reply: 'ok', question: false, proposals: [] };
        return { output, model: spec.model, usage: { ts: '', fn: spec.fn, model: spec.model, input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, usd: 0 } };
      },
    },
  };
}

describe('lookups in the subscription mode', () => {
  const h = newHost('JAP');
  const world = h.worldFacts();

  it('listar_provincias gives a state’s province ids; consultar_provincia shows the id', () => {
    const all = runWorldTool(world, 'listar_provincias', { estado: 'China' });
    expect(all).toMatch(/^\d+ províncias de Império Qing \[CHN\]/);
    expect(all).toContain('PROV_BEIJING');
    expect(runWorldTool(world, 'consultar_provincia', { provincia: 'Pequim' })).toContain('[PROV_BEIJING]');
  });

  it('the Crônica and the Sessão get the lookups only when the map came along and there are no engine tools', async () => {
    const { backend, specs } = capture();
    const ctx = h.interventionContext('Proposta de paz com Pequim');
    await directorIntervene(backend, { briefing: ctx.briefing, menu: ctx.menu, request: 'Proposta de paz com Pequim', world });
    await directorIntervene(backend, { briefing: ctx.briefing, menu: ctx.menu, request: 'Proposta de paz com Pequim' });
    await directorAdvisor(backend, { briefing: ctx.briefing, question: 'E agora?', world });
    expect(specs[0].tools?.defs.map((d) => d.name)).toEqual(['consultar_estado', 'consultar_provincia', 'listar_provincias']);
    expect(specs[0].prompt.system.map((b) => b.text).join('\n')).toContain('listar_provincias');
    expect(specs[1].tools).toBeUndefined();
    expect(specs[2].tools?.defs.length).toBe(3);
    // the ids for anchors ride in the cached system prefix, not in the message
    expect(specs[0].prompt.system.some((b) => b.text.includes('Ids disponíveis para âncoras'))).toBe(true);
    expect(specs[0].prompt.messages[0].content).not.toContain('Ids disponíveis para âncoras');
  });

  it('the menu names the states the request is about, not every state with a common title word', () => {
    const menu = h.interventionContext('Quero que o Reino Unido me venda Hong Kong').menu;
    const cited = /Estados citados: ([^\n]*)/.exec(menu)![1];
    expect(cited).toContain('GBR');
    for (const id of ['HAW', 'SIC', 'ZUL', 'NLD', 'BEL']) expect(cited).not.toContain(id);
  });
});
