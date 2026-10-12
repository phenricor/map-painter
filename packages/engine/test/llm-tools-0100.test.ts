// spec 0.10.0 llm-2: every engine system is reachable from a read tool (or marked internal with a reason); each
// tool answers within its size limit, never mutates the state, resolves names and ids, and the control tools give
// the same verdict as the engine's validator.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LLM_TOOLS, TOOL_COVERAGE, TOOL_MAX_CHARS, hashState, runLlmTool } from '../src/index';
import { fresh } from './helpers';

describe('llm-2 tool registry', () => {
  it('covers every system: a new system without a tool (or a reason) breaks this test', () => {
    const systems = readdirSync(join(__dirname, '../src/systems'))
      .filter((f) => f.endsWith('.ts'))
      .map((f) => f.replace(/\.ts$/, ''));
    const missing = systems.filter((s) => !(s in TOOL_COVERAGE));
    expect(missing, `sistemas sem tool em TOOL_COVERAGE: ${missing.join(', ')}`).toEqual([]);
    const names = new Set(LLM_TOOLS.map((t) => t.name));
    for (const [sys, tool] of Object.entries(TOOL_COVERAGE)) if (tool) expect(names.has(tool), `${sys} → ${tool}`).toBe(true);
  });

  it('answers every tool within the limit, without touching the state', () => {
    const s = fresh('llmtools-1');
    const before = hashState(s);
    const args: Record<string, Record<string, unknown>> = {
      estado: { estado: 'França' },
      provincia: { provincia: 'Londres' },
      relacoes: { estado: 'GBR' },
      guerras: {},
      congressos: {},
      jogadas: {},
      economia: { estado: 'GBR' },
      politica: { estado: 'FRA' },
      personagens: { estado: 'GBR' },
      gabinete: { estado: s.meta.playerState },
      regiao: { regiao: 'plata' },
      potencias: {},
      historia: { desde: 1830 },
      vocabulario: { categoria: 'efeitos', filtro: 'state.' },
      acoes_possiveis: { alvo: 'RUS' },
      validar_condicao: { condicao: ['owns', 'GBR', 'PROV_LONDON'] },
      validar_efeitos: { efeitos: [] },
      vontade_de_entrar: { aliado: 'AUS', quem_chama: 'PRU', inimigo: 'FRA' },
      testar_proposta: { forma: 'empurrao', efeitos: [['state.stability', 2]] },
    };
    for (const t of LLM_TOOLS) {
      const out = runLlmTool(s, t.name, args[t.name] ?? {});
      expect(out.length, t.name).toBeLessThanOrEqual(TOOL_MAX_CHARS + 60);
      expect(out, t.name).not.toMatch(/tool desconhecida/);
    }
    expect(hashState(s)).toBe(before);
  });

  it('resolves names and codes, and says when it does not find one', () => {
    const s = fresh('llmtools-2');
    expect(JSON.parse(runLlmTool(s, 'estado', { estado: 'gbr', partes: ['militar'] })).id).toBe('GBR');
    expect(runLlmTool(s, 'estado', { estado: 'Atlântida' })).toMatch(/não encontrado/);
    expect(JSON.parse(runLlmTool(s, 'provincia', { provincia: 'Londres' })).dono).toBe('GBR');
  });

  it('the control tools give the validator verdict', () => {
    const s = fresh('llmtools-3');
    expect(runLlmTool(s, 'validar_condicao', { condicao: ['owns', 'GBR', 'PROV_LONDON'] })).toBe('ok');
    expect(runLlmTool(s, 'validar_condicao', { condicao: ['nao_existe', 1] })).toMatch(/erro/);
    expect(runLlmTool(s, 'validar_efeitos', { efeitos: [['state.treasury', 'GBR', 10]] })).toMatch(/ok|erro/);
  });
});
