// Spec 0.19.0 cro-10/cro-11: every tool the Crônica uses answers with real data, and a peace with a cession and a
// price does what it says (regions in one operation, money between treasuries, a deal applied whole or not at all).
import { describe, expect, it } from 'vitest';
import { GameHost } from '../src/host';
import { Ctx } from '../src/ctx';
import { runLlmTool } from '../src/llm-tools';
import { startWar } from '../src/systems/war';
import { subregionProvinces } from '../src/systems/regions';

const host = () => {
  const h = new GameHost();
  h.newGame({ seed: 'cro-tools', playerState: 'JAP' });
  return h;
};

describe('cro-10 the Crônica tools answer', () => {
  it('each tool returns data and no error for plausible arguments', () => {
    const h = host();
    const calls: [string, Record<string, unknown>][] = [
      ['estado', { estado: 'RUS', partes: ['governo', 'militar'] }],
      ['provincia', { provincia: 'PROV_ALASKA_1_8' }],
      ['provincias', { estado: 'Rússia', regiao: 'rus_far_east' }],
      ['personagens', { estado: 'JAP' }],
      ['relacoes', { estado: 'RUS' }],
      ['guerras', {}],
      ['regiao', { regiao: 'usa_alaska' }],
      ['regioes', { estado: 'RUS' }],
      ['rankings', { categoria: 'poder' }],
      ['potencias', { quantos: 5 }],
      ['economia', { estado: 'JAP' }],
      ['vocabulario', { categoria: 'efeitos', filtro: 'state.' }],
      ['validar_condicao', { condicao: ['atWar', 'RUS'] }],
      ['validar_efeitos', { efeitos: [['state.stability', 5]] }],
      ['testar_proposta', { forma: 'decreto', operacoes: [{ op: 'transfer_region', region: 'usa_alaska', to: 'JAP', from: 'RUS' }, { op: 'payment', from: 'JAP', to: 'RUS', amount: 500 }] }],
      ['vontade_de_entrar', { aliado: 'GBR', quem_chama: 'JAP', inimigo: 'RUS' }],
    ];
    for (const [name, args] of calls) {
      const out = runLlmTool(h.state, name, args);
      expect(out.length, name).toBeGreaterThanOrEqual(2);
      expect(out, name).not.toMatch(/"erro"|não encontrad|inexistente|desconhecid/i);
    }
    // the test of a cession says what moves, never refuses it
    expect(runLlmTool(h.state, 'testar_proposta', calls[14][1])).toMatch(/Alasca/);
  });
});

describe('cro-11 a peace with a cession and a price', () => {
  it('cedes whole regions in one operation each, pays between treasuries, ends the war; a fair price carries no infamy', () => {
    const h = host();
    const w = startWar(new Ctx(h.state), 'JAP', 'RUS', { kind: 'conquer', by: 'JAP', target: 'RUS' }, 'core', true);
    const regions = ['rus_far_east', 'Alasca'];
    const want = [...subregionProvinces(new Ctx(h.state), 'rus_far_east'), ...subregionProvinces(new Ctx(h.state), 'usa_alaska')].filter((p) => h.state.provinces[p].owner === 'RUS');
    expect(want.length).toBeGreaterThan(10); // more than a decree's 10 operations, province by province
    const t0 = { JAP: h.state.states.JAP.treasury, RUS: h.state.states.RUS.treasury, inf: h.state.states.JAP.infamy };
    const ops = [{ op: 'force_peace', war: w.id }, ...regions.map((r) => ({ op: 'transfer_region', region: r, to: 'JAP', from: 'RUS' })), { op: 'payment', from: 'JAP', to: 'RUS', amount: 3000 }];
    const r = h.intervene({ type: 'intervention.apply', requestId: 'cro-11', mode: 'decree', request: 'paz', narration: 'Paz de Vladivostok.', ops, effects: [], consequences: [], priced: true } as never);
    expect(r.ok, r.text).toBe(true);
    expect(want.every((p) => h.state.provinces[p].owner === 'JAP')).toBe(true);
    expect(h.state.states.JAP.treasury - t0.JAP).toBeCloseTo(-3000, 0);
    expect(h.state.states.RUS.treasury - t0.RUS).toBeCloseTo(3000, 0);
    expect(h.state.wars[w.id]).toBeUndefined();
    expect(h.state.states.JAP.infamy).toBeCloseTo(t0.inf, 0);
    h.advance(2);
    expect(want.every((p) => h.state.provinces[p].owner === 'JAP')).toBe(true);
  });

  it('the same land taken without paying costs infamy', () => {
    const h = host();
    const before = h.state.states.JAP.infamy;
    const t = h.testProposal({ mode: 'decree', request: 'x', narration: 'x', ops: [{ op: 'transfer_region', region: 'rus_far_east', to: 'JAP', from: 'RUS' }], effects: [], consequences: [] } as never);
    expect(t.price.some((x: { kind: string; value?: number }) => x.kind === 'infamy' && (x.value ?? 0) > 0)).toBe(true);
    expect(h.state.states.JAP.infamy).toBe(before);
  });
});
